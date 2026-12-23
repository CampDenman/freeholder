// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { and, eq, lt, inArray, sql, isNull, gt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/core/db";
import type { Tx } from "@/core/service";
import { sessions, users, roleGrants } from "@/core/auth/schema";
import { contacts } from "@/core/contacts/schema";
import { auditLog } from "@/core/events/schema";
import { createSession, validateSession, hashSessionToken } from "@/core/auth/sessions";
import { decryptSecret } from "@/core/connections/crypto";
import { passportConfig, localOrigin, type Config } from "./config";
import { sha256, randomToken, verifyPkceVerifier, verifySpokeSecret, signPassportWebhook } from "./crypto";
import { send, hub } from "./http";
import {
  passportIdentities as identities,
  passportAuthCodes as codes,
  passportSpokes as spokes,
  passportSpokeGrants as grants,
  passportLogoutEvents as events,
  passportLogoutDeliveries as deliveries,
  passportSpokeLinks as links,
  passportSpokeSessions as local,
  passportInboundLogoutEvents as inbound,
} from "./schema";

export function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error("Passport refused");
}
export async function client(id: string, secret?: string) {
  const [s] = await db().select().from(spokes).where(eq(spokes.clientId, id));
  requireValid(
    s && s.status === "active" && (secret === undefined || verifySpokeSecret(secret, s.secretHash)),
  );
  return s;
}
type Spoke = typeof spokes.$inferSelect;
const subject = z.string().regex(/^fhp_sub_[a-f0-9-]{36}$/);
export const claims = z.object({
  issuer: z.string(),
  subject,
  email: z.string().email(),
  emailVerified: z.literal(true),
  nonce: z.string(),
  epoch: z.number().int().positive(),
  hubSessionId: z.string().uuid(),
});
export async function issue(
  token: string,
  s: Spoke,
  data: { state: string; nonce: string; codeChallenge: string; redirectUri: string },
) {
  return db().transaction(async (tx) => {
    const user = await validateSession(tx, token);
    if (!user) return;
    if (user.role !== "customer" || user.grants.length) return;
    const [contact] = await tx
      .select()
      .from(contacts)
      .where(and(eq(contacts.userId, user.userId), eq(contacts.email, user.email)));
    requireValid(contact && contact.source !== "privacy-erasure");
    const [id] = await tx
      .insert(identities)
      .values({ userId: user.userId, subject: "fhp_sub_" + randomUUID() })
      .onConflictDoUpdate({ target: identities.userId, set: { updatedAt: new Date() } })
      .returning();
    const code = randomToken();
    await tx.insert(codes).values({
      ...data,
      codeHash: sha256(code),
      spokeId: s.id,
      identityId: id!.id,
      hubSessionId: user.sessionId,
      expiresAt: new Date(Date.now() + 60000),
    });
    return code;
  });
}
async function revoke(tx: Tx, id: string, by: "hub" | "spoke" | "replay_defense", originSpokeId?: string) {
  const [person] = await tx
    .update(identities)
    .set({ revocationEpoch: sql`${identities.revocationEpoch}+1`, updatedAt: new Date() })
    .where(eq(identities.id, id))
    .returning();
  requireValid(person);
  const [event] = await tx
    .insert(events)
    .values({
      eventId: randomUUID(),
      identityId: id,
      subject: person.subject,
      revocationEpoch: person.revocationEpoch,
      initiatedBy: by,
      originSpokeId,
    })
    .returning();
  await tx.delete(sessions).where(eq(sessions.userId, person.userId));
  await tx.insert(auditLog).values({
    actor: "system",
    action: by === "replay_defense" ? "passport.codeReplay" : "passport.logout",
    subjectType: "passport",
    subjectId: event!.id,
  });
  const targets = await tx.select().from(spokes);
  const jobs = [];
  for (const site of targets) {
    const skip = site.status !== "active" || site.id === originSpokeId;
    const [delivery] = await tx
      .insert(deliveries)
      .values({ logoutEventId: event!.id, spokeId: site.id, status: skip ? "skipped" : "pending" })
      .returning();
    if (!skip) jobs.push({ site, id: delivery!.id });
  }
  return { event: event!, jobs };
}
async function deliver({ event, jobs }: Awaited<ReturnType<typeof revoke>>) {
  const body = JSON.stringify({
    eventId: event.eventId,
    hubOrigin: localOrigin(),
    subject: event.subject,
    revocationEpoch: event.revocationEpoch,
  });
  await Promise.all(
    jobs.map(async ({ site, id }) => {
      let httpStatus: number | null = null;
      try {
        const time = Math.floor(Date.now() / 1000);
        const signature = signPassportWebhook(decryptSecret(site.signingCipher, site.clientId), time, body);
        httpStatus = (
          await send(site.backchannelLogoutUrl, body, {
            "X-Passport-Timestamp": String(time),
            "X-Passport-Signature": signature,
          })
        ).status;
      } catch {
        /* Never persist transport exceptions or authorization headers. */
      }
      const ok = httpStatus === 200;
      await db()
        .update(deliveries)
        .set({
          httpStatus,
          status: ok ? "delivered" : "failed",
          attempts: 1,
          deliveredAt: ok ? new Date() : null,
          lastError: ok ? null : "delivery_failed",
          updatedAt: new Date(),
        })
        .where(eq(deliveries.id, id));
    }),
  );
}
export const redemption = z.object({
  code: z.string().length(43),
  redirect_uri: z.string(),
  code_verifier: z.string(),
});
export async function exchange(s: Spoke, input: z.infer<typeof redemption>) {
  const result = await db().transaction(async (tx) => {
    // Serialize redemption against credential rotation and suspension.
    const [active] = await tx
      .select()
      .from(spokes)
      .where(and(eq(spokes.id, s.id), eq(spokes.status, "active"), eq(spokes.secretHash, s.secretHash)))
      .for("update");
    requireValid(active);
    const [row] = await tx
      .select()
      .from(codes)
      .where(and(eq(codes.codeHash, sha256(input.code)), eq(codes.spokeId, s.id)));
    requireValid(
      row &&
        row.redirectUri === input.redirect_uri &&
        verifyPkceVerifier(input.code_verifier, row.codeChallenge),
    );
    const [person] = await tx
      .select()
      .from(identities)
      .where(eq(identities.id, row.identityId))
      .for("update");
    requireValid(person);
    const [used] = await tx
      .update(codes)
      .set({ usedAt: new Date() })
      .where(and(eq(codes.id, row.id), isNull(codes.usedAt), gt(codes.expiresAt, new Date())))
      .returning();
    if (!used) {
      const [spent] = await tx.select().from(codes).where(eq(codes.id, row.id));
      requireValid(spent?.usedAt);
      return { replay: await revoke(tx, person.id, "replay_defense") };
    }
    const [account] = await tx
      .select({ email: users.email })
      .from(users)
      .innerJoin(sessions, eq(users.id, sessions.userId))
      .innerJoin(contacts, eq(contacts.userId, users.id))
      .where(
        and(
          eq(users.id, person.userId),
          eq(users.role, "customer"),
          eq(contacts.email, users.email),
          sql`${contacts.source} is distinct from 'privacy-erasure'`,
          eq(sessions.id, row.hubSessionId),
          gt(sessions.expiresAt, new Date()),
        ),
      );
    requireValid(
      account && !(await tx.select().from(roleGrants).where(eq(roleGrants.roleKey, "customer"))).length,
    );
    const data = {
      identityId: person.id,
      spokeId: s.id,
      hubSessionId: row.hubSessionId,
      lastExchangedAt: new Date(),
    };
    await tx
      .insert(grants)
      .values(data)
      .onConflictDoUpdate({ target: [grants.identityId, grants.spokeId], set: data });
    await tx.update(spokes).set({ lastUsedAt: new Date() }).where(eq(spokes.id, s.id));
    return {
      claims: {
        issuer: localOrigin(),
        subject: person.subject,
        email: account.email,
        emailVerified: true,
        nonce: row.nonce,
        epoch: person.revocationEpoch,
        hubSessionId: row.hubSessionId,
      },
    };
  });
  if (result.replay) {
    await deliver(result.replay);
    throw new Error("Replay");
  }
  return result.claims;
}
export const notice = z.object({
  eventId: z.string().uuid(),
  hubOrigin: z.string(),
  subject,
  revocationEpoch: z.number().int().positive(),
});
function lock(tx: Tx, key: string) {
  return tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key},0))`);
}
export async function receive(n: z.infer<typeof notice>) {
  return db().transaction(async (tx) => {
    await lock(tx, n.hubOrigin + n.subject);
    const [fresh] = await tx.insert(inbound).values(n).onConflictDoNothing().returning();
    if (!fresh) return 0;
    await tx
      .update(links)
      .set({ minValidEpoch: sql`greatest(${links.minValidEpoch},${n.revocationEpoch})` })
      .where(and(eq(links.hubOrigin, n.hubOrigin), eq(links.subject, n.subject)));
    const ids = tx
      .select({ id: local.sessionId })
      .from(local)
      .where(
        and(
          eq(local.hubOrigin, n.hubOrigin),
          eq(local.subject, n.subject),
          lt(local.epoch, n.revocationEpoch),
        ),
      );
    return (await tx.delete(sessions).where(inArray(sessions.id, ids)).returning({ id: sessions.id })).length;
  });
}
export async function provision(c: Config, value: unknown, nonce: string) {
  const p = claims.parse(value);
  requireValid(p.issuer === c.hubUrl && p.nonce === nonce);
  const email = p.email.toLowerCase();
  return db().transaction(async (tx) => {
    await lock(tx, c.hubUrl + p.subject);
    const [revoked] = await tx
      .select()
      .from(inbound)
      .where(
        and(
          eq(inbound.hubOrigin, c.hubUrl),
          eq(inbound.subject, p.subject),
          gt(inbound.revocationEpoch, p.epoch),
        ),
      )
      .limit(1);
    requireValid(!revoked);
    const [old] = await tx
      .select()
      .from(links)
      .where(and(eq(links.hubOrigin, c.hubUrl), eq(links.subject, p.subject)));
    requireValid(!old || old.minValidEpoch <= p.epoch);
    await tx.insert(users).values({ email, role: "customer" }).onConflictDoNothing();
    const [user] = await tx.select().from(users).where(eq(users.email, email)).for("update");
    requireValid(user?.role === "customer" && (!old || old.userId === user.id));
    requireValid(!(await tx.select().from(roleGrants).where(eq(roleGrants.roleKey, user.role))).length);
    await tx
      .insert(contacts)
      .values({ email, userId: user.id, name: email.split("@")[0]!, source: "passport" })
      .onConflictDoNothing();
    const [contact] = await tx.select().from(contacts).where(eq(contacts.email, email)).for("update");
    requireValid(
      contact && contact.source !== "privacy-erasure" && (!contact.userId || contact.userId === user.id),
    );
    if (!contact.userId)
      await tx.update(contacts).set({ userId: user.id }).where(eq(contacts.id, contact.id));
    const sync = { minValidEpoch: p.epoch, lastSyncedAt: new Date(), updatedAt: new Date() };
    await tx
      .insert(links)
      .values({ hubOrigin: c.hubUrl, subject: p.subject, userId: user.id, ...sync })
      .onConflictDoUpdate({ target: [links.hubOrigin, links.subject], set: sync });
    const session = await createSession(tx, user.id);
    await tx.insert(local).values({
      sessionId: session.sessionId,
      hubOrigin: c.hubUrl,
      subject: p.subject,
      epoch: p.epoch,
      hubSessionId: p.hubSessionId,
    });
    return session;
  });
}
export async function remoteLogout(s: Spoke, data: unknown) {
  const input = z.object({ subject, hubSessionId: z.string().uuid() }).parse(data);
  const result = await db().transaction(async (tx) => {
    const [person] = await tx
      .select({ id: identities.id })
      .from(identities)
      .innerJoin(grants, eq(grants.identityId, identities.id))
      .innerJoin(sessions, eq(sessions.userId, identities.userId))
      .where(
        and(
          eq(identities.subject, input.subject),
          eq(grants.spokeId, s.id),
          eq(sessions.id, input.hubSessionId),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .for("update", { of: identities });
    requireValid(person);
    return revoke(tx, person.id, "spoke", s.id);
  });
  await deliver(result);
  return { ok: true, revocationEpoch: result.event.revocationEpoch };
}
export async function planLogout(token: string, c: Config) {
  if (!token || c.mode === "off") return;
  const [session] = await db()
    .select({ id: sessions.id, userId: sessions.userId })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(users.role, "customer"),
        gt(sessions.expiresAt, new Date()),
        eq(sessions.tokenHash, hashSessionToken(token)),
      ),
    );
  if (!session) return;
  if (c.mode === "hub") {
    const [person] = await db().select().from(identities).where(eq(identities.userId, session.userId));
    if (person) return async () => deliver(await db().transaction((tx) => revoke(tx, person.id, "hub")));
  } else {
    const [link] = await db().select().from(local).where(eq(local.sessionId, session.id));
    if (link && link.hubOrigin === c.hubUrl)
      return async () => {
        const result = await hub(c, "logout", { subject: link.subject, hubSessionId: link.hubSessionId });
        await receive(
          notice.parse({
            ...z.object({ revocationEpoch: z.number().int() }).parse(result),
            subject: link.subject,
            hubOrigin: c.hubUrl,
            eventId: randomUUID(),
          }),
        );
      };
  }
}
export function logoutUrl(c: Config) {
  const time = Math.floor(Date.now() / 1000);
  const target = localOrigin() + "/portal/login";
  const params = new URLSearchParams({
    client_id: c.clientId,
    post_logout_redirect_uri: target,
    time: String(time),
    signature: signPassportWebhook(c.secret, time, "logout:" + target),
  });
  return c.hubUrl + "/api/passport/logout?" + params.toString();
}
export { passportConfig };

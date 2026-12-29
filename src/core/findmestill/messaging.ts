// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Phase 1 FindMeStill private desk messaging (`fms-delivery-v0.1` + `findmestill-desk-device-v0.1`):
// signed HTTPS store-and-forward mailboxes with pairwise random queues, fixed-bucket padded
// OpenMLS ciphertext envelopes, single-authority commit epoch CAS, and honest delivery ACKs.
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { env } from "@/core/env";
import { sendMail } from "@/core/mail/service";
import { defineService, hasModuleAccess, ServiceError, type ServiceContext } from "@/core/service";
import "@/modules/members/e2ee/server-init";
import { readKeyPackage } from "@/modules/members/e2ee/wire";
import {
  decodeBase64Url,
  encodeBase64Url,
  randomOpaqueToken,
  sha256Hex,
  unpadEnvelopePayload,
  verifyDeskDeviceAuthorization,
} from "./desk-authority";
import { findMeStillContactId, inspectFindMeStillPin } from "./discovery";
import {
  findMeStillDeskDevices,
  findMeStillDeskGrants,
  findMeStillDeskKeyPackages,
  findMeStillDesks,
  findMeStillGuestThreads,
  findMeStillMailboxEnvelopes,
} from "./schema";

const DEFAULT_RETENTION_DAYS = 30;
const DEFAULT_ACK_GRACE_HOURS = 72;
const MAX_KEY_PACKAGES_PER_REGISTER = 32;
const MAX_PADDED_B64URL_LEN = 90_000; // 65536 bytes base64url is 87382 chars

const base64urlCompact = z.string().min(1).max(MAX_PADDED_B64URL_LEN).regex(/^[A-Za-z0-9_-]+$/);
const capabilityToken = z.string().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/);
const clientMessageIdSchema = z.string().min(8).max(128).regex(/^[A-Za-z0-9._:-]+$/);
const rawEd25519KeyB64Url = z.string().length(43).regex(/^[A-Za-z0-9_-]{43}$/);
const envelopeKindSchema = z.enum(["welcome", "commit", "application", "ack"]);
const threadStatusSchema = z.enum(["open", "blocked", "closed"]);
const frankTagSchema = z.string().min(16).max(128).regex(/^[A-Za-z0-9+/=_-]+$/).nullable().optional();

const currentUnixSeconds = () => Math.floor(Date.now() / 1_000);

function assertValidPaddedEnvelope(encoded: string): void {
  try {
    const bytes = decodeBase64Url(encoded, MAX_PADDED_B64URL_LEN);
    unpadEnvelopePayload(bytes);
  } catch {
    throw new ServiceError("validation", "Envelope payload must use canonical fixed-bucket padding.");
  }
}

function signedInUser(ctx: ServiceContext): string {
  if (ctx.actor.kind !== "user") {
    throw new ServiceError("permission", "Sign in as a person to manage private desk messages.");
  }
  return ctx.actor.userId;
}

export async function requireActiveDeskGrant(ctx: ServiceContext, identity: string) {
  const userId = signedInUser(ctx);
  const [desk] = await ctx.tx
    .select({
      identity: findMeStillDesks.identity,
      compactJws: findMeStillDesks.compactJws,
      publishedDocument: findMeStillDesks.publishedDocument,
    })
    .from(findMeStillDesks)
    .innerJoin(findMeStillDeskGrants, eq(findMeStillDesks.identity, findMeStillDeskGrants.identity))
    .where(and(
      eq(findMeStillDesks.identity, identity),
      eq(findMeStillDeskGrants.userId, userId),
      or(isNull(findMeStillDeskGrants.expiresAt), gt(findMeStillDeskGrants.expiresAt, sql`now()`)),
    ));
  if (!desk) {
    throw new ServiceError("permission", "You do not have an active desk grant for this FindMeStill identity.");
  }
  return { userId, desk };
}

export async function resolveThreadAccess(
  ctx: ServiceContext,
  input: { threadId?: string; capability?: string; mode: "write" | "read" },
) {
  if (input.capability) {
    const capHash = await sha256Hex(input.capability);
    const column = input.mode === "write"
      ? findMeStillGuestThreads.guestWriteCapHash
      : findMeStillGuestThreads.guestReadCapHash;
    const [thread] = await ctx.tx
      .select()
      .from(findMeStillGuestThreads)
      .where(eq(column, capHash));
    if (!thread) {
      throw new ServiceError("permission", "That private conversation capability is not valid.");
    }
    if (input.threadId && thread.id !== input.threadId) {
      throw new ServiceError("permission", "That private conversation capability does not match this thread.");
    }
    return { role: "guest" as const, thread, userId: null };
  }

  if (!input.threadId) {
    throw new ServiceError("validation", "Specify either a guest capability header or a threadId.");
  }
  const [thread] = await ctx.tx
    .select()
    .from(findMeStillGuestThreads)
    .where(eq(findMeStillGuestThreads.id, input.threadId));
  if (!thread) {
    throw new ServiceError("not_found", "That private conversation is not available.");
  }
  const { userId } = await requireActiveDeskGrant(ctx, thread.identity);
  return { role: "staff" as const, thread, userId };
}

/**
 * Register a staff member's OpenMLS messaging device for a FindMeStill desk.
 * Requires a valid `findmestill-desk-device-v0.1` compact JWS signed by the desk's
 * `fms1-` root key and checks every submitted KeyPackage with OpenMLS WASM.
 */
export const registerFindMeStillDeskDevice = defineService({
  name: "findMeStill.registerDeskDevice",
  summary: "Register a root-authorized staff MLS device and KeyPackages for a FindMeStill desk.",
  kind: "mutation",
  permission: "authenticated",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["identity", "deviceId", "label"],
  input: z.object({
    identity: findMeStillContactId,
    deviceId: z.uuid(),
    label: z.string().trim().min(1).max(80),
    signatureKey: rawEd25519KeyB64Url,
    authorizationJws: z.string().min(32).max(2048),
    keyPackages: z.array(z.object({
      id: z.uuid(),
      keyPackage: z.string().min(32).max(16_384),
    }).strict()).min(1).max(MAX_KEY_PACKAGES_PER_REGISTER),
    lastResort: z.object({
      id: z.uuid(),
      keyPackage: z.string().min(32).max(16_384),
    }).strict(),
  }).strict(),
  output: z.object({
    deviceId: z.uuid(),
    identity: findMeStillContactId,
    userId: z.uuid(),
    expiresAt: z.iso.datetime(),
    keyPackagesStored: z.int().positive(),
  }),
  handler: async (input, ctx) => {
    const { userId, desk } = await requireActiveDeskGrant(ctx, input.identity);
    const now = currentUnixSeconds();

    // Ensure the desk's pinned card itself is intact before authorizing devices under it.
    inspectFindMeStillPin(desk.compactJws, input.identity, now);

    let verified;
    try {
      verified = await verifyDeskDeviceAuthorization(input.authorizationJws, input.identity, now, {
        requiredScope: "desk.message",
      });
    } catch {
      throw new ServiceError("validation", "Desk device authorization signature could not be verified.");
    }

    if (
      verified.deviceId !== input.deviceId
      || verified.memberId !== userId
      || verified.devicePublicKey !== input.signatureKey
    ) {
      throw new ServiceError("validation", "Desk device authorization does not match this device or staff member.");
    }

    const allPackages = [
      ...input.keyPackages.map((kp) => ({ ...kp, lastResort: false })),
      { ...input.lastResort, lastResort: true },
    ];
    const seenIds = new Set<string>();
    for (const kp of allPackages) {
      if (seenIds.has(kp.id)) {
        throw new ServiceError("validation", "Duplicate KeyPackage ID submitted.");
      }
      seenIds.add(kp.id);
      const parsed = await readKeyPackage(kp.keyPackage);
      if (
        !parsed
        || parsed.identity?.userId !== userId
        || parsed.identity?.deviceId !== input.deviceId
        || encodeBase64Url(parsed.signatureKey) !== input.signatureKey
      ) {
        throw new ServiceError("validation", "Submitted OpenMLS KeyPackage does not match this authorized desk device.");
      }
    }

    const expiresAt = new Date(verified.expiresAt * 1_000);
    await ctx.tx
      .insert(findMeStillDeskDevices)
      .values({
        id: input.deviceId,
        identity: input.identity,
        userId,
        label: input.label,
        signatureKey: input.signatureKey,
        authorizationJws: input.authorizationJws,
        expiresAt,
        revokedAt: null,
      })
      .onConflictDoUpdate({
        target: findMeStillDeskDevices.id,
        set: {
          label: input.label,
          signatureKey: input.signatureKey,
          authorizationJws: input.authorizationJws,
          expiresAt,
          revokedAt: null,
        },
        where: and(
          eq(findMeStillDeskDevices.identity, input.identity),
          eq(findMeStillDeskDevices.userId, userId),
        ),
      });

    await ctx.tx
      .insert(findMeStillDeskKeyPackages)
      .values(allPackages.map((kp) => ({
        id: kp.id,
        deviceId: input.deviceId,
        keyPackage: kp.keyPackage,
        lastResort: kp.lastResort,
      })))
      .onConflictDoNothing();

    ctx.setSubject("findmestill_desk_device", input.deviceId);
    return {
      deviceId: input.deviceId,
      identity: input.identity,
      userId,
      expiresAt: expiresAt.toISOString(),
      keyPackagesStored: allPackages.length,
    };
  },
});

/** Revoke a staff desk device and consume all remaining KeyPackages so no new thread adds it. */
export const revokeFindMeStillDeskDevice = defineService({
  name: "findMeStill.revokeDeskDevice",
  summary: "Revoke an authorized staff MLS device for a FindMeStill desk.",
  kind: "mutation",
  permission: "authenticated",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["identity", "deviceId"],
  input: z.object({
    identity: findMeStillContactId,
    deviceId: z.uuid(),
  }).strict(),
  output: z.object({ deviceId: z.uuid(), revoked: z.boolean() }),
  handler: async ({ identity, deviceId }, ctx) => {
    const userId = signedInUser(ctx);
    const [device] = await ctx.tx
      .select()
      .from(findMeStillDeskDevices)
      .where(and(eq(findMeStillDeskDevices.id, deviceId), eq(findMeStillDeskDevices.identity, identity)));
    if (!device) {
      throw new ServiceError("not_found", "That desk device is not available.");
    }
    const canManage = hasModuleAccess(ctx.actor, "findMeStill", "manage");
    if (!canManage && device.userId !== userId) {
      throw new ServiceError("permission", "You cannot revoke another staff member's desk device.");
    }
    const now = new Date();
    await ctx.tx
      .update(findMeStillDeskDevices)
      .set({ revokedAt: now })
      .where(eq(findMeStillDeskDevices.id, deviceId));
    await ctx.tx
      .update(findMeStillDeskKeyPackages)
      .set({ claimedAt: now })
      .where(and(eq(findMeStillDeskKeyPackages.deviceId, deviceId), isNull(findMeStillDeskKeyPackages.claimedAt)));
    ctx.setSubject("findmestill_desk_device", deviceId);
    return { deviceId, revoked: true };
  },
});

/**
 * Public guest discovery + MLS KeyPackage bundle for one published FindMeStill desk.
 * Claims one single-use KeyPackage (or falls back to last-resort) per active authorized desk device.
 */
export const claimFindMeStillDeskBundle = defineService({
  name: "findMeStill.claimDeskBundle",
  summary: "Fetch a published FindMeStill desk's signed discovery document and verified active desk device KeyPackages.",
  kind: "mutation",
  permission: "public",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["identity"],
  rateLimit: {
    limit: 60,
    windowSeconds: 60,
    message: "Too many private messaging bundle requests. Please wait a moment.",
    subject: (input, actor) => actor.request?.ip ?? input.identity,
  },
  input: z.object({ identity: findMeStillContactId }).strict(),
  output: z.object({
    identity: findMeStillContactId,
    discoveryDocument: z.string(),
    devices: z.array(z.object({
      deviceId: z.uuid(),
      userId: z.uuid(),
      label: z.string(),
      signatureKey: rawEd25519KeyB64Url,
      authorizationJws: z.string(),
      keyPackageId: z.uuid(),
      keyPackage: z.string(),
      lastResort: z.boolean(),
    })),
  }).nullable(),
  handler: async ({ identity }, ctx) => {
    const [desk] = await ctx.tx
      .select({ publishedDocument: findMeStillDesks.publishedDocument })
      .from(findMeStillDesks)
      .where(eq(findMeStillDesks.identity, identity));
    if (!desk?.publishedDocument) return null;

    const nowDate = new Date();
    const activeDevices = await ctx.tx
      .select({
        id: findMeStillDeskDevices.id,
        userId: findMeStillDeskDevices.userId,
        label: findMeStillDeskDevices.label,
        signatureKey: findMeStillDeskDevices.signatureKey,
        authorizationJws: findMeStillDeskDevices.authorizationJws,
      })
      .from(findMeStillDeskDevices)
      .innerJoin(
        findMeStillDeskGrants,
        and(
          eq(findMeStillDeskGrants.identity, findMeStillDeskDevices.identity),
          eq(findMeStillDeskGrants.userId, findMeStillDeskDevices.userId),
        ),
      )
      .where(and(
        eq(findMeStillDeskDevices.identity, identity),
        isNull(findMeStillDeskDevices.revokedAt),
        gt(findMeStillDeskDevices.expiresAt, nowDate),
        or(isNull(findMeStillDeskGrants.expiresAt), gt(findMeStillDeskGrants.expiresAt, nowDate)),
      ))
      .orderBy(asc(findMeStillDeskDevices.createdAt));

    const bundleDevices = [];
    for (const device of activeDevices) {
      // Claim one unconsumed single-use KeyPackage first; fall back to last-resort without consuming it.
      const [singleUse] = await ctx.tx
        .select()
        .from(findMeStillDeskKeyPackages)
        .where(and(
          eq(findMeStillDeskKeyPackages.deviceId, device.id),
          eq(findMeStillDeskKeyPackages.lastResort, false),
          isNull(findMeStillDeskKeyPackages.claimedAt),
        ))
        .orderBy(asc(findMeStillDeskKeyPackages.createdAt))
        .limit(1);

      if (singleUse) {
        await ctx.tx
          .update(findMeStillDeskKeyPackages)
          .set({ claimedAt: nowDate })
          .where(eq(findMeStillDeskKeyPackages.id, singleUse.id));
        bundleDevices.push({
          deviceId: device.id,
          userId: device.userId,
          label: device.label,
          signatureKey: device.signatureKey,
          authorizationJws: device.authorizationJws,
          keyPackageId: singleUse.id,
          keyPackage: singleUse.keyPackage,
          lastResort: false,
        });
        continue;
      }

      const [lastResort] = await ctx.tx
        .select()
        .from(findMeStillDeskKeyPackages)
        .where(and(
          eq(findMeStillDeskKeyPackages.deviceId, device.id),
          eq(findMeStillDeskKeyPackages.lastResort, true),
          isNull(findMeStillDeskKeyPackages.claimedAt),
        ))
        .orderBy(desc(findMeStillDeskKeyPackages.createdAt))
        .limit(1);

      if (lastResort) {
        bundleDevices.push({
          deviceId: device.id,
          userId: device.userId,
          label: device.label,
          signatureKey: device.signatureKey,
          authorizationJws: device.authorizationJws,
          keyPackageId: lastResort.id,
          keyPackage: lastResort.keyPackage,
          lastResort: true,
        });
      }
    }

    return {
      identity,
      discoveryDocument: desk.publishedDocument,
      devices: bundleDevices,
    };
  },
});

/**
 * Unauthenticated guest cold intake: opens an opaque pairwise queue thread with an
 * OpenMLS Welcome + initial padded application message. Zero account, email, or phone required.
 */
export const openFindMeStillGuestThread = defineService({
  name: "findMeStill.openGuestThread",
  summary: "Open a new end-to-end encrypted guest thread against a published FindMeStill desk.",
  kind: "mutation",
  permission: "public",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["identity"],
  rateLimit: {
    limit: 20,
    windowSeconds: 300,
    message: "Too many new private conversations started. Please wait a few minutes.",
    subject: (input, actor) => actor.request?.ip ?? input.identity,
  },
  input: z.object({
    identity: findMeStillContactId,
    threadId: z.uuid().optional(),
    welcomeClientMessageId: clientMessageIdSchema,
    welcomePaddedCiphertext: base64urlCompact,
    initialClientMessageId: clientMessageIdSchema,
    initialPaddedCiphertext: base64urlCompact,
    initialFrankTag: frankTagSchema,
    mlsEpoch: z.int().min(0).max(10_000).default(1),
    retentionDays: z.int().min(1).max(90).default(DEFAULT_RETENTION_DAYS),
  }).strict(),
  output: z.object({
    threadId: z.uuid(),
    deskQueueId: z.string(),
    guestQueueId: z.string(),
    guestWriteCapability: z.string(),
    guestReadCapability: z.string(),
    welcomeSeq: z.int().positive(),
    messageSeq: z.int().positive(),
    mlsEpoch: z.int().min(0),
    retentionDays: z.int().positive(),
    expiresAt: z.iso.datetime(),
    state: z.literal("sent"),
  }),
  handler: async (input, ctx) => {
    if (input.welcomeClientMessageId === input.initialClientMessageId) {
      throw new ServiceError("validation", "Welcome and initial message IDs must be distinct.");
    }
    assertValidPaddedEnvelope(input.welcomePaddedCiphertext);
    assertValidPaddedEnvelope(input.initialPaddedCiphertext);

    const [desk] = await ctx.tx
      .select({ publishedDocument: findMeStillDesks.publishedDocument })
      .from(findMeStillDesks)
      .where(eq(findMeStillDesks.identity, input.identity));
    if (!desk?.publishedDocument) {
      throw new ServiceError("not_found", "This private desk is not currently accepting new messages.");
    }

    const threadId = input.threadId ?? randomUUID();
    const deskQueueId = randomOpaqueToken();
    const guestQueueId = randomOpaqueToken();
    const guestWriteCapability = randomOpaqueToken();
    const guestReadCapability = randomOpaqueToken();
    const [guestWriteCapHash, guestReadCapHash] = await Promise.all([
      sha256Hex(guestWriteCapability),
      sha256Hex(guestReadCapability),
    ]);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + input.retentionDays * 86_400_000);

    await ctx.tx.insert(findMeStillGuestThreads).values({
      id: threadId,
      identity: input.identity,
      deskQueueId,
      guestQueueId,
      guestWriteCapHash,
      guestReadCapHash,
      mlsEpoch: input.mlsEpoch,
      status: "open",
      retentionDays: input.retentionDays,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.tx.insert(findMeStillMailboxEnvelopes).values([
      {
        id: randomUUID(),
        threadId,
        queueId: deskQueueId,
        seq: 1,
        clientMessageId: input.welcomeClientMessageId,
        mlsEpoch: input.mlsEpoch,
        kind: "welcome",
        paddedCiphertext: input.welcomePaddedCiphertext,
        frankTag: null,
        expiresAt,
        createdAt: now,
      },
      {
        id: randomUUID(),
        threadId,
        queueId: deskQueueId,
        seq: 2,
        clientMessageId: input.initialClientMessageId,
        mlsEpoch: input.mlsEpoch,
        kind: "application",
        paddedCiphertext: input.initialPaddedCiphertext,
        frankTag: input.initialFrankTag ?? null,
        expiresAt,
        createdAt: now,
      },
    ]);

    ctx.setSubject("findmestill_guest_thread", threadId);
    return {
      threadId,
      deskQueueId,
      guestQueueId,
      guestWriteCapability,
      guestReadCapability,
      welcomeSeq: 1,
      messageSeq: 2,
      mlsEpoch: input.mlsEpoch,
      retentionDays: input.retentionDays,
      expiresAt: expiresAt.toISOString(),
      state: "sent" as const,
    };
  },
});

/**
 * Submit a subsequent padded MLS envelope (application, commit with epoch CAS, or ack).
 * Enforces idempotent retries on `clientMessageId` and rejects conflicting reuses with 409.
 */
export const submitFindMeStillMailboxEnvelope = defineService({
  name: "findMeStill.submitMailboxEnvelope",
  summary: "Submit an idempotent padded ciphertext envelope to a FindMeStill private thread mailbox.",
  kind: "mutation",
  permission: "public",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["threadId", "kind"],
  input: z.object({
    threadId: z.uuid().optional(),
    capability: capabilityToken.optional(),
    clientMessageId: clientMessageIdSchema,
    kind: envelopeKindSchema,
    mlsEpoch: z.int().min(0).max(1_000_000),
    expectedEpoch: z.int().min(0).max(1_000_000).optional(),
    paddedCiphertext: base64urlCompact,
    frankTag: frankTagSchema,
  }).strict(),
  output: z.object({
    threadId: z.uuid(),
    queueId: z.string(),
    seq: z.int().positive(),
    mlsEpoch: z.int().min(0),
    expiresAt: z.iso.datetime(),
    state: z.enum(["sent", "delivered"]),
    deduplicated: z.boolean(),
  }),
  handler: async (input, ctx) => {
    assertValidPaddedEnvelope(input.paddedCiphertext);
    const access = await resolveThreadAccess(ctx, {
      threadId: input.threadId,
      capability: input.capability,
      mode: "write",
    });

    // Serialize sequence assignment, idempotency checks, and commit epoch CAS per thread.
    await ctx.tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`fms-thread:${access.thread.id}`}, 0))`);

    const [thread] = await ctx.tx
      .select()
      .from(findMeStillGuestThreads)
      .where(eq(findMeStillGuestThreads.id, access.thread.id));
    if (!thread) {
      throw new ServiceError("not_found", "That private conversation is not available.");
    }
    if (thread.status !== "open") {
      throw new ServiceError("permission", "This private conversation is no longer accepting messages.");
    }

    const queueId = access.role === "guest" ? thread.deskQueueId : thread.guestQueueId;

    // Check idempotency BEFORE mutating epoch or sequence.
    const [existing] = await ctx.tx
      .select()
      .from(findMeStillMailboxEnvelopes)
      .where(and(
        eq(findMeStillMailboxEnvelopes.threadId, thread.id),
        eq(findMeStillMailboxEnvelopes.queueId, queueId),
        eq(findMeStillMailboxEnvelopes.clientMessageId, input.clientMessageId),
      ));
    if (existing) {
      if (existing.kind !== input.kind || existing.paddedCiphertext !== input.paddedCiphertext) {
        throw new ServiceError("conflict", "A different message was already stored under this clientMessageId.");
      }
      return {
        threadId: thread.id,
        queueId,
        seq: existing.seq,
        mlsEpoch: existing.mlsEpoch,
        expiresAt: existing.expiresAt.toISOString(),
        state: existing.ackedAt ? ("delivered" as const) : ("sent" as const),
        deduplicated: true,
      };
    }

    const now = new Date();
    let storedEpoch = input.mlsEpoch;
    const staffReplied = access.role === "staff" && input.kind === "application";
    const deskRepliedAt = staffReplied ? (thread.deskRepliedAt ?? now) : thread.deskRepliedAt;

    if (input.kind === "commit") {
      if (input.expectedEpoch === undefined || input.expectedEpoch !== thread.mlsEpoch) {
        throw new ServiceError("conflict", "Stale MLS epoch for commit; synchronize before advancing the group.");
      }
      storedEpoch = thread.mlsEpoch + 1;
      await ctx.tx
        .update(findMeStillGuestThreads)
        .set({ mlsEpoch: storedEpoch, deskRepliedAt, updatedAt: now })
        .where(eq(findMeStillGuestThreads.id, thread.id));
    } else {
      await ctx.tx
        .update(findMeStillGuestThreads)
        .set({ deskRepliedAt, updatedAt: now })
        .where(eq(findMeStillGuestThreads.id, thread.id));
    }

    const [maxRow] = await ctx.tx
      .select({ maxSeq: sql<number>`coalesce(max(${findMeStillMailboxEnvelopes.seq}), 0)` })
      .from(findMeStillMailboxEnvelopes)
      .where(eq(findMeStillMailboxEnvelopes.threadId, thread.id));
    const nextSeq = Number(maxRow?.maxSeq ?? 0) + 1;
    const expiresAt = new Date(now.getTime() + thread.retentionDays * 86_400_000);

    await ctx.tx.insert(findMeStillMailboxEnvelopes).values({
      id: randomUUID(),
      threadId: thread.id,
      queueId,
      seq: nextSeq,
      clientMessageId: input.clientMessageId,
      mlsEpoch: storedEpoch,
      kind: input.kind,
      paddedCiphertext: input.paddedCiphertext,
      frankTag: input.frankTag ?? null,
      expiresAt,
      createdAt: now,
    });

    // Opt-in content-free email nudge for guests when staff replies (never includes message body).
    if (staffReplied && thread.nudgeEnabled && thread.nudgeEmail) {
      const replyUrl = new URL(`/message/${thread.identity}`, env().APP_URL).href;
      await ctx.tx
        .transaction(async (subTx) => {
          await sendMail(
            subTx,
            {
              to: thread.nudgeEmail!,
              subject: "New private reply waiting",
              text: [
                "You have a new private reply waiting on your device.",
                "",
                "Open your private conversation link to decrypt and read it locally:",
                replyUrl,
                "",
                "No message content is included in this email. You can turn off reply alerts anytime inside the conversation.",
              ].join("\n"),
            },
            {
              purpose: "transactional",
              requestedBy: "findmestill-nudge",
              idempotencyKey: `fms-nudge:${thread.id}:${nextSeq}`,
              transactionalReason: "requested_reply",
            },
          );
        })
        .catch(() => undefined);
    }

    ctx.setSubject("findmestill_guest_thread", thread.id);
    return {
      threadId: thread.id,
      queueId,
      seq: nextSeq,
      mlsEpoch: storedEpoch,
      expiresAt: expiresAt.toISOString(),
      state: "sent" as const,
      deduplicated: false,
    };
  },
});

/** Poll pending ciphertext envelopes after sequence cursor `after` for a guest or staff caller. */
export const pollFindMeStillMailbox = defineService({
  name: "findMeStill.pollMailbox",
  summary: "Fetch pending padded ciphertext envelopes for a FindMeStill private thread.",
  kind: "query",
  permission: "public",
  external: false,
  agentCallable: false,
  input: z.object({
    threadId: z.uuid().optional(),
    capability: capabilityToken.optional(),
    after: z.int().min(0).default(0),
    limit: z.int().min(1).max(100).default(50),
  }).strict(),
  output: z.object({
    threadId: z.uuid(),
    identity: findMeStillContactId,
    mlsEpoch: z.int().min(0),
    status: threadStatusSchema,
    retentionDays: z.int().positive(),
    envelopes: z.array(z.object({
      seq: z.int().positive(),
      queueId: z.string(),
      kind: envelopeKindSchema,
      mlsEpoch: z.int().min(0),
      paddedCiphertext: z.string(),
      frankTag: z.string().nullable(),
      ackedAt: z.iso.datetime().nullable(),
      expiresAt: z.iso.datetime(),
      createdAt: z.iso.datetime(),
    })),
  }),
  handler: async (input, ctx) => {
    const access = await resolveThreadAccess(ctx, {
      threadId: input.threadId,
      capability: input.capability,
      mode: "read",
    });
    const { thread } = access;
    if (access.role === "guest" && thread.status === "blocked") {
      throw new ServiceError("permission", "This private conversation is no longer accessible.");
    }

    const queueFilter = access.role === "guest"
      ? or(
          eq(findMeStillMailboxEnvelopes.queueId, thread.guestQueueId),
          eq(findMeStillMailboxEnvelopes.kind, "commit"),
        )
      : or(
          eq(findMeStillMailboxEnvelopes.queueId, thread.deskQueueId),
          eq(findMeStillMailboxEnvelopes.kind, "commit"),
          eq(findMeStillMailboxEnvelopes.queueId, thread.guestQueueId),
        );

    const rows = await ctx.tx
      .select()
      .from(findMeStillMailboxEnvelopes)
      .where(and(
        eq(findMeStillMailboxEnvelopes.threadId, thread.id),
        gt(findMeStillMailboxEnvelopes.seq, input.after),
        queueFilter,
      ))
      .orderBy(asc(findMeStillMailboxEnvelopes.seq))
      .limit(input.limit);

    return {
      threadId: thread.id,
      identity: thread.identity,
      mlsEpoch: thread.mlsEpoch,
      status: thread.status as "open" | "blocked" | "closed",
      retentionDays: thread.retentionDays,
      envelopes: rows.map((row) => ({
        seq: row.seq,
        queueId: row.queueId,
        kind: row.kind as "welcome" | "commit" | "application" | "ack",
        mlsEpoch: row.mlsEpoch,
        paddedCiphertext: row.paddedCiphertext,
        frankTag: row.frankTag,
        ackedAt: row.ackedAt ? row.ackedAt.toISOString() : null,
        expiresAt: row.expiresAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
      })),
    };
  },
});

/** Acknowledge local decryption & persistence of envelopes (transitions sender receipt `sent -> delivered`). */
export const ackFindMeStillMailboxEnvelopes = defineService({
  name: "findMeStill.ackMailboxEnvelopes",
  summary: "Acknowledge durable recipient decryption of FindMeStill mailbox envelopes.",
  kind: "mutation",
  permission: "public",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["threadId"],
  input: z.object({
    threadId: z.uuid().optional(),
    capability: capabilityToken.optional(),
    seqs: z.array(z.int().positive()).min(1).max(100),
  }).strict(),
  output: z.object({
    threadId: z.uuid(),
    ackedCount: z.int().min(0),
    ackedAt: z.iso.datetime(),
  }),
  handler: async (input, ctx) => {
    const access = await resolveThreadAccess(ctx, {
      threadId: input.threadId,
      capability: input.capability,
      mode: "read",
    });
    const { thread } = access;
    if (access.role === "guest" && thread.status === "blocked") {
      throw new ServiceError("permission", "This private conversation is no longer accessible.");
    }
    const targetQueue = access.role === "guest" ? thread.guestQueueId : thread.deskQueueId;
    const now = new Date();
    const updated = await ctx.tx
      .update(findMeStillMailboxEnvelopes)
      .set({ ackedAt: now })
      .where(and(
        eq(findMeStillMailboxEnvelopes.threadId, thread.id),
        eq(findMeStillMailboxEnvelopes.queueId, targetQueue),
        inArray(findMeStillMailboxEnvelopes.seq, input.seqs),
        isNull(findMeStillMailboxEnvelopes.ackedAt),
      ))
      .returning({ id: findMeStillMailboxEnvelopes.id });

    ctx.setSubject("findmestill_guest_thread", thread.id);
    return {
      threadId: thread.id,
      ackedCount: updated.length,
      ackedAt: now.toISOString(),
    };
  },
});

/** List opaque private guest threads for a granted FindMeStill desk (zero customer PII). */
export const listFindMeStillDeskThreads = defineService({
  name: "findMeStill.listDeskThreads",
  summary: "List opaque guest threads for an explicitly granted FindMeStill desk.",
  kind: "query",
  permission: "authenticated",
  external: false,
  agentCallable: false,
  input: z.object({
    identity: findMeStillContactId,
    limit: z.int().min(1).max(100).default(50),
  }).strict(),
  output: z.array(z.object({
    threadId: z.uuid(),
    deskQueueId: z.string(),
    guestQueueId: z.string(),
    mlsEpoch: z.int().min(0),
    status: threadStatusSchema,
    retentionDays: z.int().positive(),
    assignedUserId: z.uuid().nullable(),
    deskRepliedAt: z.iso.datetime().nullable(),
    nudgeEnabled: z.boolean(),
    lastSeq: z.int().min(0),
    unackedCount: z.int().min(0),
    updatedAt: z.iso.datetime(),
  })),
  handler: async ({ identity, limit }, ctx) => {
    await requireActiveDeskGrant(ctx, identity);
    const threads = await ctx.tx
      .select()
      .from(findMeStillGuestThreads)
      .where(eq(findMeStillGuestThreads.identity, identity))
      .orderBy(desc(findMeStillGuestThreads.updatedAt))
      .limit(limit);

    const results = [];
    for (const thread of threads) {
      const [stats] = await ctx.tx
        .select({
          lastSeq: sql<number>`coalesce(max(${findMeStillMailboxEnvelopes.seq}), 0)`,
          unackedCount: sql<number>`count(*) filter (where ${findMeStillMailboxEnvelopes.queueId} = ${thread.deskQueueId} and ${findMeStillMailboxEnvelopes.ackedAt} is null)`,
        })
        .from(findMeStillMailboxEnvelopes)
        .where(eq(findMeStillMailboxEnvelopes.threadId, thread.id));
      results.push({
        threadId: thread.id,
        deskQueueId: thread.deskQueueId,
        guestQueueId: thread.guestQueueId,
        mlsEpoch: thread.mlsEpoch,
        status: thread.status as "open" | "blocked" | "closed",
        retentionDays: thread.retentionDays,
        assignedUserId: thread.assignedUserId ?? null,
        deskRepliedAt: thread.deskRepliedAt ? thread.deskRepliedAt.toISOString() : null,
        nudgeEnabled: thread.nudgeEnabled,
        lastSeq: Number(stats?.lastSeq ?? 0),
        unackedCount: Number(stats?.unackedCount ?? 0),
        updatedAt: thread.updatedAt.toISOString(),
      });
    }
    return results;
  },
});

/** Update thread status (`open`, `blocked`, `closed`); blocking immediately cuts off guest capabilities. */
export const setFindMeStillGuestThreadStatus = defineService({
  name: "findMeStill.setGuestThreadStatus",
  summary: "Open, close, or block a FindMeStill private guest thread.",
  kind: "mutation",
  permission: "authenticated",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["threadId", "status"],
  input: z.object({
    threadId: z.uuid(),
    status: threadStatusSchema,
  }).strict(),
  output: z.object({ threadId: z.uuid(), status: threadStatusSchema }),
  handler: async ({ threadId, status }, ctx) => {
    const [thread] = await ctx.tx
      .select()
      .from(findMeStillGuestThreads)
      .where(eq(findMeStillGuestThreads.id, threadId));
    if (!thread) throw new ServiceError("not_found", "That private conversation is not available.");
    await requireActiveDeskGrant(ctx, thread.identity);
    await ctx.tx
      .update(findMeStillGuestThreads)
      .set({ status, updatedAt: new Date() })
      .where(eq(findMeStillGuestThreads.id, threadId));
    ctx.setSubject("findmestill_guest_thread", threadId);
    return { threadId, status };
  },
});

/** Delete expired or acked+grace-elapsed mailbox ciphertext envelopes per stated retention policy. */
export const purgeExpiredFindMeStillEnvelopes = defineService({
  name: "findMeStill.purgeExpiredEnvelopes",
  summary: "Purge expired or acknowledged FindMeStill mailbox envelopes past their retention window.",
  kind: "mutation",
  permission: "scoped",
  external: false,
  agentCallable: false,
  writeClass: "write",
  input: z.object({
    ackGraceHours: z.int().min(0).max(720).default(DEFAULT_ACK_GRACE_HOURS),
  }).strict(),
  output: z.object({ deleted: z.int().min(0) }),
  handler: async ({ ackGraceHours }, ctx) => {
    signedInUser(ctx);
    if (!hasModuleAccess(ctx.actor, "findMeStill", "manage")) {
      throw new ServiceError("permission", "Your role does not have permission to manage findMeStill.");
    }
    const now = new Date();
    const ackCutoff = new Date(now.getTime() - ackGraceHours * 3_600_000);
    const deleted = await ctx.tx
      .delete(findMeStillMailboxEnvelopes)
      .where(or(
        lte(findMeStillMailboxEnvelopes.expiresAt, now),
        and(isNotNull(findMeStillMailboxEnvelopes.ackedAt), lte(findMeStillMailboxEnvelopes.ackedAt, ackCutoff)),
      ))
      .returning({ id: findMeStillMailboxEnvelopes.id });
    return { deleted: deleted.length };
  },
});

export const findMeStillMessagingServices = [
  registerFindMeStillDeskDevice,
  revokeFindMeStillDeskDevice,
  claimFindMeStillDeskBundle,
  openFindMeStillGuestThread,
  submitFindMeStillMailboxEnvelope,
  pollFindMeStillMailbox,
  ackFindMeStillMailboxEnvelopes,
  listFindMeStillDeskThreads,
  setFindMeStillGuestThreadStatus,
  purgeExpiredFindMeStillEnvelopes,
];

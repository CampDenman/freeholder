// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { eq } from "drizzle-orm";
import { it, expect, describe, vi, afterAll, beforeAll } from "vitest";
import { OWNER, UNVERIFIED_OWNER, STAFF, hasDatabase, truncateSpine } from "../helpers/spine";
import * as database from "@/core/db";
import * as environment from "@/core/env";
import * as transport from "@/core/webhooks/transport";
import { validateSession, SESSION_COOKIE } from "@/core/auth/sessions";
import { POST as logoutApi } from "../../app/api/auth/logout/route";
import { hashCustomerMagicLinkToken } from "@/core/auth/two-factor-crypto";
import { consumeCustomerMagicLink } from "@/core/auth/magic-links/service";
import { contacts, customerMagicLinks } from "@/core/contacts/schema";
import { sessions, users } from "@/core/auth/schema";
import { auditLog } from "@/core/events/schema";
import { passportIdentities, passportSpokes, passportInboundLogoutEvents } from "@/core/passport/schema";
import * as api from "@/core/passport/service";
import { passportConfig } from "@/core/passport/config";
import { insideServiceTransaction } from "@/core/plugins/context";
import { passportSpokeLinks, passportLogoutDeliveries } from "@/core/passport/schema";
import { loginSecurityEvents } from "@/core/auth/schema";
import { safePassportConfig } from "@/core/passport/config";
import { provision, receive, maintainPassport } from "@/core/passport/protocol";
import { route } from "@/core/passport/routes";
import { moduleSettings } from "@/core/settings/schema";

const H = "https://hub.example",
  A = "https://site-a.example",
  B = "https://site-b.example";
const context = new AsyncLocalStorage<string>();
const here = () => context.getStore() ?? H;
const networkName = "Test network";
const location = (r: Response) => r.headers.get("location")!;
const cookie = (r: Response, name: string) =>
  r.headers
    .getSetCookie()
    .find((c) => c.startsWith(name + "="))!
    .split(";")[0]!;
const connections: ReturnType<typeof postgres>[] = [];
const stores = new Map<string, database.Database>();
const requests: Request[] = [];
let offline: string | undefined;
function visit(req: Request) {
  const u = new URL(req.url);
  return context.run(u.origin, () => route(u.pathname.split("/").pop()!)(req));
}
function get(url: string, cookies = "") {
  return visit(new Request(url, { headers: { cookie: cookies } }));
}
const last = (name: string) => requests.findLast((r) => r.url.endsWith("/" + name))!.clone();
const validate = (site: string, c: string) =>
  stores.get(site)!.transaction((tx) => validateSession(tx, c.split("=")[1]!));

describe.runIf(hasDatabase)("Passport across independent customer stores", () => {
  beforeAll(async () => {
    await truncateSpine();
    const env = environment.env();
    stores.set(H, database.db());
    // Shadow each spoke's account and settings tables in a separate schema.
    // Exercise the actual migration, including session cascade constraints.
    for (const site of [A, B]) {
      const schema = "passport_" + randomUUID().replaceAll("-", "");
      const pg = postgres(env.DATABASE_URL!, { max: 1, onnotice: () => {} });
      connections.push(pg);
      await pg.unsafe("create schema " + schema);
      await pg.unsafe("set search_path to " + schema + ",public");
      for (const table of [
        "users",
        "contacts",
        "sessions",
        "module_settings",
        "timeline_events",
        "login_security_events",
      ])
        await pg.unsafe("create table " + table + " (like public." + table + " including all)");
      await pg.unsafe(readFileSync("db/migrations/0114_passport_sso.sql", "utf8"));
      stores.set(site, drizzle(pg));
    }
    vi.spyOn(database, "db").mockImplementation(() => stores.get(here())!);
    vi.spyOn(environment, "env").mockImplementation(() => ({
      ...env,
      APP_URL: here(),
      FREEHOLDER_PASSPORT_MODE: undefined,
    }));
    vi.spyOn(transport, "postWebhook").mockImplementation(async (url, body, headers) => {
      if (url.endsWith("/ping")) expect(insideServiceTransaction()).toBe(false);
      if (offline && url.startsWith(offline)) throw Error("Offline");
      const req = new Request(url, { method: "POST", body, headers });
      requests.push(req.clone());
      const res = await visit(req);
      return { status: res.status, body: await res.text() };
    });
  }, 30000);
  afterAll(async () => {
    vi.restoreAllMocks();
    for (const pg of connections) {
      const [schema] = await pg<{ name: string }[]>`select current_schema() as name`;
      if (/^passport_[0-9a-f]{32}$/.test(schema?.name ?? ""))
        await pg.unsafe("drop schema " + schema!.name + " cascade");
      await pg.end();
    }
    await database.closeDb();
  });

  it("connects, probes, signs out everywhere and contains a replay", async () => {
    expect((await get(H + "/api/passport/login")).status).toBe(404);
    await expect(api.configureHub.call({ networkName }, STAFF)).rejects.toThrow();
    await expect(api.configureHub.call({ networkName }, UNVERIFIED_OWNER)).rejects.toMatchObject({
      code: "step_up_required",
    });
    await api.configureHub.call({ networkName }, OWNER);
    const secrets = [];
    for (const origin of [A, B]) {
      const { clientId, clientSecret } = await api.registerSpoke.call({ origin, name: origin }, OWNER);
      secrets.push(clientSecret);
      await context.run(origin, async () => {
        await api.configureSpoke.call({ networkName, hubUrl: H, clientId, clientSecret, probe: true }, OWNER);
        expect(JSON.stringify(await database.db().select().from(moduleSettings))).not.toContain(clientSecret);
        await api.testConnection.call({}, OWNER);
      });
    }
    expect(secrets[0]).not.toBe(secrets[1]);
    expect(JSON.stringify(await database.db().select().from(passportSpokes))).not.toContain(secrets[0]);
    await context.run(B, async () => {
      const config = await passportConfig();
      const claims = {
        subject: "fhp_sub_" + randomUUID(),
        hubSessionId: randomUUID(),
        epoch: 1,
        email: "other@example.org",
        emailVerified: true,
        issuer: H,
        nonce: randomUUID(),
      };
      await expect(provision(config, claims, "wrong")).rejects.toThrow();
      await expect(provision(config, { ...claims, emailVerified: false }, claims.nonce)).rejects.toThrow();
      await receive({ eventId: randomUUID(), subject: claims.subject, hubOrigin: H, revocationEpoch: 2 });
      await expect(provision(config, claims, claims.nonce)).rejects.toThrow();
    });
    const start = await get(B + "/api/passport/probe?returnTo=/shop");
    expect(api.testConnection.def.orchestrated).toBe(true);
    expect(cookie(start, "fh_passport_probed")).toBe("fh_passport_probed=1");
    const tx = cookie(start, "fh_passport_tx");
    const authorize = location(start);
    for (const key of ["client_id", "redirect_uri"]) {
      const u = new URL(authorize);
      u.searchParams.set(key, "https://bad.example");
      expect((await get(u.href)).status).toBe(401);
    }
    await api.disable.call({}, OWNER);
    const disabled = new URL(location(await get(authorize)));
    expect(disabled.origin).toBe(B);
    expect(disabled.searchParams.get("mode")).toBe("probe");
    expect(disabled.searchParams.get("status")).toBe("error");
    expect(location(await get(disabled.href, tx))).toBe("/shop");
    await api.configureHub.call({ networkName }, OWNER);
    disabled.searchParams.set("state", "mismatch");
    disabled.searchParams.set("returnTo", "//evil.example");
    expect(location(await get(disabled.href, tx + "; fh_passport_probed=1"))).toBe("/");
    const deep = "/products/coastal-print?tab=sizes";
    const departure = await get(B + "/api/passport/probe?returnTo=" + encodeURIComponent(deep));
    const recovery = new URL(location(await get(location(departure))));
    const noCookie = await get(recovery.href);
    expect(location(noCookie)).toBe(deep + "&fh_passport_skip=1");
    expect(cookie(noCookie, "fh_passport_probed")).toBe("fh_passport_probed=1");
    // The other tab owns tx. Recover this tab without consuming the other cookie.
    const raced = await get(recovery.href, tx + "; fh_passport_probed=1");
    expect(location(raced)).toBe(deep);
    expect(raced.headers.get("set-cookie")).not.toContain("fh_passport_tx");
    const signed = recovery.searchParams.get("state")!;
    recovery.searchParams.set("returnTo", "/unsigned");
    for (const invalid of [signed.slice(0, -1) + (signed.endsWith("0") ? "1" : "0"), "unsigned"]) {
      recovery.searchParams.set("state", invalid);
      expect(location(await get(recovery.href))).toBe("/?fh_passport_skip=1");
    }
    const external = await get(B + "/api/passport/probe?returnTo=//evil.example");
    expect(location(await get(location(await get(location(external)))))).toBe("/?fh_passport_skip=1");
    const anonymous = await get(location(await get(authorize)), tx);
    expect(cookie(anonymous, "fh_passport_probed")).toBe("fh_passport_probed=1");
    expect(location(anonymous)).toBe("/shop");
    const email = "member@example.org";
    const [contact] = await database
      .db()
      .insert(contacts)
      .values({ email, name: "Member", source: "portal" })
      .returning();
    async function signIn() {
      const token = randomUUID();
      await database
        .db()
        .insert(customerMagicLinks)
        .values({
          contactId: contact!.id,
          email,
          tokenHash: hashCustomerMagicLinkToken(token),
          locale: "en",
          expiresAt: new Date(Date.now() + 60000),
        });
      const session = await consumeCustomerMagicLink.call({ token }, { kind: "anonymous" });
      return SESSION_COOKIE + "=" + session.token;
    }
    let hub = "";
    async function connect(site: string, mode: string) {
      const start = await get(site + "/api/passport/" + mode + "?returnTo=/shop");
      expect(start.status).toBe(303);
      let authorization = location(start);
      if (mode === "login") expect(location(await get(authorization))).toMatch(/^\/portal\/login\?returnTo=/);
      if (!hub) {
        const login = new URL(location(await get(authorization)), H);
        hub = await signIn();
        authorization = H + login.searchParams.get("returnTo")!;
      }
      const callback = location(await get(authorization, hub));
      const lost = await get(callback);
      expect(lost.status).toBe(303);
      if (mode === "probe") {
        expect(location(lost)).toBe("/shop?fh_passport_skip=1");
        expect(cookie(lost, "fh_passport_probed")).toBe("fh_passport_probed=1");
      } else expect(location(lost)).toBe("/portal/login?passport_error=expired");
      const transaction = cookie(start, "fh_passport_tx");
      const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 901000);
      try {
        const expired = await get(callback, transaction + "; fh_passport_probed=1");
        expect(expired.status).toBe(303);
        expect(location(expired)).toBe(mode === "probe" ? "/shop" : "/portal/login?passport_error=expired");
      } finally {
        clock.mockRestore();
      }
      const result = await get(callback, transaction);
      expect(result.status).toBe(303);
      expect(location(result)).toBe("/shop");
      expect(result.headers.get("referrer-policy")).toBe("no-referrer");
      const session = cookie(result, SESSION_COOKIE);
      expect(await validate(site, session)).toMatchObject({ role: "customer", grants: [] });
      return session;
    }
    const a = await connect(A, "login"),
      b = await connect(B, "probe");
    const localLogout = (site: string, cookie = "") =>
      visit(
        new Request(site + "/api/passport/logout", {
          headers: { cookie, "sec-fetch-site": "same-origin", "sec-fetch-mode": "navigate" },
        }),
      );
    expect(location(await localLogout(B))).toBe("/portal/login");
    expect((await get(B + "/api/passport/logout", b)).status).toBe(401);
    expect(await stores.get(B)!.select().from(loginSecurityEvents)).toHaveLength(1);
    for (const [mode, dest] of [
      ["no-cors", "image"],
      ["navigate", "iframe"],
    ] as const) {
      expect(
        (
          await visit(
            new Request(B + "/api/passport/logout", {
              headers: {
                cookie: b,
                "sec-fetch-site": "same-origin",
                "sec-fetch-mode": mode,
                "sec-fetch-dest": dest,
              },
            }),
          )
        ).status,
      ).toBe(401);
    }
    expect(await validate(B, b)).toBeDefined();
    const another = await connect(B, "probe");
    await database.db().delete(sessions);
    const logout = await localLogout(B, b);
    expect(await validate(B, another)).toBeUndefined();
    expect(await validate(A, a)).toBeUndefined();
    expect(location(await get(location(logout)))).toBe(B + "/portal/login");
    const otherHub = await signIn();
    expect((await get(location(logout), otherHub)).status).toBe(401);
    expect(await validate(H, otherHub)).toBeDefined();
    expect(await validate(H, hub)).toBeUndefined();
    expect((await get(H + "/api/passport/logout", hub)).status).toBe(401);
    expect((await get(location(logout) + "x", hub)).status).toBe(401);
    expect(location(await get(location(logout), hub))).toBe(B + "/portal/login");
    for (const [site, session] of [
      [H, hub],
      [A, a],
      [B, b],
    ] as const)
      expect(await validate(site, session)).toBeUndefined();
    expect((await database.db().select().from(passportIdentities))[0]?.revocationEpoch).toBe(2);
    expect(
      (await api.listLogoutEvents.call({}, OWNER)).some((e) => e.name === A && e.status === "delivered"),
    ).toBe(true);
    const notice = last("backchannel-logout");
    expect(await (await visit(notice.clone())).json()).toMatchObject({ revokedSessions: 0 });
    expect(await stores.get(A)!.select().from(passportInboundLogoutEvents)).toHaveLength(1);
    for (const header of ["X-Passport-Signature", "X-Passport-Timestamp"]) {
      const bad = notice.clone();
      bad.headers.set(header, "1");
      expect((await visit(bad)).status).toBe(401);
    }
    hub = await signIn();
    const fresh = await connect(A, "login");
    expect((await visit(last("exchange"))).status).toBe(401);
    expect(await validate(H, hub)).toBeUndefined();
    expect(await validate(A, fresh)).toBeUndefined();
    expect(
      await database.db().select().from(auditLog).where(eq(auditLog.action, "passport.codeReplay")),
    ).toHaveLength(1);
    hub = await signIn();
    const apiSession = await connect(A, "login");
    const sibling = await connect(B, "probe");
    const apiLogout = (csrf: string) =>
      context.run(A, () =>
        logoutApi(
          new Request(A + "/api/auth/logout", {
            method: "POST",
            headers: {
              cookie: apiSession + "; freeholder_csrf=test",
              "x-csrf-token": csrf,
              "content-type": "application/json",
            },
            body: "{}",
          }),
        ),
      );
    expect((await apiLogout("bad")).ok).toBe(false);
    expect(await validate(H, hub)).toBeDefined();
    expect((await apiLogout("test")).ok).toBe(true);
    expect(await validate(H, hub)).toBeUndefined();
    expect(await validate(B, sibling)).toBeUndefined();

    hub = await signIn();
    const clientId = new URL(authorize).searchParams.get("client_id")!;
    const connected = await connect(A, "probe");
    const initiating = await connect(B, "probe");
    await api.setSpokeStatus.call({ clientId, status: "paused" }, OWNER);
    const signedLogout = location(await localLogout(B, initiating));
    expect(new URL(signedLogout).origin).toBe(H);
    expect(await validate(H, hub)).toBeUndefined();
    expect(await validate(A, connected)).toBeUndefined();
    expect(await validate(B, initiating)).toBeUndefined();
    const returned = await get(signedLogout, hub);
    expect(returned.status).toBe(303);
    expect(location(returned)).toBe(B + "/portal/login");
    expect((await get(signedLogout + "x")).status).toBe(401);
    await api.setSpokeStatus.call({ clientId, status: "active" }, OWNER);

    hub = await signIn();
    const promoted = await connect(A, "probe");
    await stores.get(A)!.update(users).set({ role: "owner" }).where(eq(users.email, email));
    expect(await validate(A, promoted)).toBeUndefined();
    const startAgain = await get(A + "/api/passport/login");
    const refused = await get(
      location(await get(location(startAgain), hub)),
      cookie(startAgain, "fh_passport_tx"),
    );
    expect(location(refused)).toBe("/portal/login?passportError=1");
    const conflict = await get(A + "/api/passport/probe?returnTo=/book");
    const fallback = await get(
      location(await get(location(conflict), hub)),
      cookie(conflict, "fh_passport_tx"),
    );
    expect(location(fallback)).toBe("/book");
    expect(cookie(fallback, "fh_passport_probed")).toBe("fh_passport_probed=1");
    expect(fallback.headers.get("set-cookie")).not.toContain("freeholder_session=");
    const other = await connect(B, "probe");
    offline = A;
    expect((await localLogout(H, hub)).status).toBe(303);
    const failed = (await api.listLogoutEvents.call({}, OWNER)).find((e) => e.status === "failed")!;
    for (let attempt = 1; attempt <= 4; attempt++) {
      await database
        .db()
        .update(passportLogoutDeliveries)
        .set({ updatedAt: new Date(0) })
        .where(eq(passportLogoutDeliveries.id, failed.deliveryId!));
      expect((await maintainPassport()).retried).toBe(attempt === 4 ? 0 : 1);
    }
    offline = undefined;
    await api.retryLogoutDelivery.call({ deliveryId: failed.deliveryId }, OWNER);
    expect(
      await database.db().select().from(auditLog).where(eq(auditLog.action, "passport.retryLogoutDelivery")),
    ).toMatchObject([{ subjectId: failed.deliveryId }]);
    expect(
      (await api.listLogoutEvents.call({}, OWNER)).find((e) => e.deliveryId === failed.deliveryId),
    ).toMatchObject({ attempts: 5, status: "delivered" });
    expect(await validate(B, other)).toBeUndefined();

    hub = await signIn();
    const immediate = await connect(B, "probe");
    await api.setSpokeStatus.call({ clientId, status: "paused" }, OWNER);
    await localLogout(H, hub);
    expect(await validate(B, immediate)).toBeUndefined();
    expect((await maintainPassport()).retried).toBe(0);

    await api.setSpokeStatus.call({ clientId, status: "active" }, OWNER);
    hub = await signIn();
    const deferred = await connect(B, "probe");
    offline = B;
    await api.setSpokeStatus.call({ clientId, status: "paused" }, OWNER);
    await localLogout(H, hub);
    expect(await validate(B, deferred)).toBeDefined();
    expect((await maintainPassport()).retried).toBe(0);
    const [link] = await stores
      .get(B)!
      .select()
      .from(passportSpokeLinks)
      .where(eq(passportSpokeLinks.hubOrigin, H));
    await stores.get(B)!.update(passportSpokeLinks).set({ minValidEpoch: 100 });
    expect(await validate(B, deferred)).toBeUndefined();
    await stores.get(B)!.update(passportSpokeLinks).set({ minValidEpoch: link!.minValidEpoch });
    expect(await validate(B, deferred)).toBeDefined();
    const paused = await get(location(await get(authorize)), tx);
    expect(paused.status).toBe(303);
    expect(location(paused)).toBe("/shop");
    expect(cookie(paused, "fh_passport_probed")).toBe("fh_passport_probed=1");
    expect(cookie(paused, "fh_passport_tx")).toBe("fh_passport_tx=");
    await context.run(A, async () => {
      const [saved] = await database
        .db()
        .select()
        .from(moduleSettings)
        .where(eq(moduleSettings.module, "passport"));
      await database
        .db()
        .update(moduleSettings)
        .set({ config: { ...(saved!.config as object), cipher: "invalid" } })
        .where(eq(moduleSettings.module, "passport"));
      expect((await safePassportConfig()).mode).toBe("off");
    });
    offline = undefined;
    const pending = (await api.listLogoutEvents.call({}, OWNER)).find(
      (e) => e.name === B && e.status === "failed",
    )!;
    await database
      .db()
      .update(passportLogoutDeliveries)
      .set({ updatedAt: new Date(0) })
      .where(eq(passportLogoutDeliveries.id, pending.deliveryId!));
    await api.setSpokeStatus.call({ clientId, status: "active" }, OWNER);
    expect((await maintainPassport()).retried).toBe(1);
    expect(await validate(B, deferred)).toBeUndefined();
    await api.rotateSpokeSecret.call({ clientId }, OWNER);
    expect((await visit(last("ping"))).status).toBe(401);
    await api.setSpokeStatus.call({ clientId, status: "revoked" }, OWNER);
    await expect(api.setSpokeStatus.call({ clientId, status: "active" }, OWNER)).rejects.toThrow();
    await api.removeSpoke.call({ clientId }, OWNER);
    await api.disable.call({}, OWNER);
    expect((await api.getStatus.call({}, OWNER)).mode).toBe("off");
  }, 30000);
});

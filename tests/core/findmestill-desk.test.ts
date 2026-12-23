// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { users } from "@/core/auth/schema";
import { createSession } from "@/core/auth/sessions";
import { createContact, mergeContacts, undoContactMerge } from "@/core/contacts/service";
import { closeDb, db } from "@/core/db";
import { resetEnvForTests } from "@/core/env";
import { auditLog } from "@/core/events/schema";
import {
  checkFindMeStillBookingLink, getFindMeStillDesk, linkFindMeStillCustomer, listFindMeStillDeskGrants,
  listFindMeStillDesks, pinFindMeStillDesk, publishFindMeStillDesk, readFindMeStillCustomerLink,
  setFindMeStillDeskGrant, unpublishFindMeStillDesk,
} from "@/core/findmestill/service";
import { findMeStillDesks, findMeStillDeskGrants } from "@/core/findmestill/schema";
import { actorFromRequest } from "@/core/http/actor";
import { contactPrivacySources } from "@/core/privacy/service";
import { ready } from "@/core/runtime";
import { createBooking } from "@/core/scheduling/bookings";
import { createCalendar } from "@/core/scheduling/service";
import { getService, listExternalServices } from "@/core/service";
import { DeskPublication } from "../../app/(admin)/admin/findmestill/DeskPublication";
import { GET as getPublicCard, HEAD as headPublicCard } from "../../app/api/findmestill/discovery/[identity]/route";
import predecessorFixture from "../fixtures/findmestill-discovery-predecessor-v0.1.json";
import fixture from "../fixtures/findmestill-discovery-v0.1.json";
import { bookingTime } from "../helpers/booking-time";
import { ANONYMOUS, CUSTOMER, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";

const identity = fixture.contactId;
const primary = { identity };
const openGrant = { identity, userId: CUSTOMER.userId, grant: { expiresAt: null } };
const pin = (cards: string[]) => pinFindMeStillDesk.call({ identity, documents: [JSON.stringify(cards)] }, OWNER);
const actorWithBusinessAccess = {
  ...CUSTOMER,
  grants: [{ module: "contacts", access: "view" }, { module: "bookings", access: "view" }, { module: "findMeStill", access: "view" }],
} as const;

function deskDocument(origin: string, nextUrl?: string) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const root = publicKey.export({ format: "jwk" }).x!;
  const stableId = `fms1-${createHash("sha256").update(JSON.stringify({ crv: "Ed25519", kty: "OKP", x: root })).digest("base64url")}`;
  const url = `${origin}/api/findmestill/discovery/${stableId}`;
  const segment = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = segment({ alg: "Ed25519", typ: "findmestill-card-v0.1" });
  function issue(revision: number, previousDigest: string | null, address: string) {
    const payload = segment(["findmestill-card-v0.1", stableId, root, revision, previousDigest,
      fixture.initialTime, fixture.initialTime + 300 * revision, address, []]);
    const signingInput = `${header}.${payload}`;
    return `${signingInput}.${sign(null, Buffer.from(signingInput), privateKey).toString("base64url")}`;
  }
  const first = issue(1, null, url);
  const next = issue(2, createHash("sha256").update(first).digest("base64url"), nextUrl ?? url);
  return { identity: stableId, url, document: JSON.stringify([first]), successor: JSON.stringify([first, next]) };
}

async function seedLocalPeople() {
  await db().insert(users).values([
    { id: OWNER.userId, email: "findmestill-owner@example.test", role: "owner" },
    { id: CUSTOMER.userId, email: "findmestill-customer@example.test", role: "customer" },
  ]);
}

async function asSession(token: string) {
  return actorFromRequest(new Request("https://app.example.test/", { headers: { authorization: `Bearer ${token}` } }));
}

describe.runIf(hasDatabase)("FindMeStill local desks", () => {
  beforeEach(async () => {
    await ready();
    await truncateSpine();
    await seedLocalPeople();
    vi.spyOn(Date, "now").mockReturnValue(fixture.initialTime * 1_000);
  }, 60_000);
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); resetEnvForTests(); });
  afterAll(closeDb);

  it("registers the shared services without opening HTTP or MCP access", () => {
    expect(getService(pinFindMeStillDesk.def.name)).toBe(pinFindMeStillDesk);
    expect(getService(checkFindMeStillBookingLink.def.name)).toBe(checkFindMeStillBookingLink);
    expect([...listExternalServices().keys()].some((name) => name.startsWith("findMeStill."))).toBe(false);
  });

  it("persists only the exact signed head and preserves it on stale or conflicting input", async () => {
    expect(await pin(fixture.initial)).toEqual({ identity, revision: 1, saveStatus: "saved" });
    vi.mocked(Date.now).mockReturnValue(fixture.movedTime * 1_000);
    expect(await pin(fixture.moved)).toEqual({ identity, revision: 2, saveStatus: "saved" });
    expect(await pin(fixture.initial)).toEqual({ identity, revision: 2, saveStatus: "retained" });
    expect(await pin(["invalid-jws"])).toEqual({ identity, revision: 2, saveStatus: "retained" });
    expect(await pin(fixture.moved)).toEqual({ identity, revision: 2, saveStatus: "confirmed" });
    expect((await failure(pin(fixture.conflict))).code).toBe("validation");
    expect(await db().select({ identity: findMeStillDesks.identity, compactJws: findMeStillDesks.compactJws }).from(findMeStillDesks))
      .toEqual([{ identity, compactJws: fixture.moved[1] }]);
    const auditRows = await db().select({ diff: auditLog.diff }).from(auditLog).where(eq(auditLog.action, pinFindMeStillDesk.def.name));
    expect(auditRows).toEqual(Array.from({ length: 5 }, () => ({ diff: { identity } })));
  });

  it("preserves a pinned desk and records no successful write on a conflicting signed predecessor", async () => {
    const contactId = predecessorFixture.contactId;
    vi.mocked(Date.now).mockReturnValue(predecessorFixture.now * 1_000);
    const save = (cards: string[]) => pinFindMeStillDesk.call({ identity: contactId, documents: [JSON.stringify(cards)] }, OWNER);
    expect(await save(predecessorFixture.current)).toEqual({ identity: contactId, revision: 3, saveStatus: "saved" });
    expect(await save(predecessorFixture.predecessor)).toEqual({ identity: contactId, revision: 3, saveStatus: "retained" });
    for (const alternate of [predecessorFixture.conflicting, predecessorFixture.expiredConflict]) {
      expect((await failure(save(alternate))).code).toBe("validation");
    }
    expect(await db().select({ compactJws: findMeStillDesks.compactJws }).from(findMeStillDesks)
      .where(eq(findMeStillDesks.identity, contactId))).toEqual([{ compactJws: predecessorFixture.pin }]);
    expect(await db().select({ diff: auditLog.diff }).from(auditLog).where(eq(auditLog.action, pinFindMeStillDesk.def.name)))
      .toEqual([{ diff: { identity: contactId } }, { diff: { identity: contactId } }]);
  });

  it("admits only one of two concurrently submitted signed forks", async () => {
    await pin(fixture.initial);
    vi.mocked(Date.now).mockReturnValue(fixture.movedTime * 1_000);
    const writes = await Promise.allSettled([pin(fixture.moved), pin(fixture.conflict)]);
    const accepted = writes.findIndex((attempt) => attempt.status === "fulfilled");
    expect(writes.map((attempt) => attempt.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(writes[1 - accepted]).toMatchObject({ status: "rejected", reason: { code: "validation" } });
    const chains = [fixture.moved, fixture.conflict];
    expect(await db().select({ identity: findMeStillDesks.identity, compactJws: findMeStillDesks.compactJws }).from(findMeStillDesks))
      .toEqual([{ identity, compactJws: chains[accepted]?.[1] }]);
  });

  it("requires a local explicit grant even for staff and refuses revoked or expired grants", async () => {
    await pin(fixture.initial);
    expect((await failure(getFindMeStillDesk.call(primary, OWNER))).code).toBe("not_found");
    expect((await failure(getFindMeStillDesk.call(primary, ANONYMOUS))).code).toBe("permission");
    expect((await failure(setFindMeStillDeskGrant.call(openGrant, actorWithBusinessAccess))).code).toBe("permission");
    expect((await failure(setFindMeStillDeskGrant.call(openGrant, { ...OWNER, security: {
      twoFactorRequired: true, twoFactorEnrolled: true, twoFactorVerified: true, stepUpValid: false,
    } }))).code).toBe("step_up_required");
    expect((await failure(setFindMeStillDeskGrant.call({ ...openGrant, userId: randomUUID() }, OWNER))).code).toBe("not_found");
    expect(await listFindMeStillDesks.call({}, actorWithBusinessAccess)).toEqual([]);
    await setFindMeStillDeskGrant.call(openGrant, OWNER);
    expect(await getFindMeStillDesk.call(primary, CUSTOMER)).toEqual({ identity, revision: 1 });
    expect(await listFindMeStillDesks.call({}, actorWithBusinessAccess)).toMatchObject([{ identity, granted: true }]);
    await db().update(findMeStillDeskGrants).set({ expiresAt: sql`now() - interval '1 second'` });
    expect((await failure(getFindMeStillDesk.call(primary, CUSTOMER))).code).toBe("not_found");
    await setFindMeStillDeskGrant.call(openGrant, OWNER);
    await setFindMeStillDeskGrant.call({ ...openGrant, grant: null }, OWNER);
    expect((await failure(getFindMeStillDesk.call(primary, CUSTOMER))).code).toBe("not_found");
  });

  it("keeps desk access, CRM access and booking access independent", async () => {
    await pin(fixture.initial);
    const calendar = await createCalendar.call({ kind: "resource", name: "Bookings desk", timezone: "UTC" }, OWNER);
    const booking = await createBooking.call({ calendarId: calendar.id, contact: { email: "booking@example.test" },
      startsAt: bookingTime(9, 0), endsAt: bookingTime(10, 0) }, OWNER);
    const input = { identity, contactId: booking.contactId, bookingId: booking.id };
    expect((await failure(checkFindMeStillBookingLink.call(input, actorWithBusinessAccess))).code).toBe("not_found");
    await setFindMeStillDeskGrant.call(openGrant, OWNER);
    expect((await failure(checkFindMeStillBookingLink.call(input, actorWithBusinessAccess))).code).toBe("not_found");
    await setFindMeStillDeskGrant.call({ ...openGrant, userId: OWNER.userId }, OWNER);
    await linkFindMeStillCustomer.call({ identity, contactId: booking.contactId }, OWNER);
    expect((await failure(checkFindMeStillBookingLink.call(input, CUSTOMER))).code).toBe("permission");
    expect((await failure(checkFindMeStillBookingLink.call(input, {
      ...CUSTOMER, grants: [{ module: "contacts", access: "view" }],
    }))).code).toBe("permission");
    expect(await checkFindMeStillBookingLink.call(input, actorWithBusinessAccess))
      .toEqual({ contactId: booking.contactId, bookingId: booking.id });
    expect((await failure(checkFindMeStillBookingLink.call({ ...input, contactId: randomUUID() }, actorWithBusinessAccess))).code)
      .toBe("not_found");
  });

  it("serves only a deliberately published signed document for the exact local HTTPS address", async () => {
    const origin = "https://freeholder.example";
    vi.stubEnv("APP_URL", origin);
    resetEnvForTests();
    const card = deskDocument(origin);
    await pinFindMeStillDesk.call({ identity: card.identity, documents: [card.document] }, OWNER);
    const request = () => getPublicCard(new Request(card.url), { params: Promise.resolve({ identity: card.identity }) });
    expect((await request()).status).toBe(404);
    const other = deskDocument("https://other.example");
    expect((await failure(publishFindMeStillDesk.call({ identity: other.identity, document: other.document }, OWNER))).code).toBe("validation");
    expect((await failure(publishFindMeStillDesk.call({ identity: card.identity, document: card.document }, CUSTOMER))).code).toBe("permission");
    await publishFindMeStillDesk.call({ identity: card.identity, document: card.document }, OWNER);
    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cross-origin-resource-policy")).toBe("cross-origin");
    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(await response.text()).toBe(card.document);

    const headResponse = await headPublicCard(new Request(card.url, { method: "HEAD" }), {
      params: Promise.resolve({ identity: card.identity }),
    });
    expect(headResponse.status).toBe(200);
    expect(headResponse.headers.get("content-length")).toBe(String(Buffer.byteLength(card.document, "utf8")));
    expect(await headResponse.text()).toBe("");

    await setFindMeStillDeskGrant.call({ identity: card.identity, userId: CUSTOMER.userId, grant: { expiresAt: null } }, OWNER);
    expect(await listFindMeStillDeskGrants.call({ identity: card.identity }, OWNER)).toEqual([
      { userId: CUSTOMER.userId, email: "findmestill-customer@example.test", expiresAt: null },
    ]);
    expect((await failure(listFindMeStillDeskGrants.call({ identity: card.identity }, actorWithBusinessAccess))).code).toBe("permission");

    await unpublishFindMeStillDesk.call({ identity: card.identity }, OWNER);
    expect((await request()).status).toBe(404);
    expect((await request()).headers.get("content-type")).toBeNull();
  });

  it.each([
    { title: "local successor", address: undefined },
    { title: "off-site move", address: "https://moved.example/fms" },
  ])("hides the old sharing link after saving a $title and keeps publication explicit", async ({ address }) => {
    const origin = "https://freeholder.example";
    vi.stubEnv("APP_URL", origin);
    resetEnvForTests();
    const card = deskDocument(origin, address);
    const request = () => getPublicCard(new Request(card.url), { params: Promise.resolve({ identity: card.identity }) });
    const overview = async () => (await listFindMeStillDesks.call({}, OWNER)).find((row) => row.identity === card.identity)!;
    const shareUrl = `${card.url}#${card.identity}`;
    const render = (status: Awaited<ReturnType<typeof overview>>["publication"]) =>
      renderToStaticMarkup(createElement(DeskPublication, { status, shareUrl, label: "Shareable contact link", staleText: "Stale public card" }));
    const publish = (document: string) => publishFindMeStillDesk.call({ identity: card.identity, document }, OWNER);

    await publish(card.document);
    expect((await overview()).publication).toBe("current");
    expect(render((await overview()).publication)).toContain(shareUrl);
    vi.mocked(Date.now).mockReturnValue((fixture.initialTime + 1) * 1_000);
    await pinFindMeStillDesk.call({ identity: card.identity, documents: [card.successor] }, OWNER);
    const saved = await overview();
    expect(saved).toMatchObject({ revision: 2, primaryCardUrl: address ?? card.url, publication: "stale" });
    expect(render(saved.publication)).toContain("Stale public card");
    expect(render(saved.publication)).not.toContain(shareUrl);
    expect(await (await request()).text()).toBe(card.document);

    if (address) {
      expect((await failure(publish(card.successor))).code).toBe("validation");
      expect(await (await request()).text()).toBe(card.document);
    } else {
      await publish(card.successor);
      expect((await overview()).publication).toBe("current");
      expect(render((await overview()).publication)).toContain(shareUrl);
      expect(await (await request()).text()).toBe(card.successor);
      vi.mocked(Date.now).mockReturnValue((fixture.initialTime + 601) * 1_000);
      expect((await overview()).publication).toBe("stale");
      expect(render((await overview()).publication)).not.toContain(shareUrl);
    }
  });

  it("repoints and restores the private customer link and includes it in contact erasure", async () => {
    await pin(fixture.initial);
    await setFindMeStillDeskGrant.call({ ...openGrant, userId: OWNER.userId }, OWNER);
    const primaryContact = await createContact.call({ name: "Surviving customer", email: "main@example.test" }, OWNER);
    const oldContact = await createContact.call({ name: "Old customer", email: "old@example.test" }, OWNER);
    await linkFindMeStillCustomer.call({ identity, contactId: oldContact.id }, OWNER);
    const merge = await mergeContacts.call({ survivingId: primaryContact.id, duplicateId: oldContact.id }, OWNER);
    expect(await readFindMeStillCustomerLink.call(primary, OWNER)).toMatchObject({ contactId: primaryContact.id });
    await undoContactMerge.call({ operationId: merge.mergeOperationId }, OWNER);
    expect(await readFindMeStillCustomerLink.call(primary, OWNER)).toMatchObject({ contactId: oldContact.id });
    const privacy = contactPrivacySources().find((source) => source.scope === "contact.findmestill")!;
    expect(await db().transaction((tx) => privacy.exportData(tx, oldContact.id))).toEqual([{ identity }]);
    expect(await db().transaction((tx) => privacy.erase(tx, oldContact.id, { requestId: randomUUID() }))).toEqual({ affected: 1 });
    expect(await readFindMeStillCustomerLink.call(primary, OWNER)).toBeNull();
    expect(await getFindMeStillDesk.call(primary, OWNER)).toEqual({ identity, revision: 1 });
  });

  // Supply a second explicitly disposable, already migrated installation for this witness.
  const secondSite = process.env.FINDMESTILL_TEST_DATABASE_B_URL;
  it.runIf(Boolean(secondSite))("isolates grants and real login sessions across two installations with identical IDs", async () => {
    const firstSite = process.env.DATABASE_URL!;
    const secondUrl = new URL(secondSite!);
    expect(secondUrl.hostname).toBe("127.0.0.1");
    expect(secondUrl.pathname).toMatch(/^\/freeholder_findmestill_.*_test$/);
    expect(new URL(firstSite).host).not.toBe(secondUrl.host);
    await pin(fixture.initial);
    await setFindMeStillDeskGrant.call(openGrant, OWNER);
    const firstSession = await db().transaction((tx) => createSession(tx, CUSTOMER.userId));
    expect(await getFindMeStillDesk.call(primary, await asSession(firstSession.token))).toEqual({ identity, revision: 1 });

    await closeDb();
    process.env.DATABASE_URL = secondSite;
    resetEnvForTests();
    try {
      await truncateSpine();
      await seedLocalPeople();
      await pin(fixture.initial);
      const secondSession = await db().transaction((tx) => createSession(tx, CUSTOMER.userId));
      expect((await asSession(firstSession.token)).kind).toBe("anonymous");
      const local = await asSession(secondSession.token);
      expect(local).toMatchObject({ kind: "user", userId: CUSTOMER.userId });
      expect((await failure(getFindMeStillDesk.call(primary, local))).code).toBe("not_found");
      await setFindMeStillDeskGrant.call(openGrant, OWNER);
      expect(await getFindMeStillDesk.call(primary, local)).toEqual({ identity, revision: 1 });
      await setFindMeStillDeskGrant.call({ ...openGrant, grant: null }, OWNER);
    } finally {
      await closeDb();
      process.env.DATABASE_URL = firstSite;
      resetEnvForTests();
    }
    expect(await getFindMeStillDesk.call(primary, await asSession(firstSession.token))).toEqual({ identity, revision: 1 });
  }, 90_000);
});

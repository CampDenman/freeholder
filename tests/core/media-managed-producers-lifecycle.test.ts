// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Actual services/MLS + fictional private TCP. No transport,
// Linux witness, actual provider account or completed feature acceptance claim.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { ready } from "@/core/runtime";
import { stopJobs } from "@/core/jobs";
import { resetEnvForTests } from "@/core/env";
import { storage, resetStorageForTests } from "@/adapters/storage";
import { joinSite, updateMyMembership } from "@/modules/members/service";
import { followMember } from "@/modules/members/graph";
import { startConversation, unsendMessage } from "@/modules/members/messages";
import {
  uploadSealedBlob,
  sealedBlobAccess,
  purgeSealedBlobs,
  confirmSealedBlob,
} from "@/modules/members/sealed-blobs";
import { memberSealedBlobs } from "@/modules/members/schema";
import { sealFile, openFile } from "@/modules/members/e2ee/wire";
import { deviceFor } from "../helpers/e2ee";
import { createContact } from "@/core/contacts/service";
import { uploadAsset } from "@/core/media/service";
import {
  createGallery,
  addGalleryItem,
  unlockGallery,
  requestGalleryArchive,
  buildGalleryArchive,
  downloadGalleryArchive,
} from "@/modules/galleries/service";
import { galleryArchives } from "@/modules/galleries/schema";
import { updateBusiness } from "@/core/settings/service";
import { doctor, doctorStatus } from "@/core/doctor/service";
import { auditLog } from "@/core/events/schema";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import { mediaObjectWrites } from "@/core/media/writes/write-schema";
import { mediaStorageTransferCalls as calls } from "@/core/media/transfer/transfer-schema";
import { mediaStorageTransferRequests as requests } from "@/core/media/transfer/transfer-request-schema";
import { ordinaryMediaRetirementProvider } from "../helpers/media-original-retirement-provider";
import {
  closeDb,
  failure,
  hasDatabase,
  OWNER,
  CUSTOMER,
  ANONYMOUS,
  truncateSpine,
} from "../helpers/spine";
const RAE = CUSTOMER,
  SAM = { ...CUSTOMER, userId: "00000000-0000-4000-8000-0000000000c2" },
  KIM = { ...CUSTOMER, userId: "00000000-0000-4000-8000-0000000000c3" };
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
describe.runIf(hasDatabase)("managed media producers (complete request protocol dependent)", () => {
  let provider: Awaited<ReturnType<typeof ordinaryMediaRetirementProvider>>;
  beforeAll(async () => {
    await ready();
    await stopJobs();
    const [capability] = await db().execute<{ present: boolean }>(
      sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null as present`,
    );
    if (capability?.present !== true)
      throw Error(
        "The real complete request protocol is required. No fixture ABI or fake caller context is supplied.",
      );
  }, 60000);
  beforeEach(async () => {
    await truncateSpine();
    await db()
      .insert(users)
      .values([
        { id: OWNER.userId, email: "owner@example.test", role: "owner" },
        { id: RAE.userId, email: "rae@example.test", role: "customer" },
        { id: SAM.userId, email: "sam@example.test", role: "customer" },
        { id: KIM.userId, email: "kim@example.test", role: "customer" },
      ]);
    provider = await ordinaryMediaRetirementProvider();
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== syntheticOrigin) return realFetch(input, init);
      const target = new URL(`${url.pathname}${url.search}`, provider.endpoint);
      if (input instanceof Request)
        return realFetch(target, {
          method: input.method,
          headers: input.headers,
          body: input.body === null ? undefined : await input.arrayBuffer(),
        });
      return realFetch(target, init);
    });
    for (const [name, value] of Object.entries({
      NODE_ENV: "test",
      FREEHOLDER_STORAGE: "s3",
      S3_ENDPOINT: syntheticOrigin,
      S3_REGION: "fixture",
      S3_BUCKET: "source",
      S3_ACCESS_KEY_ID: "synthetic",
      S3_SECRET_ACCESS_KEY: "synthetic",
      FREEHOLDER_STORAGE_QUOTA_BYTES: "",
      MALWARE_SCANNER: "none",
    }))
      vi.stubEnv(name, value);
    resetEnvForTests();
    resetStorageForTests();
    await updateBusiness.call(
      {
        name: "Fictional owned site",
        country: "CA",
        baseCurrency: "CAD",
        timezone: "America/Vancouver",
      },
      OWNER,
    );
  });
  afterEach(async () => {
    await provider?.close();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    resetEnvForTests();
    resetStorageForTests();
  });
  afterAll(closeDb);
  async function conversation() {
    for (const [actor, handle] of [
      [RAE, "rae"],
      [SAM, "sam"],
      [KIM, "kim"],
    ] as const) {
      await joinSite.call(
        { handle, displayName: handle, meetsMinimumAge: true, isAdult: true },
        actor,
      );
      await updateMyMembership.call({ isPrivate: false }, actor);
    }
    await followMember.call({ handle: "rae" }, SAM);
    await followMember.call({ handle: "sam" }, RAE);
    const rae = deviceFor(RAE, "Rae owned device"),
      sam = deviceFor(SAM, "Sam owned device");
    await Promise.all([rae.device(), sam.device()]);
    const { id } = await startConversation.call({ handles: ["sam"] }, RAE);
    await rae.send(id, "Actual encrypted conversation");
    return { id, rae, sam };
  }
  it("stores actual ciphertext through original receipt/nonce/FIN admission, preserves participant access and conditionally retires it after unsend", async () => {
    const c = await conversation(),
      photo = new Uint8Array([0, 255, 7, 13, 10, 128]),
      sealed = await sealFile(photo),
      uploaded = await uploadSealedBlob.call(
        { conversationId: c.id, bytes: sealed.ciphertext },
        RAE,
      ),
      [blob] = await db()
        .select()
        .from(memberSealedBlobs)
        .where(eq(memberSealedBlobs.id, uploaded.id));
    expect(blob?.originalReservationId).toBeTruthy();
    const [original] = await db()
      .select()
      .from(mediaObjectWrites)
      .where(eq(mediaObjectWrites.originalReservationId, blob!.originalReservationId!));
    expect(original).toMatchObject({
      state: "accepted",
      sha256: createHash("sha256").update(sealed.ciphertext).digest("hex"),
      bytes: sealed.ciphertext.byteLength,
      actor: `user:${RAE.userId}`,
    });
    expect(original?.writerFinishedAt).toBeInstanceOf(Date);
    const actual = (await db().select().from(calls)).find(
      (row) => row.objectReceiptId === original?.id && row.kind === "ordinary_put",
    );
    expect(actual).toMatchObject({ state: "returned" });
    expect(actual?.returnedAt).toBeInstanceOf(Date);
    const physical = await db().select().from(requests).where(eq(requests.callId, actual!.id)),
      put = physical.find((row) => row.descriptor.kind === "object.put"),
      nonce = provider.originalRequestTags.get(`/source/${blob!.storageKey}`);
    expect(physical.length).toBeGreaterThan(0);
    expect(physical.every((row) => row.returnedAt && row.state === "returned")).toBe(true);
    expect(put?.id).toBe(nonce?.id);
    expect(put?.tokenDigest).toBe(transferDigest(nonce?.token));
    const message = await c.rae.send(
        c.id,
        "The encrypted file",
        [],
        [
          {
            blob: uploaded.id,
            key: sealed.key,
            iv: sealed.iv,
            name: "original.jpg",
            type: "image/jpeg",
            size: photo.byteLength,
            alt: "Fictional original",
          },
        ],
      ),
      read = (await c.sam.sync(c.id)).messages.get(message!)!,
      access = await sealedBlobAccess.call({ id: uploaded.id }, SAM),
      stored = await storage().get(access!.storageKey);
    expect(stored).toEqual(sealed.ciphertext);
    expect(await openFile(stored!, read.files![0]!)).toEqual(photo);
    expect(await sealedBlobAccess.call({ id: uploaded.id }, KIM)).toBeNull();
    await unsendMessage.call({ id: message! }, RAE);
    expect(await purgeSealedBlobs()).toEqual({ purged: 1 });
    expect(provider.objects.has(`/source/${blob!.storageKey}`)).toBe(false);
    expect(provider.calls.filter((row) => row.method === "DELETE")).toHaveLength(1);
    expect(await db().select().from(memberSealedBlobs)).toEqual([]);
    const [proof] = await db().execute<{ retired: boolean }>(
      sql`select freeholder_media_original_reservation_retired(${blob!.originalReservationId}::uuid) as retired`,
    );
    expect(proof?.retired).toBe(true);
  }, 90000);
  it("keeps a physically applied lost-reply encrypted file pending instead of confirming, rebinding or forgetting its original caller", async () => {
    const c = await conversation(),
      bytes = new Uint8Array([0, 255, 13, 10]);
    provider.loseNextSourcePutReply();
    await failure(uploadSealedBlob.call({ conversationId: c.id, bytes }, RAE));
    const [blob] = await db().select().from(memberSealedBlobs),
      before = await db().select().from(mediaObjectWrites),
      count = provider.calls.length;
    expect(blob?.state).toBe("pending");
    expect(provider.objects.get(`/source/${blob!.storageKey}`)?.body).toEqual(bytes);
    expect((await failure(confirmSealedBlob.call({ id: blob!.id }, RAE))).code).toBe("conflict");
    expect(await db().select().from(mediaObjectWrites)).toEqual(before);
    expect((await db().select().from(memberSealedBlobs))[0]).toEqual(blob);
    expect(provider.calls.length).toBe(count);
  }, 90000);
  it("refuses a different reservation birth on the actual stored blob independently in SQL", async () => {
    const c = await conversation(),
      uploaded = await uploadSealedBlob.call(
        { conversationId: c.id, bytes: new Uint8Array([0, 255]) },
        RAE,
      ),
      [before] = await db()
        .select()
        .from(memberSealedBlobs)
        .where(eq(memberSealedBlobs.id, uploaded.id)),
      count = provider.calls.length;
    expect(
      await failure(
        db()
          .update(memberSealedBlobs)
          .set({ originalReservationId: randomUUID() })
          .where(eq(memberSealedBlobs.id, uploaded.id)),
      ),
    ).toMatchObject({
      cause: {
        code: "23514",
        message: expect.stringContaining("rebound or backfilled") as unknown,
      },
    });
    expect(
      (await db().select().from(memberSealedBlobs).where(eq(memberSealedBlobs.id, uploaded.id)))[0],
    ).toEqual(before);
    expect(provider.calls.length).toBe(count);
  }, 90000);
  it("builds a real authorized gallery archive through its own original business-owned physical generation", async () => {
    const text = new TextEncoder().encode("Fictional original gallery document"),
      asset = await uploadAsset.call(
        { filename: "original.txt", contentType: "text/plain", bytes: text },
        OWNER,
      ),
      contact = await createContact.call(
        { name: "Actual client fixture", email: "gallery@example.test" },
        OWNER,
      ),
      gallery = await createGallery.call(
        {
          contactId: contact.id,
          title: "Fictional gallery",
          access: "pin",
          secret: "2468",
          downloadPolicy: "full_res",
        },
        OWNER,
      );
    await addGalleryItem.call({ galleryId: gallery.id, assetId: asset.id }, OWNER);
    const opened = await unlockGallery.call({ slug: gallery.slug, secret: "2468" }, ANONYMOUS);
    if (!opened.ok) throw Error("Actual gallery session did not open");
    await requestGalleryArchive.call({ sessionToken: opened.sessionToken }, ANONYMOUS);
    expect(
      (await buildGalleryArchive.call({ galleryId: gallery.id }, { kind: "system" })).state,
    ).toBe("ready");
    const handed = await downloadGalleryArchive.call(
        { sessionToken: opened.sessionToken },
        ANONYMOUS,
      ),
      [archive] = await db()
        .select()
        .from(galleryArchives)
        .where(eq(galleryArchives.galleryId, gallery.id));
    expect(handed?.filename).toBe(`${gallery.slug}.zip`);
    expect(archive?.storageKey).toContain(`gallery-archives/${gallery.id}/`);
    const body = await storage().get(handed!.storageKey),
      receipt = (await db().select().from(mediaObjectWrites)).find(
        (row) => row.key === handed!.storageKey && row.operation === "put",
      );
    expect(receipt).toMatchObject({
      state: "accepted",
      contactId: null,
      actor: "system",
      sha256: createHash("sha256").update(body!).digest("hex"),
      bytes: body!.byteLength,
    });
    expect(receipt?.originalReservationId).toBeTruthy();
    expect(receipt?.writerFinishedAt).toBeInstanceOf(Date);
    expect(
      provider.calls
        .filter((row) => row.method === "PUT")
        .some((row) => row.key === `/source/${handed!.storageKey}`),
    ).toBe(true);
  }, 60000);
  it("keeps old health/read scope passive and requires an explicitly granted mutation for a real audited diagnostic roundtrip", async () => {
    const readActor = {
        kind: "agent" as const,
        keyName: "health-read",
        scopes: ["platform.doctor"],
      },
      before = provider.calls.length;
    expect(
      (await doctorStatus.call({}, readActor)).checks.find((row) => row.id === "storage.roundTrip")
        ?.verdict,
    ).toBe("warn");
    expect(provider.calls.length).toBe(before);
    expect((await failure(doctor.call({}, readActor))).code).toBe("permission");
    expect(provider.calls.length).toBe(before);
    const report = await doctor.call({}, OWNER);
    expect(report.checks.find((row) => row.id === "storage.roundTrip")).toMatchObject({
      verdict: "ok",
      detail: expect.stringContaining("Wrote, read and deleted") as unknown,
    });
    expect(
      provider.calls.filter((row) => row.method === "PUT" && row.key.startsWith("/source/doctor/")),
    ).toHaveLength(1);
    expect(
      provider.calls.filter(
        (row) => row.method === "DELETE" && row.key.startsWith("/source/doctor/"),
      ),
    ).toHaveLength(1);
    const audit = await db().select().from(auditLog);
    expect(audit.some((row) => row.action === "platform.authorizeDoctorProbe")).toBe(true);
    expect(audit.some((row) => row.action === "platform.recordDoctorProbe")).toBe(true);
  }, 60000);
  it("refuses a raw managed PUT before reaching the physical provider even when storage is configured", async () => {
    const count = provider.calls.length;
    expect(
      (
        await failure(
          storage().put(
            "managed/no-authentic-caller",
            new Uint8Array([0, 255]),
            "application/octet-stream",
          ),
        )
      ).message,
    ).toContain("original caller");
    expect(provider.calls.length).toBe(count);
    expect(await db().select().from(mediaObjectWrites)).toEqual([]);
  }, 60000);
});

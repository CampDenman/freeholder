// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Genuine owner services/managed SDK/fictional TCP only.
// No fixture capability/context, remote issued-link terminal or account claim.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { ready } from "@/core/runtime";
import { stopJobs } from "@/core/jobs";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests, storage } from "@/adapters/storage";
import {
  listMultipartOperations,
  reconcileMultipartOperation,
} from "@/core/media/multipart/multipart-recovery";
import {
  beginUpload,
  declareUploadParts,
  signUploadParts,
  abortUpload,
} from "@/core/media/service";
import { createContact } from "@/core/contacts/service";
import {
  addRetentionException,
  createDataRequest,
  verifyDataRequest,
} from "@/core/privacy/service";
import {
  mediaMultipartOperations as operations,
  mediaMultipartResources as resources,
} from "@/core/media/multipart/multipart-schema";
import { mediaStorageTransferCalls as calls } from "@/core/media/transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as facts,
} from "@/core/media/transfer/transfer-request-schema";
import { mediaStorageProviderInventories as inventories } from "@/core/media/transfer/transfer-inventory-schema";
import { mediaObjects } from "@/core/media/schema";
import { allowMediaReceiptWrites } from "@/core/media/writes/write-ledger";
import { multipartIdleRetirementProvider } from "../helpers/media-multipart-idle-retirement-provider";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const body = new TextEncoder().encode("%PDF-1.4\nFictional original idle session\n%%EOF\n"),
  parts = [
    { partNumber: 1, bytes: body.length, sha256: createHash("sha256").update(body).digest("hex") },
  ];
describe.runIf(hasDatabase)(
  "genuine idle multipart retirement with full inventories (complete capabilities dependent)",
  () => {
    let provider: Awaited<ReturnType<typeof multipartIdleRetirementProvider>>,
      running: Promise<unknown>[];
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [capability] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null and to_regprocedure('freeholder_media_original_part_capability_v1()') is not null as present`,
      );
      if (capability?.present !== true)
        throw Error(
          "Prepared idle-session journeys require both genuine complete capabilities; never publish a fixture flag/context.",
        );
    }, 60000);
    beforeEach(async () => {
      running = [];
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "idle-upload-owner@example.test", role: "owner" });
      provider = await multipartIdleRetirementProvider();
      for (const [name, value] of Object.entries({
        NODE_ENV: "test",
        FREEHOLDER_STORAGE: "s3",
        S3_ENDPOINT: provider.endpoint,
        S3_REGION: "fictional",
        S3_BUCKET: "source",
        S3_ACCESS_KEY_ID: "fictional-owned",
        S3_SECRET_ACCESS_KEY: "fictional-owned",
        S3_PUBLIC: "false",
        FREEHOLDER_STORAGE_QUOTA_BYTES: "",
        FREEHOLDER_STORAGE_QUOTA_INITIALIZE_EMPTY: "false",
      }))
        vi.stubEnv(name, value);
      resetEnvForTests();
      resetStorageForTests();
    });
    afterEach(async () => {
      provider?.releaseAll();
      await Promise.allSettled(running ?? []);
      await provider?.close();
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      resetEnvForTests();
      resetStorageForTests();
    });
    afterAll(closeDb);
    async function created() {
      const upload = await beginUpload.call(
          { filename: "original.pdf", contentType: "application/pdf", bytes: body.length },
          OWNER,
        ),
        [resource] = await db().select().from(resources),
        creation = (await db().select().from(operations)).find((row) => row.kind === "create"),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === creation?.id && row.kind === "multipart_create",
        );
      if (!resource || !creation || !caller) throw Error("Genuine original CREATE required");
      return { upload, resource, creation, caller };
    }
    const deletes = () => provider.calls.filter((call) => call.method === "DELETE");
    it("retires only its genuine never-exposed original session after actual ACK/FIN, two-request absence and two complete provider passes", async () => {
      const before = await created(),
        physical = await db().select().from(requests),
        observed = await db().select().from(facts);
      expect(await abortUpload.call({ id: before.upload.id }, OWNER)).toEqual({ ok: true });
      const [resource] = await db().select().from(resources),
        operation = (await db().select().from(operations)).find((row) => row.kind === "abort"),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === operation?.id && row.kind === "multipart_abort",
        ),
        [inventory] = await db().select().from(inventories);
      expect(resource?.state).toBe("aborted");
      expect(resource?.retiredAt).toBeInstanceOf(Date);
      expect(operation?.providerAcceptedAt).toBeInstanceOf(Date);
      expect(operation?.writerFinishedAt).toEqual(caller?.returnedAt);
      expect(caller?.state).toBe("returned");
      expect(inventory).toMatchObject({
        multipartOperationId: operation!.id,
        anchorCallId: caller!.id,
        purpose: "retirement",
        state: "complete",
        planId: null,
        objectReceiptId: null,
      });
      expect(inventory?.firstDigest).toBe(inventory?.confirmedDigest);
      expect(
        (await db().select().from(operations)).find((row) => row.id === before.creation.id),
      ).toEqual(before.creation);
      expect((await db().select().from(calls)).find((row) => row.id === before.caller.id)).toEqual(
        before.caller,
      );
      for (const row of physical)
        expect((await db().select().from(requests)).find((actual) => actual.id === row.id)).toEqual(
          row,
        );
      for (const row of observed)
        expect((await db().select().from(facts)).find((actual) => actual.id === row.id)).toEqual(
          row,
        );
      expect(await db().select().from(mediaObjects)).toEqual([]);
      expect(deletes()).toHaveLength(1);
      const [proof] = await db().execute<{ retired: boolean; fenced: boolean }>(
        sql`select freeholder_media_multipart_idle_retirement(${operation!.id}::uuid,${inventory!.id}::uuid) as retired,freeholder_media_original_key_recreation_fenced(${resource!.namespace},${resource!.keyDigest}) as fenced`,
      );
      expect(proof).toEqual({ retired: true, fenced: true });
      expect(await abortUpload.call({ id: before.upload.id }, OWNER)).toEqual({ ok: true });
      expect(deletes()).toHaveLength(1);
    }, 60000);

    it("composes a genuine retained-first-ACK CREATE review with idle ABORT while preserving the original failed first result", async () => {
      const direct = storage().directMultipart;
      if (!direct) throw Error("Actual managed adapter required");
      const create = direct.create.bind(direct);
      vi.spyOn(direct, "create").mockImplementationOnce(async (...args) => {
        await create(...args);
        throw Error("Fictional local projection failure after genuine original CREATE");
      });
      await failure(
        beginUpload.call(
          { filename: "reviewed.pdf", contentType: "application/pdf", bytes: body.length },
          OWNER,
        ),
      );
      const listed = await listMultipartOperations.call({}, OWNER),
        row = listed.rows.find((value) => value.operation?.kind === "create");
      if (!row?.operation || !row.resource.namespace)
        throw Error("Genuine original unknown CREATE required");
      const original = (await db().select().from(operations)).find(
          (value) => value.id === row.operation!.id,
        ),
        caller = (await db().select().from(calls)).find(
          (value) =>
            value.multipartOperationId === original?.id && value.kind === "multipart_create",
        );
      expect(
        await reconcileMultipartOperation.call(
          {
            resourceId: row.resource.id,
            operationId: row.operation.id,
            expectedWitness: row.witness,
            originalNamespace: row.resource.namespace,
            action: "applied",
            providerFinalReference: "fictional-known-original-create",
            providerEvidence:
              "Actual first XML acknowledgement, original session, real caller FINs, empty parts and two complete provider passes.",
            stoppedWriterEvidence:
              "Written text supplies no closure; authentic original retained FINs establish this portable fixture.",
            confirmation: "ORIGINAL MULTIPART RESOURCE CONFIRMED",
          },
          OWNER,
        ),
      ).toEqual({ ok: true, needsCleanup: true });
      const [resource] = await db().select().from(resources);
      expect(await abortUpload.call({ id: resource!.uploadId }, OWNER)).toEqual({ ok: true });
      const after = (await db().select().from(calls)).find((value) => value.id === caller!.id),
        saved = (await db().select().from(operations)).find((value) => value.id === original!.id);
      expect(after?.resultDigest).toBe(caller?.resultDigest);
      expect(after?.returnedAt).toEqual(caller?.returnedAt);
      expect(saved?.providerAcceptedAt).toEqual(original?.providerAcceptedAt);
      expect(saved?.writerFinishedAt).toEqual(original?.writerFinishedAt);
      expect((await db().select().from(resources))[0]?.retiredAt).toBeInstanceOf(Date);
      expect(
        provider.calls.filter(
          (call) => call.method === "POST" && new URLSearchParams(call.query).has("uploads"),
        ),
      ).toHaveLength(1);
      expect(deletes()).toHaveLength(1);
    }, 60000);

    it("refuses an actual exposed original provider URL before ABORT even if no browser PUT or current parts exist", async () => {
      const before = await created();
      await declareUploadParts.call({ id: before.upload.id, parts }, OWNER);
      expect(
        (await signUploadParts.call({ id: before.upload.id, partNumbers: [1] }, OWNER)).parts,
      ).toHaveLength(1);
      const wire = [...provider.calls];
      await failure(abortUpload.call({ id: before.upload.id }, OWNER));
      expect(provider.calls).toEqual(wire);
      expect(deletes()).toEqual([]);
      expect((await db().select().from(resources))[0]?.retiredAt).toBeNull();
      expect((await db().select().from(operations)).filter((row) => row.kind === "abort")).toEqual(
        [],
      );
    }, 60000);
    it("refuses a real named hold before physical deletion and preserves the original session receipt", async () => {
      const before = await created(),
        subject = await createContact.call(
          { name: "Held idle upload", email: "held-idle@example.test" },
          OWNER,
        ),
        request = await createDataRequest.call(
          { contactId: subject.id, request: { kind: "erasure" } },
          OWNER,
        );
      await verifyDataRequest.call(
        { id: request.id, method: "Fictional independently verified subject" },
        OWNER,
      );
      await addRetentionException.call(
        {
          dataRequestId: request.id,
          scope: "media.multipartOperations",
          reason: "legal_claim",
          legalBasis: "Fictional real idle upload hold",
        },
        OWNER,
      );
      const wire = [...provider.calls];
      await failure(abortUpload.call({ id: before.upload.id }, OWNER));
      expect(provider.calls).toEqual(wire);
      expect((await db().select().from(resources))[0]).toEqual(before.resource);
      expect(
        (await db().select().from(operations)).find((row) => row.id === before.creation.id),
      ).toEqual(before.creation);
      expect(deletes()).toEqual([]);
    }, 60000);
    it("refuses logical session/object404 when an actual provider-shaped retained version remains in the complete inventory", async () => {
      const before = await created();
      provider.retainVersionAfterAbort();
      await failure(abortUpload.call({ id: before.upload.id }, OWNER));
      const [resource] = await db().select().from(resources),
        operation = (await db().select().from(operations)).find((row) => row.kind === "abort");
      expect(resource?.retiredAt).toBeNull();
      expect(operation?.providerAcceptedAt).toBeInstanceOf(Date);
      expect(operation?.writerFinishedAt).toBeInstanceOf(Date);
      expect(deletes()).toHaveLength(1);
      expect((await db().select().from(inventories)).every((row) => row.state !== "complete")).toBe(
        true,
      );
      expect((await db().select().from(mediaObjects))[0]?.reservationId).toBe(
        before.resource.originalReservationId,
      );
    }, 60000);
    it("retains a lost actual ABORT reply as unknown and never replays it despite actual backend session removal", async () => {
      const before = await created();
      provider.loseNextAbortResponse();
      await failure(abortUpload.call({ id: before.upload.id }, OWNER));
      const operation = (await db().select().from(operations)).find((row) => row.kind === "abort"),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === operation?.id && row.kind === "multipart_abort",
        );
      expect(operation?.state).toBe("unknown");
      expect(operation?.providerAcceptedAt).toBeNull();
      expect(caller?.observedAcceptedAt).toBeNull();
      expect(caller?.returnedAt).toBeInstanceOf(Date);
      expect((await db().select().from(resources))[0]?.retiredAt).toBeNull();
      expect(await db().select().from(inventories)).toEqual([]);
      await failure(abortUpload.call({ id: before.upload.id }, OWNER));
      expect(
        (await db().select().from(operations)).find((row) => row.id === operation!.id),
      ).toEqual(operation);
      expect((await db().select().from(calls)).find((row) => row.id === caller!.id)).toEqual(
        caller,
      );
      expect(deletes()).toHaveLength(1);
    }, 60000);
    it("refuses forged retirement during a real paused ABORT and preserves its authentic later successful caller continuation", async () => {
      const before = await created(),
        gate = provider.pauseNextAbort(),
        pending = abortUpload.call({ id: before.upload.id }, OWNER);
      running.push(pending);
      await gate.started;
      try {
        const operation = (await db().select().from(operations)).find(
            (row) => row.kind === "abort",
          ),
          caller = (await db().select().from(calls)).find(
            (row) => row.multipartOperationId === operation?.id && row.kind === "multipart_abort",
          );
        expect(operation?.writerFinishedAt).toBeNull();
        expect(caller?.returnedAt).toBeNull();
        await expect(
          db().transaction(async (tx) => {
            await allowMediaReceiptWrites(tx);
            await tx
              .update(resources)
              .set({ state: "aborted", retiredAt: new Date() })
              .where(eq(resources.id, before.resource.id));
          }),
        ).rejects.toThrow();
        expect((await db().select().from(resources))[0]?.retiredAt).toBeNull();
      } finally {
        gate.release();
      }
      expect(await pending).toEqual({ ok: true });
      expect((await db().select().from(resources))[0]?.retiredAt).toBeInstanceOf(Date);
      expect(deletes()).toHaveLength(1);
    }, 60000);
  },
);

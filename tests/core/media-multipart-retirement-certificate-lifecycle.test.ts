// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on fresh migration101 PostgreSQL 2026-11-15 with real services/TCP.
// The explicitly scripted late observation tests ledger semantics, not another
// actual provider ACK or external account/independent executor acceptance.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { ready } from "@/core/runtime";
import { stopJobs } from "@/core/jobs";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests } from "@/adapters/storage";
import { beginUpload, abortUpload } from "@/core/media/service";
import {
  listMultipartOperations,
  reconcileMultipartOperation,
} from "@/core/media/multipart/multipart-recovery";
import {
  sealOriginalMultipartRetirement,
  type OriginalMultipartRetirementAdmission,
} from "@/core/media/multipart/multipart-retirement-certificate";
import { requireOriginalMultipartRetirementProof } from "@/core/media/multipart/multipart-retirement-certificate-proof";
import {
  mediaMultipartOperations as operations,
  mediaMultipartResources as resources,
} from "@/core/media/multipart/multipart-schema";
import {
  mediaStorageTransferCalls as calls,
  mediaStorageTransferReviews as reviews,
} from "@/core/media/transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as observations,
} from "@/core/media/transfer/transfer-request-schema";
import { projectOriginalMultipartSessionObservation } from "@/core/media/multipart/multipart-session-observation";
import { requireTransferCapability } from "@/core/media/transfer/transfer-authority";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import { createContact } from "@/core/contacts/service";
import {
  addRetentionException,
  createDataRequest,
  verifyDataRequest,
} from "@/core/privacy/service";
import { multipartAbortRecoveryProvider } from "../helpers/media-multipart-abort-recovery-provider";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
describe.runIf(hasDatabase)(
  "genuine immutable original idle-retirement certificates (complete protocol dependent)",
  () => {
    let provider: Awaited<ReturnType<typeof multipartAbortRecoveryProvider>>;
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [capability] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null and to_regprocedure('freeholder_media_original_part_capability_v1()') is not null as present`,
      );
      if (capability?.present !== true)
        throw Error(
          "Prepared certificate journeys require genuine complete request/part capabilities; no fixture publisher, fake context or bypass.",
        );
    }, 60000);
    beforeEach(async () => {
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "certificate-owner@example.test", role: "owner" });
      provider = await multipartAbortRecoveryProvider();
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
      await provider?.close();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      resetEnvForTests();
      resetStorageForTests();
    });
    afterAll(closeDb);
    const deletes = () => provider.calls.filter((row) => row.method === "DELETE");
    async function created() {
      const upload = await beginUpload.call(
          { filename: "original.pdf", contentType: "application/pdf", bytes: 64 },
          OWNER,
        ),
        [resource] = await db().select().from(resources),
        creation = (await db().select().from(operations)).find((row) => row.kind === "create"),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === creation?.id && row.kind === "multipart_create",
        );
      if (!resource || !creation || !caller) throw Error("Actual original CREATE required");
      return {
        upload,
        resource,
        creation,
        caller,
        physical: await db().select().from(requests),
        facts: await db().select().from(observations),
      };
    }
    async function certificate() {
      const row = (await db().select().from(reviews)).find((row) => row.retirementProof !== null);
      if (!row) throw Error("Actual system certificate required");
      const proof = requireOriginalMultipartRetirementProof(row.retirementProof),
        admission: OriginalMultipartRetirementAdmission = {
          resourceId: proof.resource.id,
          uploadId: proof.resource.uploadId,
          keyDigest: proof.resource.keyDigest,
          operationId: proof.retirement.operationId,
          inventoryId: proof.retirement.inventoryId,
          proofDigest: transferDigest(proof),
        };
      return { row, proof, admission };
    }
    async function proofState(id: string) {
      const [row] = await db().execute<{ intact: boolean; current_proof: boolean }>(
        sql`select freeholder_media_multipart_retirement_certificate_intact(${id}::uuid) as intact,freeholder_media_multipart_retirement_certificate_current(${id}::uuid) as current_proof`,
      );
      return row;
    }
    async function retired() {
      const before = await created();
      expect(await abortUpload.call({ id: before.upload.id }, OWNER)).toEqual({ ok: true });
      return { before, ...(await certificate()) };
    }
    it("seals only a real complete idle ABORT, preserves every first CREATE row and never repeats DELETE or duplicates its certificate", async () => {
      const { before, row, proof, admission } = await retired();
      expect(proof.resource).toMatchObject({
        id: before.resource.id,
        uploadId: before.upload.id,
        reservationId: before.resource.originalReservationId,
        keyDigest: before.resource.keyDigest,
      });
      expect(row.reviewedBy).toBe("system:media-retirement");
      expect(row.originalCallWitness).toBe(
        transferDigest(proof.callers.find((value) => value.id === proof.retirement.callerId)),
      );
      expect(row.providerEvidenceDigest).toBe(transferDigest(proof));
      expect(JSON.stringify(proof)).not.toContain(before.resource.key);
      expect(JSON.stringify(proof)).not.toContain(before.resource.providerUploadId!);
      expect(await proofState(row.id)).toEqual({ intact: true, current_proof: true });
      expect(
        (await db().select().from(operations)).find((value) => value.id === before.creation.id),
      ).toEqual(before.creation);
      expect(
        (await db().select().from(calls)).find((value) => value.id === before.caller.id),
      ).toEqual(before.caller);
      for (const original of before.physical)
        expect(
          (await db().select().from(requests)).find((value) => value.id === original.id),
        ).toEqual(original);
      for (const original of before.facts)
        expect(
          (await db().select().from(observations)).find((value) => value.id === original.id),
        ).toEqual(original);
      expect(await sealOriginalMultipartRetirement.call(admission, { kind: "system" })).toEqual({
        id: row.id,
        proofDigest: admission.proofDigest,
      });
      expect(await abortUpload.call({ id: before.upload.id }, OWNER)).toEqual({ ok: true });
      expect(await db().select().from(reviews)).toEqual([row]);
      expect(deletes()).toHaveLength(1);
    }, 60000);
    it("creates a separate system certificate after genuine lost-ABORT recovery without filling the human review or missing original ACK", async () => {
      const before = await created();
      provider.loseNextAbortResponse();
      await failure(abortUpload.call({ id: before.upload.id }, OWNER));
      const original = (await db().select().from(operations)).find((row) => row.kind === "abort"),
        listed = await listMultipartOperations.call({}, OWNER),
        selected = listed.rows.find((row) => row.operation?.id === original?.id);
      if (!original || !selected?.resource.namespace)
        throw Error("Actual failed original ABORT required");
      expect(
        await reconcileMultipartOperation.call(
          {
            resourceId: selected.resource.id,
            operationId: original.id,
            expectedWitness: selected.witness,
            originalNamespace: selected.resource.namespace,
            action: "cleanup",
            providerFinalReference: "fictional-original-abort",
            providerEvidence:
              "Actual first FIN and fresh complete exact-session/object absence with both full provider passes.",
            stoppedWriterEvidence:
              "Text supplies no stop authority; actual portable FINs are mandatory here.",
            confirmation: "ORIGINAL MULTIPART RESOURCE CONFIRMED",
          },
          OWNER,
        ),
      ).toEqual({ ok: true, needsCleanup: true });
      const { row, proof } = await certificate(),
        human = (await db().select().from(reviews)).find((value) => value.id !== row.id);
      expect(human).toMatchObject({
        multipartOperationId: original.id,
        outcome: "retired",
        retirementProof: null,
        reviewedBy: `user:${OWNER.userId}`,
      });
      expect(proof.reviews.some((value) => value.id === human!.id)).toBe(true);
      await expect(
        db().transaction(async (tx) => {
          await requireTransferCapability(tx);
          await tx.execute(
            sql`select set_config('freeholder.media_retirement_certificate_v1','derived-idle-retirement-v1',true)`,
          );
          await tx.update(reviews).set({ retirementProof: proof }).where(eq(reviews.id, human!.id));
        }),
      ).rejects.toThrow();
      expect((await db().select().from(reviews)).find((value) => value.id === human!.id)).toEqual(
        human,
      );
      expect(
        (await db().select().from(operations)).find((value) => value.id === original.id)
          ?.providerAcceptedAt,
      ).toBeNull();
      expect(
        (await db().select().from(operations)).find((value) => value.id === original.id)
          ?.writerFinishedAt,
      ).toEqual(original.writerFinishedAt);
      expect(await proofState(row.id)).toEqual({ intact: true, current_proof: true });
      expect(deletes()).toHaveLength(1);
    }, 60000);
    it("refuses owners and scoped keys before certificate writes or provider access even with exact captured identifiers", async () => {
      const { row, admission } = await retired(),
        wire = [...provider.calls];
      for (const actor of [OWNER, { ...OWNER, keyScopes: ["media.*"] }])
        await expect(sealOriginalMultipartRetirement.call(admission, actor)).rejects.toMatchObject({
          code: "permission",
        });
      expect(await db().select().from(reviews)).toEqual([row]);
      expect(provider.calls).toEqual(wire);
    }, 60000);
    it("refuses a flag-only supplied body and immutable certificate rewrite at SQL boundaries", async () => {
      const { row } = await retired(),
        wire = [...provider.calls];
      await expect(
        db().transaction(async (tx) => {
          await requireTransferCapability(tx);
          await tx.execute(
            sql`select set_config('freeholder.media_retirement_certificate_v1','derived-idle-retirement-v1',true)`,
          );
          await tx
            .insert(reviews)
            .values({
              multipartOperationId: row.multipartOperationId,
              inventoryId: row.inventoryId,
              callId: row.callId,
              readCallId: row.readCallId,
              outcome: "retired",
              permitsRetry: false,
              originalCallWitness: row.originalCallWitness,
              providerEvidenceDigest: row.providerEvidenceDigest,
              reviewedBy: "system:media-retirement",
              retirementProof: {
                ...requireOriginalMultipartRetirementProof(row.retirementProof),
                format: "freeholder.original-multipart-retirement/v1",
                resource: {
                  ...requireOriginalMultipartRetirementProof(row.retirementProof).resource,
                  bytes: 63,
                },
              },
            });
        }),
      ).rejects.toThrow();
      await expect(
        db().transaction(async (tx) => {
          await requireTransferCapability(tx);
          await tx.update(reviews).set({ retirementProof: null }).where(eq(reviews.id, row.id));
        }),
      ).rejects.toThrow();
      expect(await db().select().from(reviews)).toEqual([row]);
      expect(provider.calls).toEqual(wire);
    }, 60000);
    it("rechecks a real newly named hold before dedup and retains the immutable historical certificate", async () => {
      const { row, admission } = await retired(),
        subject = await createContact.call(
          { name: "Held retirement", email: "held-certificate@example.test" },
          OWNER,
        ),
        request = await createDataRequest.call(
          { contactId: subject.id, request: { kind: "erasure" } },
          OWNER,
        );
      await verifyDataRequest.call({ id: request.id, method: "Fictional verified subject" }, OWNER);
      await addRetentionException.call(
        {
          dataRequestId: request.id,
          scope: "media.multipartOperations",
          reason: "legal_claim",
          legalBasis: "Fictional actual preservation hold",
        },
        OWNER,
      );
      const wire = [...provider.calls];
      await failure(sealOriginalMultipartRetirement.call(admission, { kind: "system" }));
      expect(await db().select().from(reviews)).toEqual([row]);
      expect(await proofState(row.id)).toEqual({ intact: true, current_proof: false });
      expect(provider.calls).toEqual(wire);
    }, 60000);
    it("retains a scripted late positive fact outside the sealed prefix, reopens current debt and preserves first certificate/FINs", async () => {
      const { before, row, admission } = await retired(),
        request = before.physical.find(
          (value) =>
            value.callId === before.caller.id && value.descriptor.kind === "multipart.create",
        );
      if (!request) throw Error("Actual original physical CREATE required");
      const fact = {
          stage: "session" as const,
          status: 200,
          uploadId: before.resource.providerUploadId!,
        },
        wire = [...provider.calls];
      await db().transaction(async (tx) => {
        await requireTransferCapability(tx);
        const [current] = await tx
          .select()
          .from(requests)
          .where(eq(requests.id, request.id))
          .limit(1)
          .for("update");
        if (!current) throw Error("Original frame missing");
        await tx
          .insert(observations)
          .values({
            requestId: request.id,
            ordinal: current.observationCount + 1,
            facts: fact,
            factsDigest: transferDigest(fact),
          });
        await tx
          .update(requests)
          .set({ observationCount: current.observationCount + 1 })
          .where(eq(requests.id, request.id));
        await projectOriginalMultipartSessionObservation(tx, {
          operationId: before.creation.id,
          callId: before.caller.id,
          requestId: request.id,
          fact,
          late: true,
        });
      });
      expect(await proofState(row.id)).toEqual({ intact: true, current_proof: false });
      await failure(sealOriginalMultipartRetirement.call(admission, { kind: "system" }));
      expect((await db().select().from(reviews)).find((value) => value.id === row.id)).toEqual(row);
      expect(
        (await db().select().from(operations)).find((value) => value.id === before.creation.id)
          ?.writerFinishedAt,
      ).toEqual(before.creation.writerFinishedAt);
      expect(
        (await db().select().from(calls)).find((value) => value.id === before.caller.id)
          ?.resultDigest,
      ).toBe(before.caller.resultDigest);
      expect(provider.calls).toEqual(wire);
      expect(deletes()).toHaveLength(1);
    }, 60000);
  },
);

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on fresh migration101 PostgreSQL 2026-11-15 with genuine services/TCP.
// Additional late facts are explicitly SCRIPTED protocol-ledger
// inputs, not another actual provider ACK/account or independent host stop.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { ready } from "@/core/runtime";
import { startJobProducer, stopJobs } from "@/core/jobs";
import { jobIdempotencyKeys } from "@/core/jobs/schema";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests } from "@/adapters/storage";
import { beginUpload, abortUpload, signUploadParts } from "@/core/media/service";
import {
  listMultipartOperations,
  reconcileMultipartOperation,
} from "@/core/media/multipart/multipart-recovery";
import { sealOriginalMultipartRetirement } from "@/core/media/multipart/multipart-retirement-certificate";
import {
  originalMultipartRetirementAdmission,
  ORIGINAL_MULTIPART_RETIREMENT_JOB,
} from "@/core/media/multipart/multipart-retirement-admission";
import { readRetainedOriginalMultipartIdentity } from "@/core/media/multipart/multipart-retained-identity";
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
import { mediaStorageProviderInventories as inventories } from "@/core/media/transfer/transfer-inventory-schema";
import {
  projectOriginalMultipartSessionObservation,
  reconcileOriginalMultipartPositivePointer,
} from "@/core/media/multipart/multipart-session-observation";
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
  "same-original append-only idle ABORT re-review (complete protocol dependent)",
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
          "Prepared original re-review journeys require genuinely complete capabilities; no fixture publisher/context.",
        );
    }, 60000);
    beforeEach(async () => {
      await stopJobs();
      vi.stubEnv("FREEHOLDER_JOBS", "off");
      resetEnvForTests();
      await truncateSpine();
      const producer = await startJobProducer();
      if (!producer) throw Error("Actual resident producer required");
      await producer.deleteAllJobs(ORIGINAL_MULTIPART_RETIREMENT_JOB);
      await db()
        .delete(jobIdempotencyKeys)
        .where(eq(jobIdempotencyKeys.jobName, ORIGINAL_MULTIPART_RETIREMENT_JOB));
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "repeat-original-owner@example.test", role: "owner" });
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
    }, 120000);
    afterEach(async () => {
      await stopJobs();
      await provider?.close();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      resetEnvForTests();
      resetStorageForTests();
    }, 120000);
    afterAll(closeDb);
    const deletes = () => provider.calls.filter((row) => row.method === "DELETE");
    async function confirmation() {
      const listed = await listMultipartOperations.call({}, OWNER),
        selected = listed.rows.find((row) => row.operation?.kind === "abort");
      if (!selected?.operation || !selected.resource.namespace)
        throw Error("Actual original unresolved ABORT required");
      return {
        resourceId: selected.resource.id,
        operationId: selected.operation.id,
        expectedWitness: selected.witness,
        originalNamespace: selected.resource.namespace,
        action: "cleanup" as const,
        providerFinalReference: "fictional-same-original-repeat",
        providerEvidence:
          "Actual original physical claims and fresh exact-session/object READ with both complete inventories. No DELETE replay or first receipt refill.",
        stoppedWriterEvidence:
          "Text grants no closure. This portable fixture retains actual first FINs; NULL-return Linux acceptance remains separately required.",
        confirmation: "ORIGINAL MULTIPART RESOURCE CONFIRMED" as const,
      };
    }
    async function first() {
      const upload = await beginUpload.call(
        { filename: "original.pdf", contentType: "application/pdf", bytes: 64 },
        OWNER,
      );
      provider.loseNextAbortResponse();
      await failure(abortUpload.call({ id: upload.id }, OWNER));
      await reconcileMultipartOperation.call(await confirmation(), OWNER);
      const [resource] = await db().select().from(resources),
        operation = (await db().select().from(operations)).find((row) => row.kind === "abort"),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === operation?.id && row.kind === "multipart_abort",
        ),
        human = (await db().select().from(reviews)).find((row) => row.retirementProof === null),
        certificate = (await db().select().from(reviews)).find(
          (row) => row.retirementProof !== null,
        );
      if (!resource || !operation || !caller || !human || !certificate)
        throw Error("Actual first original review/seal required");
      const physical = await db().select().from(requests).where(eq(requests.callId, caller.id)),
        headers = await db().select().from(inventories),
        [job] = await db().execute<{ id: string; data: unknown }>(
          sql`select id,data from pgboss.job where name=${ORIGINAL_MULTIPART_RETIREMENT_JOB}`,
        );
      if (!job) throw Error("Actual first fixed job required");
      return {
        upload,
        resource,
        operation,
        caller,
        human,
        certificate,
        physical,
        headers,
        job: { ...job, data: originalMultipartRetirementAdmission.parse(job.data) },
        allOperations: await db().select().from(operations),
      };
    }
    async function append(before: Awaited<ReturnType<typeof first>>, uploadId: string) {
      const request = before.physical.find((row) => row.descriptor.kind === "multipart.abort");
      if (!request) throw Error("Actual first physical ABORT required");
      const fact = { stage: "session" as const, status: 200, uploadId };
      const result = await db().transaction(async (tx) => {
        await requireTransferCapability(tx);
        const [current] = await tx
          .select()
          .from(requests)
          .where(eq(requests.id, request.id))
          .limit(1)
          .for("update");
        if (!current) throw Error("Actual original physical frame missing");
        const [saved] = await tx
          .insert(observations)
          .values({
            requestId: request.id,
            ordinal: current.observationCount + 1,
            facts: fact,
            factsDigest: transferDigest(fact),
          })
          .returning();
        await tx
          .update(requests)
          .set({ state: "unknown", observationCount: current.observationCount + 1 })
          .where(eq(requests.id, request.id));
        const projection = await projectOriginalMultipartSessionObservation(tx, {
          operationId: before.operation.id,
          callId: before.caller.id,
          requestId: request.id,
          fact,
          late: true,
        });
        return { saved, projection };
      });
      const pointer = await reconcileOriginalMultipartPositivePointer(before.operation.id);
      return { ...result, pointer };
    }
    async function proofState(id: string) {
      const [row] = await db().execute<{ intact: boolean; current_proof: boolean }>(
        sql`select freeholder_media_multipart_retirement_certificate_intact(${id}::uuid) as intact,freeholder_media_multipart_retirement_certificate_current(${id}::uuid) as current_proof`,
      );
      return row;
    }
    it("re-reviews the SAME original after a scripted late fact using fresh actual READs/two inventories, new seal/job and no first stop/ACK/FIN/body replacement or DELETE replay", async () => {
      const before = await first(),
        firstIdentity = await db().transaction((tx) =>
          readRetainedOriginalMultipartIdentity(tx, before.resource.id),
        ),
        late = await append(before, before.resource.providerUploadId!);
      expect(late.projection.conflicting).toBe(false);
      expect(late.pointer).toBe(true);
      expect(await proofState(before.certificate.id)).toEqual({
        intact: true,
        current_proof: false,
      });
      const wire = [...provider.calls];
      expect(await reconcileMultipartOperation.call(await confirmation(), OWNER)).toEqual({
        ok: true,
        needsCleanup: true,
      });
      const after = (await db().select().from(calls)).find((row) => row.id === before.caller.id),
        operation = (await db().select().from(operations)).find(
          (row) => row.id === before.operation.id,
        ),
        allReviews = await db().select().from(reviews),
        newCertificate = allReviews.find(
          (row) => row.retirementProof !== null && row.id !== before.certificate.id,
        ),
        newHuman = allReviews.find(
          (row) => row.retirementProof === null && row.id !== before.human.id,
        );
      expect(after?.stopReceiptId).toBe(before.caller.stopReceiptId);
      expect(after?.stoppedAt).toEqual(before.caller.stoppedAt);
      expect(after?.returnedAt).toEqual(before.caller.returnedAt);
      expect(after?.resultDigest).toBe(before.caller.resultDigest);
      expect(after?.observedAcceptedAt).toBeNull();
      expect(operation?.providerAcceptedAt).toBeNull();
      expect(operation?.writerFinishedAt).toEqual(before.operation.writerFinishedAt);
      expect(newHuman?.callId).toBe(before.caller.id);
      expect(newHuman?.id).not.toBe(before.human.id);
      expect(allReviews.find((row) => row.id === before.human.id)).toEqual(before.human);
      expect(allReviews.find((row) => row.id === before.certificate.id)).toEqual(
        before.certificate,
      );
      expect(await proofState(newCertificate!.id)).toEqual({ intact: true, current_proof: true });
      const [oldInventory] = await db().execute<{ retired: boolean }>(
        sql`select freeholder_media_multipart_idle_retirement(${before.operation.id}::uuid,${before.human.inventoryId}::uuid) as retired`,
      );
      expect(oldInventory?.retired).toBe(false);
      expect(await proofState(before.certificate.id)).toEqual({
        intact: true,
        current_proof: false,
      });
      expect(
        await db().transaction((tx) =>
          readRetainedOriginalMultipartIdentity(tx, before.resource.id),
        ),
      ).toEqual(firstIdentity);
      for (const row of before.headers)
        expect(
          (await db().select().from(inventories)).find((value) => value.id === row.id),
        ).toEqual(row);
      for (const row of before.physical) {
        const kept = (await db().select().from(requests)).find((value) => value.id === row.id);
        expect(kept?.stopReceiptId).toBe(row.stopReceiptId);
        expect(kept?.returnedAt).toEqual(row.returnedAt);
        expect(kept?.descriptor).toEqual(row.descriptor);
      }
      expect(
        provider.calls
          .slice(wire.length)
          .every((row) => row.method === "GET" || row.method === "HEAD"),
      ).toBe(true);
      expect(deletes()).toHaveLength(1);
      expect(
        (await db().select().from(observations)).find((row) => row.id === late.saved!.id),
      ).toEqual(late.saved);
      const jobs = await db().execute<{ id: string; data: unknown }>(
        sql`select id,data from pgboss.job where name=${ORIGINAL_MULTIPART_RETIREMENT_JOB}`,
      );
      expect(jobs).toHaveLength(2);
      expect(jobs.find((row) => row.id === before.job.id)?.data).toEqual(before.job.data);
      await failure(sealOriginalMultipartRetirement.call(before.job.data, { kind: "system" }));
    }, 360000);
    it("retains a conflicting scripted original session fact without changing first identity or granting a current-key cleanup read", async () => {
      const before = await first(),
        late = await append(before, "scripted-unrelated-session"),
        wire = [...provider.calls];
      expect(late.projection.conflicting).toBe(true);
      expect(late.pointer).toBe(false);
      await failure(reconcileMultipartOperation.call(await confirmation(), OWNER));
      expect(provider.calls).toEqual(wire);
      expect((await db().select().from(resources))[0]?.providerUploadId).toBe(
        before.resource.providerUploadId,
      );
      expect(
        (await db().select().from(reviews)).find((row) => row.id === before.certificate.id),
      ).toEqual(before.certificate);
      expect(
        (await db().select().from(observations)).find((row) => row.id === late.saved!.id),
      ).toEqual(late.saved);
      expect(deletes()).toHaveLength(1);
    }, 60000);
    it("refuses a newly named hold before actual repeat READ and preserves old stop/first proof while keeping the late fact", async () => {
      const before = await first(),
        late = await append(before, before.resource.providerUploadId!),
        subject = await createContact.call(
          { name: "Held repeat original", email: "held-repeat@example.test" },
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
          legalBasis: "Fictional real same-original hold",
        },
        OWNER,
      );
      const wire = [...provider.calls];
      await failure(reconcileMultipartOperation.call(await confirmation(), OWNER));
      expect(provider.calls).toEqual(wire);
      expect(await db().select().from(reviews)).toHaveLength(2);
      expect(
        (await db().select().from(calls)).find((row) => row.id === before.caller.id)?.stopReceiptId,
      ).toBe(before.caller.stopReceiptId);
      expect(
        (await db().select().from(observations)).find((row) => row.id === late.saved!.id),
      ).toEqual(late.saved);
    }, 60000);
    it("refuses scoped keys, another ephemeral locator/stop and live part signing before provider IO despite historical first proof", async () => {
      const before = await first();
      await append(before, before.resource.providerUploadId!);
      const input = await confirmation(),
        wire = [...provider.calls];
      await failure(reconcileMultipartOperation.call(input, { ...OWNER, keyScopes: ["media.*"] }));
      await failure(
        reconcileMultipartOperation.call({ ...input, originalKey: "foreign/key" }, OWNER),
      );
      await failure(
        reconcileMultipartOperation.call({ ...input, providerUploadId: "foreign-session" }, OWNER),
      );
      await failure(
        reconcileMultipartOperation.call(
          { ...input, stopDrainId: "00000000-0000-4000-8000-000000000099" },
          OWNER,
        ),
      );
      await failure(signUploadParts.call({ id: before.upload.id, partNumbers: [1] }, OWNER));
      expect(provider.calls).toEqual(wire);
      expect(await db().select().from(reviews)).toHaveLength(2);
      expect((await db().select().from(resources))[0]?.retiredAt).toBeNull();
    }, 60000);
    it("refuses copying an old review/read/inventory across a changed mutation frontier at the mandatory SQL boundary", async () => {
      const before = await first();
      await append(before, before.resource.providerUploadId!);
      const wire = [...provider.calls];
      await expect(
        db().transaction(async (tx) => {
          await requireTransferCapability(tx);
          await tx
            .insert(reviews)
            .values({
              multipartOperationId: before.human.multipartOperationId,
              callId: before.human.callId,
              readCallId: before.human.readCallId,
              inventoryId: before.human.inventoryId,
              originalCallWitness: before.human.originalCallWitness,
              providerEvidenceDigest: before.human.providerEvidenceDigest,
              outcome: "retired",
              permitsRetry: false,
              stopDrainId: before.human.stopDrainId,
              reviewedBy: before.human.reviewedBy,
            });
        }),
      ).rejects.toThrow();
      expect((await db().select().from(reviews)).sort((a, b) => a.id.localeCompare(b.id))).toEqual(
        [before.human, before.certificate].sort((a, b) => a.id.localeCompare(b.id)),
      );
      expect(provider.calls).toEqual(wire);
      expect(await proofState(before.certificate.id)).toEqual({
        intact: true,
        current_proof: false,
      });
    }, 60000);
    it("preserves safe baseline/body/issue declarations and refuses compact-current authority before any minimizer exists", async () => {
      const before = await first(),
        identity = await db().transaction((tx) =>
          readRetainedOriginalMultipartIdentity(tx, before.resource.id),
        );
      expect(identity.state).toBe("proven");
      if (identity.state !== "proven")
        throw Error("Authenticated actual first certificate required");
      expect(JSON.stringify(identity.identity)).not.toContain(before.resource.key);
      expect(JSON.stringify(identity.identity)).not.toContain(before.resource.providerUploadId!);
      expect(identity.identity.retirement.callerId).toBe(before.caller.id);
      expect(
        (await db().select().from(operations)).map((row) => ({
          id: row.id,
          createBaseline: row.createBaseline,
          partBodies: row.partBodies,
          partIssue: row.partIssue,
        })),
      ).toEqual(
        before.allOperations.map((row) => ({
          id: row.id,
          createBaseline: row.createBaseline,
          partBodies: row.partBodies,
          partIssue: row.partIssue,
        })),
      );
      expect((await db().select().from(resources))[0]?.redactedAt).toBeNull();
      expect(before.caller.observedAcceptedAt).toBeNull();
      expect(before.caller.stopReceiptId).toBe(before.human.id);
      expect(await proofState(before.certificate.id)).toEqual({
        intact: true,
        current_proof: true,
      });
    }, 60000);
  },
);

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Genuine shared services/SDK/fictional TCP and real pg-boss
// worker context. The interrupted owner continuation is a local crash-boundary
// injection, not an OS stop proof. The extra late fact is explicitly scripted
// ledger evidence, not another actual provider ACK/account acceptance.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { ready } from "@/core/runtime";
import { enqueueJob, getJob, startJobProducer, startJobs, stopJobs } from "@/core/jobs";
import { jobIdempotencyKeys } from "@/core/jobs/schema";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests } from "@/adapters/storage";
import { beginUpload, abortUpload } from "@/core/media/service";
import { sealOriginalMultipartRetirement } from "@/core/media/multipart/multipart-retirement-certificate";
import {
  originalMultipartRetirementAdmission,
  originalMultipartRetirementJobKey,
  ORIGINAL_MULTIPART_RETIREMENT_JOB,
} from "@/core/media/multipart/multipart-retirement-admission";
import * as retirementJobs from "@/core/media/multipart/multipart-retirement-job";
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
import { mediaObjects } from "@/core/media/schema";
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
async function eventually(test: () => Promise<boolean>) {
  const until = Date.now() + 15000;
  while (Date.now() < until) {
    if (await test()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw Error("The actual retirement worker did not reach the expected durable state.");
}
describe.runIf(hasDatabase)(
  "genuine exact-admission original retirement catch-up (complete protocol dependent)",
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
          "Prepared retirement workers require genuinely complete request/part capabilities, never fixture flags/context.",
        );
    }, 60000);
    beforeEach(async () => {
      await stopJobs();
      vi.stubEnv("FREEHOLDER_JOBS", "off");
      resetEnvForTests();
      await truncateSpine();
      const producer = await startJobProducer();
      if (!producer) throw Error("Actual resident job producer required");
      await producer.deleteAllJobs(ORIGINAL_MULTIPART_RETIREMENT_JOB);
      await db()
        .delete(jobIdempotencyKeys)
        .where(eq(jobIdempotencyKeys.jobName, ORIGINAL_MULTIPART_RETIREMENT_JOB));
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "retirement-worker-owner@example.test", role: "owner" });
      provider = await multipartAbortRecoveryProvider();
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
      await stopJobs();
      await provider?.close();
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      resetEnvForTests();
      resetStorageForTests();
    });
    afterAll(closeDb);
    const deletes = () => provider.calls.filter((row) => row.method === "DELETE");
    async function startWorker() {
      vi.stubEnv("FREEHOLDER_JOBS", "on");
      resetEnvForTests();
      await startJobs();
    }
    async function selectedJob() {
      const [row] = await db().execute<{
        id: string;
        data: unknown;
        birth: boolean;
        hash: boolean;
      }>(
        sql`select job.id,job.data,job.created_on=identity.created_at and job.created_on=resource.retired_at as birth,identity.payload_hash=encode(sha256(convert_to(freeholder_source_receipt_canonical(job.data),'UTF8')),'hex') as hash from pgboss.job job join job_idempotency_keys identity on identity.job_id=job.id and identity.job_name=job.name join media_multipart_resources resource on resource.id=(job.data->>'resourceId')::uuid where job.name=${ORIGINAL_MULTIPART_RETIREMENT_JOB}`,
      );
      if (!row)
        throw Error("Actual retirement transaction must atomically enqueue its fixed proof");
      return { ...row, data: originalMultipartRetirementAdmission.parse(row.data) };
    }
    async function created() {
      const upload = await beginUpload.call(
          { filename: "original.pdf", contentType: "application/pdf", bytes: 64 },
          OWNER,
        ),
        [resource] = await db().select().from(resources),
        creation = (await db().select().from(operations)).find((row) => row.kind === "create"),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === creation?.id && row.kind === "multipart_create",
        ),
        physical = await db().select().from(requests);
      if (!resource || !creation || !caller) throw Error("Actual original CREATE required");
      return { upload, resource, creation, caller, physical };
    }
    async function interrupted() {
      const before = await created(),
        interrupt = vi
          .spyOn(sealOriginalMultipartRetirement, "call")
          .mockRejectedValueOnce(
            Error("Fictional owner continuation interrupted after actual retirement commit"),
          );
      await failure(abortUpload.call({ id: before.upload.id }, OWNER));
      interrupt.mockRestore();
      expect(await db().select().from(reviews)).toEqual([]);
      expect((await db().select().from(resources))[0]?.retiredAt).toBeInstanceOf(Date);
      return { before, job: await selectedJob() };
    }
    async function currentProof(id: string) {
      const [row] = await db().execute<{ intact: boolean; current_proof: boolean }>(
        sql`select freeholder_media_multipart_retirement_certificate_intact(${id}::uuid) as intact,freeholder_media_multipart_retirement_certificate_current(${id}::uuid) as current_proof`,
      );
      return row;
    }
    it("recovers an interrupted owner after actual retirement commit using its identical queued proof and actual worker context without another DELETE", async () => {
      const { before, job } = await interrupted(),
        wire = [...provider.calls],
        first = await db().select().from(operations),
        originalCalls = await db().select().from(calls);
      expect(job.birth).toBe(true);
      expect(job.hash).toBe(true);
      expect(Object.keys(job.data).sort()).toEqual([
        "inventoryId",
        "keyDigest",
        "operationId",
        "proofDigest",
        "resourceId",
        "uploadId",
      ]);
      expect(JSON.stringify(job.data)).not.toContain(before.resource.key);
      expect(JSON.stringify(job.data)).not.toContain(before.resource.providerUploadId!);
      await startWorker();
      await eventually(
        async () =>
          (await getJob(ORIGINAL_MULTIPART_RETIREMENT_JOB, job.id))?.state === "completed",
      );
      const [certificate] = await db().select().from(reviews);
      expect(certificate).toMatchObject({
        multipartOperationId: job.data.operationId,
        inventoryId: job.data.inventoryId,
        providerEvidenceDigest: job.data.proofDigest,
        reviewedBy: "system:media-retirement",
      });
      expect(await currentProof(certificate!.id)).toEqual({ intact: true, current_proof: true });
      expect(await db().select().from(operations)).toEqual(first);
      expect(await db().select().from(calls)).toEqual(originalCalls);
      expect(provider.calls).toEqual(wire);
      expect(deletes()).toHaveLength(1);
    }, 60000);
    it("deduplicates immediate owner sealing and actual worker delivery while retaining the exact original claim/payload and first certificate", async () => {
      const before = await created();
      expect(await abortUpload.call({ id: before.upload.id }, OWNER)).toEqual({ ok: true });
      const job = await selectedJob(),
        [certificate] = await db().select().from(reviews),
        [claim] = await db()
          .select()
          .from(jobIdempotencyKeys)
          .where(eq(jobIdempotencyKeys.jobId, job.id)),
        wire = [...provider.calls];
      expect(claim?.idempotencyKey).toBe(originalMultipartRetirementJobKey(job.data));
      await startWorker();
      await eventually(
        async () =>
          (await getJob(ORIGINAL_MULTIPART_RETIREMENT_JOB, job.id))?.state === "completed",
      );
      expect(await db().select().from(reviews)).toEqual([certificate]);
      expect((await selectedJob()).data).toEqual(job.data);
      expect(
        (await db().select().from(jobIdempotencyKeys)).find((row) => row.id === claim!.id),
      ).toEqual(claim);
      expect(provider.calls).toEqual(wire);
      expect(deletes()).toHaveLength(1);
    }, 60000);
    it("refuses duplicate worker delivery after a real hold BEFORE dedup and keeps the immutable old certificate", async () => {
      const before = await created();
      await abortUpload.call({ id: before.upload.id }, OWNER);
      const job = await selectedJob(),
        [certificate] = await db().select().from(reviews),
        subject = await createContact.call(
          { name: "Held worker proof", email: "held-worker@example.test" },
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
      await startWorker();
      await eventually(async () => {
        const row = await getJob(ORIGINAL_MULTIPART_RETIREMENT_JOB, job.id);
        return row?.state === "retry" || row?.state === "failed";
      });
      expect(await db().select().from(reviews)).toEqual([certificate]);
      expect(await currentProof(certificate!.id)).toEqual({ intact: true, current_proof: false });
      expect(provider.calls).toEqual(wire);
    }, 60000);
    it("refuses an old duplicate job after an explicitly scripted late original fact rather than recapturing a new frontier", async () => {
      const before = await created();
      await abortUpload.call({ id: before.upload.id }, OWNER);
      const job = await selectedJob(),
        [certificate] = await db().select().from(reviews),
        request = before.physical.find(
          (row) => row.callId === before.caller.id && row.descriptor.kind === "multipart.create",
        );
      if (!request) throw Error("Actual first physical CREATE required");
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
        if (!current) throw Error("Actual original physical frame missing");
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
      await startWorker();
      await eventually(async () => {
        const row = await getJob(ORIGINAL_MULTIPART_RETIREMENT_JOB, job.id);
        return row?.state === "retry" || row?.state === "failed";
      });
      expect(await currentProof(certificate!.id)).toEqual({ intact: true, current_proof: false });
      expect(await db().select().from(reviews)).toEqual([certificate]);
      expect((await selectedJob()).data).toEqual(job.data);
      expect(provider.calls).toEqual(wire);
    }, 60000);
    it("refuses a genuine generic enqueue with copied valid data because its actual worker ID has no matching original retirement claim", async () => {
      const before = await created();
      await abortUpload.call({ id: before.upload.id }, OWNER);
      const original = await selectedJob(),
        [certificate] = await db().select().from(reviews),
        forged = await db().transaction((tx) =>
          enqueueJob(tx, ORIGINAL_MULTIPART_RETIREMENT_JOB, original.data, {
            idempotencyKey: "fictional-unadmitted-retirement-copy",
          }),
        ),
        wire = [...provider.calls];
      expect(forged.id).not.toBe(original.id);
      await startWorker();
      await eventually(async () => {
        const row = await getJob(ORIGINAL_MULTIPART_RETIREMENT_JOB, forged.id);
        return row?.state === "retry" || row?.state === "failed";
      });
      expect(await db().select().from(reviews)).toEqual([certificate]);
      expect(await currentProof(certificate!.id)).toEqual({ intact: true, current_proof: true });
      expect(provider.calls).toEqual(wire);
      expect(deletes()).toHaveLength(1);
    }, 60000);
    it("rolls back retirement, queue and claim together after an injected post-enqueue transaction failure while retaining actual first ACK/FIN", async () => {
      const before = await created(),
        realQueue = retirementJobs.queueOriginalMultipartRetirement,
        interrupt = vi
          .spyOn(retirementJobs, "queueOriginalMultipartRetirement")
          .mockImplementationOnce(async (tx, admission) => {
            await realQueue(tx, admission);
            throw Error("Fictional failure before the actual retirement transaction commits");
          });
      await failure(abortUpload.call({ id: before.upload.id }, OWNER));
      interrupt.mockRestore();
      expect((await db().select().from(resources))[0]?.retiredAt).toBeNull();
      const abort = (await db().select().from(operations)).find((row) => row.kind === "abort"),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === abort?.id && row.kind === "multipart_abort",
        );
      expect(abort?.providerAcceptedAt).toBeInstanceOf(Date);
      expect(abort?.writerFinishedAt).toEqual(caller?.returnedAt);
      expect(
        await db().execute(
          sql`select id from pgboss.job where name=${ORIGINAL_MULTIPART_RETIREMENT_JOB}`,
        ),
      ).toHaveLength(0);
      expect(
        await db()
          .select()
          .from(jobIdempotencyKeys)
          .where(eq(jobIdempotencyKeys.jobName, ORIGINAL_MULTIPART_RETIREMENT_JOB)),
      ).toEqual([]);
      expect(await db().select().from(reviews)).toEqual([]);
      expect((await db().select().from(mediaObjects))[0]?.reservationId).toBe(
        before.resource.originalReservationId,
      );
      expect(deletes()).toHaveLength(1);
    }, 60000);
  },
);

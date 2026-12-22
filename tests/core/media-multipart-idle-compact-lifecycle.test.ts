// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Genuine shared upload/privacy/recovery services, fictional
// TCP provider and actual pg-boss workers. Additional late facts are explicitly
// scripted ledger evidence, never another provider ACK or an OS-stop proof.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { contacts } from "@/core/contacts/schema";
import { createContact } from "@/core/contacts/service";
import { ready } from "@/core/runtime";
import { startJobProducer, startJobs, stopJobs, type JobExecutionContext } from "@/core/jobs";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests } from "@/adapters/storage";
import { beginUpload, abortUpload } from "@/core/media/service";
import {
  createDataRequest,
  verifyDataRequest,
  fulfillDataRequest,
  addRetentionException,
} from "@/core/privacy/service";
import { dataRequests } from "@/core/privacy/schema";
import { mediaUploads } from "@/core/media/schema";
import {
  mediaMultipartOperations as operations,
  mediaMultipartResources as resources,
} from "@/core/media/multipart/multipart-schema";
import { mediaOriginalErasureScopes as scopes } from "@/core/media/erasure-schema";
import {
  mediaStorageTransferCalls as calls,
  mediaStorageTransferReviews as reviews,
} from "@/core/media/transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as facts,
} from "@/core/media/transfer/transfer-request-schema";
import {
  mediaStorageProviderInventories as inventories,
  mediaStorageProviderInventoryPages as pages,
  mediaStorageProviderInventoryEntries as entries,
} from "@/core/media/transfer/transfer-inventory-schema";
import {
  listMultipartOperations,
  reconcileMultipartOperation,
} from "@/core/media/multipart/multipart-recovery";
import {
  projectOriginalMultipartSessionObservation,
  reconcileOriginalMultipartPositivePointer,
} from "@/core/media/multipart/multipart-session-observation";
import { reconcileMediaErasureCohorts } from "@/core/media/erasure-cohorts";
import {
  minimizeIdleOriginalMultipart,
  type OriginalMultipartErasureDelivery,
} from "@/core/media/multipart/multipart-idle-minimization";
import { requireTransferCapability } from "@/core/media/transfer/transfer-authority";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import { allowMediaReceiptWrites } from "@/core/media/writes/write-ledger";
import { multipartAbortRecoveryProvider } from "../helpers/media-multipart-abort-recovery-provider";
import { closeDb, failure, hasDatabase, OWNER, CUSTOMER, truncateSpine } from "../helpers/spine";
const eraseJob = "core.eraseMediaMultipartOperations";
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
// 90s, not 15s. The four tests below drive a real pgboss worker against a real
// database, and 15s was an arbitrary fraction of their own 60s-240s budgets.
// Three of them -- the three that run the erasure worker -- failed on CI while
// passing locally, and the one that failed locally passes on its own in 84s:
// that is contention, not a product fault. ci.yml notes a measured 6.7x
// degraded rate for DB-backed files on a hosted runner, which puts a 15s poll
// inside the noise. The sibling helper in
// media-transfer-quota-role-lifecycle.test.ts already waits 150s. The deadline
// stays well below each test timeout so a genuine stall still reports this
// message rather than a bare vitest timeout, and the message now says how long
// it actually waited.
const WORKER_STATE_DEADLINE_MS = 90000;
async function eventually(test: () => Promise<boolean>) {
  const started = Date.now(),
    end = started + WORKER_STATE_DEADLINE_MS;
  while (Date.now() < end) {
    if (await test()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw Error(
    `The actual upload-erasure worker did not reach the expected state within ${Math.round((Date.now() - started) / 1000)}s.`,
  );
}
describe.runIf(hasDatabase)(
  "genuine idle multipart compact evidence and late original re-review (complete protocol dependent)",
  () => {
    let provider: Awaited<ReturnType<typeof multipartAbortRecoveryProvider>>;
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [row] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null and to_regprocedure('freeholder_media_original_part_capability_v1()') is not null as present`,
      );
      if (row?.present !== true)
        throw Error(
          "Prepared genuine idle reduction requires the complete request/part protocol; no fixture capability or ServiceContext supplies it.",
        );
    }, 240000);
    beforeEach(async () => {
      await stopJobs();
      vi.stubEnv("FREEHOLDER_JOBS", "off");
      resetEnvForTests();
      await truncateSpine();
      const producer = await startJobProducer();
      if (!producer) throw Error("Actual resident job producer required");
      for (const name of [eraseJob, "core.sealOriginalMultipartRetirement"])
        await producer.deleteAllJobs(name);
      await db()
        .insert(users)
        .values([
          { id: OWNER.userId, email: "idle-compact-owner@example.test", role: "owner" },
          { id: CUSTOMER.userId, email: "idle-compact-subject@example.test", role: "customer" },
        ]);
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
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      resetEnvForTests();
      resetStorageForTests();
    }, 120000);
    afterAll(closeDb, 120000);
    const deletes = () => provider.calls.filter((row) => row.method === "DELETE");
    async function startWorker() {
      vi.stubEnv("FREEHOLDER_JOBS", "on");
      resetEnvForTests();
      await startJobs();
    }
    async function retired() {
      const contact = await createContact.call(
        { name: "Original idle subject", email: "idle-compact-subject@example.test" },
        OWNER,
      );
      await db()
        .update(contacts)
        .set({ userId: CUSTOMER.userId })
        .where(eq(contacts.id, contact.id));
      const upload = await beginUpload.call(
        { filename: "original.pdf", contentType: "application/pdf", bytes: 64 },
        CUSTOMER,
      );
      expect(await abortUpload.call({ id: upload.id }, CUSTOMER)).toEqual({ ok: true });
      const [resource] = await db().select().from(resources),
        creation = (await db().select().from(operations)).find((row) => row.kind === "create"),
        removal = (await db().select().from(operations)).find((row) => row.kind === "abort"),
        certificate = (await db().select().from(reviews)).find(
          (row) => row.retirementProof !== null,
        );
      if (
        !resource?.providerUploadId ||
        !resource.namespace ||
        !creation ||
        !removal ||
        !certificate
      )
        throw Error("Actual idle retirement/certificate required");
      const [creator] = await db()
        .select()
        .from(calls)
        .where(eq(calls.multipartOperationId, creation.id));
      if (!creator) throw Error("Actual original CREATE caller required");
      const birth = (
        await db().select().from(requests).where(eq(requests.callId, creator.id))
      ).find((row) => row.descriptor.kind === "multipart.create");
      if (!birth) throw Error("Actual physical original CREATE required");
      return {
        contact,
        upload,
        resource,
        creation,
        removal,
        creator,
        birth,
        certificate,
        sessionId: resource.providerUploadId,
        key: resource.key,
      };
    }
    async function queued(before: Awaited<ReturnType<typeof retired>>) {
      const request = await createDataRequest.call(
        { contactId: before.contact.id, request: { kind: "erasure" } },
        OWNER,
      );
      await verifyDataRequest.call(
        { id: request.id, method: "Fictional independent exact subject verification" },
        OWNER,
      );
      await fulfillDataRequest.call({ id: request.id, confirmation: "ERASE" }, OWNER);
      const [row] = await db().execute<{ id: string; data: OriginalMultipartErasureDelivery }>(
          sql`select id,data from pgboss.job where name=${eraseJob} and data->>'requestId'=${request.id}`,
        ),
        [first] = await db().select().from(scopes).where(eq(scopes.requestId, request.id));
      if (!row || !first) throw Error("Actual immutable first scope and queued delivery required");
      expect(row.data.resourceIds).toContain(before.resource.id);
      return { request, job: row, first };
    }
    async function coverage(id: string) {
      const [row] = await db().execute<{ intact: boolean; current_proof: boolean }>(
        sql`select freeholder_media_multipart_retirement_certificate_intact(${id}::uuid) as intact,freeholder_media_multipart_certificate_coverage(${id}::uuid) as current_proof`,
      );
      return row;
    }
    async function minimized(before: Awaited<ReturnType<typeof retired>>) {
      await startWorker();
      await eventually(
        async () =>
          (await db().select().from(resources).where(eq(resources.id, before.resource.id)))[0]
            ?.redactedAt !== null,
      );
      await stopJobs();
      const [resource] = await db()
        .select()
        .from(resources)
        .where(eq(resources.id, before.resource.id));
      expect(resource).toMatchObject({
        id: before.resource.id,
        key: `retained:${before.resource.keyDigest}`,
        providerUploadId: null,
        contactId: null,
        actor: "erased",
        state: "aborted",
      });
      expect(await coverage(before.certificate.id)).toEqual({ intact: true, current_proof: true });
      return resource;
    }
    async function scriptedLate(
      before: Awaited<ReturnType<typeof retired>>,
      uploadId = before.sessionId,
    ) {
      const observation = { stage: "session" as const, status: 200, uploadId };
      await db().transaction(async (tx) => {
        await requireTransferCapability(tx);
        const [current] = await tx
          .select()
          .from(requests)
          .where(eq(requests.id, before.birth.id))
          .limit(1)
          .for("update");
        if (!current) throw Error("Actual original frame required");
        await tx
          .insert(facts)
          .values({
            requestId: current.id,
            ordinal: current.observationCount + 1,
            facts: observation,
            factsDigest: transferDigest(observation),
          });
        await tx
          .update(requests)
          .set({ observationCount: current.observationCount + 1 })
          .where(eq(requests.id, current.id));
        await projectOriginalMultipartSessionObservation(tx, {
          operationId: before.creation.id,
          callId: before.creator.id,
          requestId: current.id,
          fact: observation,
          late: true,
        });
      });
      await reconcileOriginalMultipartPositivePointer(before.creation.id);
      await reconcileMediaErasureCohorts({ multipartResourceId: before.resource.id });
      return observation;
    }
    async function confirmation(before: Awaited<ReturnType<typeof retired>>) {
      const listed = await listMultipartOperations.call({}, OWNER),
        row = listed.rows.find(
          (value) =>
            value.resource.id === before.resource.id && value.operation?.id === before.removal.id,
        );
      if (!row?.operation || !row.resource.namespace)
        throw Error(
          "Genuine listing must offer the exact original ABORT while preserving CREATE debt",
        );
      expect(
        listed.rows.some(
          (value) =>
            value.operation?.id === before.creation.id && value.operation.state === "unknown",
        ),
      ).toBe(true);
      return {
        resourceId: row.resource.id,
        operationId: row.operation.id,
        expectedWitness: row.witness,
        originalNamespace: row.resource.namespace,
        originalKey: before.key,
        providerUploadId: before.sessionId,
        action: "cleanup" as const,
        providerFinalReference: "fictional-exact-original-idle-rereview",
        providerEvidence:
          "Fresh actual exact session/object reads and two complete provider inventories, never a remote terminal or replacement original finish.",
        stoppedWriterEvidence:
          "Only retained actual first FINs or the exact independently authenticated original stop count; this text supplies neither.",
        confirmation: "ORIGINAL MULTIPART RESOURCE CONFIRMED" as const,
      };
    }
    it("reduces every actual parent locator through its original active erasure worker without another DELETE and preserves all first identities", async () => {
      const before = await retired(),
        work = await queued(before),
        wire = [...provider.calls],
        oldCalls = await db().select().from(calls),
        oldOps = await db().select().from(operations);
      await minimized(before);
      expect(
        (await db().select().from(scopes)).find((row) => row.requestId === work.request.id),
      ).toEqual(work.first);
      expect(
        (await db().select().from(reviews)).find((row) => row.id === before.certificate.id),
      ).toEqual(before.certificate);
      for (const row of await db().select().from(calls)) {
        const old = oldCalls.find((value) => value.id === row.id);
        expect(row.returnedAt).toEqual(old?.returnedAt);
        expect(row.observedAcceptedAt).toEqual(old?.observedAcceptedAt);
        expect(row.stopReceiptId).toEqual(old?.stopReceiptId);
        expect(row.resultDigest).toBe(old?.resultDigest);
      }
      for (const row of await db().select().from(operations)) {
        const old = oldOps.find((value) => value.id === row.id);
        expect(row.writerFinishedAt).toEqual(old?.writerFinishedAt);
        expect(row.providerAcceptedAt).toEqual(old?.providerAcceptedAt);
        expect(row.createBaseline).toEqual(old?.createBaseline);
        expect(row.partBodies).toEqual(old?.partBodies);
        expect(row.partIssue).toEqual(old?.partIssue);
        expect(row.providerUploadId).toBeNull();
        expect(row.observedProviderUploadId).toBeNull();
      }
      const raw = JSON.stringify({
        resources: await db().select().from(resources),
        uploads: await db().select().from(mediaUploads),
        callers: await db().select().from(calls),
        physical: await db().select().from(requests),
        observations: await db().select().from(facts),
        inventories: await db().select().from(inventories),
        pages: await db().select().from(pages),
        entries: await db().select().from(entries),
      });
      expect(raw).not.toContain(before.key);
      expect(raw).not.toContain(before.sessionId);
      expect(provider.calls).toEqual(wire);
      expect(deletes()).toHaveLength(1);
    }, 240000);
    it("refuses a copied worker-shaped object before any reduction or provider request", async () => {
      const before = await retired(),
        work = await queued(before),
        wire = [...provider.calls],
        context: JobExecutionContext = {
          id: work.job.id,
          name: eraseJob,
          attempt: 1,
          signal: new AbortController().signal,
          leaseSeconds: 60,
          heartbeat: async () => true,
          isCancelled: async () => false,
          throwIfCancelled: async () => {},
        };
      await expect(
        db().transaction((tx) =>
          minimizeIdleOriginalMultipart(tx, work.job.data, before.resource.id, context),
        ),
      ).rejects.toThrow("actual installed worker");
      expect((await db().select().from(resources))[0]).toEqual(before.resource);
      expect(provider.calls).toEqual(wire);
    }, 240000);
    it("after actual minimization retains a scripted same-first fact, lists the exact old ABORT and performs fresh READ-only re-review before its original cohort can reduce again", async () => {
      const before = await retired(),
        work = await queued(before);
      await minimized(before);
      const first = before.certificate,
        originalFin = before.creation.writerFinishedAt;
      await scriptedLate(before);
      expect(await coverage(first.id)).toEqual({ intact: true, current_proof: false });
      const input = await confirmation(before);
      expect(await reconcileMultipartOperation.call(input, OWNER)).toEqual({
        ok: true,
        needsCleanup: true,
      });
      const [resource] = await db().select().from(resources);
      expect(resource?.providerUploadId).toBeNull();
      expect(resource?.key).toBe(`retained:${before.resource.keyDigest}`);
      expect(
        (await db().select().from(operations)).find((row) => row.id === before.creation.id)
          ?.writerFinishedAt,
      ).toEqual(originalFin);
      expect((await db().select().from(reviews)).find((row) => row.id === first.id)).toEqual(first);
      expect(
        (await db().select().from(reviews)).filter((row) => row.retirementProof !== null),
      ).toHaveLength(2);
      await reconcileMediaErasureCohorts({ multipartResourceId: before.resource.id });
      await startWorker();
      await eventually(
        async () => !(await db().select().from(facts)).some((row) => row.redactedAt === null),
      );
      await stopJobs();
      expect(
        (await db().select().from(scopes)).find((row) => row.requestId === work.request.id),
      ).toEqual(work.first);
      expect(deletes()).toHaveLength(1);
    }, 240000);
    it("restores current CREATE classification only after genuine raw-before-min READ/two-inventory re-review, preserving its first ACK/FIN", async () => {
      const before = await retired();
      await queued(before);
      await scriptedLate(before);
      expect(
        (await db().select().from(operations)).find((row) => row.id === before.creation.id)?.state,
      ).toBe("unknown");
      const input = await confirmation(before),
        wire = provider.calls.length;
      expect(await reconcileMultipartOperation.call(input, OWNER)).toEqual({
        ok: true,
        needsCleanup: true,
      });
      const creator = (await db().select().from(operations)).find(
        (row) => row.id === before.creation.id,
      );
      expect(creator).toMatchObject({
        state: "accepted",
        providerAcceptedAt: before.creation.providerAcceptedAt,
        writerFinishedAt: before.creation.writerFinishedAt,
        createBaseline: before.creation.createBaseline,
      });
      expect(
        provider.calls.slice(wire).every((row) => row.method === "GET" || row.method === "HEAD"),
      ).toBe(true);
      expect(deletes()).toHaveLength(1);
    }, 120000);
    it("keeps a different late session conflicting, hides the ABORT offer and refuses a previously genuine listing witness before remote I/O", async () => {
      const before = await retired();
      await queued(before);
      await minimized(before);
      await scriptedLate(before);
      const input = await confirmation(before);
      await scriptedLate(before, "fictional-different-original-session");
      const wire = [...provider.calls],
        listed = await listMultipartOperations.call({}, OWNER);
      expect(listed.rows.some((row) => row.operation?.id === before.removal.id)).toBe(false);
      await failure(reconcileMultipartOperation.call(input, OWNER));
      expect(provider.calls).toEqual(wire);
      const [resource] = await db().select().from(resources);
      expect(resource?.providerUploadId).toBeNull();
      expect(resource?.retiredAt).toBeNull();
      expect(
        (await db().select().from(facts)).some(
          (row) =>
            row.facts.uploadId === "fictional-different-original-session" &&
            row.redactedAt === null,
        ),
      ).toBe(true);
      expect(await coverage(before.certificate.id)).toEqual({ intact: true, current_proof: false });
      expect(deletes()).toHaveLength(1);
    }, 240000);
    it("a newly named actual hold blocks the real worker before dedup/minimization and preserves the original raw receipts", async () => {
      const before = await retired(),
        work = await queued(before),
        holdRequest = await createDataRequest.call(
          { contactId: before.contact.id, request: { kind: "erasure" } },
          OWNER,
        );
      await verifyDataRequest.call(
        { id: holdRequest.id, method: "Fictional independent same-subject hold verification" },
        OWNER,
      );
      await addRetentionException.call(
        {
          dataRequestId: holdRequest.id,
          scope: "media.multipartOperations",
          reason: "legal_claim",
          legalBasis: "Fictional preservation hold before actual queued metadata reduction",
        },
        OWNER,
      );
      const wire = [...provider.calls];
      await startWorker();
      await eventually(async () => {
        const [row] = await db().execute<{ state: string }>(
          sql`select state from pgboss.job where id=${work.job.id}::uuid`,
        );
        return row?.state === "retry" || row?.state === "failed";
      });
      await stopJobs();
      expect((await db().select().from(resources))[0]).toEqual(before.resource);
      expect(
        (await db().select().from(dataRequests)).find((row) => row.id === work.request.id)?.status,
      ).not.toBe("completed");
      expect(provider.calls).toEqual(wire);
      expect(
        (await db().select().from(reviews)).find((row) => row.id === before.certificate.id),
      ).toEqual(before.certificate);
    }, 240000);
    it("refuses flag-only early NULL session wipes without the complete exact one-way compact form", async () => {
      const before = await retired();
      await queued(before);
      const wire = [...provider.calls];
      await expect(
        db().transaction(async (tx) => {
          await requireTransferCapability(tx);
          await allowMediaReceiptWrites(tx);
          await tx
            .update(resources)
            .set({ providerUploadId: null })
            .where(eq(resources.id, before.resource.id));
        }),
      ).rejects.toThrow();
      await expect(
        db().transaction(async (tx) => {
          await requireTransferCapability(tx);
          await allowMediaReceiptWrites(tx);
          await tx
            .update(operations)
            .set({ providerUploadId: null })
            .where(eq(operations.id, before.removal.id));
        }),
      ).rejects.toThrow();
      expect((await db().select().from(resources))[0]).toEqual(before.resource);
      expect(provider.calls).toEqual(wire);
      expect(deletes()).toHaveLength(1);
    }, 240000);
    it("checks an ephemeral wrong session candidate against the first digest before genuine READ admission and never refills canonical locators", async () => {
      const before = await retired();
      await queued(before);
      await minimized(before);
      await scriptedLate(before);
      const input = await confirmation(before),
        wire = [...provider.calls],
        oldCertificates = (await db().select().from(reviews)).filter(
          (row) => row.retirementProof !== null,
        );
      await failure(
        reconcileMultipartOperation.call(
          { ...input, providerUploadId: "fictional-not-the-first-session" },
          OWNER,
        ),
      );
      expect(provider.calls).toEqual(wire);
      expect((await db().select().from(resources))[0]?.providerUploadId).toBeNull();
      expect((await db().select().from(resources))[0]?.key).toBe(
        `retained:${before.resource.keyDigest}`,
      );
      expect(
        (await db().select().from(reviews)).filter((row) => row.retirementProof !== null),
      ).toEqual(oldCertificates);
      expect(await coverage(before.certificate.id)).toEqual({ intact: true, current_proof: false });
    }, 240000);
  },
);

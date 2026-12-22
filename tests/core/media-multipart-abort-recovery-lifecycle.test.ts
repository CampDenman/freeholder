// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on fresh migration100 PostgreSQL 2026-11-15 with fresh human shared
// services, managed SDK and synthetic AWS TCP; no credential ingress/host stop.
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
  mediaMultipartOperations as operations,
  mediaMultipartResources as resources,
} from "@/core/media/multipart/multipart-schema";
import {
  mediaStorageTransferCalls as calls,
  mediaStorageTransferReviews as reviews,
} from "@/core/media/transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as facts,
} from "@/core/media/transfer/transfer-request-schema";
import { mediaStorageProviderInventories as inventories } from "@/core/media/transfer/transfer-inventory-schema";
import { mediaObjects } from "@/core/media/schema";
import { multipartAbortRecoveryProvider } from "../helpers/media-multipart-abort-recovery-provider";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const bytes = 64;
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
describe.runIf(hasDatabase)(
  "genuine verification-only original idle ABORT review (complete capabilities dependent)",
  () => {
    let provider: Awaited<ReturnType<typeof multipartAbortRecoveryProvider>>,
      running: Promise<unknown>[];
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [capability] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null and to_regprocedure('freeholder_media_original_part_capability_v1()') is not null as present`,
      );
      if (capability?.present !== true)
        throw Error(
          "Prepared original ABORT review requires genuine complete capabilities; no fixture publisher or context.",
        );
    }, 60000);
    beforeEach(async () => {
      running = [];
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "original-abort-owner@example.test", role: "owner" });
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
      provider?.releaseAll();
      await Promise.allSettled(running ?? []);
      await provider?.close();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      resetEnvForTests();
      resetStorageForTests();
    });
    afterAll(closeDb);
    async function selected() {
      const operation = (await db().select().from(operations)).find((row) => row.kind === "abort"),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === operation?.id && row.kind === "multipart_abort",
        ),
        [resource] = await db().select().from(resources);
      if (!operation || !caller || !resource) throw Error("Actual original ABORT required");
      return { operation, caller, resource };
    }
    async function confirmation() {
      const listed = await listMultipartOperations.call({}, OWNER),
        row = listed.rows.find((value) => value.operation?.kind === "abort");
      if (!row?.operation || !row.resource.namespace)
        throw Error("Actual original unresolved ABORT required");
      return {
        resourceId: row.resource.id,
        operationId: row.operation.id,
        expectedWitness: row.witness,
        originalNamespace: row.resource.namespace,
        action: "cleanup" as const,
        providerFinalReference: "fictional-monotonic-original-abort",
        providerEvidence:
          "Every original creator locally closed, permanent original key fence and fresh exact-session/object absence with both complete inventories.",
        stoppedWriterEvidence:
          "Written claims cannot supply closure. Actual original FINs or an exact independently verified executor receipt are mandatory.",
        confirmation: "ORIGINAL MULTIPART RESOURCE CONFIRMED" as const,
      };
    }
    async function unknown() {
      const upload = await beginUpload.call(
        { filename: "original.pdf", contentType: "application/pdf", bytes },
        OWNER,
      );
      provider.loseNextAbortResponse();
      await failure(abortUpload.call({ id: upload.id }, OWNER));
      const original = await selected();
      expect(original.operation.providerAcceptedAt).toBeNull();
      expect(original.operation.writerFinishedAt).toBeInstanceOf(Date);
      expect(original.resource.retiredAt).toBeNull();
      return { upload, ...original };
    }
    const deletes = () => provider.calls.filter((call) => call.method === "DELETE");
    it("reviews actual lost ABORT reply from fresh full absence with no new DELETE or invented first ACK/FIN/result", async () => {
      const before = await unknown(),
        physical = await db().select().from(requests).where(eq(requests.callId, before.caller.id)),
        observed = await db().select().from(facts);
      expect(await reconcileMultipartOperation.call(await confirmation(), OWNER)).toEqual({
        ok: true,
        needsCleanup: true,
      });
      const after = await selected(),
        [review] = await db().select().from(reviews),
        [inventory] = await db().select().from(inventories);
      expect(after.resource.state).toBe("aborted");
      expect(after.resource.retiredAt).toBeInstanceOf(Date);
      expect(after.operation.providerAcceptedAt).toBeNull();
      expect(after.operation.writerFinishedAt).toEqual(before.operation.writerFinishedAt);
      expect(after.caller).toMatchObject({
        id: before.caller.id,
        state: "stopped",
        returnedAt: before.caller.returnedAt,
        resultDigest: before.caller.resultDigest,
        observedAcceptedAt: null,
        runtimeIdentity: before.caller.runtimeIdentity,
      });
      expect(review).toMatchObject({
        callId: before.caller.id,
        multipartOperationId: before.operation.id,
        outcome: "retired",
        permitsRetry: false,
        stopDrainId: null,
        inventoryId: inventory!.id,
      });
      expect(inventory).toMatchObject({
        purpose: "retirement",
        state: "complete",
        multipartOperationId: before.operation.id,
      });
      expect(inventory?.firstDigest).toBe(inventory?.confirmedDigest);
      for (const row of physical) {
        const retained = (await db().select().from(requests)).find(
          (actual) => actual.id === row.id,
        );
        expect(retained?.descriptor).toEqual(row.descriptor);
        expect(retained?.tokenDigest).toBe(row.tokenDigest);
        expect(retained?.runtimeIdentity).toEqual(row.runtimeIdentity);
        expect(retained?.returnedAt).toEqual(row.returnedAt);
      }
      for (const row of observed)
        expect((await db().select().from(facts)).find((actual) => actual.id === row.id)).toEqual(
          row,
        );
      expect(await db().select().from(mediaObjects)).toEqual([]);
      expect(deletes()).toHaveLength(1);
      expect(await abortUpload.call({ id: before.upload.id }, OWNER)).toEqual({ ok: true });
      expect(deletes()).toHaveLength(1);
    }, 60000);
    it("refuses full provider inventory with retained versions despite session/object404 and preserves original unknown receipt", async () => {
      provider.retainVersionAfterAbort();
      const before = await unknown();
      await failure(reconcileMultipartOperation.call(await confirmation(), OWNER));
      expect(await selected()).toEqual({
        operation: before.operation,
        caller: before.caller,
        resource: before.resource,
      });
      expect(await db().select().from(reviews)).toEqual([]);
      expect((await db().select().from(inventories)).every((row) => row.state !== "complete")).toBe(
        true,
      );
      expect(deletes()).toHaveLength(1);
    }, 60000);
    it("uses a new real verification after independent fictional provider retention removal without refilling the first failed inventory or replaying ABORT", async () => {
      provider.retainVersionAfterAbort();
      const before = await unknown();
      await failure(reconcileMultipartOperation.call(await confirmation(), OWNER));
      const first = await db().select().from(inventories);
      expect(first.length).toBeGreaterThan(0);
      provider.clearRetainedVersions();
      expect(await reconcileMultipartOperation.call(await confirmation(), OWNER)).toEqual({
        ok: true,
        needsCleanup: true,
      });
      const after = await selected();
      expect(after.resource.retiredAt).toBeInstanceOf(Date);
      expect(after.operation.providerAcceptedAt).toBeNull();
      expect(after.operation.writerFinishedAt).toEqual(before.operation.writerFinishedAt);
      for (const header of first)
        expect((await db().select().from(inventories)).find((row) => row.id === header.id)).toEqual(
          header,
        );
      expect(deletes()).toHaveLength(1);
    }, 120000);
    it("refuses a real paused original ABORT before fresh I/O then preserves the original authentic successful continuation", async () => {
      const upload = await beginUpload.call(
          { filename: "paused.pdf", contentType: "application/pdf", bytes },
          OWNER,
        ),
        gate = provider.pauseNextAbort(),
        pending = abortUpload.call({ id: upload.id }, OWNER);
      running.push(pending);
      await gate.started;
      try {
        const before = await selected(),
          wire = [...provider.calls];
        expect(before.caller.returnedAt).toBeNull();
        expect(before.operation.writerFinishedAt).toBeNull();
        await failure(reconcileMultipartOperation.call(await confirmation(), OWNER));
        expect(await selected()).toEqual(before);
        expect(provider.calls).toEqual(wire);
        expect(await db().select().from(reviews)).toEqual([]);
        expect(await db().select().from(inventories)).toEqual([]);
      } finally {
        gate.release();
      }
      expect(await pending).toEqual({ ok: true });
      expect(deletes()).toHaveLength(1);
    }, 60000);
    it("refuses another original namespace before actual provider reads and keeps every original receipt", async () => {
      const before = await unknown(),
        input = await confirmation(),
        wire = [...provider.calls];
      await failure(
        reconcileMultipartOperation.call({ ...input, originalNamespace: "f".repeat(64) }, OWNER),
      );
      expect(await selected()).toEqual({
        operation: before.operation,
        caller: before.caller,
        resource: before.resource,
      });
      expect(provider.calls).toEqual(wire);
      expect(await db().select().from(reviews)).toEqual([]);
      expect(await db().select().from(inventories)).toEqual([]);
    }, 60000);
    it("refuses a scoped key actor despite owner role and exact original identifiers before provider reads or retired review", async () => {
      const before = await unknown(),
        wire = [...provider.calls];
      await failure(
        reconcileMultipartOperation.call(await confirmation(), {
          ...OWNER,
          keyScopes: ["media.*"],
        }),
      );
      expect(await selected()).toEqual({
        operation: before.operation,
        caller: before.caller,
        resource: before.resource,
      });
      expect(provider.calls).toEqual(wire);
      expect(await db().select().from(reviews)).toEqual([]);
      expect(await db().select().from(inventories)).toEqual([]);
    }, 60000);
  },
);

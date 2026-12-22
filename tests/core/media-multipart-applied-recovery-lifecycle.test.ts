// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on fresh migration99 PostgreSQL 2026-11-15 with real shared services,
// SDK/browser PUT and synthetic AWS TCP; no provider account/host-stop/erasure claim.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { ready } from "@/core/runtime";
import { stopJobs } from "@/core/jobs";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests } from "@/adapters/storage";
import {
  beginUpload,
  declareUploadParts,
  signUploadParts,
  completeUpload,
} from "@/core/media/service";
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
import { mediaObjectWrites } from "@/core/media/writes/write-schema";
import { multipartRecoveryProvider } from "../helpers/media-multipart-recovery-provider";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const body = new TextEncoder().encode("%PDF-1.4\nFictional original unknown COMPLETE\n%%EOF\n"),
  sha256 = createHash("sha256").update(body).digest("hex"),
  parts = [{ partNumber: 1, bytes: body.length, sha256 }];
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
describe.runIf(hasDatabase)(
  "genuine tracked unknown COMPLETE applied review (full capabilities dependent)",
  () => {
    let provider: Awaited<ReturnType<typeof multipartRecoveryProvider>>,
      running: Promise<unknown>[];
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [capability] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null and to_regprocedure('freeholder_media_original_part_capability_v1()') is not null as present`,
      );
      if (capability?.present !== true)
        throw Error(
          "Prepared unknown-COMPLETE controls require both real completed capabilities; no fixture flag/context may supply them.",
        );
    }, 60000);
    beforeEach(async () => {
      running = [];
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "unknown-complete-owner@example.test", role: "owner" });
      provider = await multipartRecoveryProvider();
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
    async function uploaded() {
      const upload = await beginUpload.call(
        { filename: "original.pdf", contentType: "application/pdf", bytes: body.length },
        OWNER,
      );
      await declareUploadParts.call({ id: upload.id, parts }, OWNER);
      const signed = await signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER),
        part = signed.parts[0];
      if (!part) throw Error("Actual original signed part required");
      const response = await fetch(part.url, { method: part.method, headers: part.headers, body });
      expect(response.status).toBe(200);
      const etag = response.headers.get("etag");
      if (!etag) throw Error("Actual provider part ETag required");
      return { upload, receipts: [{ partNumber: 1, etag }] };
    }
    async function confirmation() {
      const listed = await listMultipartOperations.call({}, OWNER),
        row = listed.rows.find((row) => row.operation?.kind === "complete");
      if (!row?.operation || !row.resource.namespace)
        throw Error("Actual original unknown completion required");
      return {
        resourceId: row.resource.id,
        operationId: row.operation.id,
        expectedWitness: row.witness,
        originalNamespace: row.resource.namespace,
        action: "applied" as const,
        providerFinalReference: "fictional-original-complete-recovery",
        providerEvidence:
          "Actual fictional private TCP: exact original CREATE nonce and full original part bytes plus two complete provider inventories.",
        stoppedWriterEvidence:
          "This statement is not stop proof. Only genuine originating caller/request FINs or an actual independently verified executor receipt may establish local closure.",
        confirmation: "ORIGINAL MULTIPART RESOURCE CONFIRMED" as const,
      };
    }
    async function unknown() {
      const prepared = await uploaded();
      provider.loseNextCompleteResponse();
      await failure(
        completeUpload.call({ id: prepared.upload.id, parts: prepared.receipts }, OWNER),
      );
      const operation = (await db().select().from(operations)).find(
        (row) => row.kind === "complete",
      );
      if (!operation) throw Error("Actual unknown original COMPLETE required");
      expect(operation.providerAcceptedAt).toBeNull();
      expect(operation.writerFinishedAt).toBeInstanceOf(Date);
      return { ...prepared, operation };
    }
    const completionPosts = () =>
      provider.calls.filter(
        (call) => call.method === "POST" && new URLSearchParams(call.query).has("uploadId"),
      );
    it("recovers the original session object from fresh part-bound bytes/two inventories and permits canonical completion without another POST or invented ACK/FIN", async () => {
      const { upload, receipts, operation } = await unknown(),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === operation.id,
        ),
        originalRequests = await db()
          .select()
          .from(requests)
          .where(eq(requests.callId, caller!.id)),
        originalFacts = await db().select().from(facts);
      expect(await reconcileMultipartOperation.call(await confirmation(), OWNER)).toEqual({
        ok: true,
        needsCleanup: true,
      });
      const after = (await db().select().from(calls)).find((row) => row.id === caller!.id),
        saved = (await db().select().from(operations)).find((row) => row.id === operation.id),
        [review] = await db().select().from(reviews),
        [inventory] = await db().select().from(inventories),
        [receipt] = await db().select().from(mediaObjectWrites),
        [resource] = await db().select().from(resources);
      expect(after).toMatchObject({
        id: caller!.id,
        state: "stopped",
        returnedAt: caller!.returnedAt,
        resultDigest: caller!.resultDigest,
        resultRevision: caller!.resultRevision,
        observedAcceptedAt: null,
        runtimeIdentity: caller!.runtimeIdentity,
      });
      expect(saved?.providerAcceptedAt).toBeNull();
      expect(saved?.writerFinishedAt).toEqual(operation.writerFinishedAt);
      expect(saved?.parts).toEqual(operation.parts);
      expect(review).toMatchObject({
        multipartOperationId: operation.id,
        objectId: null,
        objectReceiptId: null,
        callId: caller!.id,
        outcome: "applied",
        permitsRetry: false,
        stopDrainId: null,
        inventoryId: inventory!.id,
      });
      expect(inventory).toMatchObject({
        multipartOperationId: operation.id,
        state: "complete",
        purpose: "recovery",
        planId: null,
        objectReceiptId: null,
      });
      expect(inventory?.firstDigest).toBe(inventory?.confirmedDigest);
      expect(receipt).toMatchObject({
        sha256,
        bytes: body.length,
        observedAcceptedAt: null,
        writerRuntimeId: operation.writerRuntimeId,
        writerFinishedAt: operation.writerFinishedAt,
      });
      expect(resource?.retiredAt).toBeNull();
      for (const original of originalRequests) {
        const retained = (await db().select().from(requests)).find((row) => row.id === original.id);
        expect(retained?.descriptor).toEqual(original.descriptor);
        expect(retained?.tokenDigest).toBe(original.tokenDigest);
        expect(retained?.returnedAt).toEqual(original.returnedAt);
      }
      for (const original of originalFacts)
        expect((await db().select().from(facts)).find((row) => row.id === original.id)).toEqual(
          original,
        );
      expect((await completeUpload.call({ id: upload.id, parts: receipts }, OWNER)).ok).toBe(true);
      expect(completionPosts()).toHaveLength(1);
      expect(provider.calls.filter((call) => call.method === "DELETE")).toEqual([]);
      const [closed] = await db().execute<{ closed: boolean }>(
        sql`select freeholder_media_multipart_issued_authorities_closed(${resource!.namespace}) as closed`,
      );
      expect(closed?.closed).toBe(false);
    }, 60000);
    it("refuses identical current bytes with another CREATE nonce and preserves the original unknown receipt/caller", async () => {
      const { operation } = await unknown(),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === operation.id,
        );
      for (const [key, value] of provider.objects)
        provider.objects.set(key, {
          ...value,
          requestId: randomUUID(),
          requestToken: "fictional-unrelated-private-original-token",
        });
      await failure(reconcileMultipartOperation.call(await confirmation(), OWNER));
      expect((await db().select().from(operations)).find((row) => row.id === operation.id)).toEqual(
        operation,
      );
      expect((await db().select().from(calls)).find((row) => row.id === caller!.id)).toEqual(
        caller,
      );
      expect(await db().select().from(reviews)).toEqual([]);
      expect(await db().select().from(inventories)).toEqual([]);
      expect(await db().select().from(mediaObjectWrites)).toEqual([]);
      expect(completionPosts()).toHaveLength(1);
      expect(provider.objects.size).toBe(1);
    }, 60000);
    it("refuses retained original session debris instead of treating current object bytes or NoSuchUpload as terminal proof", async () => {
      provider.retainOriginalSession();
      const { operation } = await unknown(),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === operation.id,
        );
      await failure(reconcileMultipartOperation.call(await confirmation(), OWNER));
      expect((await db().select().from(operations)).find((row) => row.id === operation.id)).toEqual(
        operation,
      );
      expect((await db().select().from(calls)).find((row) => row.id === caller!.id)).toEqual(
        caller,
      );
      expect(await db().select().from(reviews)).toEqual([]);
      expect(await db().select().from(mediaObjectWrites)).toEqual([]);
      expect((await db().select().from(inventories)).every((row) => row.state !== "complete")).toBe(
        true,
      );
      expect(completionPosts()).toHaveLength(1);
      expect(provider.calls.filter((call) => call.method === "DELETE")).toEqual([]);
    }, 60000);
    it("refuses a real paused original COMPLETE before fresh I/O despite written stopped-writer assertions, then preserves its actual successful continuation", async () => {
      const { upload, receipts } = await uploaded(),
        gate = provider.pauseNextComplete(),
        completing = completeUpload.call({ id: upload.id, parts: receipts }, OWNER);
      running.push(completing);
      await gate.started;
      try {
        const input = await confirmation(),
          before = [...provider.calls];
        await failure(reconcileMultipartOperation.call(input, OWNER));
        expect(provider.calls).toEqual(before);
        expect(await db().select().from(reviews)).toEqual([]);
        expect(await db().select().from(inventories)).toEqual([]);
        const original = (await db().select().from(operations)).find(
          (row) => row.kind === "complete",
        );
        expect(original?.writerFinishedAt).toBeNull();
        expect(
          (await db().select().from(calls)).find((row) => row.multipartOperationId === original?.id)
            ?.returnedAt,
        ).toBeNull();
      } finally {
        gate.release();
      }
      expect((await completing).ok).toBe(true);
      expect(completionPosts()).toHaveLength(1);
    }, 60000);
    it("refuses a scoped API actor before provider reads/reviews even with owner role and actual original identifiers", async () => {
      await unknown();
      const input = await confirmation(),
        before = [...provider.calls];
      await failure(reconcileMultipartOperation.call(input, { ...OWNER, keyScopes: ["media.*"] }));
      expect(provider.calls).toEqual(before);
      expect(await db().select().from(reviews)).toEqual([]);
      expect(await db().select().from(inventories)).toEqual([]);
      expect(await db().select().from(mediaObjectWrites)).toEqual([]);
    }, 60000);
  },
);

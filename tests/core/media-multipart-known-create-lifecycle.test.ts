// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on fresh migration99 PostgreSQL 2026-11-15 with genuine shared
// services and managed SDK/synthetic AWS TCP; no fabricated context or host stop.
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
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import { multipartKnownCreateProvider } from "../helpers/media-multipart-known-create-provider";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const body = new TextEncoder().encode("%PDF-1.4\nFictional known original CREATE\n%%EOF\n"),
  sha256 = createHash("sha256").update(body).digest("hex"),
  parts = [{ partNumber: 1, bytes: body.length, sha256 }];
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
describe.runIf(hasDatabase)(
  "genuine retained-first-ACK CREATE recovery (full capabilities dependent)",
  () => {
    let provider: Awaited<ReturnType<typeof multipartKnownCreateProvider>>,
      running: Promise<unknown>[],
      release: undefined | (() => void);
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [capability] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null and to_regprocedure('freeholder_media_original_part_capability_v1()') is not null as present`,
      );
      if (capability?.present !== true)
        throw Error(
          "Prepared known-CREATE controls require both genuinely completed capabilities, never a fixture flag/context.",
        );
    }, 60000);
    beforeEach(async () => {
      running = [];
      release = undefined;
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "known-create-owner@example.test", role: "owner" });
      provider = await multipartKnownCreateProvider();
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
      release?.();
      provider?.releaseAll();
      await Promise.allSettled(running ?? []);
      await provider?.close();
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      resetEnvForTests();
      resetStorageForTests();
    });
    afterAll(closeDb);
    async function original() {
      const [resource] = await db().select().from(resources),
        operation = (await db().select().from(operations)).find((row) => row.kind === "create"),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === operation?.id && row.kind === "multipart_create",
        );
      if (!resource || !operation || !caller)
        throw Error("Actual original CREATE resource/caller required");
      return { resource, operation, caller };
    }
    async function confirmation() {
      const listed = await listMultipartOperations.call({}, OWNER),
        row = listed.rows.find((row) => row.operation?.kind === "create");
      if (!row?.operation || !row.resource.namespace)
        throw Error("Actual original CREATE required");
      return {
        resourceId: row.resource.id,
        operationId: row.operation.id,
        expectedWitness: row.witness,
        originalNamespace: row.resource.namespace,
        action: "applied" as const,
        providerFinalReference: "fictional-original-create-first-ack",
        providerEvidence:
          "Actual original full XML ACK and UploadId; genuine original FINs, exact empty session inspection and two complete provider inventories.",
        stoppedWriterEvidence:
          "Written evidence never replaces real original FIN or an independently valid exact executor stop.",
        confirmation: "ORIGINAL MULTIPART RESOURCE CONFIRMED" as const,
      };
    }
    async function knownFailure() {
      const direct = storage().directMultipart;
      if (!direct) throw Error("Actual managed multipart adapter required");
      const create = direct.create.bind(direct);
      vi.spyOn(direct, "create").mockImplementationOnce(async (...args) => {
        await create(...args);
        throw Error(
          "Fictional local projection failure after the real first CREATE acknowledgement",
        );
      });
      await failure(
        beginUpload.call(
          { filename: "original.pdf", contentType: "application/pdf", bytes: body.length },
          OWNER,
        ),
      );
      const value = await original();
      expect(value.operation.providerAcceptedAt).toBeInstanceOf(Date);
      expect(value.operation.writerFinishedAt).toBeInstanceOf(Date);
      expect(value.resource.providerUploadId).toBe(value.operation.observedProviderUploadId);
      expect(value.caller.resultDigest).toBe(transferDigest({ failed: true }));
      return value;
    }
    const createPosts = () =>
      provider.calls.filter(
        (call) => call.method === "POST" && new URLSearchParams(call.query).has("uploads"),
      );
    it("reviews only its first ACKed session then genuinely declares/signs/uploads/completes without another CREATE or rewriting first results", async () => {
      const before = await knownFailure(),
        physical = await db()
          .select()
          .from(requests)
          .where(eq(requests.callId, before.caller.id))
          .orderBy(requests.id),
        observed = await db().select().from(facts);
      expect(await reconcileMultipartOperation.call(await confirmation(), OWNER)).toEqual({
        ok: true,
        needsCleanup: true,
      });
      const after = await original(),
        [review] = await db().select().from(reviews),
        [inventory] = await db().select().from(inventories);
      expect(after.caller).toMatchObject({
        id: before.caller.id,
        state: "stopped",
        returnedAt: before.caller.returnedAt,
        resultDigest: before.caller.resultDigest,
        runtimeIdentity: before.caller.runtimeIdentity,
        observedAcceptedAt: before.caller.observedAcceptedAt,
      });
      expect(after.operation.providerAcceptedAt).toEqual(before.operation.providerAcceptedAt);
      expect(after.operation.writerFinishedAt).toEqual(before.operation.writerFinishedAt);
      expect(after.operation.createBaseline).toEqual(before.operation.createBaseline);
      expect(after.resource.providerUploadId).toBe(before.resource.providerUploadId);
      expect(after.resource.retiredAt).toBeNull();
      expect(review).toMatchObject({
        callId: before.caller.id,
        multipartOperationId: before.operation.id,
        outcome: "applied",
        permitsRetry: false,
        stopDrainId: null,
        inventoryId: inventory!.id,
      });
      expect(inventory).toMatchObject({
        state: "complete",
        multipartOperationId: before.operation.id,
        planId: null,
        objectReceiptId: null,
      });
      expect(inventory?.firstDigest).toBe(inventory?.confirmedDigest);
      expect(await db().select().from(mediaObjectWrites)).toEqual([]);
      expect(
        await db()
          .select()
          .from(requests)
          .where(eq(requests.callId, before.caller.id))
          .orderBy(requests.id),
      ).toEqual(physical);
      for (const fact of observed)
        expect((await db().select().from(facts)).find((row) => row.id === fact.id)).toEqual(fact);
      await declareUploadParts.call({ id: after.resource.uploadId, parts }, OWNER);
      const signed = await signUploadParts.call(
          { id: after.resource.uploadId, partNumbers: [1] },
          OWNER,
        ),
        part = signed.parts[0];
      if (!part) throw Error("Actual original signed part required");
      const response = await fetch(part.url, { method: part.method, headers: part.headers, body });
      expect(response.status).toBe(200);
      const etag = response.headers.get("etag");
      if (!etag) throw Error("Actual provider ETag required");
      expect(
        (
          await completeUpload.call(
            { id: after.resource.uploadId, parts: [{ partNumber: 1, etag }] },
            OWNER,
          )
        ).ok,
      ).toBe(true);
      expect(createPosts()).toHaveLength(1);
      expect((await original()).caller.resultDigest).toBe(before.caller.resultDigest);
      expect((await original()).operation.writerFinishedAt).toEqual(
        before.operation.writerFinishedAt,
      );
      const [completed] = await db().select().from(resources);
      expect(completed?.retiredAt).toBeNull();
      expect(provider.calls.filter((call) => call.method === "DELETE")).toEqual([]);
    }, 60000);
    it("refuses a lost CREATE reply despite a genuine singleton session and never fills unknown UploadId from enumeration", async () => {
      provider.loseNextCreateResponse();
      await failure(
        beginUpload.call(
          { filename: "lost.pdf", contentType: "application/pdf", bytes: body.length },
          OWNER,
        ),
      );
      const before = await original(),
        wire = [...provider.calls];
      expect(before.resource.providerUploadId).toBeNull();
      expect(before.operation.providerAcceptedAt).toBeNull();
      await failure(reconcileMultipartOperation.call(await confirmation(), OWNER));
      expect(await original()).toEqual(before);
      expect(provider.calls).toEqual(wire);
      expect(await db().select().from(reviews)).toEqual([]);
      expect(await db().select().from(inventories)).toEqual([]);
      expect(createPosts()).toHaveLength(1);
    }, 60000);
    it("refuses a real still-active original caller after physical ACK/empty session and permits only its authentic later failure/review", async () => {
      const direct = storage().directMultipart;
      if (!direct) throw Error("Actual original adapter required");
      const create = direct.create.bind(direct);
      let entered!: () => void;
      const started = new Promise<void>((resolve) => {
          entered = resolve;
        }),
        gate = new Promise<void>((resolve) => {
          release = resolve;
        });
      vi.spyOn(direct, "create").mockImplementationOnce(async (...args) => {
        await create(...args);
        entered();
        await gate;
        throw Error("Fictional late local failure after actual CREATE");
      });
      const pending = failure(
        beginUpload.call(
          { filename: "paused.pdf", contentType: "application/pdf", bytes: body.length },
          OWNER,
        ),
      );
      running.push(pending);
      await started;
      try {
        const before = await original(),
          wire = [...provider.calls];
        expect(before.caller.returnedAt).toBeNull();
        expect(before.operation.writerFinishedAt).toBeNull();
        await failure(reconcileMultipartOperation.call(await confirmation(), OWNER));
        expect(await original()).toEqual(before);
        expect(provider.calls).toEqual(wire);
        expect(await db().select().from(reviews)).toEqual([]);
      } finally {
        release?.();
      }
      await pending;
      expect(await reconcileMultipartOperation.call(await confirmation(), OWNER)).toEqual({
        ok: true,
        needsCleanup: true,
      });
      expect(createPosts()).toHaveLength(1);
    }, 60000);
    it("refuses actual reported untracked parts without reopening, retiring, deleting or changing original receipts", async () => {
      const before = await knownFailure();
      provider.reportExtraPart();
      await failure(reconcileMultipartOperation.call(await confirmation(), OWNER));
      expect(await original()).toEqual(before);
      expect(await db().select().from(reviews)).toEqual([]);
      expect(await db().select().from(inventories)).toEqual([]);
      expect(await db().select().from(mediaObjectWrites)).toEqual([]);
      expect(createPosts()).toHaveLength(1);
      expect(provider.calls.filter((call) => call.method === "DELETE")).toEqual([]);
    }, 60000);
    it("refuses a scoped key actor before any provider read/review even with actual owner role and original identifiers", async () => {
      const before = await knownFailure(),
        wire = [...provider.calls];
      await failure(
        reconcileMultipartOperation.call(await confirmation(), {
          ...OWNER,
          keyScopes: ["media.*"],
        }),
      );
      expect(provider.calls).toEqual(wire);
      expect(await original()).toEqual(before);
      expect(await db().select().from(reviews)).toEqual([]);
      expect(await db().select().from(inventories)).toEqual([]);
    }, 60000);
  },
);

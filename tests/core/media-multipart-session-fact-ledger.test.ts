// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on fresh migration97 PostgreSQL 2026-11-15. Genuine CREATE/TCP
// establishes original rows; scripted callback facts test the real ledger only.
// They do NOT claim actual additional provider ACK, credential ingress or account acceptance.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { ready } from "@/core/runtime";
import { stopJobs } from "@/core/jobs";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests } from "@/adapters/storage";
import type { TransferRequestObservation } from "../../scripts/media-transfer.mjs";
import { beginUpload } from "@/core/media/service";
import {
  mediaMultipartOperations as operations,
  mediaMultipartResources as resources,
} from "@/core/media/multipart/multipart-schema";
import { mediaStorageTransferCalls as calls } from "@/core/media/transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as observations,
} from "@/core/media/transfer/transfer-request-schema";
import { mediaObjects } from "@/core/media/schema";
import {
  projectOriginalMultipartSessionObservation,
  reconcileOriginalMultipartPositivePointer,
} from "@/core/media/multipart/multipart-session-observation";
import { requireTransferCapability } from "@/core/media/transfer/transfer-authority";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import { multipartAbortRecoveryProvider } from "../helpers/media-multipart-abort-recovery-provider";
import { closeDb, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
describe.runIf(hasDatabase)(
  "real original multipart protocol ledger with scripted additional facts",
  () => {
    let provider: Awaited<ReturnType<typeof multipartAbortRecoveryProvider>>;
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [capability] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null as present`,
      );
      if (capability?.present !== true)
        throw Error(
          "Prepared ledger controls require the genuinely completed request capability; no fixture flag/context.",
        );
    }, 60000);
    beforeEach(async () => {
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "session-ledger-owner@example.test", role: "owner" });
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
    async function original() {
      await beginUpload.call(
        { filename: "original.pdf", contentType: "application/pdf", bytes: 64 },
        OWNER,
      );
      const [resource] = await db().select().from(resources),
        [operation] = await db().select().from(operations),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === operation?.id && row.kind === "multipart_create",
        ),
        request = (await db().select().from(requests)).find(
          (row) => row.callId === caller?.id && row.descriptor.kind === "multipart.create",
        );
      if (!resource || !operation || !caller || !request)
        throw Error("Actual first managed CREATE required");
      return { resource, operation, caller, request };
    }
    async function append(
      before: Awaited<ReturnType<typeof original>>,
      fact: TransferRequestObservation,
    ) {
      return db().transaction(async (tx) => {
        await requireTransferCapability(tx);
        const [current] = await tx
          .select()
          .from(requests)
          .where(eq(requests.id, before.request.id))
          .limit(1)
          .for("update");
        if (!current) throw Error("Actual original physical frame missing");
        const [saved] = await tx
          .insert(observations)
          .values({
            requestId: current.id,
            ordinal: current.observationCount + 1,
            facts: fact,
            factsDigest: transferDigest(fact),
          })
          .returning();
        await tx
          .update(requests)
          .set({ observationCount: current.observationCount + 1 })
          .where(eq(requests.id, current.id));
        const projection = await projectOriginalMultipartSessionObservation(tx, {
          operationId: before.operation.id,
          callId: before.caller.id,
          requestId: current.id,
          fact,
          late: true,
        });
        return { saved, projection };
      });
    }
    it("retains a conflicting additional scripted positive before projection and preserves first canonical identity/ACK/FIN/results", async () => {
      const before = await original(),
        fact: TransferRequestObservation = {
          stage: "session",
          status: 200,
          uploadId: "scripted-conflicting-provider-session",
        },
        result = await append(before, fact),
        [resource] = await db().select().from(resources),
        [operation] = await db().select().from(operations),
        caller = (await db().select().from(calls)).find((row) => row.id === before.caller.id),
        request = (await db().select().from(requests)).find((row) => row.id === before.request.id);
      expect(result.projection.conflicting).toBe(true);
      expect(result.saved?.facts).toEqual(fact);
      expect(resource).toMatchObject({
        id: before.resource.id,
        state: "unknown",
        providerUploadId: before.resource.providerUploadId,
        retiredAt: null,
      });
      expect(operation).toMatchObject({
        id: before.operation.id,
        state: "unknown",
        observedProviderUploadId: before.operation.observedProviderUploadId,
        providerAcceptedAt: before.operation.providerAcceptedAt,
        writerRuntimeId: before.operation.writerRuntimeId,
        writerFinishedAt: before.operation.writerFinishedAt,
      });
      expect(caller).toMatchObject({
        id: before.caller.id,
        state: "unknown",
        returnedAt: before.caller.returnedAt,
        resultDigest: before.caller.resultDigest,
        observedAcceptedAt: before.caller.observedAcceptedAt,
        runtimeIdentity: before.caller.runtimeIdentity,
      });
      expect(request?.descriptor).toEqual(before.request.descriptor);
      expect(request?.tokenDigest).toBe(before.request.tokenDigest);
      expect(request?.returnedAt).toEqual(before.request.returnedAt);
      expect(request?.state).toBe("unknown");
    }, 60000);
    it("keeps the committed additional fact when post-commit conflicting pointer recovery refuses", async () => {
      const before = await original(),
        fact: TransferRequestObservation = {
          stage: "accepted",
          status: 200,
          uploadId: "scripted-unrelated-session",
        },
        result = await append(before, fact),
        pointers = await db().select().from(mediaObjects);
      expect(await reconcileOriginalMultipartPositivePointer(before.operation.id)).toBe(false);
      expect(
        (await db().select().from(observations)).find((row) => row.id === result.saved!.id)?.facts,
      ).toEqual(fact);
      expect(await db().select().from(mediaObjects)).toEqual(pointers);
      expect((await db().select().from(resources))[0]?.providerUploadId).toBe(
        before.resource.providerUploadId,
      );
    }, 60000);
    it("projects the same additional scripted late identity without rewriting first receipts or replacing its exact original pointer", async () => {
      const before = await original(),
        fact: TransferRequestObservation = {
          stage: "session",
          status: 200,
          uploadId: before.resource.providerUploadId!,
        },
        pointers = await db().select().from(mediaObjects),
        result = await append(before, fact);
      expect(result.projection.conflicting).toBe(false);
      expect(await reconcileOriginalMultipartPositivePointer(before.operation.id)).toBe(true);
      expect(await db().select().from(mediaObjects)).toEqual(pointers);
      expect((await db().select().from(operations))[0]?.writerFinishedAt).toEqual(
        before.operation.writerFinishedAt,
      );
      expect((await db().select().from(operations))[0]?.providerAcceptedAt).toEqual(
        before.operation.providerAcceptedAt,
      );
      expect(
        (await db().select().from(calls)).find((row) => row.id === before.caller.id)?.resultDigest,
      ).toBe(before.caller.resultDigest);
    }, 60000);
    it("refuses a projection without its actually retained matching immutable observation", async () => {
      const before = await original(),
        fact: TransferRequestObservation = {
          stage: "session",
          status: 200,
          uploadId: "scripted-not-retained",
        },
        rows = await db().select().from(observations);
      await expect(
        db().transaction(async (tx) => {
          await requireTransferCapability(tx);
          await projectOriginalMultipartSessionObservation(tx, {
            operationId: before.operation.id,
            callId: before.caller.id,
            requestId: before.request.id,
            fact,
            late: true,
          });
        }),
      ).rejects.toThrow("before projecting");
      expect(await db().select().from(observations)).toEqual(rows);
      expect((await db().select().from(resources))[0]).toEqual(before.resource);
      expect((await db().select().from(operations))[0]).toEqual(before.operation);
    }, 60000);
  },
);

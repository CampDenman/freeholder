// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on fresh migration99 PostgreSQL 2026-11-15 with real owner services,
// managed signer, browser PUT and synthetic AWS TCP; no terminal authority claim.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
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
  mediaMultipartOperations as operations,
  mediaMultipartResources as resources,
} from "@/core/media/multipart/multipart-schema";
import { mediaStorageTransferCalls as calls } from "@/core/media/transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as observations,
} from "@/core/media/transfer/transfer-request-schema";
import { mediaObjectWrites } from "@/core/media/writes/write-schema";
import { multipartCompletionProvider } from "../helpers/media-multipart-completion-provider";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const body = new TextEncoder().encode("%PDF-1.4\nFictional original part-bound full file\n%%EOF\n"),
  sha256 = createHash("sha256").update(body).digest("hex"),
  parts = [{ partNumber: 1, bytes: body.length, sha256 }];
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
describe.runIf(hasDatabase)(
  "genuine complete original multipart stored-part readback (full capabilities dependent)",
  () => {
    let provider: Awaited<ReturnType<typeof multipartCompletionProvider>>;
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [capability] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null and to_regprocedure('freeholder_media_original_part_capability_v1()') is not null as present`,
      );
      if (capability?.present !== true)
        throw Error(
          "Prepared readback controls require both real completed capabilities; no fixture flag/context may supply them.",
        );
    }, 60000);
    beforeEach(async () => {
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "part-readback-owner@example.test", role: "owner" });
      provider = await multipartCompletionProvider();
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
      vi.restoreAllMocks();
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
      if (!part) throw Error("Actual signed original part required");
      const response = await fetch(part.url, { method: part.method, headers: part.headers, body });
      expect(response.status).toBe(200);
      const etag = response.headers.get("etag");
      if (!etag) throw Error("Actual provider part ETag required");
      return { upload, receipts: [{ partNumber: 1, etag }] };
    }
    it("retains a real full-part body fact before object adoption without inventing link consumption or session retirement", async () => {
      const { upload, receipts } = await uploaded(),
        result = await completeUpload.call({ id: upload.id, parts: receipts }, OWNER);
      expect(result.ok).toBe(true);
      const complete = (await db().select().from(operations)).find(
          (row) => row.kind === "complete",
        ),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === complete?.id,
        ),
        physical = (await db().select().from(requests)).find(
          (row) => row.callId === caller?.id && row.descriptor.kind === "object.read",
        ),
        fact = (await db().select().from(observations)).find(
          (row) => row.requestId === physical?.id && row.facts.stage === "body",
        );
      expect(physical?.descriptor.partsDigest).toBe(complete?.partsDigest);
      expect(fact?.facts).toMatchObject({
        partsDigest: complete?.partsDigest,
        sha256,
        bytes: body.length,
      });
      expect(caller?.resultSha256).toBe(sha256);
      expect(caller?.resultRequestProof).toBeTruthy();
      expect(
        (await db().select().from(mediaObjectWrites)).some(
          (row) => row.sha256 === sha256 && row.bytes === body.length,
        ),
      ).toBe(true);
      expect((await db().select().from(resources))[0]?.retiredAt).toBeNull();
    }, 60000);
    it("keeps actual original COMPLETE ACK and backend bytes as recovery debt when same-size stored bytes contradict the original declaration", async () => {
      const { upload, receipts } = await uploaded(),
        direct = storage().directMultipart;
      if (!direct) throw Error("Actual managed multipart required");
      const complete = direct.complete.bind(direct);
      vi.spyOn(direct, "complete").mockImplementationOnce(async (...args) => {
        const result = await complete(...args);
        for (const [key, value] of provider.objects) {
          const changed = Buffer.from(value.body);
          changed[0] = changed[0]! ^ 1;
          provider.objects.set(key, { ...value, body: changed });
        }
        return result;
      });
      await failure(completeUpload.call({ id: upload.id, parts: receipts }, OWNER));
      const original = (await db().select().from(operations)).find(
          (row) => row.kind === "complete",
        ),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === original?.id,
        ),
        physical = (await db().select().from(requests)).filter((row) => row.callId === caller?.id),
        facts = await db().select().from(observations);
      expect(original?.providerAcceptedAt).toBeTruthy();
      expect(caller?.observedAcceptedAt).toBeTruthy();
      expect(original?.state).toBe("unknown");
      expect(
        facts.some(
          (row) =>
            physical.some((request) => request.id === row.requestId) &&
            row.facts.stage === "accepted",
        ),
      ).toBe(true);
      expect(
        facts.some(
          (row) =>
            physical.some((request) => request.id === row.requestId) && row.facts.stage === "body",
        ),
      ).toBe(false);
      expect(await db().select().from(mediaObjectWrites)).toEqual([]);
      expect(provider.objects.size).toBe(1);
      expect(provider.calls.some((call) => call.method === "DELETE")).toBe(false);
      const beforeCalls = [...provider.calls];
      await failure(completeUpload.call({ id: upload.id, parts: receipts }, OWNER));
      expect(provider.calls).toEqual(beforeCalls);
      expect((await db().select().from(resources))[0]?.retiredAt).toBeNull();
    }, 60000);
  },
);

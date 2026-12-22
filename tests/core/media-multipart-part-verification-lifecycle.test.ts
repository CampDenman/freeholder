// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on fresh migration99 PostgreSQL 2026-11-15 with genuine authorized
// services and synthetic AWS TCP. No fake context or terminal/provider claim.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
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
  mediaMultipartOperations as operations,
  mediaMultipartResources as resources,
} from "@/core/media/multipart/multipart-schema";
import { mediaStorageTransferCalls as callers } from "@/core/media/transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as observations,
} from "@/core/media/transfer/transfer-request-schema";
import { mediaObjectWrites } from "@/core/media/writes/write-schema";
import { createContact } from "@/core/contacts/service";
import {
  addRetentionException,
  createDataRequest,
  verifyDataRequest,
} from "@/core/privacy/service";
import { multipartCompletionProvider } from "../helpers/media-multipart-completion-provider";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const body = new TextEncoder().encode("%PDF-1.4\nFictional owned original upload\n%%EOF\n"),
  sha256 = createHash("sha256").update(body).digest("hex"),
  parts = [{ partNumber: 1, bytes: body.length, sha256 }];
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
describe.runIf(hasDatabase)(
  "genuine original multipart provider-part verification (full capabilities dependent)",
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
          "Prepared verification controls require both genuinely completed capabilities; no fixture enabling function may supply them.",
        );
    }, 60000);
    beforeEach(async () => {
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "part-verification-owner@example.test", role: "owner" });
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
      const issued = await signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER),
        part = issued.parts[0];
      if (!part) throw Error("Actual original signer returned no part");
      const response = await fetch(part.url, { method: part.method, headers: part.headers, body });
      expect(response.status).toBe(200);
      const etag = response.headers.get("etag");
      if (!etag) throw Error("Actual provider part response lacks ETag");
      return { upload, receipts: [{ partNumber: 1, etag }] };
    }
    const posts = () =>
      provider.calls.filter(
        (call) => call.method === "POST" && new URLSearchParams(call.query).has("uploadId"),
      );
    it("completes only after actual checksum verification and full original-nonce readback while leaving issued authority/session retirement pending", async () => {
      const { upload, receipts } = await uploaded(),
        result = await completeUpload.call({ id: upload.id, parts: receipts }, OWNER);
      expect(result.ok).toBe(true);
      const rows = await db().select().from(operations),
        complete = rows.find((row) => row.kind === "complete"),
        actual = (await db().select().from(callers)).find(
          (row) => row.multipartOperationId === complete?.id,
        ),
        physical = (await db().select().from(requests)).filter((row) => row.callId === actual?.id),
        facts = await db().select().from(observations),
        verified = facts.find(
          (row) =>
            physical.some((request) => request.id === row.requestId) &&
            row.facts.stage === "parts_verified",
        ),
        mutation = physical.find((row) => row.descriptor.kind === "multipart.complete");
      expect(posts()).toHaveLength(1);
      expect(verified?.facts.count).toBe(1);
      expect(verified?.facts.detailDigest).toBe(complete?.partsDigest);
      expect(verified?.facts.partPageIds).toEqual(
        physical.filter((row) => row.descriptor.kind === "multipart.inspect").map((row) => row.id),
      );
      expect(verified?.createdAt.getTime()).toBeLessThanOrEqual(mutation?.createdAt.getTime() ?? 0);
      expect(actual?.resultSha256).toBe(sha256);
      expect(actual?.resultBytes).toBe(body.length);
      expect(actual?.resultRequestProof).toBeTruthy();
      expect(
        (await db().select().from(mediaObjectWrites)).some(
          (row) => row.sha256 === sha256 && row.bytes === body.length,
        ),
      ).toBe(true);
      const [resource] = await db().select().from(resources);
      expect(resource?.state).toBe("completed");
      expect(resource?.retiredAt).toBeNull();
      const [closed] = await db().execute<{ closed: boolean }>(
        sql`select freeholder_media_multipart_issued_authorities_closed(${resource!.namespace}) as closed`,
      );
      expect(closed?.closed).toBe(false);
    }, 60000);
    it("refuses another provider checksum before COMPLETE and preserves the actual original declaration and issuer receipts", async () => {
      const { upload, receipts } = await uploaded(),
        before = (await db().select().from(operations)).filter((row) => row.kind !== "complete");
      provider.reportWrongPartChecksum();
      await failure(completeUpload.call({ id: upload.id, parts: receipts }, OWNER));
      expect(posts()).toEqual([]);
      expect(
        (await db().select().from(operations)).filter((row) => row.kind !== "complete"),
      ).toEqual(before);
      expect(provider.objects.size).toBe(0);
      expect((await db().select().from(resources))[0]?.retiredAt).toBeNull();
      expect(
        (await db().select().from(observations)).some(
          (row) => row.facts.stage === "parts_verified",
        ),
      ).toBe(false);
    }, 60000);
    it("refuses an unissued provider part without adopting a different completion manifest", async () => {
      const { upload, receipts } = await uploaded();
      provider.reportExtraPart();
      await failure(completeUpload.call({ id: upload.id, parts: receipts }, OWNER));
      expect(posts()).toEqual([]);
      expect(provider.objects.size).toBe(0);
      expect(
        (await db().select().from(observations)).some(
          (row) => row.facts.stage === "parts_verified",
        ),
      ).toBe(false);
    }, 60000);
    it("keeps a lost actual ListParts response as original recovery debt and a repeated public completion performs no fresh COMPLETE POST", async () => {
      const { upload, receipts } = await uploaded();
      provider.loseNextPartListing();
      await failure(completeUpload.call({ id: upload.id, parts: receipts }, OWNER));
      const beforeCalls = [...provider.calls],
        before = await db().select().from(operations);
      await failure(completeUpload.call({ id: upload.id, parts: receipts }, OWNER));
      expect(posts()).toEqual([]);
      expect(provider.calls).toEqual(beforeCalls);
      expect(await db().select().from(operations)).toEqual(before);
      expect((await db().select().from(resources))[0]?.retiredAt).toBeNull();
    }, 60000);
    it("honors an actual named hold after upload before completion admission without provider reads or new original operations", async () => {
      const { upload, receipts } = await uploaded(),
        subject = await createContact.call(
          { name: "Held original part subject", email: "verified-part-held@example.test" },
          OWNER,
        ),
        request = await createDataRequest.call(
          { contactId: subject.id, request: { kind: "erasure" } },
          OWNER,
        );
      await verifyDataRequest.call(
        { id: request.id, method: "Fictional independent verification" },
        OWNER,
      );
      await addRetentionException.call(
        {
          dataRequestId: request.id,
          scope: "media.multipartOperations",
          reason: "legal_claim",
          legalBasis: "Fictional original resource preservation",
        },
        OWNER,
      );
      const before = await db().select().from(operations),
        beforeCalls = [...provider.calls];
      await failure(completeUpload.call({ id: upload.id, parts: receipts }, OWNER));
      expect(await db().select().from(operations)).toEqual(before);
      expect(provider.calls).toEqual(beforeCalls);
      expect(posts()).toEqual([]);
    }, 60000);
  },
);

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on fresh migration98 PostgreSQL 2026-11-15 with real shared services,
// local SDK signer and synthetic AWS TCP. No ServiceContext/provider-account claim.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";
import { sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { ready } from "@/core/runtime";
import { stopJobs } from "@/core/jobs";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests, storage } from "@/adapters/storage";
import { beginUpload, declareUploadParts, signUploadParts } from "@/core/media/service";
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
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import { createContact } from "@/core/contacts/service";
import {
  addRetentionException,
  createDataRequest,
  verifyDataRequest,
} from "@/core/privacy/service";
import { multipartBirthProvider } from "../helpers/media-multipart-birth-provider";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const body = new TextEncoder().encode("actual"),
  sha256 = createHash("sha256").update(body).digest("hex"),
  parts = [{ partNumber: 1, bytes: body.byteLength, sha256 }];
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
function sqlCode(error: unknown): unknown {
  if (error && typeof error === "object") {
    if ("code" in error) return error.code;
    if ("cause" in error) return sqlCode(error.cause);
  }
  return null;
}
describe.runIf(hasDatabase)(
  "genuine local multipart part issuance (full part capability dependent)",
  () => {
    let provider: Awaited<ReturnType<typeof multipartBirthProvider>>;
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [capability] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null and to_regprocedure('freeholder_media_original_part_capability_v1()') is not null as present`,
      );
      if (capability?.present !== true)
        throw Error(
          "Prepared issuer controls require both genuine complete capabilities; no fixture function or fabricated context may enable them.",
        );
    }, 60000);
    beforeEach(async () => {
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "issuer-owner@example.test", role: "owner" });
      provider = await multipartBirthProvider();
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
    async function prepare() {
      const upload = await beginUpload.call(
        { filename: "original.pdf", contentType: "application/pdf", bytes: body.byteLength },
        OWNER,
      );
      await declareUploadParts.call({ id: upload.id, parts }, OWNER);
      return upload;
    }
    it("retains a once-only actual local mint and genuine FIN before returning its exact body-bound URL, with no provider ACK or uploaded-byte receipt", async () => {
      const upload = await prepare(),
        beforeProvider = [...provider.calls],
        signed = await signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER),
        part = signed.parts[0];
      if (!part) throw Error("The actual signer must return the admitted part");
      const rows = await db().select().from(operations),
        issue = rows.find((row) => row.kind === "sign"),
        logical = (await db().select().from(calls)).find((row) => row.kind === "multipart_sign"),
        physical = (await db().select().from(requests)).find((row) => row.callId === logical?.id),
        fact = (await db().select().from(observations)).find(
          (row) => row.requestId === physical?.id && row.facts.stage === "capability",
        );
      expect(rows.filter((row) => row.kind === "sign")).toHaveLength(1);
      expect(
        (await db().select().from(calls)).filter((row) => row.kind === "multipart_sign"),
      ).toHaveLength(1);
      expect(
        (await db().select().from(requests)).filter((row) => row.callId === logical?.id),
      ).toHaveLength(1);
      expect(
        (await db().select().from(observations)).filter(
          (row) => row.requestId === physical?.id && row.facts.stage === "capability",
        ),
      ).toHaveLength(1);
      expect(issue?.partIssue).toMatchObject({ partNumber: 1, sha256, bytes: body.byteLength });
      expect(issue).toMatchObject({
        state: "accepted",
        providerAcceptedAt: null,
        observedProviderUploadId: null,
      });
      expect(issue?.writerFinishedAt).toBeTruthy();
      expect(logical).toMatchObject({
        multipartOperationId: issue?.id,
        state: "returned",
        observedAcceptedAt: null,
        resultRevision: null,
        resultSha256: null,
        resultBytes: null,
      });
      expect(logical?.returnedAt).toEqual(issue?.writerFinishedAt);
      expect(physical).toMatchObject({ state: "returned" });
      expect(physical?.descriptor).toMatchObject({
        kind: "multipart.sign",
        partNumber: 1,
        sha256,
        bytes: body.byteLength,
      });
      expect(part.headers["x-freeholder-original-part-id"]).toBe(physical?.id);
      expect(fact?.facts.capabilityProof?.urlDigest).toBe(
        createHash("sha256").update(part.url).digest("hex"),
      );
      expect(logical?.resultDigest).toBe(
        transferDigest({ capabilityDigest: fact?.facts.detailDigest }),
      );
      expect(provider.calls).toEqual(beforeProvider);
      expect(await db().select().from(mediaObjectWrites)).toEqual([]);
      expect((await db().select().from(resources))[0]?.retiredAt).toBeNull();
    }, 60000);
    it("refuses a raw managed signer reference before the real SDK signer is invoked", async () => {
      await prepare();
      const actual = vi.spyOn(AwsClient.prototype, "sign");
      await expect(
        storage().directMultipart!.signPart("unrelated/original.bin", "unrelated-session", 1),
      ).rejects.toThrow("upload recovery");
      expect(actual).not.toHaveBeenCalled();
      expect((await db().select().from(operations)).filter((row) => row.kind === "sign")).toEqual(
        [],
      );
    }, 60000);
    it("refuses an unrelated real customer principal without admitting a local issuer or calling the SDK", async () => {
      const upload = await prepare(),
        userId = randomUUID();
      await db()
        .insert(users)
        .values({ id: userId, email: "issuer-other-customer@example.test", role: "customer" });
      const before = await db().select().from(operations),
        actual = vi.spyOn(AwsClient.prototype, "sign");
      await failure(
        signUploadParts.call(
          { id: upload.id, partNumbers: [1] },
          { kind: "user", userId, role: "customer", grants: [] },
        ),
      );
      expect(await db().select().from(operations)).toEqual(before);
      expect(actual).not.toHaveBeenCalled();
    }, 60000);
    it("preserves a real named original hold before both issuer admission and SDK mint", async () => {
      const upload = await prepare(),
        subject = await createContact.call(
          { name: "Held original issuer subject", email: "issuer-held@example.test" },
          OWNER,
        ),
        request = await createDataRequest.call(
          { contactId: subject.id, request: { kind: "erasure" } },
          OWNER,
        );
      await verifyDataRequest.call(
        { id: request.id, method: "Fictional independently verified subject" },
        OWNER,
      );
      await addRetentionException.call(
        {
          dataRequestId: request.id,
          scope: "media.multipartOperations",
          reason: "legal_claim",
          legalBasis: "Fictional original authority preservation",
        },
        OWNER,
      );
      const before = await db().select().from(operations),
        actual = vi.spyOn(AwsClient.prototype, "sign");
      await failure(signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER));
      expect(await db().select().from(operations)).toEqual(before);
      expect(actual).not.toHaveBeenCalled();
    }, 60000);
    it("keeps delegated physical authority pending after every actual local caller/request returns, without retiring the session", async () => {
      const upload = await prepare();
      await signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER);
      const [resource] = await db().select().from(resources);
      if (!resource?.namespace) throw Error("The actual original namespace must remain bound");
      const [closed] = await db().execute<{ closed: boolean }>(
        sql`select freeholder_media_multipart_issued_authorities_closed(${resource.namespace}) as closed`,
      );
      expect(closed?.closed).toBe(false);
      expect(resource.retiredAt).toBeNull();
      expect(
        (await db().select().from(calls)).every(
          (row) => row.state === "returned" && row.returnedAt,
        ),
      ).toBe(true);
      expect(
        (await db().select().from(requests)).every(
          (row) => row.state === "returned" && row.returnedAt,
        ),
      ).toBe(true);
      expect(provider.calls.some((call) => call.method === "PUT" || call.method === "DELETE")).toBe(
        false,
      );
    }, 60000);
    it("refuses the old untagged presence-gate call shape even when the genuine complete part capability exists", async () => {
      const [eligible] = await db().execute<{ eligible: boolean }>(
        sql`select freeholder_media_original_part_runtime_eligible() as eligible`,
      );
      expect(eligible?.eligible).toBe(false);
      try {
        const [actual] = await db().execute<{ capability: string | null }>(
          sql`select freeholder_media_original_part_capability_v1() as capability`,
        );
        expect(actual?.capability).not.toBe("verified-original-multipart-part-authority-v1");
        expect(actual?.capability === null || actual?.capability === "unavailable").toBe(true);
      } catch (error) {
        expect(sqlCode(error)).toBe("23514");
      }
      expect(provider.calls).toEqual([]);
      expect(await db().select().from(operations)).toEqual([]);
    }, 60000);
  },
);

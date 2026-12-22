// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on fresh migration99 PostgreSQL 2026-11-15 with real owner services
// and managed SDK mint through synthetic AWS TCP; no provider revocation claim.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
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
import { allowMediaReceiptWrites } from "@/core/media/writes/write-ledger";
import { requireTransferCapability } from "@/core/media/transfer/transfer-authority";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import { createContact } from "@/core/contacts/service";
import {
  addRetentionException,
  createDataRequest,
  verifyDataRequest,
} from "@/core/privacy/service";
import { multipartBirthProvider } from "../helpers/media-multipart-birth-provider";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const bytes = new TextEncoder().encode("actual"),
  parts = [
    {
      partNumber: 1,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    },
  ];
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
describe.runIf(hasDatabase)(
  "genuine original local WITHHELD issuer disposition (complete capabilities dependent)",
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
          "Prepared withheld controls need both genuine completed capabilities, never a fixture publisher/context.",
        );
    }, 60000);
    beforeEach(async () => {
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "withheld-original-owner@example.test", role: "owner" });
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
        { filename: "original.pdf", contentType: "application/pdf", bytes: bytes.length },
        OWNER,
      );
      await declareUploadParts.call({ id: upload.id, parts }, OWNER);
      const direct = storage().directMultipart;
      if (!direct) throw Error("Actual managed multipart adapter required");
      return { upload, direct, mint: direct.signPart.bind(direct) };
    }
    async function assertWithheld() {
      const issue = (await db().select().from(operations)).find((row) => row.kind === "sign"),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === issue?.id,
        ),
        physical = (await db().select().from(requests)).find((row) => row.callId === caller?.id),
        capability = (await db().select().from(observations)).find(
          (row) => row.requestId === physical?.id && row.facts.stage === "capability",
        );
      expect(issue?.state).toBe("withheld");
      expect(issue?.providerAcceptedAt).toBeNull();
      expect(issue?.writerFinishedAt).toBeTruthy();
      expect(caller?.returnedAt).toEqual(issue?.writerFinishedAt);
      expect(caller?.state).toBe("returned");
      expect(caller?.resultDigest).toBe(
        transferDigest({ withheldCapabilityDigest: capability?.facts.detailDigest }),
      );
      expect(caller?.observedAcceptedAt).toBeNull();
      expect(physical?.returnedAt).toBeTruthy();
      expect(capability?.facts.detailDigest).toMatch(/^[a-f0-9]{64}$/);
      const [resource] = await db().select().from(resources);
      expect(resource?.retiredAt).toBeNull();
      const [closed] = await db().execute<{ closed: boolean }>(
        sql`select freeholder_media_multipart_issued_authorities_closed(${resource!.namespace}) as closed`,
      );
      expect(closed?.closed).toBe(true);
      expect(provider.calls.some((call) => call.method === "PUT" || call.method === "DELETE")).toBe(
        false,
      );
      return issue!;
    }
    it("retains an actual post-mint permission refusal as withheld with real FINs and no returned URL/provider ACK", async () => {
      const { upload, direct, mint } = await prepare(),
        subject = await createContact.call(
          { name: "Held issuer", email: "withheld-held@example.test" },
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
      vi.spyOn(direct, "signPart").mockImplementation(async (...args) => {
        const result = await mint(...args);
        await addRetentionException.call(
          {
            dataRequestId: request.id,
            scope: "media.multipartOperations",
            reason: "legal_claim",
            legalBasis: "Fictional real post-mint hold",
          },
          OWNER,
        );
        return result;
      });
      await failure(signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER));
      await assertWithheld();
    }, 60000);
    it("allows a new genuine attempt after an actual private local failure while preserving the entire first withheld receipt", async () => {
      const { upload, direct, mint } = await prepare(),
        spy = vi.spyOn(direct, "signPart").mockImplementationOnce(async (...args) => {
          await mint(...args);
          throw Error("Fictional local failure before returning a link");
        });
      await failure(signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER));
      const first = await assertWithheld();
      spy.mockRestore();
      const signed = await signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER);
      expect(signed.parts).toHaveLength(1);
      expect(
        (await db().select().from(operations)).filter((row) => row.kind === "sign"),
      ).toHaveLength(2);
      expect((await db().select().from(operations)).find((row) => row.id === first.id)).toEqual(
        first,
      );
      const [resource] = await db().select().from(resources),
        [closed] = await db().execute<{ closed: boolean }>(
          sql`select freeholder_media_multipart_issued_authorities_closed(${resource!.namespace}) as closed`,
        );
      expect(closed?.closed).toBe(false);
      expect(provider.calls.filter((call) => call.method === "POST")).toHaveLength(1);
    }, 60000);
    it("refuses to reclassify an already returned/exposed original link as withheld and preserves its first result", async () => {
      const { upload } = await prepare();
      await signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER);
      const issue = (await db().select().from(operations)).find((row) => row.kind === "sign");
      if (!issue) throw Error("Actual original issuer required");
      const beforeCalls = await db().select().from(calls);
      await expect(
        db().transaction(async (tx) => {
          await allowMediaReceiptWrites(tx);
          await tx.update(operations).set({ state: "withheld" }).where(eq(operations.id, issue.id));
        }),
      ).rejects.toThrow();
      expect((await db().select().from(operations)).find((row) => row.id === issue.id)).toEqual(
        issue,
      );
      expect(await db().select().from(calls)).toEqual(beforeCalls);
    }, 60000);
    it("refuses to expose or reclassify the immutable first withheld disposition", async () => {
      const { upload, direct, mint } = await prepare();
      vi.spyOn(direct, "signPart").mockImplementationOnce(async (...args) => {
        await mint(...args);
        throw Error("Fictional local refusal");
      });
      await failure(signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER));
      const issue = await assertWithheld();
      await expect(
        db().transaction(async (tx) => {
          await allowMediaReceiptWrites(tx);
          await tx.update(operations).set({ state: "accepted" }).where(eq(operations.id, issue.id));
        }),
      ).rejects.toThrow();
      expect((await db().select().from(operations)).find((row) => row.id === issue.id)).toEqual(
        issue,
      );
    }, 60000);
    it("keeps an actually paused local caller pending despite a finished local mint, then only its owning failure continuation may withhold", async () => {
      const { upload, direct, mint } = await prepare();
      let entered!: () => void, release!: () => void;
      const started = new Promise<void>((resolve) => {
          entered = resolve;
        }),
        gate = new Promise<void>((resolve) => {
          release = resolve;
        });
      vi.spyOn(direct, "signPart").mockImplementationOnce(async (...args) => {
        await mint(...args);
        entered();
        await gate;
        throw Error("Fictional stopped local response before link return");
      });
      const pending = failure(signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER));
      try {
        await started;
        const issue = (await db().select().from(operations)).find((row) => row.kind === "sign"),
          caller = (await db().select().from(calls)).find(
            (row) => row.multipartOperationId === issue?.id,
          ),
          [resource] = await db().select().from(resources),
          [closed] = await db().execute<{ closed: boolean }>(
            sql`select freeholder_media_multipart_issued_authorities_closed(${resource!.namespace}) as closed`,
          );
        expect(issue?.writerFinishedAt).toBeNull();
        expect(caller?.returnedAt).toBeNull();
        expect(closed?.closed).toBe(false);
        if (!issue) throw Error("Actual paused original issuer required");
        await expect(
          db().transaction(async (tx) => {
            await allowMediaReceiptWrites(tx);
            await tx
              .update(operations)
              .set({ state: "withheld" })
              .where(eq(operations.id, issue.id));
          }),
        ).rejects.toThrow();
      } finally {
        release();
        await pending;
      }
      await assertWithheld();
    }, 60000);
    it("permits an additional retained original positive fact to reopen debt without rewriting the first withheld return (SQL evidence guard control)", async () => {
      const { upload, direct, mint } = await prepare();
      vi.spyOn(direct, "signPart").mockImplementationOnce(async (...args) => {
        await mint(...args);
        throw Error("Fictional local refusal");
      });
      await failure(signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER));
      const issue = await assertWithheld(),
        caller = (await db().select().from(calls)).find(
          (row) => row.multipartOperationId === issue.id,
        ),
        physical = (await db().select().from(requests)).find((row) => row.callId === caller?.id),
        capability = (await db().select().from(observations)).find(
          (row) => row.requestId === physical?.id && row.facts.stage === "capability",
        );
      if (!physical || !capability || !caller)
        throw Error("Actual original withheld evidence required");
      await db().transaction(async (tx) => {
        await requireTransferCapability(tx);
        await tx
          .insert(observations)
          .values({
            requestId: physical.id,
            ordinal: physical.observationCount + 1,
            facts: capability.facts,
            factsDigest: capability.factsDigest,
            bytes: capability.bytes,
          });
        await tx
          .update(requests)
          .set({ observationCount: physical.observationCount + 1, state: "unknown" })
          .where(eq(requests.id, physical.id));
        await tx
          .update(operations)
          .set({ state: "unknown", updatedAt: new Date() })
          .where(eq(operations.id, issue.id));
        await tx
          .update(resources)
          .set({ state: "unknown", retiredAt: null, updatedAt: new Date() })
          .where(eq(resources.id, issue.resourceId));
      });
      const saved = (await db().select().from(operations)).find((row) => row.id === issue.id);
      expect(saved?.state).toBe("unknown");
      expect(saved?.partIssue).toEqual(issue.partIssue);
      expect(saved?.writerFinishedAt).toEqual(issue.writerFinishedAt);
      expect((await db().select().from(calls)).find((row) => row.id === caller.id)).toEqual(caller);
      const [resource] = await db().select().from(resources),
        [closed] = await db().execute<{ closed: boolean }>(
          sql`select freeholder_media_multipart_issued_authorities_closed(${resource!.namespace}) as closed`,
        );
      expect(closed?.closed).toBe(false);
      expect(
        (await db().select().from(observations)).filter(
          (row) => row.requestId === physical.id && row.facts.stage === "capability",
        ),
      ).toHaveLength(2);
    }, 60000);
  },
);

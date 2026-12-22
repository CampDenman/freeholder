// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Actual shared services and private fictional TCP storage.
// Portable actual finishes are real; no Linux stop or capability is fabricated.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { contacts } from "@/core/contacts/schema";
import { createContact } from "@/core/contacts/service";
import {
  createDataRequest,
  verifyDataRequest,
  addRetentionException,
} from "@/core/privacy/service";
import { ready } from "@/core/runtime";
import { stopJobs } from "@/core/jobs";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests } from "@/adapters/storage";
import { putWithReceipt } from "@/core/media/writes/write-ledger";
import { mediaObjectWrites } from "@/core/media/writes/write-schema";
import {
  mediaStorageTransferCalls as calls,
  mediaStorageTransferReviews as reviews,
  mediaStorageTransferObjects as objects,
} from "@/core/media/transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as facts,
} from "@/core/media/transfer/transfer-request-schema";
import { mediaStorageProviderInventories as inventories } from "@/core/media/transfer/transfer-inventory-schema";
import { planStorageTransfer, advanceStorageTransfer } from "@/core/media/transfer/transfer-service";
import {
  reviewStorageTransferCall,
  listStorageTransferRecovery,
} from "@/core/media/transfer/transfer-recovery";
import { lockTransferInventory } from "@/core/media/transfer/transfer-authority";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import { targetPutRecoveryProvider } from "../helpers/media-target-put-recovery-provider";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
const key = "original/target-review.bin",
  body = new TextEncoder().encode("authentic original target recovery bytes");
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
describe.runIf(hasDatabase)(
  "exact original target PUT positive review (complete protocol dependent)",
  () => {
    let provider: Awaited<ReturnType<typeof targetPutRecoveryProvider>>, contactId: string;
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [capability] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null as present`,
      );
      if (capability?.present !== true)
        throw Error(
          "Prepared target review controls require the real complete protocol; no fixture capability is substituted.",
        );
    }, 60000);
    beforeEach(async () => {
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "target-review-owner@example.test", role: "owner" });
      const uploaderId = randomUUID();
      await db()
        .insert(users)
        .values({
          id: uploaderId,
          email: `target-review-subject-${uploaderId}@example.test`,
          role: "customer",
        });
      const contact = await createContact.call(
        {
          name: "Original target review subject",
          email: `target-review-subject-${uploaderId}@example.test`,
        },
        OWNER,
      );
      contactId = contact.id;
      await db().update(contacts).set({ userId: uploaderId }).where(eq(contacts.id, contact.id));
      provider = await targetPutRecoveryProvider();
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
        S3_REGION: "fixture",
        S3_BUCKET: "source",
        S3_ACCESS_KEY_ID: "synthetic",
        S3_SECRET_ACCESS_KEY: "synthetic",
        FREEHOLDER_STORAGE_QUOTA_BYTES: "",
        MEDIA_TRANSFER_TARGET_QUOTA_BYTES: "",
        MEDIA_TRANSFER_TARGET_STORAGE: "s3",
        MEDIA_TRANSFER_TARGET_S3_ENDPOINT: syntheticOrigin,
        MEDIA_TRANSFER_TARGET_S3_REGION: "fixture",
        MEDIA_TRANSFER_TARGET_S3_BUCKET: "target",
        MEDIA_TRANSFER_TARGET_S3_ACCESS_KEY_ID: "synthetic",
        MEDIA_TRANSFER_TARGET_S3_SECRET_ACCESS_KEY: "synthetic",
      }))
        vi.stubEnv(name, value);
      resetEnvForTests();
      resetStorageForTests();
      await putWithReceipt(
        { key, body, contentType: "application/octet-stream", role: "original" },
        { kind: "user", userId: uploaderId, role: "customer", grants: [] },
      );
    });
    afterEach(async () => {
      await provider?.close();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      resetEnvForTests();
      resetStorageForTests();
    });
    afterAll(closeDb);
    async function unknown() {
      const plan = await planStorageTransfer.call(
        { requestKey: randomUUID(), confirmation: "COPY ADOPT AND RETIRE ORIGINAL STORAGE" },
        OWNER,
      );
      provider.loseNextTargetPutReply();
      await failure(advanceStorageTransfer.call({ id: plan.id, action: "copy" }, OWNER));
      const [object] = await db().select().from(objects).where(eq(objects.planId, plan.id)),
        caller = (await db().select().from(calls)).find((row) => row.kind === "target_put");
      if (!object || !caller?.physicalReceiptId)
        throw Error("Actual unknown original target missing");
      const [receipt] = await db()
        .select()
        .from(mediaObjectWrites)
        .where(eq(mediaObjectWrites.id, caller.physicalReceiptId));
      if (!receipt) throw Error("Original target receipt missing");
      expect(caller).toMatchObject({ state: "unknown", resultDigest: null });
      expect(caller.returnedAt).toBeInstanceOf(Date);
      expect(receipt.writerFinishedAt).toBeInstanceOf(Date);
      expect(
        (await listStorageTransferRecovery.call({ id: plan.id }, OWNER)).rows.find(
          (row) => row.id === caller.id,
        ),
      ).toMatchObject({ returned: true, needsStop: false });
      expect(provider.objects.get(`/target/${object.targetKey}`)?.body).toEqual(body);
      return {
        plan,
        object,
        caller,
        receipt,
        requests: await db().select().from(requests).where(eq(requests.callId, caller.id)),
        facts: await db().select().from(facts),
      };
    }
    function confirmation(caller: typeof calls.$inferSelect) {
      return {
        callId: caller.id,
        expectedWitness: transferDigest(caller),
        outcome: "applied" as const,
        retryOriginal: false,
        providerFinalReference: "fictional-exact-original-target",
        providerEvidence:
          "Actual fictional TCP original nonce, exact full bytes and complete independent two-pass provider version/session inventory.",
        confirmation: "ORIGINAL CALLER AND PROVIDER OUTCOME CONFIRMED" as const,
      };
    }
    it("settles a genuine finished lost-response target through its original nonce and complete inventory, then resumes copy/adoption without another PUT", async () => {
      const original = await unknown();
      expect(
        await reviewStorageTransferCall.call(confirmation(original.caller), OWNER),
      ).toMatchObject({ ok: true });
      const [caller] = await db().select().from(calls).where(eq(calls.id, original.caller.id)),
        [receipt] = await db()
          .select()
          .from(mediaObjectWrites)
          .where(eq(mediaObjectWrites.id, original.receipt.id)),
        [review] = await db().select().from(reviews).where(eq(reviews.callId, original.caller.id));
      expect(caller).toMatchObject({
        state: "stopped",
        requestDigest: original.caller.requestDigest,
        callerTokenDigest: original.caller.callerTokenDigest,
        returnedAt: original.caller.returnedAt,
        resultDigest: null,
        runtimeIdentity: original.caller.runtimeIdentity,
        physicalReceiptId: original.receipt.id,
      });
      expect(receipt).toMatchObject({
        state: "accepted",
        originalReservationId: original.receipt.originalReservationId,
        writerRuntimeId: original.receipt.writerRuntimeId,
        writerFinishedAt: original.receipt.writerFinishedAt,
        observedAcceptedAt: original.receipt.observedAcceptedAt,
      });
      expect(review).toMatchObject({
        objectId: original.object.id,
        objectReceiptId: null,
        outcome: "applied",
        permitsRetry: false,
        stopDrainId: null,
      });
      expect(review?.inventoryId).toBeTruthy();
      const [proof] = await db().execute<{ valid: boolean }>(
        sql`select freeholder_media_transfer_applied_put_review(${original.caller.id}::uuid) as valid`,
      );
      expect(proof?.valid).toBe(true);
      for (const request of original.requests)
        expect(
          (await db().select().from(requests).where(eq(requests.id, request.id)))[0],
        ).toMatchObject({
          descriptor: request.descriptor,
          descriptorDigest: request.descriptorDigest,
          tokenDigest: request.tokenDigest,
          returnedAt: request.returnedAt,
          state: "stopped",
        });
      for (const fact of original.facts)
        expect((await db().select().from(facts).where(eq(facts.id, fact.id)))[0]).toEqual(fact);
      expect(
        await advanceStorageTransfer.call({ id: original.plan.id, action: "copy" }, OWNER),
      ).toMatchObject({ state: "verified" });
      expect(
        await advanceStorageTransfer.call({ id: original.plan.id, action: "adopt" }, OWNER),
      ).toMatchObject({ state: "adopted" });
      expect(provider.calls.filter((row) => row.method === "PUT")).toHaveLength(2);
      expect(provider.calls.filter((row) => row.method === "DELETE")).toEqual([]);
      expect((await db().select().from(calls).where(eq(calls.id, original.caller.id)))[0]).toEqual(
        caller,
      );
      expect((await db().select().from(reviews).where(eq(reviews.id, review!.id)))[0]).toEqual(
        review,
      );
      expect(provider.objects.get(`/target/${original.object.targetKey}`)?.body).toEqual(body);
    }, 60000);
    it("refuses another original nonce with equal target bytes without a review, canonical rewrite or replay", async () => {
      const original = await unknown();
      provider.originalRequestTags.set(`/target/${original.object.targetKey}`, {
        id: randomUUID(),
        token: "fictional-other-admission-token-" + randomUUID(),
      });
      expect(
        (await failure(reviewStorageTransferCall.call(confirmation(original.caller), OWNER))).code,
      ).toBe("conflict");
      expect((await db().select().from(calls).where(eq(calls.id, original.caller.id)))[0]).toEqual(
        original.caller,
      );
      expect(
        (
          await db()
            .select()
            .from(mediaObjectWrites)
            .where(eq(mediaObjectWrites.id, original.receipt.id))
        )[0],
      ).toEqual(original.receipt);
      expect(await db().select().from(reviews)).toEqual([]);
      expect(
        await db()
          .select()
          .from(inventories)
          .where(eq(inventories.objectReceiptId, original.receipt.id)),
      ).toEqual([]);
      expect(provider.calls.filter((row) => row.method === "PUT")).toHaveLength(2);
      expect(provider.calls.filter((row) => row.method === "DELETE")).toEqual([]);
    }, 60000);
    for (const kind of ["version", "session"] as const)
      it(`retains an unknown target and its original ${kind} debt despite a valid current nonce/body`, async () => {
        const original = await unknown(),
          path = `/target/${original.object.targetKey}`,
          physical = provider.objects.get(path)!;
        if (kind === "version")
          provider.retainedVersions.set("unknown-original-version", {
            key: path,
            body: new Uint8Array(physical.body),
            etag: physical.etag,
          });
        else
          provider.sessions.set("unknown-original-session", {
            key: path,
            body: new Uint8Array(physical.body),
          });
        expect(
          (await failure(reviewStorageTransferCall.call(confirmation(original.caller), OWNER)))
            .code,
        ).toBe("conflict");
        expect(
          (await db().select().from(calls).where(eq(calls.id, original.caller.id)))[0],
        ).toEqual(original.caller);
        expect(
          (
            await db()
              .select()
              .from(mediaObjectWrites)
              .where(eq(mediaObjectWrites.id, original.receipt.id))
          )[0],
        ).toEqual(original.receipt);
        expect(await db().select().from(reviews)).toEqual([]);
        expect(
          (
            await db()
              .select()
              .from(inventories)
              .where(eq(inventories.objectReceiptId, original.receipt.id))
          ).every((row) => row.state !== "complete"),
        ).toBe(true);
        expect(provider.objects.get(path)?.body).toEqual(body);
        expect(
          (kind === "version"
            ? provider.retainedVersions.get("unknown-original-version")
            : provider.sessions.get("unknown-original-session")
          )?.body,
        ).toEqual(body);
        expect(provider.calls.filter((row) => row.method === "PUT")).toHaveLength(2);
        expect(provider.calls.filter((row) => row.method === "DELETE")).toEqual([]);
      }, 60000);
    it("keeps a genuine first NULL result digest sealed instead of inventing a successful original return after review", async () => {
      const original = await unknown();
      await reviewStorageTransferCall.call(confirmation(original.caller), OWNER);
      const [before] = await db().select().from(calls).where(eq(calls.id, original.caller.id));
      expect(before?.resultDigest).toBeNull();
      expect(
        await failure(
          db().transaction(async (tx) => {
            await lockTransferInventory(tx);
            return tx
              .update(calls)
              .set({ resultDigest: transferDigest({ accepted: true }), updatedAt: new Date() })
              .where(eq(calls.id, original.caller.id));
          }),
        ),
      ).toMatchObject({ cause: { code: "23514" } });
      expect((await db().select().from(calls).where(eq(calls.id, original.caller.id)))[0]).toEqual(
        before,
      );
      expect(provider.calls.filter((row) => row.method === "PUT")).toHaveLength(2);
      expect(provider.calls.filter((row) => row.method === "DELETE")).toEqual([]);
    }, 60000);
    it("retains actual positive recovery under a real named hold but refuses copy/adoption and physical deletion", async () => {
      const original = await unknown(),
        request = await createDataRequest.call({ contactId, request: { kind: "erasure" } }, OWNER);
      await verifyDataRequest.call(
        { id: request.id, method: "Synthetic exact original target subject" },
        OWNER,
      );
      await addRetentionException.call(
        {
          dataRequestId: request.id,
          scope: "media.storageOperations",
          reason: "legal_claim",
          legalBasis: "Synthetic original target-byte preservation control",
        },
        OWNER,
      );
      expect(
        await reviewStorageTransferCall.call(confirmation(original.caller), OWNER),
      ).toMatchObject({ ok: true });
      const [review] = await db()
        .select()
        .from(reviews)
        .where(eq(reviews.callId, original.caller.id));
      expect(
        (
          await failure(
            advanceStorageTransfer.call({ id: original.plan.id, action: "copy" }, OWNER),
          )
        ).code,
      ).toBe("conflict");
      expect(
        (
          await failure(
            advanceStorageTransfer.call({ id: original.plan.id, action: "adopt" }, OWNER),
          )
        ).code,
      ).toBe("conflict");
      expect((await db().select().from(reviews).where(eq(reviews.id, review!.id)))[0]).toEqual(
        review,
      );
      expect(provider.objects.get(`/source/${key}`)?.body).toEqual(body);
      expect(provider.objects.get(`/target/${original.object.targetKey}`)?.body).toEqual(body);
      expect(provider.calls.filter((row) => row.method === "PUT")).toHaveLength(2);
      expect(provider.calls.filter((row) => row.method === "DELETE")).toEqual([]);
    }, 60000);
  },
);

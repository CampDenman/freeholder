// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Each named case needs a NEW root-owned genuine service/
// TCP/cohort fixture with real quota initialization. UUID-only selection does
// not seed history, supply authorization, publish an ABI or prove provider IO.
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { and, eq, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/core/db";
import { ready } from "@/core/runtime";
import { startJobs, stopJobs } from "@/core/jobs";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests } from "@/adapters/storage";
import { storageQuotaObjects } from "@/core/media/storage-quota-schema";
import {
  mediaStorageTransferCalls as calls,
  mediaStorageTransferObjects as objects,
} from "@/core/media/transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as observations,
} from "@/core/media/transfer/transfer-request-schema";
import { mediaObjectWrites } from "@/core/media/writes/write-schema";
import { advanceStorageTransfer } from "@/core/media/transfer/transfer-service";
import { settleTransferQuota, releaseTransferQuota } from "@/core/media/transfer/transfer-quota";
import { requireTransferCapability } from "@/core/media/transfer/transfer-authority";
import {
  createDataRequest,
  verifyDataRequest,
  addRetentionException,
} from "@/core/privacy/service";
import { dataRequestArtifacts } from "@/core/privacy/schema";
import { closeDb, failure, hasDatabase, OWNER } from "../helpers/spine";
import { mediaTransferProvider } from "../helpers/media-transfer-provider";
const fixture = z
  .object({
    stage: z.enum([
      "ack_before_fin",
      "verified_copy",
      "adopted_copy",
      "retired_source",
      "privacy_queued",
      "not_attempted_target",
      "unknown_target",
      "late_original",
    ]),
    objectId: z.uuid(),
    sourceCallId: z.uuid(),
    targetCallId: z.uuid(),
    subjectContactId: z.uuid(),
    privacyRequestId: z.uuid().optional(),
  })
  .strict();
type Fixture = z.infer<typeof fixture>;
const fixturePath = process.env.FREEHOLDER_MEDIA_TRANSFER_QUOTA_ROLE_FIXTURE,
  tcpState = process.env.FREEHOLDER_MEDIA_TRANSFER_QUOTA_ROLE_TCP_STATE;
if (tcpState && (!tcpState.startsWith("/tmp/") || !tcpState.endsWith(".json")))
  throw Error("The synthetic TCP handoff must be an explicit temporary JSON file.");
const syntheticOrigin = "https://s3.us-east-1.amazonaws.com",
  realFetch = globalThis.fetch.bind(globalThis);
async function eventually(check: () => Promise<boolean>) {
  const end = Date.now() + 150000;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw Error("The genuine original transfer privacy worker did not reach scoped completion.");
}
describe.runIf(hasDatabase && Boolean(fixturePath))(
  "actual transfer original-token and physical-role quota (one new independent cohort per named case)",
  () => {
    let original: Fixture, provider: Awaited<ReturnType<typeof mediaTransferProvider>> | undefined;
    beforeAll(async () => {
      if (tcpState) {
        provider = await mediaTransferProvider({ stateFile: tcpState });
        vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(input instanceof Request ? input.url : String(input));
          if (url.origin !== syntheticOrigin) return realFetch(input, init);
          const target = new URL(`${url.pathname}${url.search}`, provider!.endpoint);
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
          FREEHOLDER_STORAGE_QUOTA_BYTES: "1048576",
          FREEHOLDER_STORAGE_QUOTA_INITIALIZE_EMPTY: "true",
          MEDIA_TRANSFER_TARGET_QUOTA_BYTES: "1048576",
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
      }
      await ready();
      await stopJobs();
      if (!fixturePath)
        throw Error("Root must supply safe UUID-only actual producer/cohort selection.");
      original = fixture.parse(JSON.parse(await readFile(fixturePath, "utf8")) as unknown);
    }, 60000);
    afterAll(async () => {
      await stopJobs();
      await provider?.close();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      resetEnvForTests();
      resetStorageForTests();
      await closeDb();
    });
    function stage(expected: Fixture["stage"]) {
      if (original.stage !== expected)
        throw Error(
          `This named control requires its own actual ${expected} service/provider cohort, never positive SQL seeding.`,
        );
    }
    async function caller(id: string) {
      const [row] = await db().select().from(calls).where(eq(calls.id, id));
      if (!row?.quotaToken) throw Error("Actual original caller/quota token required.");
      return row;
    }
    async function charge(id: string) {
      const actual = await caller(id),
        rows = await db()
          .select()
          .from(storageQuotaObjects)
          .where(
            and(
              eq(storageQuotaObjects.namespace, actual.namespace),
              or(
                eq(storageQuotaObjects.pendingToken, actual.quotaToken!),
                eq(storageQuotaObjects.lastSettledToken, actual.quotaToken!),
              ),
            ),
          );
      if (rows.length > 1) throw Error("Conflicting real token ownership needs recovery.");
      return rows[0];
    }
    async function object() {
      const [row] = await db().select().from(objects).where(eq(objects.id, original.objectId));
      if (!row) throw Error("Actual original transfer object required.");
      return row;
    }
    it("accounts actual accepted physical bytes before the outer logical FIN without fabricating that FIN", async () => {
      stage("ack_before_fin");
      const before = await caller(original.targetCallId),
        current = await charge(before.id);
      expect(before.returnedAt).toBeNull();
      expect(before.observedAcceptedAt).not.toBeNull();
      expect(current).toMatchObject({
        pendingToken: null,
        lastSettledToken: before.quotaToken,
        bytes: (await object()).bytes,
      });
      const [proof] = await db().execute<{ proven: boolean }>(
        sql`select freeholder_media_transfer_quota_settlement_proven(${before.id}::uuid,${before.quotaToken}::uuid,${current!.bytes}::bigint) as proven`,
      );
      expect(proof?.proven).toBe(true);
      expect(await caller(before.id)).toEqual(before);
    }, 60000);
    it("two genuine concurrent settlements use the same original token and exact already-settled proof", async () => {
      stage("verified_copy");
      const before = await charge(original.targetCallId),
        physical = await db().select().from(requests);
      const results = await Promise.allSettled([
        db().transaction((tx) =>
          settleTransferQuota(tx, {
            objectId: original.objectId,
            side: "target",
            callId: original.targetCallId,
          }),
        ),
        db().transaction((tx) =>
          settleTransferQuota(tx, {
            objectId: original.objectId,
            side: "target",
            callId: original.targetCallId,
          }),
        ),
      ]);
      expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
      expect(await charge(original.targetCallId)).toEqual(before);
      expect(await db().select().from(requests)).toEqual(physical);
    }, 60000);
    it("SQL rejects flag-shaped early bytes-zero and a foreign settled token on a genuine live target charge", async () => {
      stage("verified_copy");
      const before = await charge(original.targetCallId);
      if (!before) throw Error("Real live charge required.");
      const zero = await failure(
        db().transaction(async (tx) => {
          await requireTransferCapability(tx);
          return tx
            .update(storageQuotaObjects)
            .set({ bytes: 0, pendingToken: null })
            .where(
              and(
                eq(storageQuotaObjects.namespace, before.namespace),
                eq(storageQuotaObjects.objectKey, before.objectKey),
              ),
            );
        }),
      );
      expect(
        z.object({ code: z.literal("23514"), message: z.string() }).parse(zero.cause).message,
      ).toContain("complete current physical-role retirement proof");
      await failure(
        db().transaction(async (tx) => {
          await requireTransferCapability(tx);
          return tx
            .update(storageQuotaObjects)
            .set({ lastSettledToken: randomUUID() })
            .where(
              and(
                eq(storageQuotaObjects.namespace, before.namespace),
                eq(storageQuotaObjects.objectKey, before.objectKey),
              ),
            );
        }),
      );
      expect(await charge(original.targetCallId)).toEqual(before);
    }, 60000);
    it("real conditional source cleanup releases only its own physical capacity while target bytes/charge and original privacy lineage stay live", async () => {
      stage("adopted_copy");
      const before = await object(),
        target = await charge(original.targetCallId),
        source = await caller(original.sourceCallId);
      await advanceStorageTransfer.call(
        { id: before.planId, objectId: before.id, action: "retire" },
        OWNER,
      );
      expect(await charge(source.id)).toMatchObject({
        bytes: 0,
        pendingToken: null,
        lastSettledToken: source.quotaToken,
      });
      expect(await charge(original.targetCallId)).toEqual(target);
      const [receipt] = await db()
        .select()
        .from(mediaObjectWrites)
        .where(eq(mediaObjectWrites.id, source.physicalReceiptId ?? source.objectReceiptId!));
      expect(receipt?.deletedAt).toBeNull();
      expect((await object()).state).toBe("complete");
    }, 60000);
    it("the actual original privacy worker separately retires both roles before minimizing their token-bound locators", async () => {
      stage("privacy_queued");
      if (!original.privacyRequestId)
        throw Error("Actual persisted original verified erasure/job required.");
      const outcome = z.object({
        outcomes: z.array(
          z.object({
            scope: z.string(),
            outcome: z.string(),
            pendingJobs: z.array(z.uuid()).optional(),
          }),
        ),
      });
      vi.stubEnv("FREEHOLDER_JOBS", "on");
      resetEnvForTests();
      await startJobs();
      await eventually(async () => {
        const [row] = await db()
          .select()
          .from(dataRequestArtifacts)
          .where(eq(dataRequestArtifacts.dataRequestId, original.privacyRequestId!));
        const parsed = outcome.safeParse(row?.body),
          scope = parsed.success
            ? parsed.data.outcomes.find((item) => item.scope === "media.storageTransfers")
            : null;
        return scope?.outcome === "erased" && !scope.pendingJobs?.length;
      });
      await stopJobs();
      for (const id of [original.sourceCallId, original.targetCallId]) {
        const row = await charge(id);
        if (row) expect(row).toMatchObject({ bytes: 0, pendingToken: null });
      }
      expect((await object()).redactedAt).not.toBeNull();
    }, 180000);
    it("an actually unattempted target releases only its own FIN/frame-proven reserve and its genuine same-original retry obtains a distinct new token", async () => {
      stage("not_attempted_target");
      const before = await caller(original.targetCallId),
        state = await object();
      expect(before.returnedAt).not.toBeNull();
      expect(before.observedAcceptedAt).toBeNull();
      await db().transaction((tx) =>
        releaseTransferQuota(tx, { objectId: state.id, side: "target", callId: before.id }),
      );
      expect(await charge(before.id)).toMatchObject({
        bytes: 0,
        pendingToken: null,
        lastSettledToken: before.quotaToken,
      });
      await advanceStorageTransfer.call(
        { id: state.planId, objectId: state.id, action: "copy" },
        OWNER,
      );
      const after = await object(),
        [next] = await db()
          .select()
          .from(calls)
          .where(
            and(eq(calls.objectId, state.id), eq(calls.physicalReceiptId, after.targetReceiptId!)),
          );
      expect(next?.quotaToken).not.toBe(before.quotaToken);
      if (!next) throw Error("Actual new target caller required.");
      expect(await charge(next.id)).toMatchObject({
        bytes: state.bytes,
        pendingToken: null,
        lastSettledToken: next.quotaToken,
      });
      expect(await caller(before.id)).toEqual(before);
    }, 60000);
    it("an attempted unknown target stays charged with first facts/NULL FIN intact instead of using current absence", async () => {
      stage("unknown_target");
      const before = await caller(original.targetCallId),
        row = await charge(before.id),
        frames = await db().select().from(requests).where(eq(requests.callId, before.id));
      expect(frames.length).toBeGreaterThan(0);
      const facts = await db().select().from(observations),
        actual = facts.filter((fact) => frames.some((frame) => frame.id === fact.requestId));
      expect(actual.every((fact) => fact.facts.stage !== "not_attempted")).toBe(true);
      expect(frames.every((frame) => frame.state === "unknown" && frame.returnedAt !== null)).toBe(
        true,
      );
      await failure(
        db().transaction((tx) =>
          releaseTransferQuota(tx, {
            objectId: original.objectId,
            side: "target",
            callId: before.id,
          }),
        ),
      );
      expect(await charge(before.id)).toEqual(row);
      expect(await caller(before.id)).toEqual(before);
      expect(await db().select().from(requests).where(eq(requests.callId, before.id))).toEqual(
        frames,
      );
    }, 60000);
    it("a genuinely named hold refuses a duplicate old source release before zero-row dedup and preserves its target charge", async () => {
      stage("retired_source");
      const before = await charge(original.sourceCallId),
        target = await charge(original.targetCallId);
      expect(before?.bytes).toBe(0);
      const hold = await createDataRequest.call(
        { contactId: original.subjectContactId, request: { kind: "erasure" } },
        OWNER,
      );
      await verifyDataRequest.call(
        { id: hold.id, method: "Fictional actual original quota subject verification" },
        OWNER,
      );
      await addRetentionException.call(
        {
          dataRequestId: hold.id,
          scope: "media.storageTransfers",
          reason: "legal_claim",
          legalBasis: "Fictional same-original hold before duplicate quota proof",
        },
        OWNER,
      );
      await failure(
        db().transaction((tx) =>
          releaseTransferQuota(tx, { objectId: original.objectId, side: "source" }),
        ),
      );
      expect(await charge(original.sourceCallId)).toEqual(before);
      expect(await charge(original.targetCallId)).toEqual(target);
    }, 60000);
    it("new actual original facts reopen only the same token debt and make its historical release proof unusable", async () => {
      stage("late_original");
      const actual = await caller(original.sourceCallId),
        row = await charge(actual.id);
      expect(actual.state).toBe("unknown");
      expect(row?.bytes).toBeGreaterThan(0);
      expect(row?.pendingToken).toBe(actual.quotaToken);
      const before = await db().select().from(observations);
      await failure(
        db().transaction((tx) =>
          releaseTransferQuota(tx, { objectId: original.objectId, side: "source" }),
        ),
      );
      expect(await charge(actual.id)).toEqual(row);
      expect(await db().select().from(observations)).toEqual(before);
    }, 60000);
  },
);

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Root must FIRST run the actual frozen pre-column producer
// and real retained first capture, then normal upgrade in a NEW database.
// This file never seeds positive history, changes a birth or publishes an ABI.
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/core/db";
import { ready } from "@/core/runtime";
import { getJob, stopJobs } from "@/core/jobs";
import { eraseMediaStorageOperations } from "@/core/media/writes/write-privacy";
import { eraseMultipartOperations } from "@/core/media/multipart/multipart-privacy";
import { dataRequests, dataRequestArtifacts } from "@/core/privacy/schema";
import {
  createDataRequest,
  verifyDataRequest,
  fulfillDataRequest,
  addRetentionException,
} from "@/core/privacy/service";
import { mediaUploads, mediaObjects } from "@/core/media/schema";
import { mediaObjectWrites } from "@/core/media/writes/write-schema";
import { mediaOriginalErasureScopes } from "@/core/media/erasure-schema";
import { mediaStorageTransferRequests } from "@/core/media/transfer/transfer-request-schema";
import { readOriginalUploadLegacyAnchor } from "@/core/media/originals/original-upload-evidence";
import { firstOriginalMediaMembership } from "@/core/media/originals/original-erasure-proof";
import { lockTransferInventory } from "@/core/media/transfer/transfer-authority";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import { closeDb, failure, hasDatabase, OWNER } from "../helpers/spine";
const fixture = z
  .object({
    kind: z.enum(["retired_written", "unknown_unwritten", "unrecoverable_retired_written"]),
    uploadId: z.uuid(),
    sourceRequestId: z.uuid(),
    subjectContactId: z.uuid(),
    verifiedRequestId: z.uuid(),
  })
  .strict();
type Fixture = z.infer<typeof fixture>;
const fixturePath = process.env.FREEHOLDER_MEDIA_LEGACY_UPLOAD_UPGRADE_FIXTURE;
describe.runIf(hasDatabase && Boolean(fixturePath))(
  "actual pre-column producer to new normal legacy-upload recovery (one preserved cohort per named case)",
  () => {
    let original: Fixture;
    beforeAll(async () => {
      await ready();
      await stopJobs();
      if (!fixturePath)
        throw Error("Root must supply the safe UUID-only genuine pre-column upgrade manifest.");
      original = fixture.parse(JSON.parse(await readFile(fixturePath, "utf8")) as unknown);
      const [row] = await db()
        .select()
        .from(dataRequests)
        .where(eq(dataRequests.id, original.verifiedRequestId));
      if (!row || row.contactId !== original.subjectContactId || !row.verifiedAt)
        throw Error(
          "A genuinely created and verified NEW same-subject request is required; fixture data grants no authority.",
        );
    }, 60000);
    afterAll(closeDb);
    async function retained() {
      const [upload] = await db()
          .select()
          .from(mediaUploads)
          .where(
            and(eq(mediaUploads.id, original.uploadId), isNull(mediaUploads.originalReservationId)),
          ),
        [scope] = await db()
          .select()
          .from(mediaOriginalErasureScopes)
          .where(
            and(
              eq(mediaOriginalErasureScopes.requestId, original.sourceRequestId),
              eq(mediaOriginalErasureScopes.scope, "media.multipartOperations"),
            ),
          ),
        [receipt] = await db()
          .select()
          .from(dataRequestArtifacts)
          .where(eq(dataRequestArtifacts.dataRequestId, original.sourceRequestId));
      if (!upload || !scope?.complete || !receipt)
        throw Error(
          "Restore the actual old NULL upload, complete original capture and original receipt; do not seed a replacement.",
        );
      return { upload, scope, receipt };
    }
    function written() {
      if (original.kind !== "retired_written")
        throw Error(
          "This named case requires a fresh independently proven actual retired-written pre-column cohort.",
        );
    }
    async function actualAnchor() {
      const anchor = await db().transaction((tx) =>
        readOriginalUploadLegacyAnchor(tx, original.uploadId, original.verifiedRequestId),
      );
      if (!anchor)
        throw Error(
          "The genuine old pointer/capture/caller/full retirement proof is unavailable; preserve the first failure and cohort.",
        );
      return anchor;
    }
    async function forged(changes: { reservationId?: string; pointerWitness?: string }) {
      written();
      const before = await retained(),
        anchor = await actualAnchor(),
        requests = await db().select().from(mediaStorageTransferRequests),
        pointers = await db().select().from(mediaObjects),
        receipts = await db().select().from(mediaObjectWrites);
      const body = firstOriginalMediaMembership({
        receipts,
        resources: [],
        uploads: [before.upload],
        reservations: pointers,
        legacyUploadAnchors: [{ id: before.upload.id, anchor: { ...anchor, ...changes } }],
      });
      const error = await failure(
        db().transaction(async (tx) => {
          await lockTransferInventory(tx);
          return tx
            .insert(mediaOriginalErasureScopes)
            .values({
              requestId: original.verifiedRequestId,
              scope: "media.multipartOperations",
              membership: body,
              captureDigest: transferDigest(body),
              complete: false,
            });
        }),
      );
      const cause = z.object({ code: z.literal("23514"), message: z.string() }).parse(error.cause);
      expect(cause.message).toContain("A future legacy anchor needs");
      expect(
        await db()
          .select()
          .from(mediaOriginalErasureScopes)
          .where(eq(mediaOriginalErasureScopes.requestId, original.verifiedRequestId)),
      ).toEqual([]);
      expect(await retained()).toEqual(before);
      expect(await db().select().from(mediaStorageTransferRequests)).toEqual(requests);
    }
    it("native pointer-domain prerequisite: SQL anchor equals the WHOLE actual old Drizzle pointer witness including NULLs and ISO-millisecond dates", async () => {
      written();
      const before = await retained(),
        anchor = await actualAnchor(),
        [pointer] = await db()
          .select()
          .from(mediaObjects)
          .where(
            and(
              eq(mediaObjects.uploadId, before.upload.id),
              eq(mediaObjects.reservationId, anchor.reservationId),
            ),
          );
      if (!pointer)
        throw Error("The genuine surviving old primary pointer is required before minimization.");
      expect(anchor.pointerWitness).toBe(transferDigest(pointer));
      expect(before.scope.membership.reservations).toContainEqual({
        id: anchor.reservationId,
        keyDigest: anchor.keyDigest,
        witness: anchor.pointerWitness,
      });
      expect(anchor.requestId).toBe(before.scope.requestId);
      expect(anchor.captureDigest).toBe(before.scope.captureDigest);
      expect(before.upload.originalReservationId).toBeNull();
    }, 60000);
    it("retains the authenticated old literal upload witness without rehashing a new NULL column or projecting the current row", async () => {
      written();
      const before = await retained(),
        anchor = await actualAnchor(),
        oldMember = before.scope.membership.uploads.find((row) => row.id === before.upload.id);
      expect(anchor.uploadWitness).toBe(oldMember?.witness);
      expect(anchor.uploadWitness).not.toBe(transferDigest(before.upload));
      expect(before.upload.originalReservationId).toBeNull();
      expect(await retained()).toEqual(before);
    }, 60000);
    it("a genuine NEW verified erasure reduces only the retired original cohort, preserving NULL and all original captures/receipts without another physical request", async () => {
      written();
      const before = await retained(),
        anchor = await actualAnchor(),
        physical = await db().select().from(mediaStorageTransferRequests);
      await fulfillDataRequest.call(
        { id: original.verifiedRequestId, confirmation: "ERASE" },
        OWNER,
      );
      const [upload] = await db()
          .select()
          .from(mediaUploads)
          .where(eq(mediaUploads.id, before.upload.id)),
        [scope] = await db()
          .select()
          .from(mediaOriginalErasureScopes)
          .where(
            and(
              eq(mediaOriginalErasureScopes.requestId, original.verifiedRequestId),
              eq(mediaOriginalErasureScopes.scope, "media.multipartOperations"),
            ),
          );
      expect(upload).toMatchObject({
        originalReservationId: null,
        ownerContactId: null,
        uploadedBy: "erased",
        storageKey: `retained:${anchor.keyDigest}`,
        filename: "[erased]",
      });
      expect(scope?.membership.uploads[0]).toMatchObject({
        id: before.upload.id,
        reservationId: null,
        keyDigest: anchor.keyDigest,
        legacyAnchor: anchor,
      });
      expect(
        (
          await db()
            .select()
            .from(mediaOriginalErasureScopes)
            .where(
              and(
                eq(mediaOriginalErasureScopes.requestId, original.sourceRequestId),
                eq(mediaOriginalErasureScopes.scope, "media.multipartOperations"),
              ),
            )
        )[0],
      ).toEqual(before.scope);
      expect(
        (
          await db()
            .select()
            .from(dataRequestArtifacts)
            .where(eq(dataRequestArtifacts.id, before.receipt.id))
        )[0],
      ).toEqual(before.receipt);
      const after = await db().select().from(mediaStorageTransferRequests);
      expect(after.map((row) => row.id).sort()).toEqual(physical.map((row) => row.id).sort());
      for (const row of after) {
        const originalRequest = physical.find((old) => old.id === row.id);
        expect(row.returnedAt).toEqual(originalRequest?.returnedAt);
        expect(row.stopReceiptId).toEqual(originalRequest?.stopReceiptId);
        expect(row.tokenDigest).toBe(originalRequest?.tokenDigest);
        expect(row.descriptorDigest).toBe(originalRequest?.descriptorDigest);
      }
    }, 60000);
    it(
      "refuses a forged old pointer witness even under actual current runtime authority and a matching capture hash",
      () => forged({ pointerWitness: "f".repeat(64) }),
      60000,
    );
    it(
      "refuses a different reservation UUID without adopting an equal current locator",
      () => forged({ reservationId: randomUUID() }),
      60000,
    );
    it("an actual newly named same-subject hold invalidates current legacy authority while the original raw evidence remains unchanged", async () => {
      written();
      const before = await retained();
      await actualAnchor();
      const hold = await createDataRequest.call(
        { contactId: original.subjectContactId, request: { kind: "erasure" } },
        OWNER,
      );
      await verifyDataRequest.call(
        { id: hold.id, method: "Fictional actual hold subject verification" },
        OWNER,
      );
      await addRetentionException.call(
        {
          dataRequestId: hold.id,
          scope: "media.multipartOperations",
          reason: "legal_claim",
          legalBasis: "Fictional named preservation before legacy metadata reduction",
        },
        OWNER,
      );
      expect(
        await db().transaction((tx) =>
          readOriginalUploadLegacyAnchor(tx, original.uploadId, original.verifiedRequestId),
        ),
      ).toBeNull();
      expect(await retained()).toEqual(before);
    }, 60000);
    it("a genuine pre-caller full-NULL retired written cohort stays pending without inventing birth, DELETE or anchor evidence", async () => {
      if (original.kind !== "unrecoverable_retired_written")
        throw Error(
          "This named control requires its own genuine pre-caller full-NULL written cohort.",
        );
      const before = await retained(),
        physical = await db().select().from(mediaStorageTransferRequests),
        writes = await db().select().from(mediaObjectWrites),
        pointers = await db().select().from(mediaObjects);
      expect(writes).toHaveLength(1);
      expect(writes[0]).toMatchObject({
        operation: "put",
        originalReservationId: null,
        writerRuntimeId: null,
      });
      expect(pointers.every((row) => row.reservationId === null)).toBe(true);
      expect(
        await db().transaction((tx) =>
          readOriginalUploadLegacyAnchor(tx, original.uploadId, original.verifiedRequestId),
        ),
      ).toBeNull();
      const applied = await fulfillDataRequest.call(
          { id: original.verifiedRequestId, confirmation: "ERASE" },
          OWNER,
        ),
        parsed = z
          .object({
            outcomes: z.array(
              z.object({ scope: z.string(), pendingJobs: z.array(z.uuid()).optional() }),
            ),
          })
          .parse(applied.artifact.body);
      let attempts = 0;
      for (const outcome of parsed.outcomes)
        for (const id of outcome.pendingJobs ?? []) {
          if (outcome.scope === "media.storageOperations") {
            const job = await getJob("core.eraseMediaStorageOperations", id);
            if (!job) throw Error("The actual legacy storage job is missing.");
            await expect(eraseMediaStorageOperations(job.data)).rejects.toThrow();
            attempts++;
          } else if (outcome.scope === "media.multipartOperations") {
            const job = await getJob("core.eraseMediaMultipartOperations", id);
            if (!job) throw Error("The actual legacy upload job is missing.");
            await expect(eraseMultipartOperations(job.data)).rejects.toThrow();
            attempts++;
          }
        }
      expect(attempts).toBeGreaterThan(0);
      const [request] = await db()
        .select()
        .from(dataRequests)
        .where(eq(dataRequests.id, original.verifiedRequestId));
      expect(request?.status).toBe("in_progress");
      expect(await db().select().from(mediaObjectWrites)).toEqual(writes);
      const afterPointers = await db().select().from(mediaObjects);
      expect(
        afterPointers.map((row) => ({
          key: row.key,
          reservationId: row.reservationId,
          uploadId: row.uploadId,
          ownerContactId: row.ownerContactId,
        })),
      ).toEqual(
        pointers.map((row) => ({
          key: row.key,
          reservationId: row.reservationId,
          uploadId: row.uploadId,
          ownerContactId: row.ownerContactId,
        })),
      );
      expect(await db().select().from(mediaStorageTransferRequests)).toEqual(physical);
      const after = await retained();
      expect(after.scope).toEqual(before.scope);
      expect(after.receipt).toEqual(before.receipt);
      expect({ ...after.upload, assetId: null }).toEqual({ ...before.upload, assetId: null });
    }, 60000);
    it("a genuine unknown unwritten old NULL remains pending without inventing any missing caller or provider proof", async () => {
      if (original.kind !== "unknown_unwritten")
        throw Error(
          "Root must prepare a genuine old unknown/unwritten cohort for this named control; no positive rows may be fabricated.",
        );
      const before = await retained(),
        physical = await db().select().from(mediaStorageTransferRequests);
      expect(
        await db().transaction((tx) =>
          readOriginalUploadLegacyAnchor(tx, original.uploadId, original.verifiedRequestId),
        ),
      ).toBeNull();
      await fulfillDataRequest.call(
        { id: original.verifiedRequestId, confirmation: "ERASE" },
        OWNER,
      );
      const [request] = await db()
          .select()
          .from(dataRequests)
          .where(eq(dataRequests.id, original.verifiedRequestId)),
        [after] = await db()
          .select()
          .from(mediaUploads)
          .where(eq(mediaUploads.id, before.upload.id));
      expect(request?.status).toBe("in_progress");
      expect(after).toMatchObject({
        originalReservationId: null,
        storageKey: before.upload.storageKey,
        uploadedBy: before.upload.uploadedBy,
        ownerContactId: before.upload.ownerContactId,
      });
      expect((await retained()).scope).toEqual(before.scope);
      expect(await db().select().from(mediaStorageTransferRequests)).toEqual(physical);
    }, 60000);
  },
);

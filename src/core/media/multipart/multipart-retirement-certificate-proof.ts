// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Safe versioned certificate data only. Parsing is never storage authority;
// the system service and SQL independently derive/validate real first proof.
import { z } from "zod";
import { transferConflict, transferDigest } from "../transfer/transfer-proof";
const id = z.uuid(),
  digest = z.string().regex(/^[a-f0-9]{64}$/),
  epoch = z.string().regex(/^-?[0-9]+(?:\.[0-9]{1,6})?$/),
  nullableDigest = digest.nullable(),
  nullableId = id.nullable(),
  nullableEpoch = epoch.nullable(),
  count = z.number().int().nonnegative().max(50000);
export const ORIGINAL_MULTIPART_RETIREMENT_FORMAT = "freeholder.original-multipart-retirement/v1";
export const originalMultipartRetirementProof = z
  .object({
    format: z.literal(ORIGINAL_MULTIPART_RETIREMENT_FORMAT),
    resource: z
      .object({
        id,
        uploadId: id,
        reservationId: id,
        namespace: digest,
        keyDigest: digest,
        bindingDigest: digest,
        uploadIdDigest: digest,
        bytes: z
          .number()
          .int()
          .nonnegative()
          .max(5 * 1024 ** 3),
        retiredAtEpoch: epoch,
      })
      .strict(),
    creation: z
      .object({
        operationId: id,
        callerId: id,
        requestId: id,
        baselineDigest: digest,
        reviewId: nullableId,
      })
      .strict(),
    retirement: z
      .object({
        operationId: id,
        callerId: id,
        requestId: id,
        readCallId: id,
        inventoryId: id,
        stopDrainId: nullableId,
        stopProofDigest: nullableDigest,
      })
      .strict(),
    operations: z
      .array(
        z
          .object({
            id,
            kind: z.enum(["create", "sign", "abort"]),
            runtimeId: id,
            writerFinishedAtEpoch: nullableEpoch,
            acceptedAtEpoch: nullableEpoch,
            baselineDigest: nullableDigest,
            partIssueDigest: nullableDigest,
            partBodiesDigest: nullableDigest,
            partsDigest: nullableDigest,
          })
          .strict(),
      )
      .min(2)
      .max(50000),
    callers: z
      .array(
        z
          .object({
            id,
            operationId: id,
            kind: z.enum([
              "multipart_create",
              "multipart_sign",
              "multipart_abort",
              "multipart_recovery_inspect",
              "multipart_retirement_inventory",
            ]),
            namespace: digest,
            requestDigest: digest,
            tokenDigest: digest,
            runtimeId: id,
            runtimeDigest: digest,
            returnedAtEpoch: nullableEpoch,
            resultDigest: nullableDigest,
            acceptedAtEpoch: nullableEpoch,
            stopReceiptId: nullableId,
          })
          .strict(),
      )
      .min(2)
      .max(50000),
    requests: z
      .array(
        z
          .object({
            id,
            callId: id,
            keyDigest: nullableDigest,
            descriptorDigest: digest,
            tokenDigest: digest,
            runtimeDigest: digest,
            returnedAtEpoch: nullableEpoch,
            observationCount: count,
            factMembershipDigest: digest,
          })
          .strict(),
      )
      .min(1)
      .max(50000),
    inventories: z
      .array(
        z
          .object({
            id,
            operationId: id,
            anchorCallId: nullableId,
            proofCallId: nullableId,
            purpose: z.enum(["recovery", "retirement"]),
            side: z.literal("source"),
            namespace: digest,
            originalWitness: nullableDigest,
            state: z.enum(["capturing", "complete", "blocked"]),
            firstDigest: nullableDigest,
            confirmedDigest: nullableDigest,
            completedAtEpoch: nullableEpoch,
            pageMembershipDigest: digest,
            entryMembershipDigest: digest,
          })
          .strict(),
      )
      .min(1)
      .max(50000),
    pages: z
      .array(
        z
          .object({
            id,
            inventoryId: id,
            callId: id,
            pass: z.union([z.literal(0), z.literal(1)]),
            kind: z.enum(["configuration", "objects", "versions", "sessions"]),
            cursorDigest: digest,
            pageDigest: digest,
            membershipDigest: digest,
            entryCount: count,
          })
          .strict(),
      )
      .min(8)
      .max(50000),
    reviews: z
      .array(
        z
          .object({
            id,
            operationId: id,
            callId: id,
            readCallId: id,
            inventoryId: nullableId,
            outcome: z.enum(["applied", "retired"]),
            originalWitness: digest,
            evidenceDigest: digest,
            stopDrainId: nullableId,
          })
          .strict(),
      )
      .max(50000),
  })
  .strict();
export type OriginalMultipartRetirementProof = z.infer<typeof originalMultipartRetirementProof>;
export function requireOriginalMultipartRetirementProof(
  value: unknown,
): OriginalMultipartRetirementProof {
  const parsed = originalMultipartRetirementProof.parse(value);
  if (new TextEncoder().encode(JSON.stringify(parsed)).byteLength > 16 * 1024 * 1024)
    transferConflict(
      "The complete original retirement certificate exceeds its bounded evidence budget; no subset may be sealed.",
    );
  for (const rows of [
    parsed.operations,
    parsed.callers,
    parsed.requests,
    parsed.inventories,
    parsed.pages,
    parsed.reviews,
  ])
    if (
      new Set(rows.map((row) => row.id)).size !== rows.length ||
      rows.some((row, index) => index > 0 && rows[index - 1]!.id >= row.id)
    )
      transferConflict("Keep every original certificate member once in immutable ID order.");
  const operationIds = new Set(parsed.operations.map((row) => row.id)),
    callerIds = new Set(parsed.callers.map((row) => row.id)),
    inventoryIds = new Set(parsed.inventories.map((row) => row.id));
  const creation = parsed.operations.find((row) => row.id === parsed.creation.operationId),
    retirement = parsed.operations.find((row) => row.id === parsed.retirement.operationId),
    creator = parsed.callers.find((row) => row.id === parsed.creation.callerId),
    abort = parsed.callers.find((row) => row.id === parsed.retirement.callerId),
    read = parsed.callers.find((row) => row.id === parsed.retirement.readCallId),
    birth = parsed.requests.find((row) => row.id === parsed.creation.requestId),
    removal = parsed.requests.find((row) => row.id === parsed.retirement.requestId),
    inventory = parsed.inventories.find((row) => row.id === parsed.retirement.inventoryId);
  if (
    creation?.kind !== "create" ||
    retirement?.kind !== "abort" ||
    creator?.kind !== "multipart_create" ||
    creator.operationId !== creation.id ||
    abort?.kind !== "multipart_abort" ||
    abort.operationId !== retirement.id ||
    read?.kind !== "multipart_recovery_inspect" ||
    read.operationId !== retirement.id ||
    birth?.callId !== creator.id ||
    removal?.callId !== abort.id ||
    inventory?.operationId !== retirement.id ||
    inventory.anchorCallId !== abort.id ||
    inventory.proofCallId !== read.id ||
    inventory.purpose !== "retirement" ||
    inventory.state !== "complete" ||
    !inventory.completedAtEpoch ||
    !inventory.firstDigest ||
    inventory.firstDigest !== inventory.confirmedDigest ||
    (parsed.retirement.stopDrainId === null && parsed.retirement.stopProofDigest !== null) ||
    (parsed.retirement.stopDrainId !== null && parsed.retirement.stopProofDigest === null) ||
    parsed.callers.some(
      (row) => !operationIds.has(row.operationId) || row.namespace !== parsed.resource.namespace,
    ) ||
    parsed.requests.some((row) => !callerIds.has(row.callId)) ||
    parsed.inventories.some(
      (row) => !operationIds.has(row.operationId) || row.namespace !== parsed.resource.namespace,
    ) ||
    parsed.pages.some((row) => !inventoryIds.has(row.inventoryId) || !callerIds.has(row.callId)) ||
    parsed.reviews.some(
      (row) =>
        !operationIds.has(row.operationId) ||
        !callerIds.has(row.callId) ||
        !callerIds.has(row.readCallId),
    )
  )
    transferConflict(
      "The compact certificate must preserve its exact original resource, CREATE, ABORT, real reads and complete inventory membership.",
    );
  const reviewIds = new Set(parsed.reviews.map((row) => row.id));
  if (
    creation.baselineDigest !== parsed.creation.baselineDigest ||
    (parsed.creation.reviewId !== null &&
      !parsed.reviews.some(
        (row) =>
          row.id === parsed.creation.reviewId &&
          row.operationId === creation.id &&
          row.callId === creator.id &&
          row.outcome === "applied",
      )) ||
    parsed.callers.some((row) => row.stopReceiptId !== null && !reviewIds.has(row.stopReceiptId)) ||
    parsed.inventories.some(
      (row) =>
        (row.anchorCallId !== null && !callerIds.has(row.anchorCallId)) ||
        (row.proofCallId !== null && !callerIds.has(row.proofCallId)),
    ) ||
    parsed.reviews.some((row) => row.inventoryId !== null && !inventoryIds.has(row.inventoryId))
  )
    transferConflict(
      "Preserve every exact original review, immutable baseline and first inventory reference.",
    );
  return parsed;
}
export function originalMultipartCertificateDigest(
  value: OriginalMultipartRetirementProof,
): string {
  return transferDigest(requireOriginalMultipartRetirementProof(value));
}

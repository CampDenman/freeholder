// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Fictional scoped proof values are not actual stop acceptance.
import { describe, expect, it } from "vitest";
import { requireAppliedOriginalPutReview } from "@/core/media/originals/original-applied-review-proof";
import { providerInventoryDigest } from "@/core/media/transfer/transfer-inventory-proof";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const namespace = "a".repeat(64),
  instance = "00000000-0000-4000-8000-000000000001",
  boot = "00000000-0000-4000-8000-000000000002",
  callId = "00000000-0000-4000-8000-000000000003",
  requestId = "00000000-0000-4000-8000-000000000004",
  stopId = "00000000-0000-4000-8000-000000000005",
  receiptId = "00000000-0000-4000-8000-000000000006",
  reviewId = "00000000-0000-4000-8000-000000000007",
  proofId = "00000000-0000-4000-8000-000000000008",
  inventoryId = "00000000-0000-4000-8000-000000000009",
  key = "private/applied-original.bin";
function targetFixture(): Parameters<typeof requireAppliedOriginalPutReview>[0] {
  const createdAt = new Date("2026-11-13T00:00:00Z"),
    capturedAt = new Date("2026-11-13T00:01:00Z"),
    verifiedAt = new Date("2026-11-13T00:02:00Z"),
    completedAt = new Date("2026-11-13T00:03:00Z"),
    runtimeIdentity = { kind: "linux" as const, instance, pid: 123, boot, startTicks: "100" },
    binding = { kind: "s3" as const, namespace, location: { bucket: "fictional-owned" } },
    descriptor = {
      kind: "object.put" as const,
      binding,
      key,
      createOnly: true,
      sha256: "b".repeat(64),
      bytes: 6,
    },
    revision = { kind: "etag" as const, namespace, key, value: '"original"' },
    configuration = { versioning: "disabled" as const, softDeleteSeconds: 0, retentionSeconds: 0 },
    entries = [{ kind: "object" as const, key, bytes: 6, current: true, revision }],
    first = { configuration, entries },
    confirmed = structuredClone(first),
    digest = providerInventoryDigest(configuration, entries);
  return {
    receiptId,
    caller: {
      id: callId,
      runtimeId: instance,
      runtimeIdentity,
      namespace,
      createdAt,
      returnedAt: null,
      state: "stopped",
      stopReceiptId: reviewId,
      stoppedAt: completedAt,
    },
    requests: [
      {
        id: requestId,
        tokenDigest: "c".repeat(64),
        callId,
        runtimeIdentity: { ...runtimeIdentity },
        descriptor,
        descriptorDigest: transferDigest(descriptor),
        createdAt,
        returnedAt: null,
      },
    ],
    stop: {
      id: stopId,
      namespace,
      state: "released",
      sourceRevision: "d".repeat(40),
      executorIdentity: `linux-systemd:${boot}`,
      originalProcesses: {
        format: "freeholder.media-writer-drain/v1",
        boot,
        unit: "freeholder.service",
        invocation: "e".repeat(32),
        group: "/system.slice/freeholder.service",
        processes: [{ pid: 123, startTicks: "100" }],
      },
      stopProofDigest: "f".repeat(64),
      createdAt: capturedAt,
      verifiedAt,
      releasedAt: completedAt,
    },
    review: {
      id: reviewId,
      objectReceiptId: receiptId,
      objectId: null,
      multipartOperationId: null,
      callId,
      readCallId: proofId,
      inventoryId,
      outcome: "applied",
      permitsRetry: false,
      stopDrainId: stopId,
      originalCallWitness: "1".repeat(64),
    },
    proofCallId: proofId,
    inventory: {
      id: inventoryId,
      state: "complete",
      purpose: "recovery",
      objectReceiptId: receiptId,
      anchorCallId: callId,
      proofCallId: proofId,
      originalWitness: "2".repeat(64),
      firstDigest: digest,
      confirmedDigest: digest,
      completedAt,
    },
    actual: {
      key,
      namespace,
      sha256: "b".repeat(64),
      bytes: 6,
      revision,
      requestProof: { id: requestId, tokenDigest: "c".repeat(64) },
    },
    first,
    confirmed,
  };
}

function target() {
  const input = targetFixture();
  input.transferObjectId = "00000000-0000-4000-8000-000000000010";
  input.review.objectId = input.transferObjectId;
  input.review.objectReceiptId = null;
  return input;
}
describe("exact target applied review context", () => {
  it("consumes the exact target-object review while preserving missing actual caller/physical returns", () => {
    const input = target(),
      before = structuredClone(input);
    expect(requireAppliedOriginalPutReview(input).id).toBe(requestId);
    expect(input).toEqual(before);
    expect(input.caller.returnedAt).toBeNull();
    expect(input.requests[0]?.returnedAt).toBeNull();
  });
  it("refuses a different target object even when the physical key, nonce and bytes are equal", () => {
    const input = target();
    input.review.objectId = stopId;
    expect(() => requireAppliedOriginalPutReview(input)).toThrow("immutable applied review");
  });
  it("cannot convert an ordinary receipt review into transfer authority by choosing a current object", () => {
    const input = targetFixture();
    input.transferObjectId = stopId;
    expect(() => requireAppliedOriginalPutReview(input)).toThrow("immutable applied review");
  });
  it("does not expose a target review as ordinary standalone retirement authority", () => {
    const input = target();
    delete input.transferObjectId;
    expect(() => requireAppliedOriginalPutReview(input)).toThrow("immutable applied review");
  });
});

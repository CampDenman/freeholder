// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Fictional proof values are not actual executor acceptance.
import { describe, expect, it } from "vitest";
import { requireAppliedOriginalPutReview } from "@/core/media/originals/original-applied-review-proof";
import type { OriginalAbsenceRead } from "@/core/media/originals/original-retirement-proof";
import { requireOriginalPhysicalAbsenceProof } from "@/core/media/originals/original-retirement-proof";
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
function fixture(): Parameters<typeof requireAppliedOriginalPutReview>[0] {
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
describe("immutable affirmative original review retirement source", () => {
  it("consumes exact independently stopped affirmative proof without inventing either missing return", () => {
    const input = fixture(),
      before = structuredClone(input);
    expect(requireAppliedOriginalPutReview(input).id).toBe(requestId);
    expect(input).toEqual(before);
    expect(input.caller.returnedAt).toBeNull();
    expect(input.requests[0]?.returnedAt).toBeNull();
  });
  it("preserves the portable reviewed actual-finish path without requiring Linux evidence", () => {
    const input = fixture();
    input.stop = null;
    input.review.stopDrainId = null;
    input.caller.runtimeIdentity = { kind: "node", instance, pid: 123 };
    input.caller.returnedAt = input.inventory.completedAt;
    input.requests[0]!.runtimeIdentity = { ...input.caller.runtimeIdentity };
    input.requests[0]!.returnedAt = input.caller.returnedAt;
    expect(requireAppliedOriginalPutReview(input).id).toBe(requestId);
  });
  it("refuses an independent stop without its exact completed affirmative review", () => {
    const input = fixture();
    input.review.outcome = "not_applied";
    expect(() => requireAppliedOriginalPutReview(input)).toThrow("immutable applied review");
  });
  it("refuses another receipt, caller, read, inventory or substituted review reference", () => {
    for (const field of ["objectReceiptId", "callId", "readCallId", "inventoryId", "id"] as const) {
      const input = fixture();
      input.review[field] = stopId;
      expect(() => requireAppliedOriginalPutReview(input)).toThrow("immutable applied review");
    }
  });
  it("refuses retry authority, an incomplete first inventory and changed retained inventory digests", () => {
    for (const change of ["retry", "incomplete", "digest"]) {
      const input = fixture();
      if (change === "retry") input.review.permitsRetry = true;
      else if (change === "incomplete") input.inventory.state = "capturing";
      else input.inventory.firstDigest = "0".repeat(64);
      expect(() => requireAppliedOriginalPutReview(input)).toThrow("immutable applied review");
    }
  });
  it("refuses a changed original nonce or original physical descriptor rather than adopting equal current bytes", () => {
    const input = fixture();
    input.actual.requestProof = { id: stopId, tokenDigest: "c".repeat(64) };
    expect(() => requireAppliedOriginalPutReview(input)).toThrow("exact original admitted write");
    const other = fixture();
    other.requests[0]!.descriptor.key = "later.bin";
    expect(() => requireAppliedOriginalPutReview(other)).toThrow();
  });
  it("refuses a missing or different independent executor stop despite a positive original read", () => {
    const input = fixture();
    input.stop = null;
    expect(() => requireAppliedOriginalPutReview(input)).toThrow("immutable applied review");
    const other = fixture();
    other.stop!.executorIdentity = "another-runtime";
    expect(() => requireAppliedOriginalPutReview(other)).toThrow("runtime birth");
  });
  it("refuses still-retained original session or version debt in the old affirmative inventory", () => {
    for (const kind of ["session", "version"] as const) {
      const input = fixture(),
        entry = {
          kind,
          key,
          bytes: 6,
          current: false,
          ...(kind === "session"
            ? { sessionId: "retained" }
            : { revision: { ...input.actual.revision, versionId: "retained" } }),
        };
      input.first.entries = [...input.first.entries, entry];
      input.confirmed = structuredClone(input.first);
      input.inventory.firstDigest = input.inventory.confirmedDigest = providerInventoryDigest(
        input.first.configuration,
        input.first.entries,
      );
      expect(() => requireAppliedOriginalPutReview(input)).toThrow("Retained versions, sessions");
    }
  });
  it("requires new pinned finished absence and two complete absence inventories after the positive review", () => {
    const input = fixture(),
      write = requireAppliedOriginalPutReview(input),
      before = structuredClone(input),
      at = input.inventory.completedAt!,
      runtimeIdentity = { kind: "node" as const, instance, pid: 321 },
      descriptor = {
        kind: "object.read" as const,
        binding: write.descriptor.binding,
        key,
        expectedRevision: input.actual.revision,
      },
      absence: OriginalAbsenceRead = {
        id: proofId,
        kind: "ordinary_recovery_read",
        namespace,
        physicalKey: key,
        state: "returned",
        resultAbsent: at,
        expectedRevision: input.actual.revision,
        runtimeIdentity,
        returnedAt: at,
      },
      absenceRequests = [
        {
          id: inventoryId,
          tokenDigest: "3".repeat(64),
          callId: proofId,
          runtimeIdentity,
          returnedAt: at,
          state: "returned",
          descriptor,
          descriptorDigest: transferDigest(descriptor),
        },
      ],
      empty = { configuration: input.first.configuration, entries: [] };
    expect(
      requireOriginalPhysicalAbsenceProof(write, {
        key,
        namespace,
        revision: input.actual.revision,
        absence,
        absenceRequests,
        absenceRequestIds: [inventoryId],
        first: empty,
        confirmed: structuredClone(empty),
      }),
    ).toEqual(input.actual.revision);
    expect(input).toEqual(before);
    absence.returnedAt = null;
    expect(() =>
      requireOriginalPhysicalAbsenceProof(write, {
        key,
        namespace,
        revision: input.actual.revision,
        absence,
        absenceRequests,
        absenceRequestIds: [inventoryId],
        first: empty,
        confirmed: empty,
      }),
    ).toThrow("fresh finished read");
  });
});

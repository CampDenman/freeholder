// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN: fictional proof inputs do not establish an actual host stop.
import { describe, expect, it } from "vitest";
import {
  requireKnownOriginalMultipartCreate,
  requireKnownOriginalEmptySession,
  requireReviewedOriginalCreate,
  type KnownOriginalCreateReview,
} from "@/core/media/multipart/multipart-known-create-proof";
import {
  newMultipartCreateBaseline,
  appendMultipartCreateBaseline,
  finishMultipartCreateBaseline,
  multipartBaselineResultDigest,
} from "@/core/media/multipart/multipart-create-baseline-proof";
import { providerInventoryDigest } from "@/core/media/transfer/transfer-inventory-proof";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const namespace = "a".repeat(64),
  key = "private/known-original.pdf",
  keyDigest = "b".repeat(64),
  uploadId = "authentic-first-upload",
  instance = "00000000-0000-4000-8000-000000000001",
  callId = "00000000-0000-4000-8000-000000000002",
  createId = "00000000-0000-4000-8000-000000000003",
  reviewId = "00000000-0000-4000-8000-000000000004",
  operationId = "00000000-0000-4000-8000-000000000005",
  inspectionId = "00000000-0000-4000-8000-000000000006",
  inventoryId = "00000000-0000-4000-8000-000000000007",
  boot = "00000000-0000-4000-8000-000000000008";
const configuration = {
  versioning: "disabled" as const,
  softDeleteSeconds: 0,
  retentionSeconds: 0,
};
function original(): Parameters<typeof requireKnownOriginalMultipartCreate>[0] {
  const runtimeIdentity = { kind: "node" as const, instance, pid: 123 },
    binding = { kind: "s3" as const, namespace, location: { bucket: "fictional-private" } },
    createdAt = new Date("2026-11-13T00:00:00Z"),
    createAt = new Date("2026-11-13T00:00:02Z"),
    returnedAt = new Date("2026-11-13T00:00:03Z");
  const requests: Parameters<typeof requireKnownOriginalMultipartCreate>[0]["requests"][number][] =
      [],
    facts: Parameters<typeof requireKnownOriginalMultipartCreate>[0]["facts"][number][] = [];
  let baseline = newMultipartCreateBaseline({ callId, namespace, keyDigest });
  for (const pass of [0, 1] as const)
    for (const kind of ["configuration", "objects", "versions", "sessions"] as const) {
      const id = `00000000-0000-4000-8000-${String(100 + requests.length).padStart(12, "0")}`,
        descriptor = {
          kind:
            kind === "configuration"
              ? ("bucket.metadata" as const)
              : (`inventory.${kind}` as const),
          binding,
          cursor: null,
        },
        result = kind === "configuration" ? configuration : { entries: [], next: null };
      requests.push({
        id,
        callId,
        tokenDigest: "c".repeat(64),
        runtimeIdentity,
        descriptor,
        descriptorDigest: transferDigest(descriptor),
        createdAt,
        returnedAt: new Date("2026-11-13T00:00:01Z"),
      });
      baseline = appendMultipartCreateBaseline(
        baseline,
        {
          pass,
          kind,
          requestId: id,
          cursorDigest: transferDigest(null),
          nextCursorDigest: null,
          resultDigest: multipartBaselineResultDigest(result),
          count: 0,
          ...(kind === "configuration" ? { configuration } : {}),
        },
        key,
        result,
      );
    }
  const descriptor = {
    kind: "multipart.create" as const,
    binding,
    key,
    contentType: "application/pdf",
    checksumAlgorithm: "SHA256" as const,
    checksumType: "COMPOSITE" as const,
  };
  requests.push({
    id: createId,
    callId,
    tokenDigest: "d".repeat(64),
    runtimeIdentity,
    descriptor,
    descriptorDigest: transferDigest(descriptor),
    createdAt: createAt,
    returnedAt,
  });
  facts.push(
    {
      requestId: createId,
      facts: { stage: "response_body", status: 200, detailDigest: "e".repeat(64) },
    },
    { requestId: createId, facts: { stage: "accepted", status: 200, uploadId } },
    { requestId: createId, facts: { stage: "session", status: 200, uploadId } },
  );
  return {
    namespace,
    key,
    keyDigest,
    uploadId,
    writerFinishedAt: returnedAt,
    caller: { id: callId, runtimeId: instance, namespace, runtimeIdentity, createdAt, returnedAt },
    requests,
    baseline: finishMultipartCreateBaseline(baseline),
    facts,
    stop: null,
  };
}
function reviewed(): KnownOriginalCreateReview {
  const actual = original(),
    first = {
      configuration,
      entries: [{ kind: "session" as const, key, bytes: 0, current: false, sessionId: uploadId }],
    },
    digest = providerInventoryDigest(first.configuration, first.entries);
  return {
    record: {
      id: reviewId,
      multipartOperationId: operationId,
      callId,
      readCallId: inspectionId,
      inventoryId,
      outcome: "applied",
      permitsRetry: false,
      providerEvidenceDigest: "f".repeat(64),
      stopDrainId: null,
    },
    original: { ...actual, caller: { ...actual.caller, stopReceiptId: reviewId } },
    operationId,
    sourceEvidenceDigest: "f".repeat(64),
    inspection: {
      id: inspectionId,
      multipartOperationId: operationId,
      kind: "multipart_recovery_inspect",
      state: "returned",
      returnedAt: new Date("2026-11-13T00:00:04Z"),
      resultDigest: transferDigest({
        inspectionDigest: transferDigest({ state: "open", parts: [] }),
      }),
    },
    inventory: {
      id: inventoryId,
      multipartOperationId: operationId,
      anchorCallId: callId,
      proofCallId: inspectionId,
      state: "complete",
      firstDigest: digest,
      confirmedDigest: digest,
      completedAt: new Date("2026-11-13T00:00:05Z"),
    },
    first,
    confirmed: structuredClone(first),
  };
}
function physical(review: KnownOriginalCreateReview) {
  const create = review.original.requests.find((row) => row.id === createId);
  if (!create) throw Error("Original CREATE fixture required");
  return { ...create, state: "returned", observedUploadId: uploadId };
}
describe("known first-ACK original CREATE recovery", () => {
  it("accepts real portable finishes without requiring Linux or changing any first proof", () => {
    const input = original(),
      before = structuredClone(input);
    expect(requireKnownOriginalMultipartCreate(input).mode).toBe("actual_finish");
    expect(input).toEqual(before);
  });
  it("refuses unknown first ACK even when a singleton current session has the same key", () => {
    const input = original();
    input.facts = input.facts.filter((row) => row.facts.stage !== "session");
    expect(() => requireKnownOriginalMultipartCreate(input)).toThrow(
      "first original CREATE acknowledgement",
    );
  });
  it("refuses another first UploadId or contradictory retained original positive facts", () => {
    const input = original();
    input.uploadId = "later-session";
    expect(() => requireKnownOriginalMultipartCreate(input)).toThrow();
    const other = original();
    other.facts = [
      ...other.facts,
      {
        requestId: createId,
        facts: { stage: "session", status: 200, uploadId: "contradictory-first" },
      },
    ];
    expect(() => requireKnownOriginalMultipartCreate(other)).toThrow();
  });
  it("refuses a still-active caller despite complete empty inventories or written stop claims", () => {
    const input = original();
    input.caller.returnedAt = null;
    input.writerFinishedAt = null;
    expect(() => requireKnownOriginalMultipartCreate(input)).toThrow(
      "independently verified executor stop",
    );
  });
  it("requires both complete original baseline passes before the original CREATE and all actual frames", () => {
    const input = original();
    input.baseline.pages.pop();
    expect(() => requireKnownOriginalMultipartCreate(input)).toThrow();
    const other = original();
    other.requests[0]!.returnedAt = new Date("2026-11-13T00:00:04Z");
    expect(() => requireKnownOriginalMultipartCreate(other)).toThrow("before the original CREATE");
  });
  it("accepts exact independently stopped original identity without filling original NULL FINs", () => {
    const input = original(),
      runtime = { kind: "linux" as const, instance, pid: 123, boot, startTicks: "100" };
    input.caller.runtimeIdentity = runtime;
    input.caller.returnedAt = null;
    input.writerFinishedAt = null;
    for (const request of input.requests) request.runtimeIdentity = runtime;
    input.requests.at(-1)!.returnedAt = null;
    input.stop = {
      id: inventoryId,
      namespace,
      state: "verified",
      sourceRevision: "a".repeat(40),
      executorIdentity: `linux-systemd:${boot}`,
      originalProcesses: {
        format: "freeholder.media-writer-drain/v1",
        boot,
        unit: "freeholder.service",
        invocation: "a".repeat(32),
        group: "/system.slice/freeholder.service",
        processes: [{ pid: 123, startTicks: "100" }],
      },
      stopProofDigest: "b".repeat(64),
      createdAt: new Date("2026-11-13T00:00:04Z"),
      verifiedAt: new Date("2026-11-13T00:00:05Z"),
      releasedAt: null,
    };
    const before = structuredClone(input);
    expect(requireKnownOriginalMultipartCreate(input).mode).toBe("independent_stop");
    expect(input).toEqual(before);
    input.stop.executorIdentity = "unrelated-executor";
    expect(() => requireKnownOriginalMultipartCreate(input)).toThrow();
  });
  it("refuses another session, retained object/version or disagreeing provider policy", () => {
    for (const changed of ["session", "object", "policy"]) {
      const review = reviewed();
      if (changed === "session")
        review.first.entries = [
          { kind: "session", key, bytes: 0, current: false, sessionId: "other" },
        ];
      else if (changed === "object")
        review.first.entries = [
          ...review.first.entries,
          { kind: "object", key, bytes: 1, current: true },
        ];
      else review.first.configuration = { ...configuration, retentionSeconds: 30 };
      expect(() =>
        requireKnownOriginalEmptySession({
          key,
          uploadId,
          first: review.first,
          confirmed: review.confirmed,
        }),
      ).toThrow();
    }
  });
  it("requires the exact immutable review, real empty inspection and unchanged original physical identity", () => {
    const review = reviewed(),
      before = structuredClone(review);
    expect(() => requireReviewedOriginalCreate(review, physical(review))).not.toThrow();
    expect(review).toEqual(before);
    for (const field of ["review", "inspection", "request", "finish"]) {
      const other = reviewed(),
        request = physical(other);
      if (field === "review") other.record.callId = operationId;
      else if (field === "inspection")
        other.inspection.resultDigest = transferDigest({
          inspectionDigest: transferDigest({ state: "absent" }),
        });
      else if (field === "request") request.id = operationId;
      else request.returnedAt = null;
      expect(() => requireReviewedOriginalCreate(other, request)).toThrow();
    }
  });
});

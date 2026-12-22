// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Fictional stop values exercise structural checks only.
import { describe, expect, it } from "vitest";
import {
  requireLocallyClosedConditionalDelete,
  type ConditionalDeleteClosure,
} from "@/core/media/originals/original-delete-local-closure";
import {
  originalDeleteContinuation,
  type EarlierOriginalDelete,
} from "@/core/media/originals/original-delete-continuation";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function fixture(): ConditionalDeleteClosure & EarlierOriginalDelete {
  const createdAt = new Date("2026-11-13T00:00:00Z"),
    returnedAt = new Date("2026-11-13T00:01:00Z"),
    namespace = "a".repeat(64),
    key = "original/conditional.bin",
    runtimeIdentity = {
      kind: "linux" as const,
      instance: uuid(1),
      pid: 123,
      boot: uuid(2),
      startTicks: "100",
    },
    revision = { kind: "etag" as const, namespace, key, value: '"original-revision"' },
    descriptor = {
      kind: "object.delete" as const,
      binding: { kind: "s3" as const, namespace, location: { bucket: "fictional-owned" } },
      key,
      expectedRevision: revision,
    };
  const request: ConditionalDeleteClosure["requests"][number] &
    EarlierOriginalDelete["requests"][number] = {
    id: uuid(4),
    callId: uuid(3),
    descriptor,
    descriptorDigest: transferDigest(descriptor),
    tokenDigest: "b".repeat(64),
    runtimeIdentity: { ...runtimeIdentity },
    createdAt,
    returnedAt,
    state: "unknown",
  };
  return {
    id: uuid(3),
    runtimeId: uuid(1),
    runtimeIdentity,
    namespace,
    physicalKey: key,
    createdAt,
    returnedAt,
    writerFinishedAt: returnedAt,
    expectedRevision: revision,
    state: "unknown",
    resultDigest: transferDigest({ failed: true }),
    observedAcceptedAt: null,
    requests: [request],
    facts: [{ requestId: uuid(4), stage: "failed" }],
    executorStop: null,
  };
}
function stopped() {
  const input = fixture();
  input.returnedAt = null;
  input.writerFinishedAt = null;
  input.resultDigest = null;
  input.requests[0]!.returnedAt = null;
  input.executorStop = {
    id: uuid(5),
    namespace: input.namespace,
    state: "verified",
    sourceRevision: "c".repeat(40),
    executorIdentity: `linux-systemd:${uuid(2)}`,
    originalProcesses: {
      format: "freeholder.media-writer-drain/v1",
      boot: uuid(2),
      unit: "freeholder.service",
      invocation: "d".repeat(32),
      group: "/system.slice/freeholder.service",
      processes: [{ pid: 123, startTicks: "100" }],
    },
    stopProofDigest: "e".repeat(64),
    createdAt: new Date("2026-11-13T00:02:00Z"),
    verifiedAt: new Date("2026-11-13T00:03:00Z"),
    releasedAt: null,
  };
  return input;
}
describe("local conditional removal closure is not a remote ACK", () => {
  it("preserves authentic failed return and NULL remote acceptance while classifying real local finishes", () => {
    const input = fixture(),
      before = structuredClone(input);
    expect(requireLocallyClosedConditionalDelete(input)).toEqual({
      mode: "actual_local_finish",
      stopDrainId: null,
      stopProofDigest: null,
    });
    expect(input).toEqual(before);
    expect(input.observedAcceptedAt).toBeNull();
  });
  it("grants only explicit verification continuation; the original default policy still refuses an ambiguous DELETE", () => {
    const input = fixture();
    expect(() => originalDeleteContinuation([input])).toThrow();
    expect(originalDeleteContinuation([input], true)).toBe("verification_only");
  });
  it("keeps all missing actual FIN/result/ACK fields NULL through an independently covered local-stop proof", () => {
    const input = stopped(),
      before = structuredClone(input);
    expect(requireLocallyClosedConditionalDelete(input)).toMatchObject({
      mode: "independent_local_stop",
      stopDrainId: uuid(5),
    });
    expect(input).toEqual(before);
    expect(input.resultDigest).toBeNull();
    expect(input.requests[0]?.returnedAt).toBeNull();
  });
  it("refuses paused callers without an independent exact executor stop", () => {
    const input = stopped();
    input.executorStop = null;
    expect(() => requireLocallyClosedConditionalDelete(input)).toThrow(
      "independently verified executor",
    );
  });
  it("refuses a timeout/captured/unverified stop", () => {
    for (const state of ["capturing", "captured"]) {
      const input = stopped();
      input.executorStop!.state = state;
      expect(() => requireLocallyClosedConditionalDelete(input)).toThrow(
        "independently verified executor",
      );
    }
  });
  it("refuses another original process birth covered by an otherwise genuine-shaped stop", () => {
    const input = stopped();
    input.executorStop!.originalProcesses = {
      format: "freeholder.media-writer-drain/v1",
      boot: uuid(2),
      unit: "freeholder.service",
      invocation: "d".repeat(32),
      group: "/system.slice/freeholder.service",
      processes: [{ pid: 124, startTicks: "100" }],
    };
    expect(() => requireLocallyClosedConditionalDelete(input)).toThrow("runtime birth");
  });
  it("refuses local namespace, key, caller or immutable conditional generation substitution", () => {
    for (const field of ["namespace", "physicalKey", "id", "runtimeId"]) {
      const input = fixture();
      Object.assign(input, { [field]: "different-original" });
      expect(() => requireLocallyClosedConditionalDelete(input)).toThrow("one exact original");
    }
    const input = fixture();
    input.expectedRevision = { ...input.expectedRevision!, value: '"later-generation"' };
    expect(() => requireLocallyClosedConditionalDelete(input)).toThrow("one exact original");
  });
  it("refuses another request descriptor or multiple attempted removals instead of treating them as one caller", () => {
    const input = fixture();
    input.requests[0]!.descriptorDigest = "f".repeat(64);
    expect(() => requireLocallyClosedConditionalDelete(input)).toThrow("one exact original");
    const other = fixture();
    other.requests = [...other.requests, { ...other.requests[0]!, id: uuid(6) }];
    expect(() => requireLocallyClosedConditionalDelete(other)).toThrow("one exact original");
  });
  it("refuses a physical admission created after the original captured stop fence", () => {
    const input = stopped();
    input.requests[0]!.createdAt = new Date("2026-11-13T00:02:30Z");
    expect(() => requireLocallyClosedConditionalDelete(input)).toThrow("predate");
  });
  it("does not reinterpret a creator or multipart completion as monotonic conditional removal", () => {
    for (const kind of ["object.put", "multipart.complete"] as const) {
      const input = fixture();
      input.requests[0]!.descriptor = { ...input.requests[0]!.descriptor, kind };
      input.requests[0]!.descriptorDigest = transferDigest(input.requests[0]!.descriptor);
      expect(() => requireLocallyClosedConditionalDelete(input)).toThrow("one exact original");
    }
  });
});

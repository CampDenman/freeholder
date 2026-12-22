// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Fictional structural controls, not kernel or DB acceptance.
import { describe, expect, it } from "vitest";
import {
  requireTransferDrainAssociation,
  type CapturedTransferDrainAssociation,
} from "../../scripts/media-transfer-drain-proof.mjs";
const planId = "00000000-0000-4000-8000-000000000001",
  other = "00000000-0000-4000-8000-000000000002",
  namespace = "a".repeat(64);
function fixture(): CapturedTransferDrainAssociation {
  return {
    format: "freeholder.media-transfer-drain/v1",
    planId,
    namespace,
    snapshot: {
      plan: {
        id: planId,
        sourceNamespace: namespace,
        targetNamespace: "b".repeat(64),
        sourceDrainId: other,
        sourceStopEvidenceDigest: "c".repeat(64),
      },
      objects: [{ id: "object", keyDigest: "d".repeat(64), sha256: "e".repeat(64), bytes: 6 }],
      callers: [{ id: "caller", runtimeId: "original-runtime", requestDigest: "f".repeat(64) }],
      requests: [
        {
          id: "request",
          callId: "caller",
          descriptorDigest: "1".repeat(64),
          tokenDigest: "2".repeat(64),
        },
      ],
      receipts: [
        { id: "receipt", reservationId: "original-reservation", keyDigest: "d".repeat(64) },
      ],
    },
  };
}
function options(input: CapturedTransferDrainAssociation) {
  return { planId, namespace, snapshot: structuredClone(input.snapshot) };
}
describe("exact operator transfer recovery association", () => {
  it("compares the actual complete captured/current cohort without changing the first association", () => {
    const input = fixture(),
      before = structuredClone(input);
    expect(requireTransferDrainAssociation(input, options(input))).toEqual(before);
    expect(input).toEqual(before);
  });
  it("ignores JSON object key ordering while preserving every list member and value", () => {
    const input = fixture(),
      current = options(input);
    current.snapshot.plan = {
      targetNamespace: "b".repeat(64),
      sourceNamespace: namespace,
      id: planId,
      sourceStopEvidenceDigest: "c".repeat(64),
      sourceDrainId: other,
    };
    expect(requireTransferDrainAssociation(input, current)).toBe(input);
  });
  it("requires the explicit original plan at release rather than a missing or different operator selector", () => {
    const input = fixture();
    for (const selected of [undefined, other])
      expect(() =>
        requireTransferDrainAssociation(input, { ...options(input), planId: selected }),
      ).toThrow("captured transfer recovery cohort");
  });
  it("refuses a different namespace or a snapshot naming a different original plan", () => {
    const input = fixture();
    expect(() =>
      requireTransferDrainAssociation(input, { ...options(input), namespace: "f".repeat(64) }),
    ).toThrow();
    const otherInput = fixture();
    otherInput.snapshot.plan.id = other;
    expect(() => requireTransferDrainAssociation(otherInput, options(otherInput))).toThrow();
  });
  it("refuses a later mutation caller, request or receipt instead of adopting a new current generation", () => {
    for (const name of ["callers", "requests", "receipts"] as const) {
      const input = fixture(),
        current = options(input);
      current.snapshot[name].push({ id: "later-generation" });
      expect(() => requireTransferDrainAssociation(input, current)).toThrow(
        "captured transfer recovery cohort",
      );
    }
  });
  it("refuses a subset of the complete first object/caller inventory", () => {
    for (const name of ["objects", "callers"] as const) {
      const input = fixture(),
        current = options(input);
      current.snapshot[name] = [];
      expect(() => requireTransferDrainAssociation(input, current)).toThrow();
    }
  });
  it("refuses an altered runtime or original physical descriptor digest", () => {
    const input = fixture(),
      current = options(input);
    current.snapshot.callers[0]!.runtimeId = "new-runtime";
    expect(() => requireTransferDrainAssociation(input, current)).toThrow();
    const otherInput = fixture(),
      otherCurrent = options(otherInput);
    otherCurrent.snapshot.requests[0]!.descriptorDigest = "9".repeat(64);
    expect(() => requireTransferDrainAssociation(otherInput, otherCurrent)).toThrow();
  });
  it("refuses rebinding the original plan source drain even when all current caller IDs match", () => {
    const input = fixture(),
      current = options(input);
    current.snapshot.plan.sourceDrainId = planId;
    expect(() => requireTransferDrainAssociation(input, current)).toThrow();
  });
  it("refuses malformed or missing membership arrays and an empty original object inventory", () => {
    const input = fixture();
    expect(() =>
      requireTransferDrainAssociation(
        { ...input, snapshot: { ...input.snapshot, requests: null } },
        options(input),
      ),
    ).toThrow();
    input.snapshot.objects = [];
    expect(() => requireTransferDrainAssociation(input, options(input))).toThrow();
  });
  it("refuses an over-bound current/captured cohort rather than selecting a smaller subset", () => {
    const input = fixture();
    input.snapshot.callers = Array.from({ length: 10001 }, (_, id) => ({ id }));
    expect(() => requireTransferDrainAssociation(input, options(input))).toThrow();
  });
});

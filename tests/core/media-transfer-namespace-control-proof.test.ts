// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Pure controller snapshots; no actual namespace/provider execution is claimed.
import { describe, expect, it } from "vitest";
import {
  requireTransferNamespaceControl,
  type TransferNamespacePlan,
  type TransferNamespaceDrain,
} from "@/core/media/transfer/transfer-namespace-control-proof";
const source = "a".repeat(64),
  target = "b".repeat(64),
  planId = "00000000-0000-4000-8000-000000000001",
  drainId = "00000000-0000-4000-8000-000000000002",
  otherId = "00000000-0000-4000-8000-000000000003",
  stopDigest = "c".repeat(64);
function fixture() {
  const plan: TransferNamespacePlan = {
    id: planId,
    sourceNamespace: source,
    targetNamespace: target,
    state: "copying",
    sourceDrainId: null,
    sourceStopEvidenceDigest: stopDigest,
    createdAt: new Date("2026-11-13T00:02:00Z"),
  };
  return {
    plan,
    objectState: "copying",
    namespace: target,
    kind: "target_put",
    sourceClaims: [] as Array<{ id: string; state: string }>,
    drains: [] as TransferNamespaceDrain[],
  };
}
function sourceDeletion() {
  const input = fixture();
  input.plan.state = "cleanup_pending";
  input.plan.sourceDrainId = drainId;
  input.objectState = "cleanup_pending";
  input.namespace = source;
  input.kind = "source_delete";
  input.sourceClaims = [{ id: planId, state: "cleanup_pending" }];
  input.drains = [
    {
      id: drainId,
      state: "verified",
      namespace: source,
      stopProofDigest: stopDigest,
      verifiedAt: new Date("2026-11-13T00:01:00Z"),
    },
  ];
  return input;
}
describe("exact controlling namespace ancestry", () => {
  it("permits the genuine current target phase without requiring Linux for a tracked cohort", () => {
    const input = fixture(),
      before = structuredClone(input);
    expect(() => requireTransferNamespaceControl(input)).not.toThrow();
    expect(input).toEqual(before);
  });
  it("permits the exact source plan's original verified drain/digest captured before that first immutable plan", () => {
    const input = sourceDeletion(),
      before = structuredClone(input);
    expect(() => requireTransferNamespaceControl(input)).not.toThrow();
    expect(input).toEqual(before);
  });
  it("refuses pre-admitted genuine plan A target mutation after another live plan B source-captures the same namespace", () => {
    const input = fixture();
    input.sourceClaims = [{ id: otherId, state: "copying" }];
    expect(() => requireTransferNamespaceControl(input)).toThrow("Another current source claim");
  });
  it("refuses every other live source phase rather than trust an old ancestry or writer flag", () => {
    for (const state of [
      "planned",
      "copying",
      "unknown",
      "verified",
      "adopted",
      "cleanup_pending",
      "blocked",
    ]) {
      const input = fixture();
      input.sourceClaims = [{ id: otherId, state }];
      expect(() => requireTransferNamespaceControl(input)).toThrow("Another current source claim");
    }
  });
  it("refuses a new target-namespace drain even when it happens to have the same old source proof digest", () => {
    const input = fixture();
    input.plan.sourceDrainId = drainId;
    input.drains = [
      {
        id: drainId,
        state: "verified",
        namespace: target,
        stopProofDigest: stopDigest,
        verifiedAt: new Date("2026-11-13T00:01:00Z"),
      },
    ];
    expect(() => requireTransferNamespaceControl(input)).toThrow(
      "unrelated or later executor drain",
    );
  });
  it("refuses a later or different source drain without rebinding the first plan to it", () => {
    for (const change of [{ id: otherId }, { verifiedAt: new Date("2026-11-13T00:03:00Z") }]) {
      const input = sourceDeletion();
      Object.assign(input.drains[0]!, change);
      expect(() => requireTransferNamespaceControl(input)).toThrow(
        "unrelated or later executor drain",
      );
    }
  });
  it("refuses an additional active drain even when the originally controlling drain is valid", () => {
    const input = sourceDeletion();
    input.drains.push({ ...input.drains[0]!, id: otherId });
    expect(() => requireTransferNamespaceControl(input)).toThrow(
      "unrelated or later executor drain",
    );
  });
  it("refuses new drain authority on a tracked plan originally claimed without a drain; exact recovery association remains required", () => {
    const input = sourceDeletion();
    input.plan.sourceDrainId = null;
    expect(() => requireTransferNamespaceControl(input)).toThrow(
      "current-plan recovery association",
    );
  });
  it("refuses captured/readiness-only, missing verification and altered stop-proof digest", () => {
    for (const change of [
      { state: "captured" },
      { verifiedAt: null },
      { stopProofDigest: null },
      { stopProofDigest: "d".repeat(64) },
    ]) {
      const input = sourceDeletion();
      Object.assign(input.drains[0]!, change);
      expect(() => requireTransferNamespaceControl(input)).toThrow(
        "unrelated or later executor drain",
      );
    }
  });
  it("does not turn a released old drain or completed old source tombstone into a new live controller", () => {
    const input = fixture();
    input.sourceClaims = [{ id: otherId, state: "complete" }];
    input.drains = [
      {
        id: drainId,
        state: "released",
        namespace: target,
        stopProofDigest: stopDigest,
        verifiedAt: new Date("2026-11-13T00:01:00Z"),
      },
    ];
    expect(() => requireTransferNamespaceControl(input)).not.toThrow();
  });
  it("refuses old target/source mutation callers after their actual owning phase ended, even without another fence", () => {
    for (const state of ["complete", "cancelled", "blocked"]) {
      const input = fixture();
      input.plan.state = state;
      expect(() => requireTransferNamespaceControl(input)).toThrow("phase has ended");
    }
    const sourceInput = sourceDeletion();
    sourceInput.plan.state = "copying";
    expect(() => requireTransferNamespaceControl(sourceInput)).toThrow("phase has ended");
  });
  it("refuses wrong namespace/role, indistinguishable generations and borrowing transfer ancestry for a multipart mutation", () => {
    const input = fixture();
    input.namespace = source;
    expect(() => requireTransferNamespaceControl(input)).toThrow("original namespace and role");
    const duplicate = fixture();
    duplicate.plan.targetNamespace = source;
    expect(() => requireTransferNamespaceControl(duplicate)).toThrow("indistinguishable namespace");
    for (const kind of [
      "multipart.create",
      "multipart.complete",
      "multipart.abort",
      "multipart.part",
    ]) {
      const other = fixture();
      other.kind = kind;
      expect(() => requireTransferNamespaceControl(other)).toThrow("original namespace and role");
    }
  });
});

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. A safe codec is not retirement or provider authority.
import { describe, expect, it } from "vitest";
import {
  ORIGINAL_MULTIPART_RETIREMENT_FORMAT,
  requireOriginalMultipartRetirementProof,
  originalMultipartCertificateDigest,
  type OriginalMultipartRetirementProof,
} from "@/core/media/multipart/multipart-retirement-certificate-proof";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  digest = "a".repeat(64),
  epoch = "1794614400.000000";
function proof(): OriginalMultipartRetirementProof {
  const operations: OriginalMultipartRetirementProof["operations"] = [
    {
      id: id(1),
      kind: "create",
      runtimeId: id(30),
      writerFinishedAtEpoch: epoch,
      acceptedAtEpoch: epoch,
      baselineDigest: digest,
      partIssueDigest: null,
      partBodiesDigest: null,
      partsDigest: null,
    },
    {
      id: id(2),
      kind: "abort",
      runtimeId: id(30),
      writerFinishedAtEpoch: epoch,
      acceptedAtEpoch: epoch,
      baselineDigest: null,
      partIssueDigest: null,
      partBodiesDigest: null,
      partsDigest: null,
    },
  ];
  const caller = (
    n: number,
    kind: OriginalMultipartRetirementProof["callers"][number]["kind"],
    operationId = id(2),
  ): OriginalMultipartRetirementProof["callers"][number] => ({
    id: id(n),
    operationId,
    kind,
    namespace: digest,
    requestDigest: digest,
    tokenDigest: digest,
    runtimeId: id(30),
    runtimeDigest: digest,
    returnedAtEpoch: epoch,
    resultDigest: digest,
    acceptedAtEpoch: epoch,
    stopReceiptId: null,
  });
  return {
    format: ORIGINAL_MULTIPART_RETIREMENT_FORMAT,
    resource: {
      id: id(50),
      uploadId: id(51),
      reservationId: id(52),
      namespace: digest,
      keyDigest: digest,
      bindingDigest: digest,
      uploadIdDigest: digest,
      bytes: 64,
      retiredAtEpoch: epoch,
    },
    creation: {
      operationId: id(1),
      callerId: id(3),
      requestId: id(10),
      baselineDigest: digest,
      reviewId: null,
    },
    retirement: {
      operationId: id(2),
      callerId: id(4),
      requestId: id(11),
      readCallId: id(5),
      inventoryId: id(20),
      stopDrainId: null,
      stopProofDigest: null,
    },
    operations,
    callers: [
      caller(3, "multipart_create", id(1)),
      caller(4, "multipart_abort"),
      caller(5, "multipart_recovery_inspect"),
      caller(6, "multipart_retirement_inventory"),
    ],
    requests: [
      {
        id: id(10),
        callId: id(3),
        keyDigest: digest,
        descriptorDigest: digest,
        tokenDigest: digest,
        runtimeDigest: digest,
        returnedAtEpoch: epoch,
        observationCount: 2,
        factMembershipDigest: digest,
      },
      {
        id: id(11),
        callId: id(4),
        keyDigest: digest,
        descriptorDigest: digest,
        tokenDigest: digest,
        runtimeDigest: digest,
        returnedAtEpoch: epoch,
        observationCount: 1,
        factMembershipDigest: digest,
      },
    ],
    inventories: [
      {
        id: id(20),
        operationId: id(2),
        anchorCallId: id(4),
        proofCallId: id(5),
        purpose: "retirement",
        side: "source",
        namespace: digest,
        originalWitness: null,
        state: "complete",
        firstDigest: digest,
        confirmedDigest: digest,
        completedAtEpoch: epoch,
        pageMembershipDigest: digest,
        entryMembershipDigest: digest,
      },
    ],
    pages: Array.from({ length: 8 }, (_, i) => ({
      id: id(60 + i),
      inventoryId: id(20),
      callId: id(6),
      pass: i < 4 ? (0 as const) : (1 as const),
      kind: (["configuration", "objects", "versions", "sessions"] as const)[i % 4]!,
      cursorDigest: digest,
      pageDigest: digest,
      membershipDigest: digest,
      entryCount: 0,
    })),
    reviews: [],
  };
}
describe("safe first original multipart retirement certificate", () => {
  it("preserves the whole versioned safe body and deterministic digest without mutating its first proof", () => {
    const input = proof(),
      before = structuredClone(input);
    expect(requireOriginalMultipartRetirementProof(input)).toEqual(before);
    expect(originalMultipartCertificateDigest(input)).toMatch(/^[a-f0-9]{64}$/);
    expect(input).toEqual(before);
  });
  it("preserves real NULL original ACK/FIN under an explicit distinct original stop review", () => {
    const input = proof();
    input.operations[1]!.writerFinishedAtEpoch = null;
    input.operations[1]!.acceptedAtEpoch = null;
    input.callers[1]!.returnedAtEpoch = null;
    input.callers[1]!.resultDigest = null;
    input.callers[1]!.acceptedAtEpoch = null;
    input.callers[1]!.stopReceiptId = id(90);
    input.requests[1]!.returnedAtEpoch = null;
    input.retirement.stopDrainId = id(91);
    input.retirement.stopProofDigest = digest;
    input.reviews = [
      {
        id: id(90),
        operationId: id(2),
        callId: id(4),
        readCallId: id(5),
        inventoryId: id(20),
        outcome: "retired",
        originalWitness: digest,
        evidenceDigest: digest,
        stopDrainId: id(91),
      },
    ];
    expect(requireOriginalMultipartRetirementProof(input).callers[1]?.returnedAtEpoch).toBeNull();
    expect(input.operations[1]?.writerFinishedAtEpoch).toBeNull();
  });
  it("refuses raw keys, provider/account locators and unknown top-level fields instead of silently stripping them", () => {
    expect(() =>
      requireOriginalMultipartRetirementProof({ ...proof(), rawKey: "private/original" }),
    ).toThrow();
    const input = proof();
    expect(() =>
      requireOriginalMultipartRetirementProof({
        ...input,
        resource: { ...input.resource, providerUploadId: "raw-private-session" },
      }),
    ).toThrow();
    expect(() =>
      requireOriginalMultipartRetirementProof({
        ...input,
        callers: [{ ...input.callers[0], actor: "private-contact" }, ...input.callers.slice(1)],
      }),
    ).toThrow();
  });
  it("refuses another original CREATE/ABORT, namespace, baseline or inventory reference", () => {
    for (const change of [
      (p: OriginalMultipartRetirementProof) => {
        p.retirement.callerId = id(3);
      },
      (p: OriginalMultipartRetirementProof) => {
        p.creation.baselineDigest = "b".repeat(64);
      },
      (p: OriginalMultipartRetirementProof) => {
        p.callers[0]!.namespace = "b".repeat(64);
      },
      (p: OriginalMultipartRetirementProof) => {
        p.pages[0]!.inventoryId = id(99);
      },
    ]) {
      const input = proof();
      change(input);
      expect(() => requireOriginalMultipartRetirementProof(input)).toThrow();
    }
  });
  it("refuses duplicate or reordered original memberships and omitted observation frontiers", () => {
    const duplicate = proof();
    duplicate.requests.push({ ...duplicate.requests[0]! });
    expect(() => requireOriginalMultipartRetirementProof(duplicate)).toThrow();
    const reordered = proof();
    reordered.pages.reverse();
    expect(() => requireOriginalMultipartRetirementProof(reordered)).toThrow();
    const input = proof(),
      { observationCount, ...missing } = input.requests[0]!;
    expect(observationCount).toBe(2);
    expect(() =>
      requireOriginalMultipartRetirementProof({
        ...input,
        requests: [missing, ...input.requests.slice(1)],
      }),
    ).toThrow();
  });
  it("refuses detached human review/stop references and mismatched stop proof pairs", () => {
    const missing = proof();
    missing.creation.reviewId = id(90);
    expect(() => requireOriginalMultipartRetirementProof(missing)).toThrow();
    const stopped = proof();
    stopped.callers[0]!.stopReceiptId = id(90);
    expect(() => requireOriginalMultipartRetirementProof(stopped)).toThrow();
    const pair = proof();
    pair.retirement.stopDrainId = id(91);
    expect(() => requireOriginalMultipartRetirementProof(pair)).toThrow();
  });
  it("refuses incomplete selected inventories or changed first/confirmed membership", () => {
    const incomplete = proof();
    incomplete.inventories[0]!.state = "capturing";
    expect(() => requireOriginalMultipartRetirementProof(incomplete)).toThrow();
    const changed = proof();
    changed.inventories[0]!.confirmedDigest = "b".repeat(64);
    expect(() => requireOriginalMultipartRetirementProof(changed)).toThrow();
  });
  it("bounds every first evidence frontier and member list without accepting a truncated subset", () => {
    const input = proof();
    input.requests[0]!.observationCount = 50001;
    expect(() => requireOriginalMultipartRetirementProof(input)).toThrow();
    const other = proof();
    other.pages = Array.from({ length: 50001 }, () => other.pages[0]!);
    expect(() => requireOriginalMultipartRetirementProof(other)).toThrow();
  });
});

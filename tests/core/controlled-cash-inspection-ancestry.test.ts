// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN. Caller-supplied causal lists are never service authority.
import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import { CONTROLLED_COLLECTION_PROTOCOL } from "@/modules/subscriptions/controlled/controlled-provider-collection-contract";
import { controlledCashInspectionAncestry } from "@/modules/subscriptions/controlled/controlled-provider-cash-inspection-ancestry";
function ancestry() {
  const inspectionId = randomUUID(),
    fingerprint = "1".repeat(64),
    dependencyFingerprint = "2".repeat(64);
  return {
    protocol: CONTROLLED_COLLECTION_PROTOCOL,
    collectionId: randomUUID(),
    receiptId: randomUUID(),
    inspectionId,
    callerId: randomUUID(),
    admissionDigest: "3".repeat(64),
    admissionFingerprint: fingerprint,
    parentPreAdmissionRevision: "4".repeat(64),
    sourceRevision: "5".repeat(64),
    ownEvidenceDigest: "6".repeat(64),
    revision: "7".repeat(64),
    suppliesBankAuthority: false,
    suppliesApplicationAuthority: false,
    entries: [
      {
        table: "merchant_cash_return_inspections",
        id: inspectionId,
        fingerprint,
        dependencyFingerprint,
      },
      {
        table: "merchant_cash_return_inspection_finishes",
        id: inspectionId,
        fingerprint,
        dependencyFingerprint,
      },
      {
        table: "merchant_cash_return_primary_observations",
        id: randomUUID(),
        fingerprint,
        dependencyFingerprint,
      },
      {
        table: "merchant_cash_return_observations",
        id: randomUUID(),
        fingerprint,
        dependencyFingerprint,
      },
    ],
  };
}
describe("strict returned-own inspection causal contract", () => {
  it("represents exact fingerprints without claiming bank/application permission", () => {
    expect(controlledCashInspectionAncestry.safeParse(ancestry()).success).toBe(true);
  });
  it("cannot replace a genuine finish with a stopped or unfinished read", () => {
    const value = ancestry();
    expect(
      controlledCashInspectionAncestry.safeParse({
        ...value,
        entries: value.entries.filter(
          (row) => row.table !== "merchant_cash_return_inspection_finishes",
        ),
      }).success,
    ).toBe(false);
    expect(
      controlledCashInspectionAncestry.safeParse({
        ...value,
        entries: value.entries.map((row) =>
          row.table === "merchant_cash_return_inspection_finishes"
            ? { ...row, table: "merchant_cash_return_inspection_stops" }
            : row,
        ),
      }).success,
    ).toBe(false);
  });
  it("cannot remove an unrelated proof or owner family as if it were this read", () => {
    const value = ancestry();
    expect(
      controlledCashInspectionAncestry.safeParse({
        ...value,
        entries: [
          ...value.entries,
          {
            table: "original_cash_recoveries",
            id: randomUUID(),
            fingerprint: "a".repeat(64),
            dependencyFingerprint: "b".repeat(64),
          },
        ],
      }).success,
    ).toBe(false);
  });
  it("cannot pass duplicate entry counts or a foreign admission/finish UUID", () => {
    const value = ancestry(),
      entry = value.entries[0];
    expect(
      controlledCashInspectionAncestry.safeParse({ ...value, entries: [...value.entries, entry] })
        .success,
    ).toBe(false);
    expect(
      controlledCashInspectionAncestry.safeParse({ ...value, inspectionId: randomUUID() }).success,
    ).toBe(false);
  });
  it("binds both explicit hash representations without rewriting the original admission SHA", () => {
    const value = ancestry();
    expect(
      controlledCashInspectionAncestry.safeParse({ ...value, admissionFingerprint: "f".repeat(64) })
        .success,
    ).toBe(false);
    expect(
      controlledCashInspectionAncestry.safeParse({
        ...value,
        entries: value.entries.map((row) => ({ ...row, dependencyFingerprint: "wrong" })),
      }).success,
    ).toBe(false);
  });
  it("does not accept forged allowed/authority flags or an unbounded causal list", () => {
    const value = ancestry();
    expect(controlledCashInspectionAncestry.safeParse({ ...value, allowed: true }).success).toBe(
      false,
    );
    expect(
      controlledCashInspectionAncestry.safeParse({ ...value, suppliesApplicationAuthority: true })
        .success,
    ).toBe(false);
    expect(
      controlledCashInspectionAncestry.safeParse({
        ...value,
        entries: Array.from({ length: 5001 }, () => value.entries[0]),
      }).success,
    ).toBe(false);
  });
  it("allows only this exact authenticated birth child as a seventh causal family", () => {
    const value = ancestry(),
      child = {
        table: "subscription_controlled_cash_inspection_lineages",
        id: value.inspectionId,
        fingerprint: "a".repeat(64),
        dependencyFingerprint: "b".repeat(64),
      };
    expect(
      controlledCashInspectionAncestry.safeParse({ ...value, entries: [...value.entries, child] })
        .success,
    ).toBe(true);
    expect(
      controlledCashInspectionAncestry.safeParse({
        ...value,
        entries: [...value.entries, { ...child, id: randomUUID() }],
      }).success,
    ).toBe(false);
  });
});

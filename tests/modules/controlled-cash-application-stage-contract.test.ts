// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN. Structural evidence never supplies money/access authority.
import { describe, expect, it } from "vitest";
import { controlledCashStageEvidence } from "@/modules/invoicing/controlled/controlled-cash-application-stage";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  sha = "a".repeat(64);
function vector() {
  return {
    batchId: id(1),
    collectionId: id(2),
    receiptId: id(3),
    paymentId: id(4),
    normalizedParentRevision: sha,
    currentParentRevision: "b".repeat(64),
    currentEntries: [
      { table: "payments", id: id(4), fingerprint: sha, hashDomain: "postgres_row" as const },
    ],
    physicalRowCount: 1,
    settledReceiptIds: [],
    bankRevisions: [
      {
        receiptId: id(3),
        immutableBankRevision: "c".repeat(64),
        currentNamespaceRevision: "d".repeat(64),
      },
    ],
    complete: false,
  };
}
describe("actual controlled cash stage evidence contract", () => {
  it("represents a genuine current created payment without declaring it settled or safe", () => {
    const v = controlledCashStageEvidence.parse(vector());
    expect(v.paymentId).toBe(id(4));
    expect(v.settledReceiptIds).toEqual([]);
    expect(v).not.toHaveProperty("allowed");
    expect(v).not.toHaveProperty("principalSafe");
  });
  it("a complete batch does not imply a fully paid invoice or access", () => {
    const v = vector(),
      result = controlledCashStageEvidence.parse({
        ...v,
        receiptId: null,
        paymentId: null,
        settledReceiptIds: [id(3)],
        complete: true,
      });
    expect(result.complete).toBe(true);
    expect(result).not.toHaveProperty("invoicePaid");
    expect(result).not.toHaveProperty("suppliesAccessAuthority");
  });
  it("requires a current receipt when a current payment is claimed", () => {
    expect(controlledCashStageEvidence.safeParse({ ...vector(), receiptId: null }).success).toBe(
      false,
    );
  });
  it("refuses allowed/principal/session override fields instead of trusting a staged DTO", () => {
    for (const extra of [
      { allowed: true },
      { principalSafe: true },
      { skipDebt: true },
      { sourceRevision: sha },
    ])
      expect(controlledCashStageEvidence.safeParse({ ...vector(), ...extra }).success).toBe(false);
  });
  it("keeps PG row hashes separate from the JS/canonical domain", () => {
    const v = vector();
    expect(
      controlledCashStageEvidence.safeParse({
        ...v,
        currentEntries: [{ ...v.currentEntries[0], hashDomain: "dependency_canonical" }],
      }).success,
    ).toBe(false);
  });
  it("refuses duplicate or contradictory physical parents", () => {
    const v = vector();
    for (const fingerprint of [sha, "f".repeat(64)])
      expect(
        controlledCashStageEvidence.safeParse({
          ...v,
          currentEntries: [v.currentEntries[0], { ...v.currentEntries[0], fingerprint }],
          physicalRowCount: 2,
        }).success,
      ).toBe(false);
  });
  it("retains distinct tables sharing the same actual UUID and preserves composite history identities byte for byte", () => {
    const v = vector(),
      composite = `${"e".repeat(64)}:${id(9)}`,
      entries = [
        ...v.currentEntries,
        {
          table: "merchant_payment_observations",
          id: id(4),
          fingerprint: sha,
          hashDomain: "postgres_row" as const,
        },
        {
          table: "legacy_bank_feedback",
          id: composite,
          fingerprint: sha,
          hashDomain: "postgres_row" as const,
        },
      ],
      parsed = controlledCashStageEvidence.parse({
        ...v,
        currentEntries: entries,
        physicalRowCount: 3,
      });
    expect(parsed.currentEntries[2]?.id).toBe(composite);
    expect(parsed.currentEntries).toHaveLength(3);
  });
  it("refuses a reused actual bank or settled receipt UUID", () => {
    const v = vector();
    expect(
      controlledCashStageEvidence.safeParse({
        ...v,
        bankRevisions: [...v.bankRevisions, ...v.bankRevisions],
      }).success,
    ).toBe(false);
    expect(
      controlledCashStageEvidence.safeParse({ ...v, settledReceiptIds: [id(3), id(3)] }).success,
    ).toBe(false);
  });
  it("preserves the complete physical count and5000 bound", () => {
    const v = vector();
    expect(controlledCashStageEvidence.safeParse({ ...v, physicalRowCount: 2 }).success).toBe(
      false,
    );
    expect(
      controlledCashStageEvidence.safeParse({
        ...v,
        currentEntries: Array.from({ length: 5001 }, (_, n) => ({
          ...v.currentEntries[0],
          id: id(100 + n),
        })),
        physicalRowCount: 5001,
      }).success,
    ).toBe(false);
  });
});

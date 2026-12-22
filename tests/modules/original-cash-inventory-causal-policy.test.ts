// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN. Packet/preimage policy controls are not native acceptance.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  originalInventoryComparison,
  ORIGINAL_INVENTORY_CAUSAL_PROTOCOL,
} from "@/modules/invoicing/refunds/original-cash-inventory-causal-contract";
import {
  originalInventoryPreimageCollector,
  originalInventoryPreimagesEqual,
} from "@/modules/invoicing/refunds/original-cash-inventory-preimage";
import { originalInventoryStatesAgree } from "@/modules/invoicing/refunds/original-cash-inventory-causal-policy";
import { merchantReturnedCashEvidenceSchema } from "@/modules/invoicing/merchant/merchant-returned-cash-contract";
function bank() {
  return merchantReturnedCashEvidenceSchema.parse({
    providerPlatformAccountId: "acct_original",
    chargeAccountId: null,
    providerApiVersion: "2026-10-28.endive",
    paymentProviderRef: "pi_original",
    providerChargeRef: "ch_original",
    amountMinor: 1,
    currency: "CAD",
    paymentIntentStatus: "succeeded",
    amountCapturableMinor: 0,
    chargePaymentProviderRef: "pi_original",
    chargeAmountMinor: 1,
    chargeCurrency: "CAD",
    paid: true,
    captured: true,
    refunded: true,
    amountRefundedMinor: 1,
    refundsComplete: true,
    refunds: [
      {
        providerRef: "re_original",
        paymentProviderRef: "pi_original",
        chargeRef: "ch_original",
        amountMinor: 1,
        currency: "CAD",
        status: "succeeded",
      },
    ],
    feeFieldObserved: true,
    fee: null,
    transferFieldObserved: true,
    transfer: null,
    disputesComplete: true,
    disputes: [],
  });
}
function comparison() {
  return {
    protocol: ORIGINAL_INVENTORY_CAUSAL_PROTOCOL,
    recoveryId: randomUUID(),
    namespaceKey: "a".repeat(64),
    operationId: randomUUID(),
    callerId: randomUUID(),
    nonceHash: "b".repeat(64),
    sourceCashDigest: "c".repeat(64),
    sourceHistoryDigest: "d".repeat(64),
    sourceRevision: "e".repeat(64),
    preimageEntries: [
      { table: "payments", id: randomUUID(), fingerprints: { history_canonical: "f".repeat(64) } },
    ],
    controlledResolutionPreimages: [],
  };
}
describe("exact original inventory historical comparison", () => {
  it("keeps incomplete own packet progression but requires a genuinely complete final inventory", () => {
    const final = bank(),
      first = { ...final, refundsComplete: false, refunds: [], disputesComplete: false };
    expect(originalInventoryStatesAgree([first, final], final)).toBe(true);
    expect(originalInventoryStatesAgree([first], first)).toBe(false);
  });
  it("does not let a later good packet erase earlier positive refund or principal contradiction", () => {
    const final = bank();
    expect(originalInventoryStatesAgree([{ ...final, amountMinor: 2 }, final], final)).toBe(false);
    expect(originalInventoryStatesAgree([{ ...final, amountRefundedMinor: 0 }, final], final)).toBe(
      false,
    );
  });
  it("retains foreign namespace, fee and recipient contradictions", () => {
    const final = bank();
    expect(
      originalInventoryStatesAgree([{ ...final, chargeAccountId: "acct_other" }, final], final),
    ).toBe(false);
    expect(
      originalInventoryStatesAgree(
        [
          {
            ...final,
            fee: {
              providerRef: "fee_original",
              originatingChargeRef: "ch_original",
              accountId: "acct_seller",
              amountMinor: 1,
              refundedMinor: 0,
              currency: "CAD",
            },
          },
          final,
        ],
        final,
      ),
    ).toBe(false);
    expect(
      originalInventoryStatesAgree(
        [
          {
            ...final,
            transfer: {
              providerRef: "tr_original",
              sourceChargeRef: "ch_original",
              destinationAccountId: "acct_other",
              amountMinor: 1,
              reversedMinor: 0,
              currency: "CAD",
              reversed: false,
            },
          },
          final,
        ],
        final,
      ),
    ).toBe(false);
  });
  it("does not discard an earlier refund/dispute occurrence or accept duplicate physical resources", () => {
    const final = bank();
    expect(
      originalInventoryStatesAgree(
        [
          {
            ...final,
            disputes: [
              { providerRef: "du_original", chargeRef: "ch_original", status: "needs_response" },
            ],
          },
          final,
        ],
        final,
      ),
    ).toBe(false);
    expect(
      originalInventoryStatesAgree(
        [{ ...final, refunds: [...final.refunds, ...final.refunds] }, final],
        final,
      ),
    ).toBe(false);
  });
  it("binds a unique bounded preimage and cannot already contain its newborn operation", () => {
    const value = comparison();
    expect(originalInventoryComparison.safeParse(value).success).toBe(true);
    expect(
      originalInventoryComparison.safeParse({
        ...value,
        preimageEntries: [...value.preimageEntries, ...value.preimageEntries],
      }).success,
    ).toBe(false);
    expect(
      originalInventoryComparison.safeParse({
        ...value,
        preimageEntries: [
          {
            table: "original_cash_recovery_operations",
            id: value.operationId,
            fingerprints: { history_canonical: "f".repeat(64) },
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      originalInventoryComparison.safeParse({
        ...value,
        preimageEntries: Array.from({ length: 5001 }, () => value.preimageEntries[0]),
      }).success,
    ).toBe(false);
  });
  it("will not treat PG, canonical-row and history-contribution encodings as interchangeable", () => {
    const value = comparison(),
      entry = value.preimageEntries[0];
    if (!entry) throw Error("Use the actual fixture entry.");
    expect(
      originalInventoryPreimagesEqual(
        [entry],
        [{ ...entry, fingerprints: { postgres_row: entry.fingerprints.history_canonical } }],
      ),
    ).toBe(false);
    expect(
      originalInventoryComparison.safeParse({
        ...value,
        preimageEntries: [{ ...entry, fingerprints: { guessed: "f".repeat(64) } }],
      }).success,
    ).toBe(false);
    expect(originalInventoryComparison.safeParse({ ...value, allowed: true }).success).toBe(false);
  });
  it("counts repeated history encodings once per actual row and retains changed-parent/foreign identities", () => {
    const id = randomUUID(),
      left = originalInventoryPreimageCollector(),
      right = originalInventoryPreimageCollector();
    left.add("payments", id, "cash", { amount: 1 });
    left.add("payments", id, "controlled", { fingerprint: "a" });
    right.add("payments", id, "cash", { amount: 1 });
    right.add("payments", id, "controlled", { fingerprint: "a" });
    expect(left.finish()).toHaveLength(1);
    expect(originalInventoryPreimagesEqual(left.finish(), right.finish())).toBe(true);
    right.add("invoices", randomUUID(), "foreign", { total: 1 });
    expect(originalInventoryPreimagesEqual(left.finish(), right.finish())).toBe(false);
    expect(() => left.add("payments", id, "cash", { amount: 2 })).toThrow();
  });
  it("keeps composite namespace identity bytes in contribution hashes while counting the actual feedback UUID once", () => {
    const id = randomUUID(),
      a = originalInventoryPreimageCollector(),
      b = originalInventoryPreimageCollector();
    a.add("original_cash_feedback", `${"a".repeat(64)}:${id}`, "namespace-a", {
      namespace: "a",
      feedback: id,
    });
    a.add("original_cash_feedback", `${"b".repeat(64)}:${id}`, "namespace-b", {
      namespace: "b",
      feedback: id,
    });
    b.add("original_cash_feedback", `${"a".repeat(64)}:${id}`, "namespace-a", {
      namespace: "a",
      feedback: id,
    });
    expect(a.finish()).toHaveLength(1);
    expect(a.finish()[0]).toMatchObject({ table: "legacy_bank_feedback", id });
    expect(originalInventoryPreimagesEqual(a.finish(), b.finish())).toBe(false);
  });
});

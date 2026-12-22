// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN pure vectors; no caller/HMAC/DB/native qualification claim.
import { describe, expect, it } from "vitest";
import type { ControlledCollectionCashProof } from "@/modules/subscriptions/controlled/controlled-provider-collection-cash-contract";
import { CONTROLLED_COLLECTION_PROTOCOL } from "@/modules/subscriptions/controlled/controlled-provider-collection-contract";
import { controlledCashAdmissionPlan } from "@/modules/invoicing/controlled/controlled-cash-application-admission-policy";
import { controlledCashBankApplicationEvidence } from "@/modules/invoicing/controlled/controlled-cash-application-bank-policy";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  sha = "a".repeat(64);
function first<T>(rows: readonly T[]): T {
  const row = rows[0];
  if (row === undefined) throw Error("Missing prepared fixture row");
  return row;
}
function vector() {
  const physical = {
    table: "merchant_cash_return_observations",
    id: id(35),
    fingerprint: sha,
    hashDomain: "postgres_row" as const,
  };
  const originalExpectation = {
    providerApiVersion: "2026-10-28.endive" as const,
    providerPlatformAccountId: "acct_platform",
    providerAccountId: "acct_seller",
    providerRef: "pi_original",
    chargeRef: "ch_original",
    amountMinor: 500,
    currency: "CAD",
    feeMinor: 25,
    originalFeeRef: "fee_original",
    customerChargeVerified: true,
    merchantRouteVerified: true,
  };
  const actualBankEvidence = {
    providerPlatformAccountId: "acct_platform",
    chargeAccountId: "acct_seller",
    providerApiVersion: "2026-10-28.endive" as const,
    paymentProviderRef: "pi_original",
    providerChargeRef: "ch_original",
    amountMinor: 500,
    currency: "CAD",
    paymentIntentStatus: "succeeded" as const,
    amountCapturableMinor: 0,
    chargePaymentProviderRef: "pi_original",
    chargeAmountMinor: 500,
    chargeCurrency: "CAD",
    paid: true,
    captured: true,
    refunded: false,
    amountRefundedMinor: 0,
    refundsComplete: true,
    refunds: [],
    disputesComplete: true,
    disputes: [],
    feeFieldObserved: true,
    fee: {
      providerRef: "fee_original",
      originatingChargeRef: "ch_original",
      accountId: "acct_seller",
      amountMinor: 25,
      refundedMinor: 0,
      currency: "CAD",
    },
    transferFieldObserved: true,
    transfer: null,
  };
  const actualPaymentEvidence = controlledCashBankApplicationEvidence(
    originalExpectation,
    actualBankEvidence,
  );
  if (!actualPaymentEvidence) throw Error("Invalid prepared exact bank vector");
  const proof: ControlledCollectionCashProof = {
    protocol: CONTROLLED_COLLECTION_PROTOCOL,
    collectionId: id(1),
    quoteId: id(2),
    resourceId: id(3),
    subscriptionId: id(4),
    invoiceId: id(5),
    termsId: id(6),
    acceptedQuoteDigest: sha,
    canonicalTargetDigest: sha,
    requestedReceiptIds: [id(10)],
    bankInvoice: {
      providerSubscriptionRef: "sub_original",
      providerInvoiceRef: "in_original",
      providerCustomerRef: "cus_original",
      currency: "CAD",
      status: "open",
      totalMinor: 800,
      paidMinor: 500,
      remainingMinor: 300,
      positiveReceiptIds: [id(10)],
      manifestOperationId: id(11),
      manifestCallId: id(12),
      manifestResultDigest: sha,
      manifestDigest: sha,
      zeroWalletProofDigest: sha,
    },
    canonical: {
      outstandingMinor: 800,
      totalMinor: 1000,
      creditedMinor: 200,
      paidMinor: 0,
      refundedMinor: 0,
      currentCollectible: true,
      originalCreditNoteId: id(20),
      originalCreditFundingIds: [id(21)],
      creditReservationIds: [id(22)],
      creditApplicationIds: [id(23)],
      feeDutyId: id(5),
      feeCreditAssignmentIds: [id(25)],
      creditRevision: sha,
      feeRevision: sha,
      revision: sha,
    },
    receipts: [
      {
        receiptId: id(10),
        amountMinor: 500,
        currency: "CAD",
        originOperationId: id(30),
        originCallId: id(31),
        originFactId: id(32),
        originalObservationIds: [id(33)],
        inspectionId: id(34),
        bankObservationId: id(35),
        finishCallerId: id(36),
        immutableBankRevision: "b".repeat(64),
        namespaceRevision: "c".repeat(64),
        physicalWitnessEntries: [physical],
        actualPaymentEvidence,
        actualBankEvidence,
        originalExpectation,
        feeAllocation: {
          basis: "actual_prior_and_exact_earlier_batch",
          actualPriorCashMinor: 0,
          actualPriorAllocatedFeeMinor: 0,
          precedingReceiptIds: [],
          priorCashMinor: 0,
          priorAllocatedFeeMinor: 0,
          feeMinor: 25,
          revision: sha,
        },
        existingPaymentId: null,
        originRevision: sha,
      },
    ],
    prospectiveRawBindings: [
      {
        factId: id(32),
        operationId: id(30),
        callId: id(31),
        actualDigest: sha,
        receiptIds: [id(10)],
      },
    ],
    rawReviewFactIds: [id(32)],
    unfinishedControlledCallIds: [],
    unfinishedInspectionIds: [],
    unfinishedNamespaceCallers: [],
    preApplicationRevision: sha,
    sourceRevision: sha,
    suppliesObservationAuthority: false,
    suppliesPrincipalAuthority: false,
    suppliesApplicationAuthority: false,
    suppliesAccessAuthority: false,
  };
  return {
    proof,
    snapshot: { entries: [{ ...physical }], revision: "d".repeat(64), physicalRowCount: 1 },
  };
}
describe("immutable controlled cash application admission consistency", () => {
  it("keeps an authentic-shaped partial cash receipt separate from credit and leaves its real unpaid remainder", () => {
    const v = vector(),
      before = JSON.stringify(v),
      plan = controlledCashAdmissionPlan(v.proof, v.snapshot);
    expect(plan).toMatchObject({
      expectedCashMinor: 500,
      expectedFeeMinor: 25,
      outstandingAfterMinor: 300,
      suppliesApplicationAuthority: false,
      suppliesPrincipalAuthority: false,
    });
    expect(plan.proof.rawReviewFactIds).toEqual([id(32)]);
    expect(plan.proof.canonical.paidMinor).toBe(0);
    expect(JSON.stringify(v)).toBe(before);
  });
  it("retains one physical PG row once even when several exact source proofs refer to it", () => {
    const v = vector(),
      entry = first(v.snapshot.entries);
    first(v.proof.receipts).physicalWitnessEntries = [entry, entry];
    expect(controlledCashAdmissionPlan(v.proof, v.snapshot).snapshot.physicalRowCount).toBe(1);
  });
  it("refuses a bank source absent from the complete current PG parent, even at the same principal", () => {
    const v = vector();
    first(v.snapshot.entries).id = id(99);
    expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
  });
  it("refuses contradictory full-row SHA rather than converting it to a JS canonical hash", () => {
    const v = vector();
    v.snapshot.entries[0] = { ...first(v.snapshot.entries), fingerprint: "f".repeat(64) };
    expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
  });
  it("refuses duplicate physical table/UUID parents rather than counting them as separate capacity", () => {
    const v = vector();
    v.snapshot.entries.push({ ...first(v.snapshot.entries) });
    v.snapshot.physicalRowCount = 2;
    expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
  });
  it.each(["controlled", "inspection", "refund", "recovery"] as const)(
    "keeps an actual unfinished %s caller as debt",
    (kind) => {
      const v = vector();
      if (kind === "controlled") v.proof.unfinishedControlledCallIds = [id(90)];
      else if (kind === "inspection") v.proof.unfinishedInspectionIds = [id(90)];
      else v.proof.unfinishedNamespaceCallers = [{ kind, id: id(90) }];
      expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
    },
  );
  it("does not make prospective raw fact associations into global debt exemptions", () => {
    const v = vector();
    v.proof.rawReviewFactIds.push(id(91));
    const plan = controlledCashAdmissionPlan(v.proof, v.snapshot);
    expect(plan.proof.rawReviewFactIds).toEqual([id(32), id(91)]);
    expect(plan.suppliesApplicationAuthority).toBe(false);
  });
  it("refuses a changed fee refund despite unchanged nominal cash", () => {
    const v = vector(),
      fee = first(v.proof.receipts).actualBankEvidence.fee;
    if (!fee) throw Error("missing prepared fee");
    fee.refundedMinor = 1;
    expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
  });
  it("refuses equal cash observed in another actual merchant namespace", () => {
    const v = vector();
    first(v.proof.receipts).actualBankEvidence.chargeAccountId = "acct_foreign";
    expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
  });
  it("refuses a later planned prefix that claims an earlier payment not actually admitted in the batch", () => {
    const v = vector();
    first(v.proof.receipts).feeAllocation.precedingReceiptIds = [id(99)];
    expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
  });
  it("refuses imaginary prior canonical cash or fee while preserving the real paid projection", () => {
    const v = vector();
    first(v.proof.receipts).feeAllocation.priorCashMinor = 1;
    expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
  });
  it("retains actual overage as review instead of clipping a real receipt", () => {
    const v = vector();
    v.proof.canonical.totalMinor = 600;
    v.proof.canonical.outstandingMinor = 400;
    expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
  });
  it("requires exact physical count and complete5000 bound", () => {
    const v = vector();
    v.snapshot.physicalRowCount = 2;
    expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
    v.snapshot.entries = Array.from({ length: 5001 }, (_, index) => ({
      ...first(v.snapshot.entries),
      id: id(100 + index),
    }));
    v.snapshot.physicalRowCount = 5001;
    expect(() => controlledCashAdmissionPlan(v.proof, v.snapshot)).toThrow();
  });
});

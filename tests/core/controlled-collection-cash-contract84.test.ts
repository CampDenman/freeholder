// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN. A valid evidence DTO never grants payment or bank authority.
import { describe, expect, it } from "vitest";
import {
  controlledCollectionCashProof,
  type ControlledCollectionCashProof,
} from "@/modules/subscriptions/controlled/controlled-provider-collection-cash-contract";
import { CONTROLLED_COLLECTION_PROTOCOL } from "@/modules/subscriptions/controlled/controlled-provider-collection-contract";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  sha = "a".repeat(64);
function proof(): ControlledCollectionCashProof {
  return {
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
      feeDutyId: id(24),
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
        physicalWitnessEntries: [
          {
            table: "merchant_cash_return_observations",
            id: id(35),
            fingerprint: sha,
            hashDomain: "postgres_row",
          },
        ],
        actualPaymentEvidence: {
          providerApiVersion: "2026-10-28.endive",
          providerPlatformAccountId: "acct_original",
          destinationAccountId: "acct_seller",
          settlementMerchantAccountId: "acct_seller",
          providerRef: "pi_original",
          providerChargeRef: "ch_original",
          amountMinor: 500,
          currency: "CAD",
          status: "succeeded",
          customerChargeVerified: true,
          merchantRouteVerified: true,
        },
        actualBankEvidence: {
          providerPlatformAccountId: "acct_original",
          chargeAccountId: null,
          providerApiVersion: "2026-10-28.endive",
          paymentProviderRef: "pi_original",
          providerChargeRef: "ch_original",
          amountMinor: 500,
          currency: "CAD",
          paymentIntentStatus: "succeeded",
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
          transfer: {
            providerRef: "tr_original",
            sourceChargeRef: "ch_original",
            destinationAccountId: "acct_seller",
            amountMinor: 500,
            reversedMinor: 0,
            currency: "CAD",
            reversed: false,
          },
        },
        originalExpectation: {
          providerApiVersion: "2026-10-28.endive",
          providerPlatformAccountId: "acct_original",
          destinationAccountId: "acct_seller",
          settlementMerchantAccountId: "acct_seller",
          providerRef: "pi_original",
          chargeRef: "ch_original",
          amountMinor: 500,
          currency: "CAD",
          feeMinor: 25,
          originalFeeRef: "fee_original",
          customerChargeVerified: true,
          merchantRouteVerified: true,
        },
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
}
describe("exact partial bank batch evidence contract", () => {
  it("represents actual partial paid cash with an honest unpaid remainder and unchanged canonical paid projection", () => {
    const value = controlledCollectionCashProof.parse(proof());
    expect(value.bankInvoice).toMatchObject({
      status: "open",
      paidMinor: 500,
      remainingMinor: 300,
    });
    expect(value.canonical.paidMinor).toBe(0);
  });
  it("never upgrades a partial bank payment to fully paid status", () => {
    const value = proof();
    expect(
      controlledCollectionCashProof.safeParse({
        ...value,
        bankInvoice: { ...value.bankInvoice, status: "paid" },
      }).success,
    ).toBe(false);
  });
  it("refuses over/under total rewrites instead of clipping money", () => {
    const value = proof();
    for (const paidMinor of [499, 501])
      expect(
        controlledCollectionCashProof.safeParse({
          ...value,
          bankInvoice: { ...value.bankInvoice, paidMinor },
        }).success,
      ).toBe(false);
  });
  it("requires exactly the requested sorted unique receipt IDs", () => {
    const value = proof();
    for (const requestedReceiptIds of [[id(10), id(10)], [id(11)], [id(11), id(10)]])
      expect(
        controlledCollectionCashProof.safeParse({ ...value, requestedReceiptIds }).success,
      ).toBe(false);
  });
  it("retains separate immutable bank and current namespace revisions", () => {
    const value = controlledCollectionCashProof.parse(proof());
    expect(value.receipts[0]?.immutableBankRevision).not.toBe(value.receipts[0]?.namespaceRevision);
  });
  it("refuses a cross-currency/amount rebind to the canonical receipt", () => {
    const value = proof();
    expect(
      controlledCollectionCashProof.safeParse({
        ...value,
        receipts: [{ ...value.receipts[0], currency: "USD" }],
      }).success,
    ).toBe(false);
    expect(
      controlledCollectionCashProof.safeParse({
        ...value,
        receipts: [{ ...value.receipts[0], amountMinor: 499 }],
      }).success,
    ).toBe(false);
  });
  it("cannot omit a requested receipt from the complete actual positive inventory", () => {
    const value = proof();
    expect(
      controlledCollectionCashProof.safeParse({
        ...value,
        bankInvoice: { ...value.bankInvoice, positiveReceiptIds: [id(11)] },
      }).success,
    ).toBe(false);
  });
  it("retains unresolved raw facts and unfinished callers without declaring authority", () => {
    const value = proof(),
      parsed = controlledCollectionCashProof.parse({
        ...value,
        unfinishedControlledCallIds: [id(40)],
        unfinishedInspectionIds: [id(41)],
        unfinishedNamespaceCallers: [{ kind: "recovery", id: id(42) }],
      });
    expect(parsed.rawReviewFactIds).toEqual([id(32)]);
    expect(parsed.unfinishedInspectionIds).toEqual([id(41)]);
    expect(parsed.suppliesApplicationAuthority).toBe(false);
  });
  it("refuses caller-supplied allowed or principal/application flags", () => {
    const value = proof();
    expect(controlledCollectionCashProof.safeParse({ ...value, allowed: true }).success).toBe(
      false,
    );
    expect(
      controlledCollectionCashProof.safeParse({ ...value, suppliesApplicationAuthority: true })
        .success,
    ).toBe(false);
  });
  it("never confuses a canonical JS hash with a PostgreSQL row hash", () => {
    const value = proof(),
      receipt = value.receipts[0]!;
    expect(
      controlledCollectionCashProof.safeParse({
        ...value,
        receipts: [
          {
            ...receipt,
            physicalWitnessEntries: [
              { ...receipt.physicalWitnessEntries[0], hashDomain: "dependency_canonical" },
            ],
          },
        ],
      }).success,
    ).toBe(false);
  });
});

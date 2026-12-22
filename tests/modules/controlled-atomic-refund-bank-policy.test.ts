// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN. Pure policy inputs are not HMAC or service authorities.
import { describe, expect, it } from "vitest";
import { controlledAtomicRefundBankPolicy } from "@/modules/invoicing/controlled/controlled-atomic-refund-bank-policy";
type Input = Parameters<typeof controlledAtomicRefundBankPolicy>[0];
function original(): Input {
  return {
    payment: {
      id: "payment",
      providerRef: "pi_original",
      chargeRef: "ch_original",
      platform: "acct_platform",
      account: null,
      apiVersion: "2026-10-28.endive",
      amountMinor: 1,
      refundedMinor: 1,
      currency: "CAD",
    },
    bank: {
      providerPlatformAccountId: "acct_platform",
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
    },
    requests: [
      {
        requestId: "request",
        refundId: "refund",
        providerRef: "re_original",
        amountMinor: 1,
        currency: "CAD",
        status: "succeeded",
        providerPlatformAccountId: "acct_platform",
        chargeAccountId: null,
        providerApiVersion: "2026-10-28.endive",
        originalPaymentRef: "pi_original",
        chargeRef: "ch_original",
      },
    ],
    observations: [
      {
        id: "observation",
        requestId: "request",
        claimedRequestId: "request",
        bindingVerified: true,
        providerRef: "re_original",
        providerPlatformAccountId: "acct_platform",
        chargeAccountId: null,
        providerApiVersion: "2026-10-28.endive",
        paymentProviderRef: "pi_original",
        providerChargeRef: "ch_original",
        amountMinor: 1,
        currency: "CAD",
        status: "succeeded",
        captures: [
          { captureId: "first", provenance: { kind: "same_state" } },
          { captureId: "repeated", provenance: { kind: "same_state" } },
        ],
      },
    ],
    latest: { inspectionId: "latest", admissionSequence: 2, closedInspectionIds: ["prior"] },
  };
}
function pending(input: Input) {
  const observation = input.observations[0];
  if (!observation) throw Error("Keep the actual observation in this policy fixture.");
  observation.status = "pending";
  observation.captures = [
    {
      captureId: "prior-capture",
      provenance: {
        kind: "earlier_returned_inspection",
        inspectionId: "prior",
        admissionSequence: 1,
        callerInstanceId: "prior-caller",
      },
    },
  ];
  return observation;
}
describe("exact controlled current refund bank consistency", () => {
  it("retains every distinct same-state occurrence without counting customer cash twice", () => {
    expect(controlledAtomicRefundBankPolicy(original())).toEqual({
      returnedMinor: 1,
      refundResourceRefs: ["re_original"],
      observationIds: ["observation"],
      captureIds: ["first", "repeated"],
    });
  });
  it("allows a genuinely authenticated earlier closed read's pending to become current succeeded", () => {
    const input = original();
    pending(input);
    expect(controlledAtomicRefundBankPolicy(input).returnedMinor).toBe(1);
  });
  it("refuses a new detached capture against that old pending semantic observation", () => {
    const input = original(),
      observation = pending(input);
    observation.captures.push({ captureId: "late-callback", provenance: { kind: "same_state" } });
    expect(() => controlledAtomicRefundBankPolicy(input)).toThrow();
  });
  it("refuses a current/future or unclosed caller as historical supersession", () => {
    for (const bad of ["future", "unclosed"]) {
      const input = original(),
        observation = pending(input),
        capture = observation.captures[0];
      if (!capture || capture.provenance.kind !== "earlier_returned_inspection")
        throw Error("Keep the exact prior capture.");
      if (bad === "future") capture.provenance.admissionSequence = 2;
      else input.latest.closedInspectionIds = [];
      expect(() => controlledAtomicRefundBankPolicy(input)).toThrow();
    }
  });
  it("refuses foreign platform, account, PI, charge, currency and amount", () => {
    for (const field of [
      "providerPlatformAccountId",
      "chargeAccountId",
      "paymentProviderRef",
      "providerChargeRef",
      "currency",
      "amountMinor",
    ] as const) {
      const input = original(),
        row = input.observations[0];
      if (!row) throw Error("Keep the observation.");
      if (field === "amountMinor") row.amountMinor = 2;
      else if (field === "currency") row.currency = "USD";
      else row[field] = "foreign";
      expect(() => controlledAtomicRefundBankPolicy(input)).toThrow();
    }
  });
  it("keeps incomplete refund/dispute inventories and current pending states in review", () => {
    for (const field of ["refundsComplete", "disputesComplete", "status"]) {
      const input = original();
      if (field === "refundsComplete") input.bank.refundsComplete = false;
      else if (field === "disputesComplete") input.bank.disputesComplete = false;
      else {
        const refund = input.bank.refunds[0];
        if (!refund) throw Error("Keep the refund.");
        refund.status = "pending";
      }
      expect(() => controlledAtomicRefundBankPolicy(input)).toThrow();
    }
  });
  it("refuses canonical under/over projection instead of clipping current bank money", () => {
    for (const refundedMinor of [0, 2]) {
      const input = original();
      input.payment.refundedMinor = refundedMinor;
      expect(() => controlledAtomicRefundBankPolicy(input)).toThrow();
    }
  });
  it("refuses duplicated or foreign request ownership despite equal amounts", () => {
    const input = original(),
      request = input.requests[0];
    if (!request) throw Error("Keep the request.");
    input.requests.push({ ...request, requestId: "foreign-owner", refundId: "foreign-refund" });
    expect(() => controlledAtomicRefundBankPolicy(input)).toThrow();
  });
  it("refuses an actually different request binding and missing strong original association", () => {
    const input = original(),
      row = input.observations[0];
    if (!row) throw Error("Keep the observation.");
    row.requestId = "another";
    expect(() => controlledAtomicRefundBankPolicy(input)).toThrow();
    row.requestId = null;
    row.bindingVerified = false;
    expect(() => controlledAtomicRefundBankPolicy(input)).toThrow();
  });
  it("retains an unassigned extra current refund as debt", () => {
    const input = original(),
      refund = input.bank.refunds[0];
    if (!refund) throw Error("Keep the refund.");
    input.bank.refunds.push({ ...refund, providerRef: "re_unowned" });
    expect(() => controlledAtomicRefundBankPolicy(input)).toThrow();
  });
  it("preserves existing won/warning-closed dispute semantics but refuses open disputes", () => {
    const input = original();
    input.bank.disputes = [{ providerRef: "du_original", chargeRef: "ch_original", status: "won" }];
    expect(controlledAtomicRefundBankPolicy(input).returnedMinor).toBe(1);
    input.bank.disputes[0] = {
      providerRef: "du_original",
      chargeRef: "ch_original",
      status: "needs_response",
    };
    expect(() => controlledAtomicRefundBankPolicy(input)).toThrow();
  });
  it("refuses missing or duplicated capture evidence and the combined5000 excess", () => {
    const empty = original(),
      row = empty.observations[0];
    if (!row) throw Error("Keep the observation.");
    row.captures = [];
    expect(() => controlledAtomicRefundBankPolicy(empty)).toThrow();
    const duplicate = original(),
      d = duplicate.observations[0];
    if (!d) throw Error("Keep the observation.");
    d.captures = [
      { captureId: "same", provenance: { kind: "same_state" } },
      { captureId: "same", provenance: { kind: "same_state" } },
    ];
    expect(() => controlledAtomicRefundBankPolicy(duplicate)).toThrow();
    const bounded = original(),
      b = bounded.observations[0];
    if (!b) throw Error("Keep the observation.");
    b.captures = Array.from({ length: 4999 }, (_, i) => ({
      captureId: `actual-${i}`,
      provenance: { kind: "same_state" },
    }));
    expect(() => controlledAtomicRefundBankPolicy(bounded)).toThrow();
  });
});

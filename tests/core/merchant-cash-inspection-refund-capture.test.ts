// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN. A semantic observation FK cannot prove actual callback ownership.
import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import type {
  merchantCashReturnInspections,
  merchantRefundObservations,
} from "@/modules/invoicing/refunds/merchant-refund-schema";
import { merchantPhysicalCaller } from "@/modules/invoicing/merchant/merchant-physical-caller";
import {
  signCashInspectionRefundCapture,
  verifiedCashInspectionRefundCapture,
} from "@/modules/invoicing/merchant/merchant-cash-inspection-refund-capture";
const key = "synthetic_original_refund_callback_key",
  keys = [key];
function original() {
  const admission: typeof merchantCashReturnInspections.$inferSelect = {
    id: randomUUID(),
    paymentId: randomUUID(),
    subscriptionChargeReceiptId: null,
    originalObservationId: randomUUID(),
    subscriptionChargeObservationId: null,
    providerPlatformAccountId: "acct_original",
    chargeAccountId: null,
    providerApiVersion: "2026-02-25.clover",
    originalPaymentRef: "pi_original",
    originalCashAmountMinor: 200,
    currency: "CAD",
    sourceHistoryDigest: "1".repeat(64),
    caller: merchantPhysicalCaller(),
    completionNonceHash: "2".repeat(64),
    createdAt: new Date(),
  };
  const observation: typeof merchantRefundObservations.$inferSelect = {
    id: randomUUID(),
    requestId: null,
    paymentId: admission.paymentId,
    subscriptionChargeReceiptId: null,
    inspectionId: admission.id,
    claimedInspectionId: admission.id,
    claimedRequestId: null,
    providerPlatformAccountId: "acct_original",
    chargeAccountId: null,
    providerApiVersion: "2026-02-25.clover",
    providerRef: "re_original",
    paymentProviderRef: "pi_original",
    providerChargeRef: "ch_original",
    amountMinor: 1,
    currency: "CAD",
    status: "succeeded",
    failureCode: null,
    failureReason: null,
    failureBalanceTransactionRef: null,
    transferReversalRef: null,
    sourceTransferReversalRef: null,
    bindingVerified: false,
    evidenceDigest: "3".repeat(64),
    observedAt: new Date(),
  };
  const retained = { id: randomUUID(), createdAt: new Date() },
    capture = {
      ...retained,
      observationId: observation.id,
      captureKey: signCashInspectionRefundCapture(admission, observation, retained, key),
    };
  return { admission, observation, capture };
}
describe("original inspection refund capture authentication", () => {
  it("authenticates exactly the original retained callback, including under key rotation", () => {
    const x = original();
    expect(
      verifiedCashInspectionRefundCapture(x.admission, x.observation, x.capture, ["wrong", key]),
    ).toBe(true);
    expect(
      verifiedCashInspectionRefundCapture(x.admission, x.observation, x.capture, ["wrong"]),
    ).toBe(false);
  });
  it("does not adopt an external repeated occurrence by semantic observation FK", () => {
    const x = original();
    expect(
      verifiedCashInspectionRefundCapture(
        x.admission,
        x.observation,
        { ...x.capture, id: randomUUID(), captureKey: "0".repeat(64) },
        keys,
      ),
    ).toBe(false);
  });
  it("binds each actual occurrence UUID and retained time", () => {
    const x = original();
    expect(
      verifiedCashInspectionRefundCapture(
        x.admission,
        x.observation,
        { ...x.capture, id: randomUUID() },
        keys,
      ),
    ).toBe(false);
    expect(
      verifiedCashInspectionRefundCapture(
        x.admission,
        x.observation,
        { ...x.capture, createdAt: new Date(x.capture.createdAt.getTime() + 1) },
        keys,
      ),
    ).toBe(false);
  });
  it("cannot transfer ownership to a successor caller or rewritten nonce admission", () => {
    const x = original();
    expect(
      verifiedCashInspectionRefundCapture(
        { ...x.admission, caller: { ...x.admission.caller, id: randomUUID() } },
        x.observation,
        x.capture,
        keys,
      ),
    ).toBe(false);
    expect(
      verifiedCashInspectionRefundCapture(
        { ...x.admission, completionNonceHash: "4".repeat(64) },
        x.observation,
        x.capture,
        keys,
      ),
    ).toBe(false);
  });
  it("binds actual raw money/namespace/claimed identity rather than an old digest field alone", () => {
    const x = original();
    expect(
      verifiedCashInspectionRefundCapture(
        x.admission,
        { ...x.observation, amountMinor: 2 },
        x.capture,
        keys,
      ),
    ).toBe(false);
    expect(
      verifiedCashInspectionRefundCapture(
        x.admission,
        { ...x.observation, providerRef: "re_other" },
        x.capture,
        keys,
      ),
    ).toBe(false);
    expect(
      verifiedCashInspectionRefundCapture(
        x.admission,
        { ...x.observation, claimedInspectionId: randomUUID() },
        x.capture,
        keys,
      ),
    ).toBe(false);
  });
  it("refuses a capture with foreign original inspection or observation UUID", () => {
    const x = original();
    expect(
      verifiedCashInspectionRefundCapture(
        { ...x.admission, id: randomUUID() },
        x.observation,
        x.capture,
        keys,
      ),
    ).toBe(false);
    expect(
      verifiedCashInspectionRefundCapture(
        x.admission,
        x.observation,
        { ...x.capture, observationId: randomUUID() },
        keys,
      ),
    ).toBe(false);
  });
});

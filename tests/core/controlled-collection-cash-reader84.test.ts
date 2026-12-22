// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN: runtime financial projection and exact raw occurrence mappings.
import { describe, expect, it } from "vitest";
import { controlledCashManifestBalance } from "@/modules/subscriptions/controlled/controlled-provider-collection-cash-manifest";
import {
  controlledProspectiveRawBindings,
  type ControlledProspectiveRawSource,
} from "@/modules/subscriptions/controlled/controlled-provider-cash-prospective-occurrences";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const receipt = {
  id: id(1),
  subscriptionId: id(2),
  providerPlatformAccountId: "acct_original",
  chargeAccountId: null,
  providerSubscriptionRef: "sub_original",
  providerInvoiceRef: "in_original",
  providerPaymentIntentRef: "pi_original",
  providerChargeRef: "ch_original",
  amountMinor: 500,
  currency: "CAD",
};
const intent = {
  id: "pi_original",
  customer: "cus_original",
  currency: "cad",
  amount: 500,
  amount_received: 500,
  latest_charge: "ch_original",
};
const bank = {
  providerInvoiceRef: "in_original",
  providerSubscriptionRef: "sub_original",
  paidMinor: 500,
  intents: [intent],
};
function source(
  actual: ControlledProspectiveRawSource["history"]["facts"][number]["actual"],
): ControlledProspectiveRawSource {
  return {
    resource: { originalScope: { providerCustomerRef: "cus_original" } },
    manifest: { currency: "CAD" },
    history: {
      operations: [{ id: id(3) }],
      calls: [{ id: id(4), operationId: id(3) }],
      facts: [{ id: id(5), callId: id(4), actual, actualDigest: "a".repeat(64) }],
    },
  };
}
describe("honest bank balance before canonical application", () => {
  it("preserves partial paid cash with actual unpaid remainder", () => {
    expect(
      controlledCashManifestBalance(
        { totalMinor: 800, paidMinor: 500, remainingMinor: 300, status: "open" },
        800,
      ),
    ).toEqual({ total: 800, paid: 500, remaining: 300, status: "open" });
  });
  it("recognizes fully paid bank totals without granting canonical payment/access", () => {
    expect(
      controlledCashManifestBalance(
        { totalMinor: 800, paidMinor: 800, remainingMinor: 0, status: "paid" },
        800,
      ),
    ).toEqual({ total: 800, paid: 800, remaining: 0, status: "paid" });
  });
  it("refuses paid status over a still unpaid remainder", () => {
    expect(() =>
      controlledCashManifestBalance(
        { totalMinor: 800, paidMinor: 500, remainingMinor: 300, status: "paid" },
        800,
      ),
    ).toThrow();
  });
  it("refuses over-capture, missing totals and altered accepted cash due", () => {
    for (const paidMinor of [499, 501, 801])
      expect(() =>
        controlledCashManifestBalance(
          { totalMinor: 800, paidMinor, remainingMinor: 300, status: "open" },
          800,
        ),
      ).toThrow();
    expect(() =>
      controlledCashManifestBalance(
        { totalMinor: 800, paidMinor: 500, remainingMinor: undefined, status: "open" },
        800,
      ),
    ).toThrow();
    expect(() =>
      controlledCashManifestBalance(
        { totalMinor: 800, paidMinor: 500, remainingMinor: 300, status: "open" },
        801,
      ),
    ).toThrow();
  });
});
describe("exact prospective occurrence associations never clear whole facts", () => {
  it("binds the real original PI identity/caller/fact and explicit receipt UUID", () => {
    expect(
      controlledProspectiveRawBindings(source({ kind: "intent_read", raw: intent }), bank, [
        receipt,
      ]),
    ).toEqual([
      {
        factId: id(5),
        operationId: id(3),
        callId: id(4),
        actualDigest: "a".repeat(64),
        receiptIds: [id(1)],
      },
    ]);
  });
  it("cannot adopt equal amount from another PI, buyer, charge or currency", () => {
    for (const changed of [
      { id: "pi_foreign" },
      { customer: "cus_foreign" },
      { latest_charge: "ch_foreign" },
      { currency: "usd" },
      { amount_received: 501 },
    ])
      expect(
        controlledProspectiveRawBindings(
          source({ kind: "intent_read", raw: { ...intent, ...changed } }),
          bank,
          [receipt],
        ),
      ).toEqual([]);
  });
  it("retains the actual pending-zero occurrence of this exact PI without inventing a canonical payment", () => {
    expect(
      controlledProspectiveRawBindings(
        source({
          kind: "intent_read",
          raw: { ...intent, amount_received: 0, latest_charge: null, status: "processing" },
        }),
        bank,
        [receipt],
      )[0]?.receiptIds,
    ).toEqual([id(1)]);
  });
  it("names only exact own receipts in a mixed invoice-list occurrence; unrelated atoms stay unresolved", () => {
    const original = {
        id: "in_original",
        customer: "cus_original",
        subscription: "sub_original",
        amount_paid: 500,
        currency: "cad",
      },
      foreign = { ...original, id: "in_foreign", amount_paid: 900 };
    const input = source({
      kind: "invoice_list_read",
      raw: { data: [original, foreign], has_more: false },
    });
    const before = JSON.stringify(input);
    expect(controlledProspectiveRawBindings(input, bank, [receipt])[0]?.receiptIds).toEqual([
      id(1),
    ]);
    expect(JSON.stringify(input)).toBe(before);
  });
  it("does not infer source from arbitrary nested raw IDs or another bank invoice", () => {
    expect(
      controlledProspectiveRawBindings(
        source({ kind: "product_read", raw: { arbitrary: intent } }),
        bank,
        [receipt],
      ),
    ).toEqual([]);
    expect(
      controlledProspectiveRawBindings(
        source({
          kind: "invoice_read",
          raw: {
            id: "in_foreign",
            customer: "cus_original",
            subscription: "sub_original",
            amount_paid: 500,
            currency: "cad",
          },
        }),
        bank,
        [receipt],
      ),
    ).toEqual([]);
  });
  it("preserves concrete subscription/customer/latest-invoice lineage for list read associations", () => {
    expect(
      controlledProspectiveRawBindings(
        source({
          kind: "subscription_list_read",
          raw: {
            data: [{ id: "sub_original", customer: "cus_original", latest_invoice: "in_original" }],
            has_more: false,
          },
        }),
        bank,
        [receipt],
      )[0]?.receiptIds,
    ).toEqual([id(1)]);
    expect(
      controlledProspectiveRawBindings(
        source({
          kind: "subscription_list_read",
          raw: {
            data: [{ id: "sub_original", customer: "cus_foreign", latest_invoice: "in_original" }],
            has_more: false,
          },
        }),
        bank,
        [receipt],
      ),
    ).toEqual([]);
  });
});

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN: genuine provider NET observations remain estimates; old paid
// principal is separate and existing canonical rounding/calendar owns amounts.
import { describe, expect, it } from "vitest";
import type {
  MerchantControlledProrationPreviewRequest,
  MerchantControlledProrationPreview,
} from "@/adapters/payments";
import { controlledNativeAmounts } from "@/modules/subscriptions/controlled/controlled-provider-native-amounts";
import { controlledIntervalWindow } from "@/modules/subscriptions/controlled/controlled-provider-interval";
function fixture() {
  const start = "2026-11-13T00:00:00.000Z",
    end = "2026-11-14T00:00:00.000Z",
    at = "2026-11-13T06:00:00.000Z";
  const request: Omit<MerchantControlledProrationPreviewRequest, "onObserved"> = {
    providerApiVersion: "2026-10-28.endive",
    providerPlatformAccountId: "acct_original",
    destinationAccountId: "acct_seller",
    settlementMerchantAccountId: "acct_seller",
    subscriptionId: "00000000-0000-4000-8000-000000000001",
    termsId: "00000000-0000-4000-8000-000000000002",
    generation: 1,
    providerCustomerRef: "cus_original",
    providerMethodRef: "pm_original",
    providerProductRef: "prod_original",
    currency: "CAD",
    interval: "day",
    intervalCount: 1,
    acceptedPeriodEnd: end,
    acceptedTrialEnd: null,
    operationId: "00000000-0000-4000-8000-000000000003",
    requestDigest: "a".repeat(64),
    idempotencyKey: "actual-preview-fixture",
    bootstrapOperationId: "00000000-0000-4000-8000-000000000004",
    bootstrapRequestDigest: "b".repeat(64),
    providerSubscriptionRef: "sub_original",
    originalAnchor: start,
    originalProviderTrialEnd: null,
    originalPeriodStart: start,
    originalPeriodEnd: end,
    prorationAt: at,
    currentReadDigest: "c".repeat(64),
    originalComponents: [
      {
        kind: "principal",
        subscriptionItemRef: "si_original",
        providerPriceRef: "price_original",
        providerProductRef: "prod_original",
        amountMinor: 0,
        interval: "day",
        intervalCount: 1,
        actualPeriodStart: start,
        actualPeriodEnd: end,
        taxQuoteDigest: "d".repeat(64),
        profileId: "00000000-0000-4000-8000-000000000005",
        profileVersion: 1,
      },
    ],
    target: {
      providerProductRef: "prod_original",
      principalMinor: 6000,
      interval: "day",
      intervalCount: 1,
    },
    taxComponent: null,
  };
  const line = (
    amountMinor: number,
    periodStart: string,
    periodEnd: string,
    proration: boolean,
  ) => ({
    providerLineRef: `il_${amountMinor}_${proration}`,
    amountMinor,
    periodStart,
    periodEnd,
    proration,
    component: "principal" as const,
    raw: {
      pricing: { price_details: { product: "prod_original" } },
      parent: {
        subscription_item_details: {
          subscription_item: "si_original",
          subscription: "sub_original",
          proration,
        },
      },
    },
  });
  const native: MerchantControlledProrationPreview = {
    providerPreviewRef: "upcoming_original",
    providerSubscriptionRef: "sub_original",
    providerCustomerRef: "cus_original",
    currency: "CAD",
    subtotalMinor: 10500,
    totalMinor: 10500,
    amountDueMinor: 10500,
    prorationAt: at,
    requestedAnchor: "unchanged",
    requestedProrationBehavior: "create_prorations",
    actualInvoicePeriodStart: start,
    actualInvoicePeriodEnd: end,
    originalAnchor: start,
    trialPolicy: "preserve_original_end",
    originalTrialEnd: null,
    actualLines: [line(4500, at, end, true), line(6000, end, "2026-11-15T00:00:00.000Z", false)],
    actualRaw: { id: "upcoming_original" },
    suppliesPaidAuthority: false,
    sealedTaxIncluded: false,
  };
  const update: MerchantControlledProrationPreview = {
    ...native,
    providerPreviewRef: "upcoming_none",
    subtotalMinor: 6000,
    totalMinor: 6000,
    amountDueMinor: 6000,
    requestedProrationBehavior: "none",
    actualLines: [line(6000, end, "2026-11-15T00:00:00.000Z", false)],
  };
  return { request, native, update };
}
describe("actual provider NET against canonical calendar", () => {
  it("uses exact dated current NET while keeping future forecasts out of current debit", () => {
    const f = fixture();
    expect(controlledNativeAmounts(f.request, f.native, f.update)).toMatchObject({
      debitNetMinor: 4500,
      nativeUnusedCreditMinor: 0,
      nativeRenewalForecastMinor: 6000,
      proposedPeriodEnd: "2026-11-14T00:00:00.000Z",
    });
  });
  it("does not turn a zero provider credit estimate into old paid principal", () => {
    const f = fixture();
    expect(controlledNativeAmounts(f.request, f.native, f.update).nativeUnusedCreditMinor).toBe(0);
    expect(controlledNativeAmounts(f.request, f.native, f.update)).not.toHaveProperty(
      "creditNetMinor",
    );
  });
  it("refuses a native NET delta rather than changing canonical rounding", () => {
    const f = fixture();
    f.native.actualLines[0]!.amountMinor = 4501;
    expect(() => controlledNativeAmounts(f.request, f.native, f.update)).toThrow();
  });
  it("refuses autonomous negative wallet credit in the separate no-proration preview", () => {
    const f = fixture();
    f.update.actualLines[0]!.amountMinor = -1;
    expect(() => controlledNativeAmounts(f.request, f.native, f.update)).toThrow();
  });
  it("preserves trial end with zero current debit/old credit and honest future forecast", () => {
    const f = fixture();
    f.request.acceptedTrialEnd = f.request.originalPeriodEnd;
    f.request.originalProviderTrialEnd = f.request.originalPeriodEnd;
    f.native.actualLines = f.native.actualLines.slice(1);
    f.native.subtotalMinor = f.native.totalMinor = f.native.amountDueMinor = 6000;
    expect(controlledNativeAmounts(f.request, f.native, f.update)).toMatchObject({
      trial: true,
      debitNetMinor: 0,
      nativeUnusedCreditMinor: 0,
      expectedProviderTrialEndsAt: f.request.originalPeriodEnd,
      proposedPeriodEnd: f.request.originalPeriodEnd,
    });
  });
  it("refuses billed trial window even when future totals look right", () => {
    const f = fixture();
    f.request.acceptedTrialEnd = f.request.originalPeriodEnd;
    expect(() => controlledNativeAmounts(f.request, f.native, f.update)).toThrow();
  });
  it("retains original anchored month/day clamping through February", () => {
    const window = controlledIntervalWindow(
      new Date("2028-01-31T00:00:00.000Z"),
      new Date("2028-03-15T00:00:00.000Z"),
      "month",
      1,
    );
    expect(window).toEqual({
      start: new Date("2028-02-29T00:00:00.000Z"),
      end: new Date("2028-03-31T00:00:00.000Z"),
    });
  });
  it("refuses invalid interval or truncated/foreign actual source lines", () => {
    expect(() =>
      controlledIntervalWindow(new Date("2026-01-01"), new Date("2026-01-02"), "day", 0),
    ).toThrow();
    const f = fixture();
    f.native.actualLines[0]!.raw.parent = {
      subscription_item_details: {
        subscription_item: "si_foreign",
        subscription: "sub_original",
        proration: true,
      },
    };
    expect(() => controlledNativeAmounts(f.request, f.native, f.update)).toThrow();
  });
});

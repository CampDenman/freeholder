// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN: pure origin checks after independent signed-journal validation.
import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import {
  assertControlledInvoiceOrigin,
  assertControlledComponentLine,
} from "@/modules/subscriptions/controlled/controlled-provider-collection-origin";
import type { MerchantControlledSubscriptionScope } from "@/adapters/payments";
function fixture() {
  const resourceId = randomUUID(),
    bootstrapId = randomUUID(),
    creatorId = randomUUID(),
    observerId = randomUUID(),
    callerId = randomUUID(),
    componentId = randomUUID(),
    collectionId = randomUUID(),
    epochId = randomUUID();
  const start = "2026-11-01T00:00:00.000Z",
    end = "2026-12-01T00:00:00.000Z",
    scope: MerchantControlledSubscriptionScope = {
      providerApiVersion: "2026-10-28.endive",
      providerPlatformAccountId: "acct_originalPlatform",
      destinationAccountId: "acct_originalSeller",
      settlementMerchantAccountId: "acct_originalSeller",
      subscriptionId: randomUUID(),
      termsId: randomUUID(),
      generation: 1,
      providerCustomerRef: "cus_originalBuyer",
      providerMethodRef: "pm_originalMethod",
      providerProductRef: "prod_originalPrincipal",
      currency: "CAD",
      interval: "month",
      intervalCount: 1,
      acceptedPeriodEnd: end,
      acceptedTrialEnd: null,
    };
  const bootstrap = {
      id: bootstrapId,
      resourceId,
      kind: "bootstrap" as const,
      requestDigest: "b".repeat(64),
      originalRequest: {},
    },
    creator = {
      id: creatorId,
      resourceId,
      kind: "update_calendar" as const,
      requestDigest: "c".repeat(64),
      originalRequest: {
        payload: {
          providerSubscriptionRef: "sub_originalCalendar",
          collectionId: epochId,
          acceptedQuoteDigest: "e".repeat(64),
          target: { principalMinor: 1000, interval: "month", intervalCount: 1 },
        },
      },
    },
    observer = {
      id: observerId,
      resourceId,
      kind: "read_invoice" as const,
      requestDigest: "d".repeat(64),
      originalRequest: { payload: { providerInvoiceRef: "in_originalRenewal" } },
    };
  const tag = {
    freeholder_controlled_subscription_version: "1",
    freeholder_subscription_id: scope.subscriptionId,
    freeholder_subscription_terms_id: scope.termsId,
    freeholder_controlled_generation: "1",
    freeholder_bootstrap_operation_id: bootstrapId,
    freeholder_bootstrap_request_digest: bootstrap.requestDigest,
    freeholder_platform_account_id: scope.providerPlatformAccountId,
    freeholder_controlled_price_epoch_id: epochId,
    freeholder_controlled_update_operation_id: creatorId,
    freeholder_controlled_update_request_digest: creator.requestDigest,
    freeholder_controlled_accepted_quote_digest: "e".repeat(64),
  };
  const invoice = {
    id: "in_originalRenewal",
    parent: { subscription_details: { subscription: "sub_originalCalendar", metadata: tag } },
    metadata: {},
    customer: scope.providerCustomerRef,
    currency: "cad",
    auto_advance: false,
    collection_method: "charge_automatically",
    default_payment_method: scope.providerMethodRef,
    automatic_tax: { enabled: false },
    discounts: [],
    default_tax_rates: [],
    transfer_data: { destination: scope.destinationAccountId },
    on_behalf_of: scope.settlementMerchantAccountId,
    billing_reason: "subscription_cycle",
  };
  const component = {
    id: componentId,
    collectionId,
    position: 0,
    kind: "net" as const,
    amountMinor: 1000,
    currency: "CAD",
    periodStart: new Date(start),
    periodEnd: new Date(end),
    provenance: {
      kind: "net" as const,
      providerProductRef: scope.providerProductRef,
      providerPreviewLineRef: "il_actualPreview",
      originalProviderItemRef: "si_originalItem",
      originalProviderPriceRef: "price_originalNet",
      canonicalCalculationDigest: "a".repeat(64),
    },
    provenanceDigest: "f".repeat(64),
    createdAt: new Date(start),
  };
  const price = {
      id: "price_originalNet",
      unit_amount: 1000,
      currency: "cad",
      product: scope.providerProductRef,
      recurring: { interval: "month", interval_count: 1 },
    },
    line = {
      id: "il_originalRenewal",
      amount: 1000,
      currency: "cad",
      quantity: 1,
      period: { start: Date.parse(start) / 1000, end: Date.parse(end) / 1000 },
      discount_amounts: [],
      taxes: [],
      parent: {
        type: "subscription_item_details",
        subscription_item_details: { subscription_item: "si_originalItem", proration: false },
      },
      pricing: { price_details: { price: price.id, product: price.product } },
      metadata: {},
    };
  const source = {
    resource: { id: resourceId, originalScope: scope },
    manifest: {
      protocol: "controlled_net_gross.v1" as const,
      collectionId,
      quoteId: randomUUID(),
      canonicalInvoiceId: randomUUID(),
      termsId: scope.termsId,
      acceptedQuoteDigest: "a".repeat(64),
      canonicalTargetDigest: "f".repeat(64),
      currency: "CAD",
      grossMinor: 1000,
      creditedMinor: 0,
      cashDueMinor: 1000,
      applicationFeeMinor: 50,
      components: [
        {
          id: componentId,
          position: 0,
          kind: "net" as const,
          amountMinor: 1000,
          providerProductRef: scope.providerProductRef,
          periodStart: start,
          periodEnd: end,
          provenanceDigest: component.provenanceDigest,
        },
      ],
    },
    review: {
      quote: {
        snapshot: { periodAmountMinor: 1000, interval: "month" as const, intervalCount: 1 },
      },
    },
    binding: { creatorOperationId: creator.id, providerInvoiceRef: invoice.id },
    history: {
      operations: [bootstrap, creator, observer],
      calls: [
        { id: randomUUID(), operationId: creatorId },
        { id: callerId, operationId: observerId },
      ],
      facts: [
        { callId: callerId, actual: { kind: "price_read" as const, raw: price } },
        {
          callId: callerId,
          actual: {
            kind: "subscription_read" as const,
            raw: { items: { data: [{ id: "si_originalItem", price }] } },
          },
        },
      ],
    },
  };
  return { source, creator, observer, invoice, line, price, component, tag };
}
describe("original controlled invoice/component ownership", () => {
  it("preserves the original price epoch when a new canonical period has its own different collection ID", () => {
    const f = fixture();
    expect(f.tag.freeholder_controlled_price_epoch_id).not.toBe(f.source.manifest.collectionId);
    expect(() =>
      assertControlledInvoiceOrigin(
        f.source,
        "calendar_generated",
        f.creator,
        f.observer,
        f.invoice,
      ),
    ).not.toThrow();
  });
  it("refuses a same-price invoice claiming another original bootstrap even with the same buyer and subscription", () => {
    const f = fixture();
    f.tag.freeholder_bootstrap_operation_id = randomUUID();
    expect(() =>
      assertControlledInvoiceOrigin(
        f.source,
        "calendar_generated",
        f.creator,
        f.observer,
        f.invoice,
      ),
    ).toThrow();
  });
  it("refuses adopting a calendar renewal as this new collection's update-generated draft", () => {
    const f = fixture();
    f.invoice.billing_reason = "subscription_update";
    expect(() =>
      assertControlledInvoiceOrigin(f.source, "update_generated", f.creator, f.observer, f.invoice),
    ).toThrow();
  });
  it("retains a genuine native il_ line without inventing an ii_ receipt", () => {
    const f = fixture();
    expect(
      assertControlledComponentLine(f.source, f.component, f.creator, f.observer, f.line),
    ).toEqual({
      originKind: "subscription_line",
      providerInvoiceItemRef: null,
      providerPriceRef: f.price.id,
    });
  });
  it("refuses annual price evidence against monthly accepted terms even when money/product/period IDs are equal", () => {
    const f = fixture();
    f.price.recurring.interval = "year";
    expect(() =>
      assertControlledComponentLine(f.source, f.component, f.creator, f.observer, f.line),
    ).toThrow();
  });
  it("refuses a price read from a different observer in place of this actual invoice reader's price occurrence", () => {
    const f = fixture();
    f.source.history.facts[0]!.callId = randomUUID();
    expect(() =>
      assertControlledComponentLine(f.source, f.component, f.creator, f.observer, f.line),
    ).toThrow();
  });
});

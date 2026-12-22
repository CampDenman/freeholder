// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Original accepted trial-end/renewal mandate, not changed-price acceptance.
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { defineService, defineOrchestratedService, type Actor } from "@/core/service";
import { translator } from "@/core/i18n";
import { merchantTaxDigest } from "@/modules/invoicing/tax/merchant-tax-store";
import { publicMerchantTermsQuote } from "../merchant/merchant-terms-quote-contract";
import {
  controlledPeriodInput,
  controlledPeriodReview,
  controlledProrationCalendar,
} from "./controlled-provider-collection-contract";
import { subscriptionControlledQuotes } from "./controlled-provider-collection-schema";
import {
  controlledTargetQuoteDigest,
  authenticatedControlledQuote,
} from "./controlled-provider-quote-proof";
import { controlledPeriodSource } from "./controlled-provider-period-source";
import { controlledPeriodEconomics } from "./controlled-provider-period-economics";
import { planControlledPeriodPreview } from "./controlled-provider-period-preview-plan";
import { planControlledProviderOperation } from "./controlled-provider-plan";
import { executeControlledOperation } from "./controlled-provider-execution";
import { ownGrossProration } from "../proration/proration-quote";
const evidence = z
  .object({
    calendarOperationId: z.uuid(),
    customerOperationId: z.uuid(),
    nativeOperationId: z.uuid(),
    updateOperationId: z.uuid(),
  })
  .strict();
export const retainControlledPeriodQuote = defineService({
  name: "subscriptions.retainControlledPeriodQuote",
  summary:
    "Retain genuine original-mandate period/date/setup/tax/fee/calendar evidence without inventing old credit, a proration or another customer acceptance.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "money",
  auditInputFields: ["evidence"],
  input: z.object({ input: controlledPeriodInput, evidence }).strict(),
  output: controlledPeriodReview,
  handler: async ({ input, evidence }, ctx) => {
    const source = await controlledPeriodEconomics(ctx, input, evidence),
      { parent, terms, resource, request, actual } = source,
      quoteId = randomUUID(),
      plannedCollectionId = randomUUID();
    const calendar = controlledProrationCalendar.parse({
      kind: "controlled_provider",
      prorationAt: input.previewAt,
      originalApplicationPeriodStart: parent.currentPeriodStart.toISOString(),
      originalApplicationPeriodEnd: parent.currentPeriodEnd.toISOString(),
      originalProviderPeriodStart: request.originalPeriodStart,
      originalProviderPeriodEnd: request.originalPeriodEnd,
      proposedPeriodStart: source.start.toISOString(),
      proposedPeriodEnd: source.end.toISOString(),
      expectedProviderPeriodStart: actual.expectedProviderPeriodStart,
      expectedProviderPeriodEnd: actual.expectedProviderPeriodEnd,
      originalBillingAnchor: request.originalAnchor,
      expectedProviderBillingAnchor: actual.expectedProviderBillingAnchor,
      originalProviderTrialEndsAt: request.originalProviderTrialEnd,
      expectedProviderTrialEndsAt: actual.expectedProviderTrialEndsAt,
      requestedAnchor: "unchanged",
      originalTrialEndsAt: parent.trialEndsAt?.toISOString() ?? null,
      proposedTrialEndsAt: parent.trialEndsAt?.toISOString() ?? null,
      nativePreviewRef: source.actualNative.providerPreviewRef,
      controlledUpdatePreviewRef: source.actualUpdate.providerPreviewRef,
      nativeCurrentDebitMinor: actual.nativeCurrentDebitMinor,
      nativeUnusedCreditMinor: actual.nativeUnusedCreditMinor,
      nativeRenewalForecastMinor: actual.nativeRenewalForecastMinor,
      nativeForecasts: source.actualNative.actualLines
        .filter((line) => !line.proration)
        .map((line) => ({
          providerLineRef: line.providerLineRef,
          amountMinor: line.amountMinor,
          periodStart: line.periodStart,
          periodEnd: line.periodEnd,
          proration: line.proration,
        })),
      nativeEstimateIsCollection: false,
      merchantTaxAuthority: "canonical_merchant_tax_ledger",
      fixedTaxRequiredBeforeCollection: true,
      collectionPolicy: "canonical_gross_target_locked_credit_no_wallet",
    });
    const t = translator(input.locale),
      noticeSnapshot = { locale: input.locale, text: t("subscriptions.period.controlledNotice") },
      originalQuote = publicMerchantTermsQuote
        .unwrap()
        .parse({
          planId: source.planId,
          snapshot: terms.snapshot,
          issuer: { name: source.policy.merchantName, support: source.policy.merchantSupport },
          initialTaxQuote: terms.initialTaxQuote,
          firstPeriodTaxQuote: terms.firstPeriodTaxQuote,
          renewalTaxQuote: terms.renewalTaxQuote,
          quoteDigest: terms.acceptedQuoteDigest,
          noticeDigest: terms.noticeDigest,
          noticeSnapshot: terms.noticeSnapshot,
        });
    const review = controlledPeriodReview.parse({
      kind: "period",
      canonicalSourceId: source.sourceId,
      subscriptionId: parent.id,
      previousTermsId: terms.id,
      quoteDigest: "0".repeat(64),
      sourceRevision: source.sourceRevision,
      effectiveAt: source.start.toISOString(),
      originalPeriodStart: parent.currentPeriodStart.toISOString(),
      originalPeriodEnd: parent.currentPeriodEnd.toISOString(),
      originalTrialEndsAt: parent.trialEndsAt?.toISOString() ?? null,
      calendar,
      debitNetMinor: source.debitNetMinor,
      debitTaxMinor: source.tax.amounts.taxMinor,
      creditNetMinor: 0,
      creditTaxMinor: 0,
      creditAppliedMinor: 0,
      cashDueMinor: source.tax.amounts.totalMinor,
      residualCreditMinor: 0,
      creditDisposition: "exclusive_until_paid_access_switch_no_automatic_cash_refund",
      requiresMerchantReview: false,
      feeReview: source.feeReview,
      payment: null,
      collectionMethod: { kind: "original_saved_method", summary: source.method.summary },
      quote: originalQuote,
      noticeSnapshot,
      controlled: {
        quoteId,
        resourceId: resource.id,
        plannedProrationId: null,
        plannedCollectionId,
        originalPeriodConsentDigest: terms.acceptedQuoteDigest,
        protocol: "controlled_net_gross.v1",
        methodDigest: source.method.methodDigest,
        quotedParentRevision: source.currentParent.revision,
        calendarReadOperationId: evidence.calendarOperationId,
        customerFinancialOperationId: evidence.customerOperationId,
        nativePreviewOperationId: evidence.nativeOperationId,
        updatePreviewOperationId: evidence.updateOperationId,
        nativeActualEvidenceDigest: source.native.verification.actualResultDigest,
        controlledUpdateActualEvidenceDigest: source.update.verification.actualResultDigest,
        customerFinancialDigest: source.customer.verification.actualResult.inventoryDigest,
        economicTargetDigest: merchantTaxDigest({
          debitNetMinor: source.debitNetMinor,
          debitTaxMinor: source.tax.amounts.taxMinor,
          creditAppliedMinor: 0,
          cashDueMinor: source.tax.amounts.totalMinor,
          calendar,
          feeReview: source.feeReview,
        }),
      },
    });
    review.quoteDigest = controlledTargetQuoteDigest(
      input,
      review,
      terms.profileId,
      terms.profileVersion,
    );
    const row = {
      id: quoteId,
      kind: "period" as const,
      canonicalSourceId: source.sourceId,
      resourceId: resource.id,
      previousTermsId: terms.id,
      plannedProrationId: null,
      plannedCollectionId,
      profileId: terms.profileId,
      profileVersion: terms.profileVersion,
      calendarReadOperationId: evidence.calendarOperationId,
      customerFinancialOperationId: evidence.customerOperationId,
      nativePreviewOperationId: evidence.nativeOperationId,
      updatePreviewOperationId: evidence.updateOperationId,
      input,
      review,
      inputDigest: merchantTaxDigest(input),
      reviewDigest: merchantTaxDigest(review),
      redactedAt: null,
      quotedParentRevision: source.currentParent.revision,
      sourceRevision: source.sourceRevision,
      quoteDigest: review.quoteDigest,
      effectiveAt: source.start,
      createdAt: new Date(),
    };
    authenticatedControlledQuote(row, resource, source.history);
    await ctx.tx.execute(sql`select set_config('freeholder.controlled_collection_v1','1',true)`);
    await ctx.tx.insert(subscriptionControlledQuotes).values(row);
    ctx.setSubject("subscription", parent.id);
    return review;
  },
});
export const assertControlledPeriodPreviewSource = defineService({
  name: "subscriptions.assertControlledPeriodPreviewSource",
  summary:
    "Prove the actual original owning resource, started trial/paid period and mandate before any period preview SDK work.",
  kind: "query",
  permission: "system",
  external: false,
  auditInputFields: ["id", "resourceId", "previewAt"],
  input: controlledPeriodInput,
  output: z.object({ needsTaxProduct: z.boolean() }),
  handler: async (input, ctx) => {
    const source = await controlledPeriodSource(ctx, input);
    return { needsTaxProduct: source.tax.amounts.taxMinor > 0 };
  },
});
export const assertMyControlledPeriodAccess = defineService({
  name: "subscriptions.assertMyControlledPeriodAccess",
  summary:
    "Verify original buyer ownership before any normal-period provider GET or canonical target.",
  kind: "query",
  permission: "authenticated",
  external: false,
  input: z.object({ id: z.uuid() }).strict(),
  output: z.literal(true),
  handler: async ({ id }, ctx) => {
    await ownGrossProration(ctx, id);
    return true as const;
  },
});
async function quote(input: z.output<typeof controlledPeriodInput>, actor: Actor) {
  const system = { kind: "system", request: actor.request } as const;
  const checked = await assertControlledPeriodPreviewSource.call(input, system);
  if (checked.needsTaxProduct) {
    const product = await planControlledProviderOperation.call(
      { resourceId: input.resourceId, kind: "create_product" },
      system,
    );
    await executeControlledOperation(product.operationId, actor);
    const read = await planControlledProviderOperation.call(
      { resourceId: input.resourceId, kind: "read_product" },
      system,
    );
    await executeControlledOperation(read.operationId, actor);
  }
  const calendar = await planControlledProviderOperation.call(
    { resourceId: input.resourceId, kind: "read_calendar" },
    system,
  );
  await executeControlledOperation(calendar.operationId, actor);
  const customer = await planControlledProviderOperation.call(
    { resourceId: input.resourceId, kind: "read_customer_financials" },
    system,
  );
  await executeControlledOperation(customer.operationId, actor);
  const native = await planControlledPeriodPreview.call(
    { ...input, kind: "preview_proration" },
    system,
  );
  await executeControlledOperation(native.operationId, actor);
  const update = await planControlledPeriodPreview.call(
    { ...input, kind: "preview_update" },
    system,
  );
  await executeControlledOperation(update.operationId, actor);
  return retainControlledPeriodQuote.call(
    {
      input,
      evidence: {
        calendarOperationId: calendar.operationId,
        customerOperationId: customer.operationId,
        nativeOperationId: native.operationId,
        updateOperationId: update.operationId,
      },
    },
    system,
  );
}
export const quoteControlledPeriod = defineOrchestratedService({
  name: "subscriptions.quoteControlledPeriod",
  summary:
    "Read the actual next original mandate period with preserved trial, one-time setup and dated canonical tax; no new invoice or charge is made.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "money",
  auditInputFields: ["id", "resourceId", "previewAt"],
  input: controlledPeriodInput,
  output: controlledPeriodReview,
  handler: quote,
});
export const quoteMyControlledPeriod = defineOrchestratedService({
  name: "subscriptions.quoteMyControlledPeriod",
  summary:
    "Review only your own unchanged original accepted paid-period mandate and actual provider calendar evidence.",
  kind: "mutation",
  permission: "authenticated",
  writeClass: "money",
  auditInputFields: ["id", "resourceId", "previewAt"],
  input: controlledPeriodInput,
  output: controlledPeriodReview,
  handler: async (input, actor) => {
    await assertMyControlledPeriodAccess.call({ id: input.id }, actor);
    return { ...(await quote(input, actor)), feeReview: null };
  },
});

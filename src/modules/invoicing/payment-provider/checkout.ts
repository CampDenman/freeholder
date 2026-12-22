// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { invoiceOutstanding } from "../invoice-balance";
import { captureCommercialPaymentAttestation } from "../merchant/commercial-attestations";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { paymentAdapter } from "@/adapters/payments";
import { isHostedPaymentProvider } from "@/adapters/payments/providers";
import type { PaymentAdapter } from "@/adapters/payments";
import { AdapterError } from "@/adapters/types";
import { contacts } from "@/core/contacts/schema";
import {
  actorString,
  defineOrchestratedService,
  defineService,
  ServiceError,
} from "@/core/service";
import { checkoutSession, invoiceRow, paymentRow } from "../contract";
import { createPayment, failPayment, settlePayment, startPayment } from "../invoice-service";
import {
  assertChargeEvidence,
  assertProviderAccount,
  paymentRouting,
  routingForPayment,
  verifiedCheckoutSession,
} from "../merchant/merchant-charge";
import {
  merchantObservationRef,
  merchantPaymentEvidence,
  recordMerchantPaymentObservation,
} from "../merchant/merchant-payment-observations";
import {
  merchantPaymentDispatches,
  merchantPaymentRequests,
} from "../merchant/merchant-payment-recovery-schema";
import { inspectMerchantCheckoutForRetry } from "../merchant/merchant-payment-recovery";
import {
  claimMerchantPaymentDispatch,
  merchantCreationRefusalCode,
  performMerchantPaymentDispatch,
  retainMerchantCreationRefusal,
} from "../merchant/merchant-payment-request";
import { merchantTaxDigest } from "../tax/merchant-tax-store";
import { nextCollectionAmount } from "../merchant/merchant-collection";
import { invoicePaymentDueAmount } from "../invoice-payment-due";
import { lockControlledOrdinaryCollectionParent } from "../controlled/controlled-ordinary-collection-parent";
import { getInvoiceMarketPolicy } from "../market-policy";
import { originalProviderPlatform } from "../provider-platform-scope";
import { invoices, paymentProviderCustomers, payments } from "../schema";
import {
  OPEN_INVOICE_STATUSES,
  assertRetryableAttempt,
  beginCheckoutInput,
  definitiveRefusal,
  initiatedBy,
} from "./refusals";
import {
  adapterFailure,
  assertMovement,
  idempotencyKey,
  positiveMinor,
  sameInstanceUrl,
} from "./shared";

export const claimPaymentCheckout = defineService({
  name: "invoicing.claimPaymentCheckout",
  summary: "Durably reserve an owner hosted-checkout attempt before contacting its provider.",
  kind: "mutation",
  permission: "system",
  input: beginCheckoutInput.extend({ initiatedBy }),
  output: z.object({
    payment: paymentRow,
    invoice: invoiceRow,
    email: z.string(),
    name: z.string(),
    providerCustomerRef: z.string().nullable(),
    providerRequestContactRef: z.uuid().optional(),
    creationAdmitted: z.boolean(),
    routing: paymentRouting,
  }),
  handler: async (input, ctx) => {
    await lockControlledOrdinaryCollectionParent(ctx.tx, input.invoiceId);
    if (input.saveMethod && input.saveMethodConsent !== true)
      throw new ServiceError(
        "validation",
        "Saving a payment method requires the customer's explicit consent.",
      );
    const adapter = paymentAdapter(input.provider);
    if (!adapter.status.available) throw new ServiceError("conflict", adapter.status.message);
    if (input.saveMethod && !adapter.capabilities().savedMethods) {
      throw new ServiceError(
        "conflict",
        `${input.provider} reusable payment methods are not implemented by this adapter.`,
      );
    }
    const [invoice] = await ctx.tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.invoiceId))
      .limit(1);
    if (!invoice || !invoice.number)
      throw new ServiceError("not_found", "That issued invoice is not here.");
    const [contact] = await ctx.tx
      .select({ id: contacts.id, name: contacts.name, email: contacts.email })
      .from(contacts)
      .where(eq(contacts.id, invoice.contactId))
      .limit(1);
    if (!contact?.email)
      throw new ServiceError(
        "validation",
        "Hosted checkout needs an email address on the invoice contact.",
      );
    const policy = await ctx.callAsSystem(getInvoiceMarketPolicy, { invoiceId: invoice.id });
    const [originalAttempt] = await ctx.tx
      .select({ amountMinor: payments.amountMinor })
      .from(payments)
      .where(
        and(
          eq(payments.provider, input.provider),
          eq(payments.idempotencyKey, input.idempotencyKey),
        ),
      );
    const permittedDue =
      policy?.model === "seller_merchant" ? await invoicePaymentDueAmount(invoice, ctx) : null;
    const amountMinor =
      input.amountMinor ??
      originalAttempt?.amountMinor ??
      (policy?.collectionVersion === 1
        ? permittedDue === null
          ? 0
          : ((await nextCollectionAmount(ctx, invoice, permittedDue))?.amountMinor ?? 0)
        : policy?.model === "seller_merchant"
          ? (permittedDue ?? 0)
          : invoiceOutstanding(invoice));
    if (
      policy?.model === "seller_merchant" &&
      (permittedDue === null || amountMinor > permittedDue)
    )
      throw new ServiceError(
        "conflict",
        "The original merchant payment is no longer released for collection. Reconcile its existing attempt first.",
      );
    // Idempotent on (provider, key): a retry after a crash or timeout returns
    // this same committed attempt instead of minting a second one.
    const payment = await ctx.call(createPayment, {
      invoiceId: invoice.id,
      provider: input.provider,
      method: "hosted_checkout",
      amountMinor,
      idempotencyKey: input.idempotencyKey,
      metadata: { saveMethodRequested: input.saveMethod, methodIds: input.methodIds },
    });
    // A failed, cancelled or settled attempt is never sent to the provider
    // again, and an old one could outlive the provider's idempotency window.
    assertRetryableAttempt(payment, "payment");
    const routing = await routingForPayment(ctx, payment.id);
    const [request] = routing.providerPlatformAccountId
      ? await ctx.tx
          .select()
          .from(merchantPaymentRequests)
          .where(eq(merchantPaymentRequests.paymentId, payment.id))
      : [];
    if (
      routing.providerPlatformAccountId &&
      (!request || request.providerInvoiceRef !== invoice.id)
    )
      throw new ServiceError(
        "conflict",
        "Restore this attempt's actual original provider request before another hosted call.",
      );
    const [customer] = await ctx.tx
      .select()
      .from(paymentProviderCustomers)
      .where(
        and(
          eq(paymentProviderCustomers.contactId, invoice.contactId),
          eq(paymentProviderCustomers.provider, input.provider),
          originalProviderPlatform(
            paymentProviderCustomers.providerPlatformAccountId,
            routing.providerPlatformAccountId,
          ),
          eq(paymentProviderCustomers.providerAccountId, routing.providerAccountId ?? ""),
        ),
      )
      .orderBy(desc(paymentProviderCustomers.updatedAt))
      .limit(1);
    const [admission] = routing.providerPlatformAccountId
      ? await ctx.tx
          .select({ id: merchantPaymentDispatches.id })
          .from(merchantPaymentDispatches)
          .where(eq(merchantPaymentDispatches.paymentId, payment.id))
          .limit(1)
      : [];
    return {
      creationAdmitted: Boolean(admission),
      routing,
      payment,
      invoice,
      email: contact.email,
      name: contact.name,
      providerCustomerRef: customer?.providerCustomerRef ?? null,
      providerRequestContactRef: request?.providerContactRef,
    };
  },
});

export const applyPaymentCheckout = defineService({
  name: "invoicing.applyPaymentCheckout",
  summary:
    "Attach a provider checkout to its owner payment attempt while the invoice is still open.",
  kind: "mutation",
  permission: "system",
  input: z.object({ paymentId: z.string().uuid(), checkout: verifiedCheckoutSession, initiatedBy }),
  output: paymentRow,
  handler: async (input, ctx) => {
    const [payment] = await ctx.tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.paymentId))
      .limit(1);
    if (!payment) throw new ServiceError("not_found", "That payment is not here.");
    assertProviderAccount(await routingForPayment(ctx, payment.id), input.checkout);
    // Recheck after provider I/O: the invoice can be paid or closed meanwhile.
    const [invoice] = await ctx.tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, payment.invoiceId))
      .limit(1);
    if (
      !invoice ||
      !OPEN_INVOICE_STATUSES.includes(invoice.status) ||
      invoiceOutstanding(invoice) < payment.amountMinor
    ) {
      throw new ServiceError(
        "conflict",
        "The invoice changed while checkout was opening, so the checkout was not attached. Open the invoice again.",
      );
    }
    return ctx.call(startPayment, {
      id: payment.id,
      providerRef: input.checkout.paymentRef ?? input.checkout.providerRef,
      providerCheckoutRef: input.checkout.providerRef,
    });
  },
});

export const providerPaymentSource = defineService({
  name: "invoicing.providerPaymentSource",
  summary: "Read one payment before an orchestrator contacts its provider.",
  kind: "query",
  permission: "system",
  external: false,
  input: z.object({ paymentId: z.string().uuid() }),
  output: z.object({
    payment: paymentRow,
    routing: paymentRouting,
    providerRequestContactRef: z.uuid().optional(),
    providerRequestInvoiceRef: z.uuid().optional(),
  }),
  handler: async (input, ctx) => {
    const [payment] = await ctx.tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.paymentId))
      .limit(1);
    if (!payment) throw new ServiceError("not_found", "That payment is not here.");
    const routing = await routingForPayment(ctx, payment.id);
    const [request] =
      routing.providerPlatformAccountId &&
      ["hosted_checkout", "saved_method"].includes(payment.method)
        ? await ctx.tx
            .select()
            .from(merchantPaymentRequests)
            .where(eq(merchantPaymentRequests.paymentId, payment.id))
        : [];
    if (
      routing.providerPlatformAccountId &&
      ["hosted_checkout", "saved_method"].includes(payment.method) &&
      !request
    )
      throw new ServiceError(
        "conflict",
        "Restore this original payment request before new provider operations; today's merged customer cannot supply historical metadata.",
      );
    return {
      payment,
      routing,
      providerRequestContactRef: request?.providerContactRef,
      providerRequestInvoiceRef: request?.providerInvoiceRef,
    };
  },
});

export const recordProviderPaymentResult = defineService({
  name: "invoicing.recordProviderPaymentResult",
  summary: "Settle or fail a payment from the answer its provider gave an orchestrator.",
  kind: "mutation",
  permission: "system",
  input: z.object({
    paymentId: z.string().uuid(),
    initiatedBy,
    outcome: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("settle"),
        providerRef: z.string().trim().min(1).max(500),
        processedAt: z.coerce.date().optional(),
      }),
      z.object({
        kind: z.literal("fail"),
        code: z.string().trim().min(1).max(100),
        message: z.string().trim().min(1).max(500),
      }),
    ]),
  }),
  output: paymentRow,
  handler: async (input, ctx) =>
    input.outcome.kind === "settle"
      ? ctx.call(settlePayment, {
          id: input.paymentId,
          providerRef: input.outcome.providerRef,
          processedAt: input.outcome.processedAt ?? new Date(),
        })
      : ctx.call(failPayment, {
          id: input.paymentId,
          code: input.outcome.code,
          message: input.outcome.message,
        }),
});

/**
 * C11.10: the attempt commits before provider I/O, the provider is called with
 * no transaction open, and its answer is applied in a fresh one. A crash in
 * between leaves a `created` attempt. For 23 hours a same-key retry replays
 * the provider request and converges; the provider webhook (matched by
 * invoice) also converges it, and `reconcilePaymentProviders` lists it. After
 * that the attempt needs owner reconciliation and a retry is refused.
 */
export const beginPaymentCheckout = defineOrchestratedService({
  name: "invoicing.beginPaymentCheckout",
  summary: "Create one idempotent hosted checkout against an issued invoice.",
  kind: "mutation",
  permission: "scoped",
  input: beginCheckoutInput,
  output: z.object({
    payment: paymentRow,
    checkout: checkoutSession,
  }),
  handler: async (input, caller) => {
    const system = { kind: "system", request: caller.request } as const;
    const by = actorString(caller);
    const successUrl = sameInstanceUrl(input.successUrl);
    const cancelUrl = sameInstanceUrl(input.cancelUrl);
    const source = await claimPaymentCheckout.call({ ...input, initiatedBy: by }, system);
    const { payment, invoice } = source;
    if (source.routing.providerPlatformAccountId && source.creationAdmitted) {
      const original = await inspectMerchantCheckoutForRetry(payment.id, caller);
      if (original.state !== "open" || !original.checkoutRef || !original.checkoutUrl)
        throw new ServiceError(
          "conflict",
          "The original payment is already admitted. Refresh the invoice or reconcile that exact original resource before another creation.",
        );
      return {
        payment: original.payment,
        checkout: {
          ...source.routing,
          providerRef: original.checkoutRef,
          url: original.checkoutUrl,
          expiresAt: original.checkoutExpiresAt,
        },
      };
    }
    const providerRequest = {
      invoiceId: invoice.id,
      invoiceNumber: invoice.number!,
      contactId: source.providerRequestContactRef ?? invoice.contactId,
      currency: invoice.currency,
      amountMinor: payment.amountMinor,
      description: `Invoice ${invoice.number}`,
      customer: { email: source.email, name: source.name },
      successUrl,
      cancelUrl,
      idempotencyKey: input.idempotencyKey,
      paymentAttemptId: payment.id,
      methodIds: input.methodIds,
      saveMethod: input.saveMethod,
      providerCustomerRef: source.providerCustomerRef ?? undefined,
      ...source.routing,
    };
    const dispatch = source.routing.providerPlatformAccountId
      ? await claimMerchantPaymentDispatch.call(
          { paymentId: payment.id, requestDigest: merchantTaxDigest(providerRequest) },
          system,
        )
      : null;
    let checkout: z.infer<typeof checkoutSession>;
    try {
      const create = () => paymentAdapter(input.provider).createCheckout(providerRequest);
      checkout = dispatch
        ? await performMerchantPaymentDispatch(dispatch, payment.id, create)
        : await create();
    } catch (error) {
      if (definitiveRefusal(error) && payment.status === "created") {
        const code = merchantCreationRefusalCode.safeParse(
          error instanceof AdapterError ? error.providerCode : undefined,
        );
        const refusal =
          dispatch && code.success
            ? await retainMerchantCreationRefusal.call(
                { paymentId: payment.id, dispatchId: dispatch.dispatchId, providerCode: code.data },
                system,
              )
            : null;
        if (!source.routing.providerPlatformAccountId || refusal?.mayFail)
          await recordProviderPaymentResult.call(
            {
              paymentId: payment.id,
              initiatedBy: by,
              outcome: {
                kind: "fail",
                code: "provider_refused",
                message: `${input.provider} refused to open this checkout.`,
              },
            },
            system,
          );
      }
      return adapterFailure(error);
    }
    const updated = await applyPaymentCheckout.call(
      { paymentId: payment.id, checkout, initiatedBy: by },
      system,
    );
    return { payment: updated, checkout };
  },
});

export const completePaymentCheckout = defineOrchestratedService({
  name: "invoicing.completePaymentCheckout",
  summary: "Capture or recheck an approved hosted checkout and converge its result.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ paymentId: z.string().uuid(), idempotencyKey }),
  output: paymentRow,
  handler: async (input, caller) => {
    const system = { kind: "system", request: caller.request } as const;
    const by = actorString(caller);
    const { payment, routing } = await providerPaymentSource.call(
      { paymentId: input.paymentId },
      system,
    );
    if (payment.status === "succeeded") return payment;
    if (!payment.providerCheckoutRef || !isHostedPaymentProvider(payment.provider))
      throw new ServiceError("conflict", "That payment has no hosted checkout to complete.");
    let result: Awaited<ReturnType<PaymentAdapter["captureCheckout"]>>;
    try {
      result = await paymentAdapter(payment.provider).captureCheckout({
        checkoutRef: payment.providerCheckoutRef,
        idempotencyKey: input.idempotencyKey,
        paymentAttemptId: payment.id,
        ...routing,
      });
    } catch (error) {
      return adapterFailure(error);
    }
    if (routing.providerPlatformAccountId)
      await recordMerchantPaymentObservation.call(
        {
          paymentId: payment.id,
          providerEventRef: merchantObservationRef(result),
          evidence: result,
        },
        system,
      );
    assertMovement(payment, result);
    assertChargeEvidence(routing, result);
    if (result.status === "succeeded")
      return recordProviderPaymentResult.call(
        {
          paymentId: payment.id,
          initiatedBy: by,
          outcome: {
            kind: "settle",
            providerRef: result.providerRef,
            processedAt: result.occurredAt ? new Date(result.occurredAt) : undefined,
          },
        },
        system,
      );
    if (result.status === "failed")
      return recordProviderPaymentResult.call(
        {
          paymentId: payment.id,
          initiatedBy: by,
          outcome: {
            kind: "fail",
            code: "provider_failed",
            message: `${payment.provider} reported that checkout failed.`,
          },
        },
        system,
      );
    return payment;
  },
});

export const inspectMerchantPayment = defineOrchestratedService({
  name: "invoicing.inspectMerchantPayment",
  summary:
    "Read an original merchant charge and retain actual customer, fee and transfer evidence without dispatching another charge.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  writeClass: "money",
  input: z.object({ paymentId: z.uuid() }).strict(),
  output: z.object({
    payment: paymentRow,
    evidence: merchantPaymentEvidence,
    unapplied: z.boolean(),
  }),
  handler: async ({ paymentId }, caller) => {
    const system = { kind: "system", request: caller.request } as const;
    const { payment, routing } = await providerPaymentSource.call({ paymentId }, system);
    const adapter = paymentAdapter(payment.provider);
    if (
      !routing.providerPlatformAccountId ||
      !payment.providerRef?.startsWith("pi_") ||
      !adapter.inspectMerchantPayment
    )
      throw new ServiceError(
        "conflict",
        "This payment needs its original merchant platform and PaymentIntent before inspection.",
      );
    const subscriptionOrigin = routing.originalChargeReceiptId
      ? {
          providerApiVersion: routing.providerApiVersion as "2026-10-28.endive",
          providerSubscriptionRef: routing.providerSubscriptionRef!,
          providerInvoiceRef: routing.providerInvoiceRef!,
          providerPaymentIntentRef: routing.providerPaymentIntentRef!,
        }
      : undefined;
    let current = payment,
      unapplied = false;
    const observe = async (evidence: z.infer<typeof merchantPaymentEvidence>) => {
      await recordMerchantPaymentObservation.call(
        { paymentId, providerEventRef: merchantObservationRef(evidence), evidence },
        system,
      );
      if (evidence.status !== "succeeded" || current.status === "succeeded") return;
      try {
        assertMovement(current, evidence);
        assertChargeEvidence(routing, evidence);
        current = await recordProviderPaymentResult.call(
          {
            paymentId,
            initiatedBy: actorString(caller),
            outcome: { kind: "settle", providerRef: evidence.providerRef },
          },
          system,
        );
      } catch (error) {
        // Keep the independent actual charge evidence even when the balance,
        // original invoice lifecycle or a downstream source needs review.
        if (!(error instanceof ServiceError) || !["conflict", "validation"].includes(error.code))
          throw error;
        unapplied = true;
      }
    };
    let evidence: z.infer<typeof merchantPaymentEvidence>;
    try {
      evidence = await adapter.inspectMerchantPayment({
        ...routing,
        providerPlatformAccountId: routing.providerPlatformAccountId,
        ...(subscriptionOrigin ? { subscriptionOrigin } : { paymentAttemptId: paymentId }),
        providerRef: payment.providerRef,
        onPaymentObserved: observe,
      });
    } catch (error) {
      return adapterFailure(error);
    }
    await observe(evidence);
    return { payment: current, evidence, unapplied };
  },
});

export const recordOfflinePayment = defineService({
  name: "invoicing.recordOfflinePayment",
  summary: "Record owner-attested cash, cheque, transfer, or externally processed money.",
  kind: "mutation",
  writeClass: "money",
  permission: "scoped",
  stepUp: true,
  input: z.object({
    invoiceId: z.string().uuid(),
    method: z.enum(["cash", "bank_transfer", "cheque", "external_card", "other"]),
    amountMinor: positiveMinor,
    reference: z.string().trim().min(1).max(300).optional(),
    evidence: z.string().trim().min(3).max(1_000),
    processedAt: z.coerce.date().default(() => new Date()),
    idempotencyKey,
  }),
  output: paymentRow,
  handler: async (input, ctx) => {
    await lockControlledOrdinaryCollectionParent(ctx.tx, input.invoiceId);
    const payment = await ctx.call(createPayment, {
      invoiceId: input.invoiceId,
      provider: "manual",
      method: input.method,
      amountMinor: input.amountMinor,
      idempotencyKey: input.idempotencyKey,
      metadata: { evidence: input.evidence, externalReference: input.reference },
    });
    await captureCommercialPaymentAttestation(ctx, payment, input);
    return ctx.call(settlePayment, {
      id: payment.id,
      providerRef: input.reference ? `manual:${input.reference}` : `manual:${payment.id}`,
      processedAt: input.processedAt,
    });
  },
});

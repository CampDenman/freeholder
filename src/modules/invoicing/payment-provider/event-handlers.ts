// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { enqueueJob } from "@/core/jobs";
import { legacyBankReads } from "../legacy-bank/legacy-bank-read-schema";
import { originalMerchantRefundEventRetained } from "../refunds/merchant-refund-provider-events";
import { and, getTableColumns, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { PaymentProviderEvent } from "@/adapters/payments";
import { lockContactIdentity } from "@/core/contacts/identity-lock";
import { contacts } from "@/core/contacts/schema";
import { actorString, ServiceError, type ServiceContext } from "@/core/service";
import {
  cancelPayment,
  failPayment,
  failRefund,
  settlePayment,
  settleRefund,
  startPayment,
  startRefund,
} from "../invoice-service";
import { observeProviderPayout } from "../advanced-money-service";
import { assertChargeEvidence, routingForPayment } from "../merchant/merchant-charge";
import { invoiceMerchantCollections, merchantPaymentRoutes } from "../merchant/merchant-collection-schema";
import {
  invoiceMerchantScopes,
  merchantInvoicePaymentRoutes,
} from "../merchant/merchant-invoice-scope-schema";
import { merchantAgreementPaymentRoutes } from "../merchant/merchant-agreement-schema";
import { retainLegacyRefundTerminal } from "../legacy-bank/legacy-refund-dispatch";
import {
  invoices,
  moneyStateEvents,
  paymentDisputes,
  paymentMerchantRoutes,
  payments,
  refunds,
} from "../schema";
import type {
  disputeEvent,
  paymentEvent,
  payoutEvent,
  refundEvent,
  savedMethodEvent,
  subscriptionBillingEvent} from "./shared";
import {
  assertMovement,
  paymentByEvent,
  paymentEventScope,
  persistMethod,
  resolveMethodContact,
  upsertProviderCustomer,
} from "./shared";

async function processPaymentEvent(
  providerId: string,
  event: z.infer<typeof paymentEvent>,
  ctx: ServiceContext,
): Promise<string> {
  const payment = await paymentByEvent(ctx.tx, providerId, event);
  assertMovement(payment, event);
  if (event.kind === "payment_processing") {
    if (payment.status === "created") {
      await ctx.callAsSystem(startPayment, {
        id: payment.id,
        providerRef: event.providerRef,
        providerCheckoutRef: event.checkoutRef,
      });
      return "payment_processing";
    }
    if (payment.status === "processing" && payment.providerRef !== event.providerRef) {
      await ctx.tx
        .update(payments)
        .set({
          providerRef: event.providerRef,
          providerCheckoutRef: event.checkoutRef ?? payment.providerCheckoutRef,
        })
        .where(eq(payments.id, payment.id));
    }
    return `payment_already_${payment.status}`;
  }
  if (event.kind === "payment_succeeded") {
    if (payment.status === "failed" || payment.status === "cancelled")
      return `payment_terminal_${payment.status}`;
    const routing = await routingForPayment(ctx, payment.id);
    if (routing.providerPlatformAccountId)
      assertChargeEvidence(routing, { ...event, status: "succeeded" });
    if (
      !routing.providerPlatformAccountId &&
      routing.providerAccountId &&
      event.applicationFeeMinor !== routing.applicationFeeMinor
    )
      throw new ServiceError(
        "conflict",
        "The seller charge application fee does not match its reserved payment.",
      );
    await ctx.callAsSystem(settlePayment, {
      id: payment.id,
      providerRef: event.providerRef,
      processedAt: new Date(event.occurredAt),
    });
    const [invoice] = await ctx.tx
      .select({ contactId: invoices.contactId })
      .from(invoices)
      .where(eq(invoices.id, payment.invoiceId))
      .limit(1);
    const contactId = invoice?.contactId ?? event.contactId;
    if (contactId) {
      const keepPersonalData = await upsertProviderCustomer(
        ctx.tx,
        contactId,
        providerId,
        event.providerCustomerRef ?? event.savedMethod?.providerCustomerRef,
        event.providerAccountId ?? "",
        event.providerPlatformAccountId,
      );
      const metadata =
        payment.metadata && typeof payment.metadata === "object" && !Array.isArray(payment.metadata)
          ? (payment.metadata as Record<string, unknown>)
          : {};
      if (keepPersonalData && event.savedMethod && metadata.saveMethodRequested === true) {
        const savedPaymentMethodId = await persistMethod(
          ctx.tx,
          providerId,
          contactId,
          event.savedMethod,
          "saved_method_added",
          new Date(event.occurredAt),
          event.providerAccountId ?? "",
          event.providerPlatformAccountId,
        );
        await ctx.tx
          .update(payments)
          .set({ metadata: { ...metadata, savedPaymentMethodId } })
          .where(eq(payments.id, payment.id));
      }
    }
    return "payment_succeeded";
  }
  if (
    payment.status === "succeeded" ||
    payment.status === "failed" ||
    payment.status === "cancelled"
  )
    return `payment_terminal_${payment.status}`;
  if (event.kind === "payment_failed") {
    await ctx.callAsSystem(failPayment, {
      id: payment.id,
      code: "provider_failed",
      message: `${providerId} reported that the payment failed.`,
    });
    return "payment_failed";
  }
  await ctx.callAsSystem(cancelPayment, {
    id: payment.id,
    reason: `${providerId} reported that checkout was cancelled or expired.`,
  });
  return "payment_cancelled";
}

async function processRefundEvent(
  providerId: string,
  event: z.infer<typeof refundEvent>,
  ctx: ServiceContext,
): Promise<string> {
  const retained = await ctx.callAsSystem(originalMerchantRefundEventRetained, {
    provider: providerId,
    event,
  });
  if (retained.managed) return "refund_current_state_pending";
  if (!event.paymentProviderRef)
    throw new ServiceError(
      "conflict",
      "Restore this authenticated legacy refund's original payment linkage before applying it.",
    );
  const rows = await ctx.tx
    .select({ ...getTableColumns(refunds), parentProviderRef: payments.providerRef })
    .from(refunds)
    .innerJoin(payments, eq(payments.id, refunds.paymentId))
    .leftJoin(paymentMerchantRoutes, eq(paymentMerchantRoutes.paymentId, refunds.paymentId))
    .leftJoin(merchantPaymentRoutes, eq(merchantPaymentRoutes.paymentId, refunds.paymentId))
    .leftJoin(
      invoiceMerchantCollections,
      eq(invoiceMerchantCollections.allocationId, merchantPaymentRoutes.allocationId),
    )
    .leftJoin(
      merchantAgreementPaymentRoutes,
      eq(merchantAgreementPaymentRoutes.paymentId, refunds.paymentId),
    )
    .leftJoin(
      merchantInvoicePaymentRoutes,
      eq(merchantInvoicePaymentRoutes.paymentId, refunds.paymentId),
    )
    .leftJoin(
      invoiceMerchantScopes,
      eq(invoiceMerchantScopes.invoiceId, merchantInvoicePaymentRoutes.invoiceId),
    )
    .where(
      and(
        eq(refunds.provider, providerId),
        paymentEventScope(event),
        eq(refunds.providerRef, event.providerRef),
      ),
    )
    .limit(2);
  if (rows.length !== 1)
    throw new ServiceError(
      "conflict",
      "The authenticated refund event arrived before its refund was ready; retry it.",
    );
  const refund = rows[0]!;
  if (refund.parentProviderRef !== event.paymentProviderRef)
    throw new ServiceError(
      "conflict",
      "The authenticated refund does not identify its original payment.",
    );
  if (event.amountMinor !== undefined && event.amountMinor !== refund.amountMinor)
    throw new ServiceError(
      "conflict",
      "The authenticated provider refund amount does not match the ledger.",
    );
  if (event.currency !== undefined && event.currency !== refund.currency)
    throw new ServiceError(
      "conflict",
      "The authenticated provider refund currency does not match the ledger.",
    );
  const [legacyRead] = await ctx.tx
    .select({ id: legacyBankReads.id })
    .from(legacyBankReads)
    .where(eq(legacyBankReads.refundId, refund.id))
    .limit(1);
  const [legacyReturn] =
    providerId === "stripe"
      ? await ctx.tx.execute<{ prepared: boolean }>(
          sql`select freeholder_legacy_bank_feedback_review(${refund.id}::uuid) prepared`,
        )
      : [];
  if (legacyRead || legacyReturn?.prepared) {
    await enqueueJob(
      ctx.tx,
      "invoicing.reconcileOriginalLegacyRefundCurrentState",
      { refundId: refund.id },
      {
        idempotencyKey: `legacy-bank-current:${providerId}:${event.id}:${refund.id}`,
        startAfter: 5,
      },
    );
    return "legacy_refund_current_state_pending";
  }
  if (event.kind === "refund_processing") {
    if (refund.status === "created")
      await ctx.callAsSystem(startRefund, { id: refund.id, providerRef: event.providerRef });
    return `refund_${refund.status === "created" ? "processing" : refund.status}`;
  }
  if (refund.status === "succeeded" || refund.status === "failed" || refund.status === "cancelled")
    return `refund_terminal_${refund.status}`;
  if (event.kind === "refund_succeeded") {
    await ctx.callAsSystem(settleRefund, {
      id: refund.id,
      providerRef: event.providerRef,
      processedAt: new Date(event.occurredAt),
    });
    return "refund_succeeded";
  }
  await retainLegacyRefundTerminal(ctx, refund, {
    providerEventId: event.id,
    providerRef: event.providerRef,
    paymentProviderRef: event.paymentProviderRef,
    amountMinor: event.amountMinor,
    currency: event.currency,
  });
  await ctx.callAsSystem(failRefund, {
    id: refund.id,
    code: event.failureCode ?? "provider_failed",
    message:
      event.failureCode === "provider_cancelled"
        ? `${providerId} confirmed that the refund was cancelled.`
        : `${providerId} reported that the refund failed.`,
  });
  return "refund_failed";
}

async function processDisputeEvent(
  providerId: string,
  event: z.infer<typeof disputeEvent>,
  ctx: ServiceContext,
): Promise<string> {
  const [payment] = await ctx.tx
    .select(getTableColumns(payments))
    .from(payments)
    .leftJoin(paymentMerchantRoutes, eq(paymentMerchantRoutes.paymentId, payments.id))
    .leftJoin(merchantPaymentRoutes, eq(merchantPaymentRoutes.paymentId, payments.id))
    .leftJoin(
      invoiceMerchantCollections,
      eq(invoiceMerchantCollections.allocationId, merchantPaymentRoutes.allocationId),
    )
    .leftJoin(
      merchantAgreementPaymentRoutes,
      eq(merchantAgreementPaymentRoutes.paymentId, payments.id),
    )
    .leftJoin(merchantInvoicePaymentRoutes, eq(merchantInvoicePaymentRoutes.paymentId, payments.id))
    .leftJoin(
      invoiceMerchantScopes,
      eq(invoiceMerchantScopes.invoiceId, merchantInvoicePaymentRoutes.invoiceId),
    )
    .where(
      and(
        eq(payments.provider, providerId),
        paymentEventScope(event),
        eq(payments.providerRef, event.paymentProviderRef),
      ),
    )
    .limit(1);
  if (!payment)
    throw new ServiceError(
      "conflict",
      "The authenticated dispute arrived before its payment was ready; retry it.",
    );
  if (event.amountMinor !== undefined && event.amountMinor > payment.amountMinor) {
    throw new ServiceError(
      "conflict",
      "The authenticated dispute exceeds the settled payment amount.",
    );
  }
  if (event.currency !== undefined && event.currency !== payment.currency) {
    throw new ServiceError(
      "conflict",
      "The authenticated dispute currency does not match the settled payment.",
    );
  }
  const [invoice] = await ctx.tx
    .select()
    .from(invoices)
    .where(eq(invoices.id, payment.invoiceId))
    .limit(1);
  if (!invoice) throw new ServiceError("not_found", "The disputed payment's invoice is not here.");
  const occurredAt = new Date(event.occurredAt);
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`payment-dispute:${providerId}:${event.providerAccountId ?? ""}:${event.providerRef}`}))`,
  );
  const [existing] = await ctx.tx
    .select()
    .from(paymentDisputes)
    .where(
      and(
        eq(paymentDisputes.provider, providerId),
        eq(paymentDisputes.paymentId, payment.id),
        eq(paymentDisputes.providerRef, event.providerRef),
      ),
    )
    .limit(1);
  if (existing && existing.providerStatusAt > occurredAt) return "dispute_older_event_ignored";
  const status =
    event.kind === "dispute_opened"
      ? ("open" as const)
      : event.kind === "dispute_won"
        ? ("won" as const)
        : ("lost" as const);
  if (existing) {
    await ctx.tx
      .update(paymentDisputes)
      .set({
        status,
        amountMinor: event.amountMinor ?? existing.amountMinor,
        currency: event.currency ?? existing.currency,
        reason: event.reason ?? existing.reason,
        evidenceDueAt: event.evidenceDueAt ? new Date(event.evidenceDueAt) : existing.evidenceDueAt,
        providerStatusAt: occurredAt,
        closedAt: status === "open" ? null : occurredAt,
      })
      .where(eq(paymentDisputes.id, existing.id));
    if (existing.status !== status) {
      await ctx.tx.insert(moneyStateEvents).values({
        subjectType: "dispute",
        subjectId: existing.id,
        fromState: existing.status,
        toState: status,
        actor: actorString(ctx.actor),
        occurredAt,
      });
    }
  } else {
    const [created] = await ctx.tx
      .insert(paymentDisputes)
      .values({
        paymentId: payment.id,
        invoiceId: invoice.id,
        provider: providerId,
        providerRef: event.providerRef,
        providerPaymentRef: event.paymentProviderRef,
        status,
        currency: event.currency ?? payment.currency,
        amountMinor: event.amountMinor ?? payment.amountMinor,
        reason: event.reason,
        evidenceDueAt: event.evidenceDueAt ? new Date(event.evidenceDueAt) : null,
        openedAt: occurredAt,
        providerStatusAt: occurredAt,
        closedAt: status === "open" ? null : occurredAt,
      })
      .returning();
    await ctx.tx.insert(moneyStateEvents).values({
      subjectType: "dispute",
      subjectId: created!.id,
      fromState: null,
      toState: status,
      actor: actorString(ctx.actor),
      occurredAt,
    });
  }
  await ctx.emitTimeline({
    contactId: invoice.contactId,
    eventType: `payment.dispute.${status}`,
    subjectType: "payment",
    subjectId: payment.id,
    payload: {
      provider: providerId,
      disputeRef: event.providerRef,
      amountMinor: event.amountMinor ?? payment.amountMinor,
      currency: event.currency ?? payment.currency,
    },
  });
  ctx.queueEvent(`payment.dispute.${status}`, {
    paymentId: payment.id,
    invoiceId: invoice.id,
    contactId: invoice.contactId,
    disputeRef: event.providerRef,
  });
  return `dispute_${status}`;
}

async function processMethodEvent(
  providerId: string,
  event: z.infer<typeof savedMethodEvent>,
  ctx: ServiceContext,
): Promise<string> {
  await lockContactIdentity(ctx.tx);
  if (event.contactId) {
    const [contact] = await ctx.tx
      .select({ source: contacts.source })
      .from(contacts)
      .where(eq(contacts.id, event.contactId))
      .limit(1);
    if (contact?.source === "privacy-erasure") return "saved_method_after_erasure_ignored";
  }
  const customerRef = event.providerCustomerRef ?? event.method.providerCustomerRef;
  const setupHelpers = event.setup ? await import("@/modules/subscriptions/card-setup") : null;
  const bound =
    event.setup && setupHelpers
      ? await setupHelpers.bindSetupEvidence(ctx, {
          provider: providerId,
          providerAccountId: event.providerAccountId ?? "",
          providerPlatformAccountId: event.providerPlatformAccountId,
          contactId: event.contactId,
          customerRef,
          methodRef: event.method.providerRef,
          setup: event.setup,
        })
      : undefined;
  if (event.setup && !bound) return "saved_method_without_setup_ignored";
  const contactId =
    bound?.contactId ??
    (await resolveMethodContact(
      ctx.tx,
      providerId,
      event.contactId,
      customerRef,
      event.providerAccountId ?? "",
      event.providerPlatformAccountId,
    ));
  if (!contactId && event.providerAccountId)
    throw new ServiceError(
      "conflict",
      "The seller method arrived before its authorized customer binding; retry it.",
    );
  if (!contactId) return "saved_method_without_contact_ignored";
  if (
    !(await upsertProviderCustomer(
      ctx.tx,
      contactId,
      providerId,
      customerRef,
      event.providerAccountId ?? "",
      event.providerPlatformAccountId,
    ))
  )
    return "saved_method_after_erasure_ignored";
  const methodId = await persistMethod(
    ctx.tx,
    providerId,
    contactId,
    event.method,
    event.kind,
    new Date(event.occurredAt),
    event.providerAccountId ?? "",
    event.providerPlatformAccountId,
  );
  if (bound && event.setup && setupHelpers && customerRef) {
    if (event.kind !== "saved_method_added")
      throw new ServiceError("conflict", "A method removal cannot confirm a card setup.");
    await setupHelpers.applySetupEvidence(ctx.tx, {
      attemptId: bound.attempt.id,
      methodId,
      customerRef,
      checkoutRef: event.setup.checkoutRef,
      setupIntentRef: event.setup.setupIntentRef,
      occurredAt: new Date(event.occurredAt),
    });
  }
  return event.kind;
}

async function processPayoutEvent(
  providerId: string,
  event: z.infer<typeof payoutEvent>,
  ctx: ServiceContext,
): Promise<string> {
  if (event.providerAccountId) return "seller_account_payout_ignored";
  const status = event.kind.slice("payout_".length) as
    | "pending"
    | "in_transit"
    | "paid"
    | "failed"
    | "cancelled";
  const result = await observeProviderPayout(ctx, providerId, {
    providerRef: event.providerRef,
    status,
    amountMinor: event.amountMinor,
    currency: event.currency,
    occurredAt: new Date(event.occurredAt),
    expectedAt: event.expectedAt ? new Date(event.expectedAt) : undefined,
    statementRef: event.statementRef,
    failureReason: event.failureReason,
  });
  if (result.applied) {
    ctx.queueEvent(`providerPayout.${status}`, {
      payoutId: result.payout.id,
      provider: providerId,
      providerRef: event.providerRef,
      amountMinor: event.amountMinor,
      currency: event.currency,
    });
  }
  return result.applied ? event.kind : "payout_older_event_ignored";
}

export async function applyEvent(
  providerId: string,
  event: PaymentProviderEvent,
  ctx: ServiceContext,
): Promise<string> {
  if (event.providerAccountId && providerId !== "stripe")
    throw new ServiceError(
      "validation",
      "This provider does not implement seller-account feedback.",
    );
  if (event.kind.startsWith("payment_"))
    return processPaymentEvent(providerId, event as z.infer<typeof paymentEvent>, ctx);
  if (event.kind.startsWith("refund_"))
    return processRefundEvent(providerId, event as z.infer<typeof refundEvent>, ctx);
  if (event.kind.startsWith("dispute_"))
    return processDisputeEvent(providerId, event as z.infer<typeof disputeEvent>, ctx);
  if (event.kind.startsWith("payout_"))
    return processPayoutEvent(providerId, event as z.infer<typeof payoutEvent>, ctx);
  if (event.kind.startsWith("subscription_")) {
    const billing = event as z.infer<typeof subscriptionBillingEvent>;
    const { reconcileProviderPeriod } = await import("@/modules/subscriptions/billing");
    const result = await ctx.callAsSystem(reconcileProviderPeriod, {
      provider: providerId,
      providerRef: billing.providerRef,
      providerAccountId: billing.providerAccountId,
      providerPlatformAccountId: billing.providerPlatformAccountId,
      subscriptionChargeReceiptId: billing.subscriptionChargeReceiptId,
      ...(billing.subscriptionChargeObservationId
        ? { subscriptionChargeObservationId: billing.subscriptionChargeObservationId }
        : {}),
      subscriptionInvoiceObservationId: billing.subscriptionInvoiceObservationId,
      kind: billing.kind,
      amountMinor: billing.amountMinor,
      currency: billing.currency,
      periodStart: billing.periodStart,
      periodEnd: billing.periodEnd,
      paymentProviderRef: billing.paymentProviderRef,
      applicationFeeMinor: billing.applicationFeeMinor,
    });
    return result.applied ? billing.kind : "subscription_event_ignored";
  }
  return processMethodEvent(providerId, event as z.infer<typeof savedMethodEvent>, ctx);
}

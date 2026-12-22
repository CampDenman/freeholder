// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { getInvoiceMarketPolicy } from "../market-policy";
import { queueMerchantFeeReconciliation } from "../merchant/merchant-fee-service";
import { reserveMerchantCharge } from "../merchant/merchant-charge";
import { lockControlledOrdinaryCollectionParent } from "../controlled/controlled-ordinary-collection-parent";
import { requireControlledOrdinaryCollectionAuthority } from "../controlled/controlled-ordinary-collection-authority";
import { commercialPaymentRecorded } from "../merchant/commercial-attestations";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { defineService, ServiceError } from "@/core/service";
import { captureAgreementFeeCashAssignment } from "../merchant/agreement-fee-store";
import { invoiceOutstanding, invoiceSettled } from "../invoice-balance";
import { paymentRow } from "../contract";
import { invoices, payments, paymentMerchantRoutes } from "../schema";
import { sumMinor } from "../money";
import {
  captureMerchantPaymentRequest,
  assertMerchantPaymentTerminal,
  assertInvoiceMerchantCreatorsQuiesced,
} from "../merchant/merchant-payment-request";
import { allocateSettledPayment } from "../payment-plan-ledger";
import {
  boundedObject,
  idempotencyKey,
  lock,
  positiveMinor,
  requestHash,
  stateEvent,
} from "./shared";
import { inArrayValue } from "./lifecycle";

const paymentInput = z.object({
  invoiceId: z.string().uuid(),
  provider: z.string().trim().min(1).max(100),
  method: z.string().trim().min(1).max(100),
  amountMinor: positiveMinor,
  idempotencyKey,
  merchantAllocationId: z.uuid().optional(),
  subscriptionChargeReceiptId: z.uuid().optional(),
  metadata: boundedObject.default({}),
});

export const createPayment = defineService({
  name: "invoicing.createPayment",
  summary: "Create an idempotent payment attempt against an issued invoice.",
  kind: "mutation",
  permission: "scoped",
  input: paymentInput,
  output: paymentRow,
  handler: async (input, ctx) => {
    if (
      input.subscriptionChargeReceiptId &&
      (ctx.actor.kind !== "system" || input.method !== "provider_schedule")
    )
      throw new ServiceError(
        "permission",
        "Only authenticated provider reconciliation can apply an original subscription charge receipt.",
      );
    const hash = requestHash(input);
    await lock(ctx.tx, "payment-idempotency", `${input.provider}:${input.idempotencyKey}`);
    const [duplicate] = await ctx.tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.provider, input.provider),
          eq(payments.idempotencyKey, input.idempotencyKey),
        ),
      )
      .limit(1);
    if (duplicate) {
      if (duplicate.requestHash !== hash) {
        throw new ServiceError(
          "conflict",
          "That payment idempotency key was already used for a different attempt.",
        );
      }
      return duplicate;
    }
    // Actual signed schedule cash was durably retained before application.
    // It is not permission for a new physical charge and must not acquire a
    // controlled resource after its existing reconciliation parent locks.
    const originalReceiptApplication =
      input.method === "provider_schedule" &&
      Boolean(input.subscriptionChargeReceiptId) &&
      ctx.actor.kind === "system";
    if (!originalReceiptApplication) {
      const controlled = await lockControlledOrdinaryCollectionParent(ctx.tx, input.invoiceId);
      await requireControlledOrdinaryCollectionAuthority(ctx, controlled, {
        provider: input.provider,
        method: input.method,
      });
    }
    await lock(ctx.tx, "invoice", input.invoiceId);
    const [invoice] = await ctx.tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.invoiceId))
      .limit(1);
    if (!invoice) throw new ServiceError("not_found", "That invoice is not here.");
    if (!inArrayValue(invoice.status, ["sent", "viewed", "partially_paid", "overdue"])) {
      throw new ServiceError("conflict", "That invoice is not open for payment.");
    }
    const outstanding = invoiceOutstanding(invoice);
    if (input.amountMinor > outstanding) {
      throw new ServiceError(
        "validation",
        "The payment exceeds this invoice's outstanding balance.",
      );
    }
    const routing = await reserveMerchantCharge(ctx, invoice, input);
    if (
      (routing.providerPlatformAccountId || routing.moneyOrigin === "recorded_external") &&
      input.method !== "provider_schedule"
    )
      await assertInvoiceMerchantCreatorsQuiesced(ctx, invoice.id);
    const [created] = await ctx.tx
      .insert(payments)
      .values({
        invoiceId: invoice.id,
        provider: input.provider,
        method: input.method,
        currency: invoice.currency,
        amountMinor: input.amountMinor,
        idempotencyKey: input.idempotencyKey,
        requestHash: hash,
        metadata: input.metadata,
      })
      .returning();
    if (routing.merchantAllocationId) {
      const { merchantPaymentRoutes } = await import("../merchant/merchant-collection-schema");
      await ctx.tx.insert(merchantPaymentRoutes).values({
        paymentId: created!.id,
        allocationId: routing.merchantAllocationId,
        applicationFeeMinor: routing.applicationFeeMinor,
      });
    } else if (routing.invoiceScopeId) {
      const { merchantInvoicePaymentRoutes } = await import("../merchant/merchant-invoice-scope-schema");
      await ctx.tx.insert(merchantInvoicePaymentRoutes).values({
        paymentId: created!.id,
        invoiceId: routing.invoiceScopeId,
        applicationFeeMinor: routing.applicationFeeMinor,
      });
    } else if ("agreementSubscriptionId" in routing && routing.agreementSubscriptionId) {
      const { merchantAgreementPaymentRoutes } = await import("../merchant/merchant-agreement-schema");
      await ctx.tx.insert(merchantAgreementPaymentRoutes).values({
        paymentId: created!.id,
        subscriptionId: routing.agreementSubscriptionId,
        agreementRoutingVersion: 1,
        collectionKind: routing.destinationAccountId ? "destination" : "direct",
        providerPlatformAccountId: routing.providerPlatformAccountId!,
        chargeAccountId: routing.providerAccountId || null,
        recipientAccountId: routing.destinationAccountId ?? routing.providerAccountId,
        settlementMerchantAccountId:
          routing.settlementMerchantAccountId ?? routing.providerAccountId,
        applicationFeeMinor: routing.applicationFeeMinor,
        providerApiVersion:
          input.method === "provider_schedule"
            ? (routing.providerApiVersion as "2026-10-28.endive")
            : null,
        originKind: input.method === "provider_schedule" ? "provider_schedule" : "attempt",
        providerSubscriptionRef: routing.providerSubscriptionRef,
        providerInvoiceRef: routing.providerInvoiceRef,
        providerPaymentIntentRef: routing.providerPaymentIntentRef,
        providerChargeRef: routing.providerChargeRef,
        originalChargeReceiptId: routing.originalChargeReceiptId,
      });
    } else if (routing.providerAccountId)
      await ctx.tx.insert(paymentMerchantRoutes).values({
        paymentId: created!.id,
        providerAccountId: routing.providerAccountId,
        applicationFeeMinor: routing.applicationFeeMinor,
      });
    if (
      routing.providerPlatformAccountId &&
      "agreementSubscriptionId" in routing &&
      routing.agreementSubscriptionId
    )
      await captureAgreementFeeCashAssignment(ctx, created!.id);
    await captureMerchantPaymentRequest(ctx, created!, invoice, routing);
    await stateEvent(ctx, "payment", created!.id, null, "created");
    ctx.queueEvent("payment.created", {
      paymentId: created!.id,
      invoiceId: invoice.id,
      contactId: invoice.contactId,
    });
    ctx.setSubject("payment", created!.id);
    return created!;
  },
});

export const startPayment = defineService({
  name: "invoicing.startPayment",
  summary: "Move a created provider payment into processing.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    providerRef: z.string().trim().min(1).max(500).optional(),
    providerCheckoutRef: z.string().trim().min(1).max(500).optional(),
  }),
  output: paymentRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "payment", input.id);
    const [payment] = await ctx.tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.id))
      .limit(1);
    if (!payment) throw new ServiceError("not_found", "That payment is not here.");
    if (payment.status === "processing") {
      if (input.providerRef && payment.providerRef && input.providerRef !== payment.providerRef)
        throw new ServiceError(
          "conflict",
          "That payment is already processing under a different provider reference.",
        );
      if (
        input.providerCheckoutRef &&
        payment.providerCheckoutRef &&
        input.providerCheckoutRef !== payment.providerCheckoutRef
      )
        throw new ServiceError(
          "conflict",
          "That payment is already processing under a different checkout reference.",
        );
      return payment;
    }
    if (payment.status !== "created")
      throw new ServiceError("conflict", "Only a created payment can start processing.");
    const [updated] = await ctx.tx
      .update(payments)
      .set({
        status: "processing",
        providerRef: input.providerRef,
        providerCheckoutRef: input.providerCheckoutRef,
      })
      .where(eq(payments.id, payment.id))
      .returning();
    await stateEvent(ctx, "payment", payment.id, "created", "processing");
    ctx.queueEvent("payment.processing", { paymentId: payment.id, invoiceId: payment.invoiceId });
    ctx.setSubject("payment", payment.id);
    return updated!;
  },
});

export const failPayment = defineService({
  name: "invoicing.failPayment",
  summary: "Record a safe terminal provider failure without leaking its raw response.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    code: z.string().trim().max(100).optional(),
    message: z.string().trim().min(1).max(500),
  }),
  output: paymentRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "payment", input.id);
    const [payment] = await ctx.tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.id))
      .limit(1);
    if (!payment) throw new ServiceError("not_found", "That payment is not here.");
    if (payment.status === "failed") return payment;
    if (!inArrayValue(payment.status, ["created", "processing"])) {
      throw new ServiceError("conflict", "A terminal payment cannot fail again.");
    }
    await assertMerchantPaymentTerminal(ctx, payment.id);
    const [updated] = await ctx.tx
      .update(payments)
      .set({
        status: "failed",
        failureCode: input.code,
        failureMessage: input.message,
        failedAt: new Date(),
      })
      .where(eq(payments.id, payment.id))
      .returning();
    await stateEvent(ctx, "payment", payment.id, payment.status, "failed", input.code);
    ctx.queueEvent("payment.failed", {
      paymentId: payment.id,
      invoiceId: payment.invoiceId,
      code: input.code,
    });
    ctx.setSubject("payment", payment.id);
    return updated!;
  },
});

export const cancelPayment = defineService({
  name: "invoicing.cancelPayment",
  summary: "Cancel an unsettled payment attempt while retaining its audit evidence.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(500) }),
  output: paymentRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "payment", input.id);
    const [payment] = await ctx.tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.id))
      .limit(1);
    if (!payment) throw new ServiceError("not_found", "That payment is not here.");
    if (payment.status === "cancelled") return payment;
    if (!inArrayValue(payment.status, ["created", "processing"])) {
      throw new ServiceError("conflict", "A terminal payment cannot be cancelled.");
    }
    const merchantTerminal = await assertMerchantPaymentTerminal(ctx, payment.id);
    if (payment.method === "hosted_checkout" && !merchantTerminal) {
      throw new ServiceError(
        "conflict",
        "A hosted checkout must be reconciled with its provider before its payment can be closed.",
      );
    }
    const [updated] = await ctx.tx
      .update(payments)
      .set({ status: "cancelled", failureCode: null, failureMessage: null })
      .where(eq(payments.id, payment.id))
      .returning();
    await stateEvent(ctx, "payment", payment.id, payment.status, "cancelled", input.reason);
    ctx.queueEvent("payment.cancelled", { paymentId: payment.id, invoiceId: payment.invoiceId });
    ctx.setSubject("payment", payment.id);
    return updated!;
  },
});

export const settlePayment = defineService({
  name: "invoicing.settlePayment",
  summary: "Settle a provider payment and atomically advance the invoice balance.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    providerRef: z.string().trim().min(1).max(500),
    processedAt: z.coerce.date().default(() => new Date()),
  }),
  output: paymentRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "payment", input.id);
    const [payment] = await ctx.tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.id))
      .limit(1);
    if (!payment) throw new ServiceError("not_found", "That payment is not here.");
    if (
      (await ctx.callAsSystem(getInvoiceMarketPolicy, { invoiceId: payment.invoiceId }))?.model ===
      "seller_merchant"
    ) {
      if (payment.provider === "manual") {
        const recorded = await commercialPaymentRecorded(ctx, payment.id);
        if (
          !recorded ||
          recorded.invoiceId !== payment.invoiceId ||
          recorded.amountMinor !== payment.amountMinor ||
          recorded.currency !== payment.currency
        )
          throw new ServiceError(
            "permission",
            "Record the actual commercial external principal through the authorized offline-payment action before applying its balance.",
          );
      } else if (ctx.actor.kind !== "system")
        throw new ServiceError(
          "permission",
          "A direct seller payment must be confirmed through its provider.",
        );
    }
    if (payment.status === "succeeded") {
      if (payment.providerRef !== input.providerRef)
        throw new ServiceError(
          "conflict",
          "That payment already settled under a different provider reference.",
        );
      return payment;
    }
    if (!inArrayValue(payment.status, ["created", "processing"])) {
      throw new ServiceError("conflict", "A failed or cancelled payment cannot settle.");
    }
    // A cancellation locks the order before its invoice. Match that order so
    // provider settlement and cancellation cannot deadlock or race past one
    // another while deciding whether any money has arrived.
    const [source] = await ctx.tx
      .select({ sourceType: invoices.sourceType, sourceId: invoices.sourceId })
      .from(invoices)
      .where(eq(invoices.id, payment.invoiceId))
      .limit(1);
    if (source?.sourceType === "order" && source.sourceId) {
      const { orders } = await import("@/modules/catalog/schema");
      await ctx.tx
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.id, source.sourceId))
        .for("update");
    }
    if (source?.sourceType === "event" && source.sourceId) {
      // Same lock order as the registration flows: the seat row settles before
      // its invoice, so settlement and hold expiry cannot race past each other.
      const { eventRegistrations } = await import("@/modules/events/schema");
      await ctx.tx
        .select({ id: eventRegistrations.id })
        .from(eventRegistrations)
        .where(eq(eventRegistrations.id, source.sourceId))
        .for("update");
    }
    await lock(ctx.tx, "invoice", payment.invoiceId);
    const [invoice] = await ctx.tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, payment.invoiceId))
      .limit(1);
    if (!invoice) throw new ServiceError("not_found", "That payment's invoice is not here.");
    if (!inArrayValue(invoice.status, ["sent", "viewed", "partially_paid", "overdue"])) {
      throw new ServiceError("conflict", "That invoice is no longer open for payment.");
    }
    const paidMinor = sumMinor([invoice.paidMinor, payment.amountMinor], "Paid balance");
    if (BigInt(paidMinor) + BigInt(invoice.creditedMinor) > BigInt(invoice.totalMinor)) {
      throw new ServiceError(
        "conflict",
        "Settling this payment would overpay the invoice. Refund or cancel the competing attempt first.",
      );
    }
    const invoiceStatus = invoiceSettled({ ...invoice, paidMinor })
      ? ("paid" as const)
      : ("partially_paid" as const);
    const [updatedPayment] = await ctx.tx
      .update(payments)
      .set({
        status: "succeeded",
        providerRef: input.providerRef,
        processedAt: input.processedAt,
        failureCode: null,
        failureMessage: null,
      })
      .where(eq(payments.id, payment.id))
      .returning();
    await ctx.tx
      .update(invoices)
      .set({
        status: invoiceStatus,
        paidMinor,
        ...(invoiceStatus === "paid" ? { paidAt: input.processedAt } : {}),
      })
      .where(eq(invoices.id, invoice.id));
    await allocateSettledPayment(ctx, updatedPayment!, input.processedAt);
    if (invoice.sourceType === "order" && invoice.sourceId) {
      const { orders, stockReservations } = await import("@/modules/catalog/schema");
      const [order] = await ctx.tx
        .select()
        .from(orders)
        .where(eq(orders.id, invoice.sourceId))
        .limit(1);
      if (!order || order.invoiceId !== invoice.id || order.status === "cancelled") {
        throw new ServiceError("conflict", "The order linked to this payment is not open.");
      }
      if (invoiceStatus === "paid") {
        const { payOrder } = await import("@/modules/catalog/orders");
        await ctx.callAsSystem(payOrder, { id: order.id });
      } else if (order.status === "pending_payment") {
        await ctx.tx
          .update(orders)
          .set({ status: "partially_paid", updatedAt: new Date() })
          .where(eq(orders.id, order.id));
        await ctx.tx
          .update(stockReservations)
          .set({
            expiresAt: new Date(Date.now() + 30 * 86_400_000),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(stockReservations.holderType, "order"),
              eq(stockReservations.holderId, order.id),
              eq(stockReservations.status, "active"),
            ),
          );
        ctx.queueEvent("catalog.orderPartiallyPaid", {
          orderId: order.id,
          invoiceId: invoice.id,
          paidMinor,
        });
        await ctx.emitTimeline({
          contactId: order.contactId,
          eventType: "order.partiallyPaid",
          subjectType: "order",
          subjectId: order.id,
          payload: {
            invoiceId: invoice.id,
            paidMinor,
            totalMinor: invoice.totalMinor,
            currency: invoice.currency,
          },
        });
      }
    }
    if (invoice.sourceType === "event" && invoice.sourceId && invoiceStatus === "paid") {
      // Full payment confirms the held seat, atomically with settlement — the
      // same precedent as orders above. A partial payment leaves the seat
      // reserved; the hold-expiry sweep skips invoices with money arrived.
      const { confirmPaidRegistration } = await import("@/modules/events/service");
      await ctx.callAsSystem(confirmPaidRegistration, {
        registrationId: invoice.sourceId,
        invoiceId: invoice.id,
      });
    }
    await stateEvent(ctx, "payment", payment.id, payment.status, "succeeded");
    if (invoice.status !== invoiceStatus) {
      await stateEvent(
        ctx,
        "invoice",
        invoice.id,
        invoice.status,
        invoiceStatus,
        "payment_settled",
        { paymentId: payment.id, amountMinor: payment.amountMinor },
      );
    }
    await ctx.emitTimeline({
      contactId: invoice.contactId,
      eventType: invoiceStatus === "paid" ? "invoice.paid" : "invoice.partiallyPaid",
      subjectType: "invoice",
      subjectId: invoice.id,
      // `sourceType` rides along so a listener can tell what was actually
      // bought without reading this module's tables. §4.3 makes the invoice
      // "the single money object", which means every listener that cares
      // about money resolves to an invoice and would otherwise have to guess
      // whether it settled an order, a booking or a subscription — and
      // guessing wrong misfiles somebody's commission (C9.10).
      payload: {
        paymentId: payment.id,
        amountMinor: payment.amountMinor,
        paidMinor,
        totalMinor: invoice.totalMinor,
        currency: invoice.currency,
        sourceType: invoice.sourceType,
      },
    });
    await queueMerchantFeeReconciliation(ctx, payment.id);
    ctx.queueEvent("payment.succeeded", {
      paymentId: payment.id,
      invoiceId: invoice.id,
      contactId: invoice.contactId,
      amountMinor: payment.amountMinor,
    });
    ctx.queueEvent(invoiceStatus === "paid" ? "invoice.paid" : "invoice.partiallyPaid", {
      invoiceId: invoice.id,
      contactId: invoice.contactId,
      paidMinor,
    });
    if (invoiceStatus === "paid" && invoice.sourceType === "unlock") {
      const { issueUnlock } = await import("@/core/entitlements/service");
      await ctx.callAsSystem(issueUnlock, {
        contactId: invoice.contactId,
        invoiceId: invoice.id,
        name: invoice.number ?? "Unlock",
        resource: { kind: "content", selector: invoice.sourceId ?? invoice.id },
      });
    }
    ctx.setSubject("payment", payment.id);
    return updatedPayment!;
  },
});

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { getInvoiceMarketPolicy } from "../market-policy";
import { captureOriginalMerchantRefund } from "../refunds/merchant-refund-capture";
import { assertLegacyBankRefundCapacity } from "../legacy-bank/legacy-bank-current-state";
import {
  assertOriginalMerchantRefundResult,
  assertOriginalMerchantRefundStart,
  retireOriginalMerchantRefund,
} from "../refunds/merchant-refund-core-guards";
import { queueMerchantFeeReconciliation } from "../merchant/merchant-fee-service";
import { commercialRefundRecorded } from "../merchant/commercial-attestations";
import { isHostedPaymentProvider } from "@/adapters/payments/providers";
import { assertLegacyRefundRelease, refundReservationMarker } from "../legacy-bank/legacy-refund-dispatch";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { defineService, ServiceError } from "@/core/service";
import { refundRow } from "../contract";
import { invoices, payments, refunds } from "../schema";
import { sumMinor } from "../money";
import { idempotencyKey, lock, positiveMinor, requestHash, stateEvent } from "./shared";
import { inArrayValue } from "./lifecycle";

export const createRefund = defineService({
  name: "invoicing.createRefund",
  writeClass: "money",
  summary: "Reserve an idempotent refund amount against one successful payment.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  input: z.object({
    paymentId: z.string().uuid(),
    amountMinor: positiveMinor,
    idempotencyKey,
    reason: z.string().trim().min(3).max(1_000),
  }),
  output: refundRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "refund-idempotency", input.idempotencyKey);
    await lock(ctx.tx, "payment", input.paymentId);
    const [payment] = await ctx.tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.paymentId))
      .limit(1);
    if (!payment) throw new ServiceError("not_found", "That payment is not here.");
    if (payment.status !== "succeeded")
      throw new ServiceError("conflict", "Only a successful payment can be refunded.");
    const hash = requestHash({ ...input, provider: payment.provider });
    const [duplicate] = await ctx.tx
      .select()
      .from(refunds)
      .where(
        and(
          eq(refunds.provider, payment.provider),
          eq(refunds.idempotencyKey, input.idempotencyKey),
        ),
      )
      .limit(1);
    if (duplicate) {
      if (duplicate.requestHash !== hash)
        throw new ServiceError(
          "conflict",
          "That refund idempotency key was already used for a different refund.",
        );
      return duplicate;
    }
    await assertLegacyBankRefundCapacity(ctx, payment.id, input.idempotencyKey);
    const reserved = await ctx.tx
      .select({ amountMinor: refunds.amountMinor })
      .from(refunds)
      .where(
        and(
          eq(refunds.paymentId, payment.id),
          inArray(refunds.status, ["created", "processing", "succeeded"]),
        ),
      );
    const reservedMinor = sumMinor(
      reserved.map((row) => row.amountMinor),
      "Reserved refunds",
    );
    if (sumMinor([reservedMinor, input.amountMinor], "Refund reservation") > payment.amountMinor) {
      throw new ServiceError("validation", "Refunds cannot exceed the successful payment amount.");
    }
    const available = await ctx.tx.execute<{ allowed: boolean }>(
      sql`select freeholder_refund_amount_available(${payment.id}::uuid,${input.idempotencyKey},${input.amountMinor}::bigint) as allowed`,
    );
    if (!available[0]?.allowed)
      throw new ServiceError(
        "conflict",
        "That original payment amount is reserved for another prepared return. Finish or reconcile that return first.",
      );
    const [created] = await ctx.tx
      .insert(refunds)
      .values({
        paymentId: payment.id,
        invoiceId: payment.invoiceId,
        provider: payment.provider,
        idempotencyKey: input.idempotencyKey,
        requestHash: hash,
        currency: payment.currency,
        amountMinor: input.amountMinor,
        reason: input.reason,
      })
      .returning();
    await captureOriginalMerchantRefund(ctx, payment, created!);
    await stateEvent(
      ctx,
      "refund",
      created!.id,
      null,
      "created",
      input.reason,
      refundReservationMarker(created!),
    );
    ctx.queueEvent("refund.created", {
      refundId: created!.id,
      paymentId: payment.id,
      invoiceId: payment.invoiceId,
    });
    ctx.setSubject("refund", created!.id);
    return created!;
  },
});

/** C5.19: take payment locks before the caller creates an invoice credit.
 * This also reserves every installment in the caller's single transaction.
 */
export const reserveRefundBatch = defineService({
  name: "invoicing.reserveRefundBatch",
  summary: "Reserve all original-payment installments before an invoice credit.",
  kind: "mutation",
  permission: "system",
  external: false,
  input: z.object({
    refunds: z.array(createRefund.def.input).min(1).max(1000),
    lockForSettlement: z.boolean().default(false),
  }),
  output: z.array(refundRow),
  handler: async (input, ctx) => {
    for (const key of [...new Set(input.refunds.map((refund) => refund.idempotencyKey))].sort())
      await lock(ctx.tx, "refund-idempotency", key);
    if (input.lockForSettlement) {
      const keys = input.refunds.map((refund) => refund.idempotencyKey);
      const existing = await ctx.tx
        .select({ id: refunds.id })
        .from(refunds)
        .where(inArray(refunds.idempotencyKey, keys));
      for (const refundId of existing.map((row) => row.id).sort())
        await lock(ctx.tx, "refund", refundId);
    }
    for (const paymentId of [...new Set(input.refunds.map((refund) => refund.paymentId))].sort())
      await lock(ctx.tx, "payment", paymentId);
    const reserved = [];
    for (const refund of input.refunds) reserved.push(await ctx.call(createRefund, refund));
    return reserved;
  },
});

export const startRefund = defineService({
  name: "invoicing.startRefund",
  summary: "Move a created provider refund into processing.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    providerRef: z.string().trim().min(1).max(500).optional(),
  }),
  output: refundRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "refund", input.id);
    const [refund] = await ctx.tx.select().from(refunds).where(eq(refunds.id, input.id)).limit(1);
    if (!refund) throw new ServiceError("not_found", "That refund is not here.");
    if (isHostedPaymentProvider(refund.provider) && ctx.actor.kind !== "system")
      throw new ServiceError(
        "permission",
        "A hosted refund must be observed through its original provider.",
      );
    if (refund.status === "processing") {
      if (!input.providerRef || refund.providerRef === input.providerRef) return refund;
      const originalMerchant = await assertOriginalMerchantRefundStart(
        ctx,
        refund,
        input.providerRef,
      );
      if (!originalMerchant) return refund; // Preserve existing historical behavior.
      if (refund.providerRef)
        throw new ServiceError(
          "conflict",
          "This original refund already has a different physical provider reference.",
        );
      const [bound] = await ctx.tx
        .update(refunds)
        .set({ providerRef: input.providerRef })
        .where(eq(refunds.id, refund.id))
        .returning();
      ctx.setSubject("refund", refund.id);
      return bound!;
    }
    if (refund.status !== "created")
      throw new ServiceError("conflict", "Only a created refund can start processing.");
    await assertOriginalMerchantRefundStart(ctx, refund, input.providerRef);
    const [updated] = await ctx.tx
      .update(refunds)
      .set({ status: "processing", providerRef: input.providerRef })
      .where(eq(refunds.id, refund.id))
      .returning();
    await stateEvent(ctx, "refund", refund.id, "created", "processing");
    ctx.queueEvent("refund.processing", { refundId: refund.id, paymentId: refund.paymentId });
    ctx.setSubject("refund", refund.id);
    return updated!;
  },
});

export const failRefund = defineService({
  name: "invoicing.failRefund",
  summary: "Record a safe terminal refund failure and release its reservation.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    code: z.string().trim().max(100).optional(),
    message: z.string().trim().min(1).max(500),
  }),
  output: refundRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "refund", input.id);
    const [refund] = await ctx.tx.select().from(refunds).where(eq(refunds.id, input.id)).limit(1);
    if (!refund) throw new ServiceError("not_found", "That refund is not here.");
    if (refund.status === "failed") return refund;
    if (!inArrayValue(refund.status, ["created", "processing"]))
      throw new ServiceError("conflict", "A terminal refund cannot fail again.");
    if (!(await assertOriginalMerchantRefundResult(ctx, refund, "failed")))
      await assertLegacyRefundRelease(ctx, refund);
    const [updated] = await ctx.tx
      .update(refunds)
      .set({
        status: "failed",
        failureCode: input.code,
        failureMessage: input.message,
        failedAt: new Date(),
      })
      .where(eq(refunds.id, refund.id))
      .returning();
    await stateEvent(ctx, "refund", refund.id, refund.status, "failed", input.code);
    ctx.queueEvent("refund.failed", {
      refundId: refund.id,
      paymentId: refund.paymentId,
      code: input.code,
    });
    ctx.setSubject("refund", refund.id);
    return updated!;
  },
});

export const cancelRefund = defineService({
  name: "invoicing.cancelRefund",
  summary: "Cancel an unsettled refund and release its reserved payment balance.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  input: z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(500) }),
  output: refundRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "refund", input.id);
    const [refund] = await ctx.tx.select().from(refunds).where(eq(refunds.id, input.id)).limit(1);
    if (!refund) throw new ServiceError("not_found", "That refund is not here.");
    if (refund.status === "cancelled") return refund;
    if (!inArrayValue(refund.status, ["created", "processing"])) {
      throw new ServiceError("conflict", "A terminal refund cannot be cancelled.");
    }
    if (!(await retireOriginalMerchantRefund(ctx, refund)))
      await assertLegacyRefundRelease(ctx, refund);
    const [updated] = await ctx.tx
      .update(refunds)
      .set({ status: "cancelled", failureCode: null, failureMessage: null })
      .where(eq(refunds.id, refund.id))
      .returning();
    await stateEvent(ctx, "refund", refund.id, refund.status, "cancelled", input.reason);
    ctx.queueEvent("refund.cancelled", { refundId: refund.id, paymentId: refund.paymentId });
    ctx.setSubject("refund", refund.id);
    return updated!;
  },
});

export const settleRefund = defineService({
  name: "invoicing.settleRefund",
  summary: "Settle a provider refund and atomically update payment and invoice balances.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    providerRef: z.string().trim().min(1).max(500),
    processedAt: z.coerce.date().default(() => new Date()),
  }),
  output: refundRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "refund", input.id);
    const [refund] = await ctx.tx.select().from(refunds).where(eq(refunds.id, input.id)).limit(1);
    if (!refund) throw new ServiceError("not_found", "That refund is not here.");
    if (isHostedPaymentProvider(refund.provider) && ctx.actor.kind !== "system")
      throw new ServiceError(
        "permission",
        "A hosted refund's actual positive result must be confirmed through its original provider.",
      );
    if (
      (await ctx.callAsSystem(getInvoiceMarketPolicy, { invoiceId: refund.invoiceId }))?.model ===
      "seller_merchant"
    ) {
      if (refund.provider === "manual") {
        if (!(await commercialRefundRecorded(ctx, refund)))
          throw new ServiceError(
            "permission",
            "Record the actual external commercial refund through its original offline-payment action.",
          );
      } else if (ctx.actor.kind !== "system")
        throw new ServiceError(
          "permission",
          "A direct seller refund must be confirmed through its original provider account.",
        );
    }
    const prepared = await ctx.tx.execute<{ bound: boolean }>(
      sql`select freeholder_refund_is_prepared_return(${refund.id}::uuid) as bound`,
    );
    if (prepared[0]?.bound && ctx.actor.kind !== "system")
      throw new ServiceError(
        "permission",
        "Confirm a prepared return through its original provider or its verified offline return action.",
      );
    if (refund.status === "succeeded") {
      if (refund.providerRef !== input.providerRef)
        throw new ServiceError(
          "conflict",
          "That refund already settled under a different provider reference.",
        );
      return refund;
    }
    if (!inArrayValue(refund.status, ["created", "processing"]))
      throw new ServiceError("conflict", "A failed or cancelled refund cannot settle.");
    await lock(ctx.tx, "payment", refund.paymentId);
    await lock(ctx.tx, "invoice", refund.invoiceId);
    const [[payment], [invoice]] = await Promise.all([
      ctx.tx.select().from(payments).where(eq(payments.id, refund.paymentId)).limit(1),
      ctx.tx.select().from(invoices).where(eq(invoices.id, refund.invoiceId)).limit(1),
    ]);
    if (!payment || !invoice)
      throw new ServiceError("not_found", "That refund's payment or invoice is not here.");
    await assertOriginalMerchantRefundResult(ctx, refund, "succeeded", input.providerRef);
    const paymentRefunded = sumMinor(
      [payment.refundedMinor, refund.amountMinor],
      "Payment refunded balance",
    );
    const invoiceRefunded = sumMinor(
      [invoice.refundedMinor, refund.amountMinor],
      "Invoice refunded balance",
    );
    if (paymentRefunded > payment.amountMinor || invoiceRefunded > invoice.paidMinor)
      throw new ServiceError("conflict", "Settling this refund would exceed the paid balance.");
    const invoiceStatus =
      invoiceRefunded === invoice.paidMinor ? ("refunded" as const) : invoice.status;
    if (prepared[0]?.bound)
      await ctx.tx.execute(
        sql`select set_config('freeholder.confirmed_return_refund',${refund.id},true)`,
      );
    const [updatedRefund] = await ctx.tx
      .update(refunds)
      .set({
        status: "succeeded",
        providerRef: input.providerRef,
        processedAt: input.processedAt,
        failureCode: null,
        failureMessage: null,
      })
      .where(eq(refunds.id, refund.id))
      .returning();
    await ctx.tx
      .update(payments)
      .set({ refundedMinor: paymentRefunded })
      .where(eq(payments.id, payment.id));
    await ctx.tx
      .update(invoices)
      .set({ refundedMinor: invoiceRefunded, status: invoiceStatus })
      .where(eq(invoices.id, invoice.id));
    await stateEvent(ctx, "refund", refund.id, refund.status, "succeeded");
    if (invoiceStatus !== invoice.status)
      await stateEvent(
        ctx,
        "invoice",
        invoice.id,
        invoice.status,
        invoiceStatus,
        "fully_refunded",
        { refundId: refund.id },
      );
    await ctx.emitTimeline({
      contactId: invoice.contactId,
      eventType: "invoice.refunded",
      subjectType: "invoice",
      subjectId: invoice.id,
      payload: {
        refundId: refund.id,
        amountMinor: refund.amountMinor,
        refundedMinor: invoiceRefunded,
        currency: invoice.currency,
        full: invoiceStatus === "refunded",
      },
    });
    await queueMerchantFeeReconciliation(ctx, payment.id);
    ctx.queueEvent("refund.succeeded", {
      refundId: refund.id,
      paymentId: payment.id,
      invoiceId: invoice.id,
      contactId: invoice.contactId,
      amountMinor: refund.amountMinor,
    });
    if (invoiceStatus === "refunded")
      ctx.queueEvent("invoice.refunded", { invoiceId: invoice.id, contactId: invoice.contactId });
    ctx.setSubject("refund", refund.id);
    return updatedRefund!;
  },
});

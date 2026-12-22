// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { lockMerchantRefundCash } from "../refunds/merchant-refund-origin";
import { allowOriginalMerchantRefundWrites } from "../refunds/merchant-refund-store";
import { merchantRefundRequests } from "../refunds/merchant-refund-schema";
import type { LegacyBankStatus } from "../legacy-bank/legacy-bank-current-proof";
import { legacyBankCurrentReceipts, legacyBankReadFacts } from "../legacy-bank/legacy-bank-read-schema";
import { legacyRefundBankState } from "../legacy-bank/legacy-bank-current-state";
import { merchantRefundCurrentReceipts } from "../refunds/merchant-refund-current-schema";
import { queueMerchantFeeReconciliation } from "../merchant/merchant-fee-service";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { defineService, ServiceError, type ServiceContext } from "@/core/service";
import { invoiceSettled } from "../invoice-balance";
import { invoices, payments, refunds } from "../schema";
import { lock, stateEvent } from "./shared";

/** A bank lifecycle changes the current cash projection, not the original
 * charge, issued credit, provider request or any earlier positive observation.
 * This phase is separate from the committed physical fact/read receipt.
 */
export const applyCurrentMerchantRefundState = defineService({
  name: "invoicing.applyCurrentMerchantRefundState",
  summary:
    "Project an exact original bank refund's verified current state without waiving its commercial credit.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "money",
  input: z.object({ receiptId: z.uuid() }),
  output: z.object({
    applied: z.boolean(),
    requiresReview: z.boolean(),
    refundId: z.uuid().nullable(),
  }),
  handler: async ({ receiptId }, ctx) => {
    const [receipt] = await ctx.tx
      .select()
      .from(merchantRefundCurrentReceipts)
      .where(eq(merchantRefundCurrentReceipts.id, receiptId));
    const [request] = receipt
      ? await ctx.tx
          .select()
          .from(merchantRefundRequests)
          .where(eq(merchantRefundRequests.id, receipt.requestId))
      : [];
    if (!receipt || !request)
      throw new ServiceError(
        "conflict",
        "Restore the actual original current-read receipt before applying bank state.",
      );
    if (!request.refundId) return { applied: false, requiresReview: false, refundId: null }; // No fictitious invoice for receipt-owned cash.
    await lock(ctx.tx, "refund", request.refundId);
    const [refund] = await ctx.tx
      .select()
      .from(refunds)
      .where(eq(refunds.id, request.refundId))
      .for("update");
    if (
      !refund ||
      refund.paymentId !== request.paymentId ||
      refund.amountMinor !== request.amountMinor ||
      refund.currency !== request.currency
    )
      throw new ServiceError(
        "conflict",
        "Restore the immutable logical refund identity before applying its current provider state.",
      );
    await lock(ctx.tx, "payment", refund.paymentId);
    await lock(ctx.tx, "invoice", refund.invoiceId);
    await lockMerchantRefundCash(ctx, { ...request, providerRef: request.originalPaymentRef });
    const [state] = await ctx.tx.execute<{
      receipt_id: string | null;
      status: LegacyBankStatus;
      observation_id: string | null;
      provider_ref: string | null;
    }>(sql`
      select s.receipt_id,s.status,s.observation_id,o.provider_ref from freeholder_refund_current_state(${request.id}::uuid) s
      left join merchant_refund_observations o on o.id=s.observation_id`);
    if (state?.receipt_id !== receipt.id || !state.observation_id || !state.provider_ref)
      throw new ServiceError(
        "conflict",
        "Concurrent refund evidence invalidated this bank-state receipt; retain it and read the original resource again.",
      );
    if (refund.providerRef && refund.providerRef !== state.provider_ref)
      throw new ServiceError(
        "conflict",
        "The actual original refund reference cannot be rebound during bank reconciliation.",
      );
    return projectVerifiedOriginalRefundBankState(ctx, refund, {
      receiptId,
      status: state.status,
      providerRef: state.provider_ref,
      evidenceId: state.observation_id,
    });
  },
});

/** Both current-read protocols use this same invoice/payment projection. The
 * owning private service supplies its already validated actual receipt; this
 * helper neither creates proof nor contacts a provider. */
async function projectVerifiedOriginalRefundBankState(
  ctx: ServiceContext,
  refund: typeof refunds.$inferSelect,
  state: {
    receiptId: string;
    status: "pending" | "requires_action" | "succeeded" | "failed" | "canceled" | null;
    providerRef: string;
    evidenceId: string;
  },
) {
  const receiptId = state.receiptId;
  // An unknown status does not prove that earlier positive money came back.
  if (state.status === null) {
    ctx.queueEvent("refund.bankStateChanged", {
      refundId: refund.id,
      paymentId: refund.paymentId,
      invoiceId: refund.invoiceId,
      receiptId,
      status: null,
    });
    ctx.setSubject("refund", refund.id);
    return { applied: false, requiresReview: true, refundId: refund.id };
  }
  const target =
    state.status === "succeeded"
      ? ("succeeded" as const)
      : state.status === "failed" || state.status === "canceled"
        ? ("failed" as const)
        : ("processing" as const);
  await lock(ctx.tx, "payment", refund.paymentId);
  await lock(ctx.tx, "invoice", refund.invoiceId);
  const [[payment], [invoice]] = await Promise.all([
    ctx.tx.select().from(payments).where(eq(payments.id, refund.paymentId)).for("update"),
    ctx.tx.select().from(invoices).where(eq(invoices.id, refund.invoiceId)).for("update"),
  ]);
  if (
    !payment ||
    !invoice ||
    payment.currency !== refund.currency ||
    invoice.currency !== refund.currency
  )
    throw new ServiceError(
      "conflict",
      "Restore the original payment and invoice currencies before applying a bank-state projection.",
    );
  const priorRefunds = await ctx.tx
    .select({ status: refunds.status, amountMinor: refunds.amountMinor })
    .from(refunds)
    .where(eq(refunds.paymentId, payment.id))
    .limit(5001);
  const invoicePayments = await ctx.tx
    .select({ refundedMinor: payments.refundedMinor })
    .from(payments)
    .where(eq(payments.invoiceId, invoice.id))
    .limit(5001);
  const represented = priorRefunds
    .filter((row) => row.status === "succeeded")
    .reduce((sum, row) => sum + BigInt(row.amountMinor), 0n);
  const representedInvoice = invoicePayments.reduce(
    (sum, row) => sum + BigInt(row.refundedMinor),
    0n,
  );
  if (
    priorRefunds.length > 5000 ||
    invoicePayments.length > 5000 ||
    represented !== BigInt(payment.refundedMinor) ||
    representedInvoice !== BigInt(invoice.refundedMinor)
  ) {
    return { applied: false, requiresReview: true, refundId: refund.id }; // Primary money/read evidence already committed.
  }
  const delta =
    (target === "succeeded" ? BigInt(refund.amountMinor) : 0n) -
    (refund.status === "succeeded" ? BigInt(refund.amountMinor) : 0n);
  const paymentReturned = BigInt(payment.refundedMinor) + delta,
    invoiceReturned = BigInt(invoice.refundedMinor) + delta;
  if (
    paymentReturned < 0n ||
    paymentReturned > BigInt(payment.amountMinor) ||
    invoiceReturned < 0n ||
    invoiceReturned > BigInt(invoice.paidMinor)
  ) {
    return { applied: false, requiresReview: true, refundId: refund.id }; // Actual over-return remains visible, never clamped or discarded.
  }
  const failureCode =
    target === "succeeded"
      ? null
      : state.status === "requires_action"
        ? "provider_requires_action"
        : state.status === "pending"
          ? "provider_pending"
          : state.status === "canceled"
            ? "provider_cancelled"
            : "provider_failed";
  if (
    refund.status === target &&
    refund.providerRef === state.providerRef &&
    refund.failureCode === failureCode
  )
    return { applied: true, requiresReview: target !== "succeeded", refundId: refund.id };
  const invoiceStatus =
    invoiceReturned === BigInt(invoice.paidMinor) && invoice.paidMinor > 0
      ? ("refunded" as const)
      : invoice.status === "refunded"
        ? invoiceSettled(invoice)
          ? ("paid" as const)
          : ("partially_paid" as const)
        : invoice.status;
  await allowOriginalMerchantRefundWrites(ctx.tx);
  const [prepared] = await ctx.tx.execute<{ bound: boolean }>(
    sql`select freeholder_refund_is_prepared_return(${refund.id}::uuid) as bound`,
  );
  if (prepared?.bound && target === "succeeded")
    await ctx.tx.execute(
      sql`select set_config('freeholder.confirmed_return_refund',${refund.id},true)`,
    );
  await ctx.tx
    .update(refunds)
    .set({
      status: target,
      providerRef: state.providerRef,
      failureCode,
      failureMessage:
        target === "failed"
          ? "Review the original refund and any outstanding customer credit before another payment."
          : null,
      ...(target === "succeeded" && !refund.processedAt ? { processedAt: new Date() } : {}),
      ...(target === "failed" ? { failedAt: new Date() } : {}),
    })
    .where(eq(refunds.id, refund.id));
  await ctx.tx
    .update(payments)
    .set({ refundedMinor: Number(paymentReturned) })
    .where(eq(payments.id, payment.id));
  await ctx.tx
    .update(invoices)
    .set({ refundedMinor: Number(invoiceReturned), status: invoiceStatus })
    .where(eq(invoices.id, invoice.id));
  if (refund.status !== target)
    await stateEvent(
      ctx,
      "refund",
      refund.id,
      refund.status,
      target,
      "original_provider_current_state",
      { receiptId, observationId: state.evidenceId, providerStatus: state.status },
    );
  if (invoiceStatus !== invoice.status)
    await stateEvent(
      ctx,
      "invoice",
      invoice.id,
      invoice.status,
      invoiceStatus,
      "original_refund_current_state",
      { receiptId, refundId: refund.id },
    );
  await queueMerchantFeeReconciliation(ctx, payment.id);
  ctx.queueEvent("refund.bankStateChanged", {
    refundId: refund.id,
    paymentId: payment.id,
    invoiceId: invoice.id,
    receiptId,
    status: state.status,
  });
  if (target === "succeeded" && refund.status !== "succeeded")
    ctx.queueEvent("refund.succeeded", {
      refundId: refund.id,
      paymentId: payment.id,
      invoiceId: invoice.id,
      contactId: invoice.contactId,
      amountMinor: refund.amountMinor,
    });
  ctx.setSubject("refund", refund.id);
  return { applied: true, requiresReview: target !== "succeeded", refundId: refund.id };
}

export const applyLegacyCurrentRefundState = defineService({
  name: "invoicing.applyLegacyCurrentRefundState",
  summary:
    "Project an authentic finished legacy bank read while retaining its original payment and issued credit.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "money",
  auditInputFields: ["receiptId"],
  input: z.object({ receiptId: z.uuid() }).strict(),
  output: z.object({
    applied: z.boolean(),
    requiresReview: z.boolean(),
    refundId: z.uuid().nullable(),
  }),
  handler: async ({ receiptId }, ctx) => {
    const [receipt] = await ctx.tx
      .select()
      .from(legacyBankCurrentReceipts)
      .where(eq(legacyBankCurrentReceipts.id, receiptId));
    if (!receipt)
      throw new ServiceError(
        "conflict",
        "Restore the actual original legacy current receipt before applying its money projection.",
      );
    await lock(ctx.tx, "refund", receipt.refundId);
    const [refund] = await ctx.tx
      .select()
      .from(refunds)
      .where(eq(refunds.id, receipt.refundId))
      .for("update");
    if (!refund)
      throw new ServiceError(
        "conflict",
        "Restore the exact original legacy refund before projecting its bank state.",
      );
    await lock(ctx.tx, "payment", refund.paymentId);
    await lock(ctx.tx, "invoice", refund.invoiceId);
    const current = await legacyRefundBankState(ctx, refund.id);
    if (!current.verified || current.receiptId !== receipt.id || !refund.providerRef)
      throw new ServiceError(
        "conflict",
        "New original evidence invalidated this legacy bank proof. Retain it and read the actual original resource again.",
      );
    const [fact] = await ctx.tx
      .select({ id: legacyBankReadFacts.id })
      .from(legacyBankReadFacts)
      .where(
        and(
          eq(legacyBankReadFacts.readId, receipt.readId),
          eq(legacyBankReadFacts.kind, "exact_refund"),
        ),
      )
      .limit(1);
    if (!fact)
      throw new ServiceError(
        "conflict",
        "Restore the exact original legacy bank fact before its current cash projection.",
      );
    const projected = await projectVerifiedOriginalRefundBankState(ctx, refund, {
      receiptId,
      status: current.status,
      providerRef: refund.providerRef,
      evidenceId: fact.id,
    });
    return { ...projected, requiresReview: projected.requiresReview || current.requiresReview };
  },
});

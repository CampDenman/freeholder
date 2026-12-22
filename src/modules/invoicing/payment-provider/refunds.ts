// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { legacyBankFeedbackReviewOwned } from "../legacy-bank/legacy-bank-feedback-store";
import { LegacyBankProofPendingError } from "../legacy-bank/legacy-bank-proof-pending";
import { legacyBankReads } from "../legacy-bank/legacy-bank-read-schema";
import { isLegacyReplacementKey } from "../legacy-bank/legacy-bank-replacement-proof";
import { assertLegacyReplacementOriginalScope } from "../legacy-bank/legacy-bank-replacement-store";
import { assertLegacyBankRefundCapacity } from "../legacy-bank/legacy-bank-current-state";
import { captureCommercialRefundAttestation } from "../merchant/commercial-attestations";
import { submitOriginalMerchantRefund } from "../refunds/merchant-refund-execution";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { paymentAdapter } from "@/adapters/payments";
import { isHostedPaymentProvider } from "@/adapters/payments/providers";
import {
  actorString,
  defineOrchestratedService,
  defineService,
  ServiceError,
  type Actor,
} from "@/core/service";
import { refundRow } from "../contract";
import { createRefund, failRefund, settleRefund, startRefund } from "../invoice-service";
import { assertProviderAccount, routingForPayment } from "../merchant/merchant-charge";
import {
  admitLegacyRefundDispatch,
  completedLegacyRefundFor,
  forgetCompletedLegacyRefund,
  legacyRefundDispatch,
  legacyRefundFinishedResult,
  legacyRefundObservation,
  performLegacyRefundDispatch,
  retainLegacyRefundCaller,
} from "../legacy-bank/legacy-refund-dispatch";
import { payments, refunds } from "../schema";
import { idempotencyKey, positiveMinor } from "./shared";
import { initiatedBy } from "./refusals";
import { providerPaymentSource } from "./checkout";

export const claimProviderRefund = defineService({
  name: "invoicing.claimProviderRefund",
  summary: "Reserve a refund amount before an orchestrator asks its provider.",
  kind: "mutation",
  permission: "system",
  input: z.object({
    paymentId: z.string().uuid(),
    amountMinor: positiveMinor,
    reason: z.string().trim().min(3).max(1_000),
    idempotencyKey,
    initiatedBy,
  }),
  external: false,
  auditInputFields: ["paymentId", "amountMinor", "initiatedBy"],
  output: z.object({
    refund: refundRow,
    dispatch: legacyRefundDispatch.nullable(),
    replay: legacyRefundObservation.nullable(),
    persist: legacyRefundDispatch.nullable(),
  }),
  handler: async ({ initiatedBy: _initiatedBy, ...input }, ctx) => {
    await ctx.tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`refund-idempotency:${input.idempotencyKey}`}))`,
    );
    const source = await ctx.callAsSystem(providerPaymentSource, { paymentId: input.paymentId });
    const originals = await ctx.tx
      .select()
      .from(refunds)
      .where(
        and(
          eq(refunds.paymentId, input.paymentId),
          eq(refunds.idempotencyKey, input.idempotencyKey),
        ),
      )
      .limit(2);
    if (originals.length > 1)
      throw new ServiceError(
        "conflict",
        "The original refund key has conflicting provider records. Reconcile them before proceeding.",
      );
    const existing = originals[0];
    // Existing rows take the refund lock before the payment lock, matching
    // settlement. A fresh row is still invisible to other transactions.
    if (existing)
      await ctx.tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`refund:${existing.id}`}))`);
    if (existing) {
      const persist = completedLegacyRefundFor(existing);
      if (persist) {
        if (
          persist.request.paymentId !== input.paymentId ||
          persist.request.amountMinor !== input.amountMinor ||
          persist.request.reason !== input.reason ||
          persist.request.idempotencyKey !== input.idempotencyKey
        )
          throw new ServiceError(
            "conflict",
            "This refund key already belongs to a different original request.",
          );
        return { refund: existing, dispatch: null, replay: null, persist };
      }
      if (existing.provider !== source.payment.provider)
        throw new ServiceError(
          "conflict",
          "The original payment provider changed. Restore its original refund evidence before proceeding.",
        );
    }
    const refund = await ctx.call(createRefund, input);
    if (
      refund.paymentId !== input.paymentId ||
      refund.amountMinor !== input.amountMinor ||
      refund.idempotencyKey !== input.idempotencyKey ||
      refund.invoiceId !== source.payment.invoiceId ||
      refund.currency !== source.payment.currency ||
      refund.provider !== source.payment.provider
    ) {
      throw new ServiceError(
        "conflict",
        "The stored refund differs from its original request and payment. Reconcile it before proceeding.",
      );
    }
    if (["succeeded", "failed", "cancelled"].includes(refund.status))
      return { refund, dispatch: null, replay: null, persist: null };
    if (refund.status === "processing") {
      const replay = await legacyRefundFinishedResult(ctx.tx, refund);
      if (replay && replay.status !== "unknown" && replay.providerRef)
        return { refund, dispatch: null, replay, persist: null };
    }
    if (refund.status !== "created")
      throw new ServiceError(
        "conflict",
        "The original refund is already admitted. Reconcile its actual result instead of sending another provider request.",
      );
    // An older unsubmitted reservation is not permission to dispatch a new
    // physical key after original bank debt appeared. Actual finished callers
    // may still retain/apply their positive answers through the branches above.
    await assertLegacyBankRefundCapacity(ctx, refund.paymentId, refund.idempotencyKey, refund.id);
    await assertLegacyReplacementOriginalScope(
      ctx,
      refund,
      source.payment.providerRef,
      source.routing.providerAccountId ?? null,
      source.routing.providerPlatformAccountId ?? null,
    );
    const dispatch = await admitLegacyRefundDispatch(
      ctx,
      refund,
      {
        paymentId: source.payment.id,
        providerRef: source.payment.providerRef ?? source.payment.id,
        currency: source.payment.currency,
        amountMinor: refund.amountMinor,
        reason: input.reason,
        idempotencyKey: refund.idempotencyKey,
        providerAccountId: source.routing.providerAccountId,
        refundApplicationFee: Boolean(
          source.routing.providerAccountId &&
            source.routing.applicationFeeMinor &&
            source.routing.applicationFeeMinor > 0,
        ),
      },
      { amountMinor: source.payment.amountMinor, requestHash: source.payment.requestHash },
    );
    const [claimed] = await ctx.tx.select().from(refunds).where(eq(refunds.id, refund.id));
    return { refund: claimed!, dispatch, replay: null, persist: null };
  },
});

export const recordProviderRefundCaller = defineService({
  name: "invoicing.recordProviderRefundCaller",
  summary:
    "Retain the actual original physical refund caller's completed answer before logical application.",
  kind: "mutation",
  permission: "system",
  external: false,
  auditInputFields: ["dispatchId", "initiatedBy"],
  input: z.object({ dispatchId: z.uuid(), completionNonce: z.uuid(), initiatedBy }),
  output: z.object({ recoveryRequired: z.boolean(), result: legacyRefundObservation }),
  handler: (input, ctx) => retainLegacyRefundCaller(ctx, input),
});

/** Retry only the independently failed persistence of an actually completed
 * server-held caller. This function never starts provider work. */
export async function persistProviderRefundCaller(
  dispatch: { dispatchId: string; completionNonce: string },
  by: string,
  system: Actor,
) {
  const retained = await recordProviderRefundCaller.call(
    { dispatchId: dispatch.dispatchId, completionNonce: dispatch.completionNonce, initiatedBy: by },
    system,
  );
  forgetCompletedLegacyRefund(dispatch.dispatchId);
  if (retained.recoveryRequired)
    throw new ServiceError(
      "conflict",
      "The actual provider answer is retained, but its original refund evidence needs recovery before application.",
    );
  return retained.result;
}

export const recordProviderRefundResult = defineService({
  name: "invoicing.recordProviderRefundResult",
  summary: "Settle, start or fail a refund from the answer its provider gave an orchestrator.",
  kind: "mutation",
  permission: "system",
  input: z.object({
    refundId: z.string().uuid(),
    initiatedBy,
    outcome: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("settle"), providerRef: z.string().trim().min(1).max(500) }),
      z.object({ kind: z.literal("start"), providerRef: z.string().trim().min(1).max(500) }),
      z.object({
        kind: z.literal("fail"),
        code: z.string().trim().min(1).max(100),
        message: z.string().trim().min(1).max(500),
      }),
    ]),
  }),
  output: refundRow,
  handler: async (input, ctx) => {
    const outcome = input.outcome;
    await ctx.tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`refund:${input.refundId}`}))`,
    );
    const [refund] = await ctx.tx
      .select()
      .from(refunds)
      .where(eq(refunds.id, input.refundId))
      .for("update");
    if (!refund) throw new ServiceError("not_found", "The original refund is unavailable.");
    await ctx.tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`payment:${refund.paymentId}`}))`,
    );
    await ctx.tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.id, refund.paymentId))
      .for("update");
    await ctx.tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`invoice:${refund.invoiceId}`}))`,
    );
    // Merchant mutations below enforce their immutable request, actual caller
    // finish and resource ACK through the shared state-machine guards. Legacy
    // payments require their separate authenticated original caller journal.
    const routing = await routingForPayment(ctx, refund.paymentId);
    if (!routing.providerPlatformAccountId) {
      const actual = await legacyRefundFinishedResult(ctx.tx, refund);
      const matches =
        outcome.kind === "settle"
          ? actual?.status === "succeeded" && actual.providerRef === outcome.providerRef
          : outcome.kind === "start"
            ? actual?.status === "pending" && actual.providerRef === outcome.providerRef
            : actual?.status === "failed" && Boolean(actual.providerRef);
      if (!matches)
        throw new ServiceError(
          "conflict",
          "The original completed provider caller does not prove this refund transition.",
        );
      const changesStatus =
        outcome.kind === "settle"
          ? refund.status !== "succeeded"
          : outcome.kind === "fail" && refund.status !== "failed";
      if (changesStatus) {
        const [priorRead] = await ctx.tx
          .select({ id: legacyBankReads.id })
          .from(legacyBankReads)
          .where(eq(legacyBankReads.refundId, refund.id))
          .limit(1);
        if (priorRead || (await legacyBankFeedbackReviewOwned(ctx.tx, refund.id))) {
          // The actual finish and first resource ACK committed independently
          // before this transaction. Old creator success/failure cannot stand
          // in for a fresh finished current read in this review-owned namespace.
          if (!actual?.providerRef || refund.providerRef !== actual.providerRef)
            throw new ServiceError(
              "conflict",
              "Restore the actual original creator ACK before current bank review.",
            );
          throw new LegacyBankProofPendingError(refund.id, actual.providerRef);
        }
      }
    }
    if (outcome.kind === "settle")
      return ctx.call(settleRefund, {
        id: input.refundId,
        providerRef: outcome.providerRef,
        processedAt: new Date(),
      });
    if (outcome.kind === "start")
      return ctx.call(startRefund, { id: input.refundId, providerRef: outcome.providerRef });
    return ctx.call(failRefund, {
      id: input.refundId,
      code: outcome.code,
      message: outcome.message,
    });
  },
});

export const submitProviderRefund = defineOrchestratedService({
  name: "invoicing.submitProviderRefund",
  summary: "Submit an idempotent provider refund through the shared refund ledger.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  input: z.object({
    paymentId: z.string().uuid(),
    amountMinor: positiveMinor,
    reason: z.string().trim().min(3).max(1_000),
    idempotencyKey,
  }),
  output: refundRow,
  handler: async (input, caller) => {
    const system = { kind: "system", request: caller.request } as const;
    const by = actorString(caller);
    const { payment, routing } = await providerPaymentSource.call(
      { paymentId: input.paymentId },
      system,
    );
    if (!payment.providerRef || !isHostedPaymentProvider(payment.provider))
      throw new ServiceError(
        "conflict",
        "That payment does not have a refundable hosted-provider settlement.",
      );
    if (!paymentAdapter(payment.provider).capabilities().refunds)
      throw new ServiceError(
        "conflict",
        `${payment.provider} refunds are not implemented by this adapter.`,
      );
    if (isLegacyReplacementKey(input.idempotencyKey) && routing.providerPlatformAccountId)
      throw new ServiceError(
        "conflict",
        "Restore the original legacy charge scope before its replacement; a later merchant route cannot adopt historical money.",
      );
    if (routing.providerPlatformAccountId) return submitOriginalMerchantRefund(input, caller);
    // Admission commits before the provider is asked. A crash leaves
    // processing debt; a retry can apply a retained answer, never resend POST.
    const claimed = await claimProviderRefund.call({ ...input, initiatedBy: by }, system);
    const { refund, dispatch, replay, persist } = claimed;
    if (!dispatch && !replay && !persist) return refund;
    let result: z.infer<typeof legacyRefundObservation>;
    if (persist) result = await persistProviderRefundCaller(persist, by, system);
    else if (replay) result = replay;
    else if (dispatch) {
      try {
        result = await performLegacyRefundDispatch(
          dispatch,
          () => paymentAdapter(payment.provider).refund(dispatch.request),
          () => persistProviderRefundCaller(dispatch, by, system),
        );
      } catch (error) {
        // A thrown answer, including already-refunded/in-use errors, cannot
        // prove that this original physical request never moved money.
        if (error instanceof ServiceError) throw error;
        throw new ServiceError(
          "conflict",
          "The provider result is uncertain. Check the original refund before trying again.",
        );
      }
    } else return refund;
    assertProviderAccount(routing, result);
    if (result.status === "unknown" || !result.providerRef)
      throw new ServiceError(
        "conflict",
        "The original refund caller finished without a proven provider result. Reconcile it before refunding again.",
      );
    if (result.status === "succeeded")
      return recordProviderRefundResult.call(
        {
          refundId: refund.id,
          initiatedBy: by,
          outcome: { kind: "settle", providerRef: result.providerRef },
        },
        system,
      );
    if (result.status === "failed")
      return recordProviderRefundResult.call(
        {
          refundId: refund.id,
          initiatedBy: by,
          outcome: {
            kind: "fail",
            code: result.failureCode ?? "provider_failed",
            message:
              result.failureCode === "provider_cancelled"
                ? `${payment.provider} confirmed that the refund was cancelled.`
                : `${payment.provider} reported that the refund failed.`,
          },
        },
        system,
      );
    return recordProviderRefundResult.call(
      {
        refundId: refund.id,
        initiatedBy: by,
        outcome: { kind: "start", providerRef: result.providerRef },
      },
      system,
    );
  },
});

export const recordOfflineRefund = defineService({
  name: "invoicing.recordOfflineRefund",
  summary: "Record an owner-attested offline refund through the shared refund ledger.",
  kind: "mutation",
  writeClass: "money",
  permission: "scoped",
  stepUp: true,
  input: z.object({
    paymentId: z.string().uuid(),
    amountMinor: positiveMinor,
    reason: z.string().trim().min(3).max(1_000),
    reference: z.string().trim().min(1).max(300).optional(),
    processedAt: z.coerce.date().default(() => new Date()),
    idempotencyKey,
  }),
  output: refundRow,
  handler: async (input, ctx) => {
    const [payment] = await ctx.tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.paymentId))
      .limit(1);
    if (!payment || payment.provider !== "manual")
      throw new ServiceError(
        "conflict",
        "Use the payment provider's refund path for a hosted payment.",
      );
    const refund = await ctx.call(createRefund, input);
    await captureCommercialRefundAttestation(ctx, refund, input);
    return ctx.call(settleRefund, {
      id: refund.id,
      providerRef: input.reference
        ? `manual-refund:${input.reference}`
        : `manual-refund:${refund.id}`,
      processedAt: input.processedAt,
    });
  },
});

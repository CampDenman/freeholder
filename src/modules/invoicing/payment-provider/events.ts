// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { retainLegacyBankFeedback } from "../legacy-bank/legacy-bank-feedback-service";
import {
  originalRefundProviderEvent,
  retainOriginalMerchantRefundEvent,
} from "../refunds/merchant-refund-provider-events";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { paymentAdapter, paymentAdapters } from "@/adapters/payments";
import { HOSTED_PAYMENT_PROVIDER_IDS } from "@/adapters/payments/providers";
import type { PaymentProviderEvent } from "@/adapters/payments";
import { listed } from "@/core/contract";
import { defineService, ServiceError } from "@/core/service";
import {
  adapterStatus,
  paymentDisputeRow,
  paymentProviderEventRow,
  paymentRow,
  providerBalanceTransactionRow,
  providerPayoutRow,
  refundRow,
} from "../contract";
import {
  merchantPaymentEvidence,
  recordMerchantPaymentObservation,
} from "../merchant/merchant-payment-observations";
import { merchantPaymentEventReceipts } from "../merchant/merchant-collection-schema";
import { retainSubscriptionProviderEvidence } from "../merchant/merchant-provider-stage";
import {
  paymentDisputes,
  paymentProviderEvents,
  payments,
  providerBalanceTransactions,
  providerPayoutItems,
  providerPayouts,
  refunds,
} from "../schema";
import { currency, paymentByEvent, paymentEvent, provider, providerEvent } from "./shared";
import { applyEvent } from "./event-handlers";
import { refundNeedsReview } from "./refusals";

/** This private phase commits before balance application or source hooks. */
export const retainMerchantProviderEvent = defineService({
  name: "invoicing.retainMerchantProviderEvent",
  summary:
    "Retain authenticated original merchant charge facts before attempting invoice reconciliation.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "money",
  auditInputFields: ["provider"],
  input: z.object({ provider, event: paymentEvent }),
  output: z.object({ retained: z.boolean(), matched: z.boolean() }),
  handler: async ({ provider: providerId, event }, ctx) => {
    if (!event.providerPlatformAccountId || providerId !== "stripe")
      return { retained: false, matched: false };
    const evidence = merchantPaymentEvidence.parse({
      ...event,
      status:
        event.kind === "payment_succeeded"
          ? "succeeded"
          : event.kind === "payment_processing"
            ? "pending"
            : "failed",
      providerAccountId: event.providerAccountId || undefined,
    });
    const values = {
      providerPlatformAccountId: event.providerPlatformAccountId,
      chargeAccountId: event.providerAccountId || null,
      providerEventRef: event.id,
      claimedPaymentId: event.paymentAttemptId ?? null,
      evidence,
    };
    await ctx.tx.insert(merchantPaymentEventReceipts).values(values).onConflictDoNothing();
    const [saved] = await ctx.tx
      .select()
      .from(merchantPaymentEventReceipts)
      .where(
        and(
          eq(
            merchantPaymentEventReceipts.providerPlatformAccountId,
            event.providerPlatformAccountId,
          ),
          eq(
            sql<string>`coalesce(${merchantPaymentEventReceipts.chargeAccountId}, '')`,
            event.providerAccountId ?? "",
          ),
          eq(merchantPaymentEventReceipts.providerEventRef, event.id),
        ),
      );
    // JSONB canonicalizes key order; compare the parsed, named money facts.
    if (
      !saved ||
      saved.claimedPaymentId !== values.claimedPaymentId ||
      JSON.stringify(merchantPaymentEvidence.parse(saved.evidence)) !== JSON.stringify(evidence)
    )
      throw new ServiceError(
        "conflict",
        "The provider event reference already retains different original money facts.",
      );
    let payment: typeof payments.$inferSelect;
    try {
      payment = await paymentByEvent(ctx.tx, providerId, event);
    } catch (error) {
      if (error instanceof ServiceError && error.code === "conflict")
        return { retained: true, matched: false };
      throw error;
    }
    if (evidence.amountMinor === undefined || !evidence.currency)
      return { retained: true, matched: false };
    const recorded = await ctx.callAsSystem(recordMerchantPaymentObservation, {
      paymentId: payment.id,
      providerEventRef: `webhook:${event.id}`,
      evidence,
    });
    return { retained: true, matched: recorded.recorded };
  },
});

/** Call only after exact raw signature verification, outside an applying TX. */
export async function retainPaymentProviderEvidence(
  providerId: z.infer<typeof provider>,
  events: readonly PaymentProviderEvent[],
  verification?: { rawBodySha256: string; receivedAt: string },
): Promise<PaymentProviderEvent[]> {
  const prepared: PaymentProviderEvent[] = [];
  const errors: unknown[] = [];
  for (const original of events) {
    try {
      const event = await retainSubscriptionProviderEvidence(providerId, original);
      if (["refund_processing", "refund_succeeded", "refund_failed"].includes(event.kind)) {
        let managed = false,
          scopedError: Error | undefined;
        try {
          managed = (
            await retainOriginalMerchantRefundEvent.call(
              { provider: providerId, event: originalRefundProviderEvent.parse(event) },
              { kind: "system" },
            )
          ).managed;
        } catch (error) {
          scopedError =
            error instanceof Error
              ? error
              : new Error("Original scoped refund evidence could not be retained.", {
                  cause: error,
                });
        }
        // A current original-request receipt already has its own committed
        // capture. Legacy or unassigned facts get a separate raw receipt even
        // when that scoped retention policy could not accept the event.
        if (providerId === "stripe" && !managed) {
          const raw = await retainLegacyBankFeedback.call(
            {
              provider: "stripe",
              event,
              rawBodySha256: verification?.rawBodySha256 ?? null,
              receivedAt: verification?.receivedAt ?? null,
            },
            { kind: "system" },
          );
          if (raw.conflict)
            errors.push(
              new ServiceError(
                "conflict",
                "The actual new bank facts were retained, but an earlier raw receipt needs authentication repair.",
              ),
            );
        }
        if (scopedError) throw scopedError;
      }
      if (
        event.providerPlatformAccountId &&
        ["payment_processing", "payment_succeeded", "payment_failed", "payment_cancelled"].includes(
          event.kind,
        )
      ) {
        await retainMerchantProviderEvent.call(
          { provider: providerId, event: paymentEvent.parse(event) },
          { kind: "system" },
        );
      }
      prepared.push(event);
    } catch (error) {
      // Each cash receipt owns a committed short phase. A later policy failure
      // must not prevent retention of the other authenticated positive facts.
      errors.push(error);
    }
  }
  if (errors.length) throw errors[0];
  return prepared;
}

/** Not registered in API/MCP: only a route that has verified exact raw bytes calls it. */
export const processPaymentProviderEvents = defineService({
  name: "invoicing.processPaymentProviderEvents",
  summary: "Converge authenticated provider events into the money ledger.",
  kind: "mutation",
  // C11.10: provider evidence enters only through verified system composition.
  permission: "system",
  external: false,
  input: z.object({
    provider,
    bodySha256: z.string().regex(/^[0-9a-f]{64}$/),
    receivedAt: z.string().datetime(),
    events: z.array(providerEvent).max(100),
  }),
  output: z.object({
    processed: z.number().int(),
    duplicates: z.number().int(),
  }),
  handler: async (input, ctx) => {
    let processed = 0;
    let duplicates = 0;
    for (const event of input.events) {
      const [receipt] = await ctx.tx
        .insert(paymentProviderEvents)
        .values({
          provider: input.provider,
          providerEventId: event.id,
          kind: event.kind,
          providerObjectRef: "providerRef" in event ? event.providerRef : event.method.providerRef,
          bodySha256: input.bodySha256,
          status: "ignored",
          occurredAt: new Date(event.occurredAt),
          receivedAt: new Date(input.receivedAt),
        })
        .onConflictDoNothing()
        .returning({ id: paymentProviderEvents.id });
      if (!receipt) {
        const expectedRef = "providerRef" in event ? event.providerRef : event.method.providerRef;
        const [existing] = await ctx.tx
          .select({
            bodySha256: paymentProviderEvents.bodySha256,
            kind: paymentProviderEvents.kind,
            providerObjectRef: paymentProviderEvents.providerObjectRef,
          })
          .from(paymentProviderEvents)
          .where(
            and(
              eq(paymentProviderEvents.provider, input.provider),
              eq(paymentProviderEvents.providerEventId, event.id),
            ),
          )
          .limit(1);
        const bodyMismatch =
          input.provider !== "mollie" &&
          existing !== undefined &&
          existing.bodySha256 !== input.bodySha256;
        if (
          !existing ||
          bodyMismatch ||
          existing.kind !== event.kind ||
          existing.providerObjectRef !== expectedRef
        ) {
          throw new ServiceError(
            "conflict",
            "A duplicate payment provider event ID carried different payload evidence.",
          );
        }
        duplicates += 1;
        continue;
      }
      const detail = await applyEvent(input.provider, event, ctx);
      await ctx.tx
        .update(paymentProviderEvents)
        .set({
          status:
            detail.includes("ignored") || detail.includes("terminal") || detail.includes("already")
              ? "ignored"
              : "processed",
          detail: detail.slice(0, 500),
        })
        .where(eq(paymentProviderEvents.id, receipt.id));
      processed += 1;
    }
    return { processed, duplicates };
  },
});

export const listPaymentProviders = defineService({
  name: "invoicing.listPaymentProviders",
  summary:
    "Show payment-provider readiness, capabilities, and offered methods without exposing credentials.",
  kind: "query",
  permission: "scoped",
  input: z.object({
    country: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/),
    currency,
    recurring: z.boolean().default(false),
  }),
  output: listed(
    z.object({
      id: z.string(),
      status: adapterStatus,
      capabilities: z.object({
        refunds: z.boolean(),
        partialRefunds: z.boolean(),
        savedMethods: z.boolean(),
        subscriptions: z.boolean(),
        offSessionCharges: z.boolean(),
        disputes: z.boolean(),
        payouts: z.boolean(),
        inPerson: z.boolean(),
        strongCustomerAuthentication: z.boolean(),
      }),
      methods: listed(
        z.object({
          id: z.string(),
          label: z.string(),
          kind: z.enum([
            "card",
            "wallet",
            "bank_debit",
            "bank_redirect",
            "buy_now_pay_later",
            "cash",
            "bank_transfer",
            "other",
          ]),
          recurring: z.boolean(),
        }),
      ),
      currencySupport: z.string(),
      selected: z.boolean(),
    }),
  ),
  handler: async (input) =>
    Promise.all(
      paymentAdapters
        .list()
        .filter((adapter) => adapter.id !== "none")
        .map(async (adapter) => ({
          id: adapter.id,
          status: adapter.status,
          capabilities: adapter.capabilities(),
          methods: await adapter.supportedMethods(input),
          currencySupport:
            adapter.id === "manual" ? "all_iso_4217" : "provider_account_and_country_dependent",
          selected: adapter.id === paymentAdapter().id,
        })),
    ),
});

export const listPaymentDisputes = defineService({
  name: "invoicing.listPaymentDisputes",
  summary: "List provider-authenticated disputes and evidence deadlines.",
  kind: "query",
  permission: "scoped",
  input: z.object({
    status: z.enum(["open", "won", "lost"]).optional(),
    limit: z.number().int().min(1).max(1_000).default(100),
  }),
  output: listed(paymentDisputeRow),
  handler: (input, ctx) =>
    ctx.tx
      .select()
      .from(paymentDisputes)
      .where(input.status ? eq(paymentDisputes.status, input.status) : undefined)
      .orderBy(desc(paymentDisputes.createdAt))
      .limit(input.limit),
});

export const reconcilePaymentProviders = defineService({
  name: "invoicing.reconcilePaymentProviders",
  summary:
    "Surface unsettled payments, disputes, payout deposits, fees, and authenticated event evidence.",
  kind: "query",
  permission: "scoped",
  input: z.object({
    provider: provider.optional(),
    limit: z.number().int().min(1).max(5_000).default(1_000),
  }),
  output: z.object({
    unsettled: listed(paymentRow),
    openDisputes: listed(paymentDisputeRow),
    payouts: listed(providerPayoutRow),
    balanceTransactions: listed(providerBalanceTransactionRow),
    events: listed(paymentProviderEventRow),
    /** Open provider refunds (possibly answered but unrecorded) and refunds the provider says were already made. */
    refundsNeedingReview: listed(refundRow),
  }),
  handler: async (input, ctx) => {
    const providerFilter = input.provider
      ? eq(payments.provider, input.provider)
      : inArray(payments.provider, HOSTED_PAYMENT_PROVIDER_IDS);
    const unsettled = await ctx.tx
      .select()
      .from(payments)
      .where(and(providerFilter, inArray(payments.status, ["created", "processing"])))
      .orderBy(desc(payments.createdAt))
      .limit(input.limit);
    const openDisputes = await ctx.tx
      .select()
      .from(paymentDisputes)
      .where(
        and(
          input.provider ? eq(paymentDisputes.provider, input.provider) : undefined,
          eq(paymentDisputes.status, "open"),
        ),
      )
      .orderBy(desc(paymentDisputes.createdAt))
      .limit(input.limit);
    const events = await ctx.tx
      .select()
      .from(paymentProviderEvents)
      .where(input.provider ? eq(paymentProviderEvents.provider, input.provider) : undefined)
      .orderBy(desc(paymentProviderEvents.receivedAt))
      .limit(input.limit);
    const payouts = await ctx.tx
      .select()
      .from(providerPayouts)
      .where(
        and(
          input.provider ? eq(providerPayouts.provider, input.provider) : undefined,
          sql`${providerPayouts.reconciledAt} is null`,
        ),
      )
      .orderBy(desc(providerPayouts.providerStatusAt))
      .limit(input.limit);
    const balanceRows = await ctx.tx
      .select({ transaction: providerBalanceTransactions })
      .from(providerBalanceTransactions)
      .leftJoin(
        providerPayoutItems,
        eq(providerPayoutItems.balanceTransactionId, providerBalanceTransactions.id),
      )
      .where(
        and(
          input.provider ? eq(providerBalanceTransactions.provider, input.provider) : undefined,
          isNull(providerPayoutItems.id),
        ),
      )
      .orderBy(desc(providerBalanceTransactions.occurredAt))
      .limit(input.limit);
    const balanceTransactions = balanceRows.map((row) => row.transaction);
    const refundsNeedingReview = await ctx.tx
      .select()
      .from(refunds)
      .where(
        and(
          input.provider
            ? eq(refunds.provider, input.provider)
            : inArray(refunds.provider, HOSTED_PAYMENT_PROVIDER_IDS),
          refundNeedsReview,
        ),
      )
      .orderBy(desc(refunds.createdAt))
      .limit(input.limit);
    return { unsettled, openDisputes, payouts, balanceTransactions, events, refundsNeedingReview };
  },
});

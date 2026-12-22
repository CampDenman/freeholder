// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { originalRefundProviderEvent } from "../refunds/merchant-refund-provider-events";
import { and, desc, getTableColumns, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { HOSTED_PAYMENT_PROVIDER_IDS } from "@/adapters/payments/providers";
import type { SavedPaymentMethodEvidence } from "@/adapters/payments";
import { AdapterError } from "@/adapters/types";
import { lockContactIdentity } from "@/core/contacts/identity-lock";
import { contacts } from "@/core/contacts/schema";
import { env } from "@/core/env";
import { ServiceError, type Tx } from "@/core/service";
import { paymentRouting } from "../merchant/merchant-charge";
import { invoiceMerchantCollections, merchantPaymentRoutes } from "../merchant/merchant-collection-schema";
import {
  invoiceMerchantScopes,
  merchantInvoicePaymentRoutes,
} from "../merchant/merchant-invoice-scope-schema";
import { merchantAgreementPaymentRoutes } from "../merchant/merchant-agreement-schema";
import { providerPeriodInvoiceEvidence } from "@/modules/subscriptions/provider/provider-period-contract";
import { originalProviderPlatform } from "../provider-platform-scope";
import {
  paymentMethods,
  paymentMerchantRoutes,
  paymentProviderCustomers,
  payments,
} from "../schema";

export const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/);

export const positiveMinor = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const idempotencyKey = z.string().trim().min(1).max(240);

export const provider = z.enum(HOSTED_PAYMENT_PROVIDER_IDS);

const methodKind = z.enum([
  "card",
  "wallet",
  "bank_debit",
  "bank_redirect",
  "buy_now_pay_later",
  "cash",
  "bank_transfer",
  "other",
]);

const methodEvidence = z.object({
  providerRef: z.string().trim().min(1).max(500),
  providerCustomerRef: z.string().trim().min(1).max(500).optional(),
  kind: methodKind,
  label: z.string().trim().min(1).max(200),
  brand: z.string().trim().max(100).optional(),
  last4: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{2,4}$/)
    .optional(),
  expiryMonth: z.number().int().min(1).max(12).optional(),
  expiryYear: z.number().int().min(2000).max(9999).optional(),
});

export const paymentEvent = z.object({
  providerAccountId: z
    .string()
    .regex(/^(?:|acct_[A-Za-z0-9]+)$/)
    .max(200)
    .optional(),
  providerPlatformAccountId: paymentRouting.shape.providerPlatformAccountId,
  destinationAccountId: paymentRouting.shape.destinationAccountId,
  settlementMerchantAccountId: paymentRouting.shape.settlementMerchantAccountId,
  id: z.string().trim().min(1).max(500),
  kind: z.enum(["payment_processing", "payment_succeeded", "payment_failed", "payment_cancelled"]),
  providerRef: z.string().trim().min(1).max(500),
  checkoutRef: z.string().trim().min(1).max(500).optional(),
  paymentAttemptId: z.uuid().optional(),
  customerChargeVerified: z.boolean().optional(),
  merchantRouteVerified: z.boolean().optional(),
  providerChargeRef: z.string().min(1).max(500).optional(),
  applicationFeeRef: z.string().min(1).max(500).optional(),
  transferRef: z.string().min(1).max(500).optional(),
  amountMinor: positiveMinor.optional(),
  currency: currency.optional(),
  occurredAt: z.string().datetime(),
  invoiceId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  providerCustomerRef: z.string().trim().min(1).max(500).optional(),
  savedMethod: methodEvidence.optional(),
  applicationFeeMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
});

export const refundEvent = originalRefundProviderEvent.extend({
  destinationAccountId: paymentRouting.shape.destinationAccountId,
  settlementMerchantAccountId: paymentRouting.shape.settlementMerchantAccountId,
});

export const disputeEvent = z.object({
  providerAccountId: z
    .string()
    .regex(/^(?:|acct_[A-Za-z0-9]+)$/)
    .max(200)
    .optional(),
  providerPlatformAccountId: paymentRouting.shape.providerPlatformAccountId,
  destinationAccountId: paymentRouting.shape.destinationAccountId,
  settlementMerchantAccountId: paymentRouting.shape.settlementMerchantAccountId,
  id: z.string().trim().min(1).max(500),
  kind: z.enum(["dispute_opened", "dispute_won", "dispute_lost"]),
  providerRef: z.string().trim().min(1).max(500),
  paymentProviderRef: z.string().trim().min(1).max(500),
  amountMinor: positiveMinor.optional(),
  currency: currency.optional(),
  occurredAt: z.string().datetime(),
  reason: z.string().trim().max(200).optional(),
  evidenceDueAt: z.string().datetime().optional(),
});

export const savedMethodEvent = z.object({
  providerAccountId: z
    .string()
    .regex(/^(?:|acct_[A-Za-z0-9]+)$/)
    .max(200)
    .optional(),
  providerPlatformAccountId: paymentRouting.shape.providerPlatformAccountId,
  destinationAccountId: paymentRouting.shape.destinationAccountId,
  settlementMerchantAccountId: paymentRouting.shape.settlementMerchantAccountId,
  id: z.string().trim().min(1).max(500),
  kind: z.enum(["saved_method_added", "saved_method_removed"]),
  setup: z
    .object({
      attemptId: z.uuid(),
      subscriptionId: z.uuid(),
      checkoutRef: z.string().min(1).max(500),
      setupIntentRef: z.string().min(1).max(500),
      settlementMerchantAccountId: paymentRouting.shape.settlementMerchantAccountId,
    })
    .optional(),
  providerCustomerRef: z.string().trim().min(1).max(500).optional(),
  contactId: z.string().uuid().optional(),
  method: methodEvidence,
  occurredAt: z.string().datetime(),
});

export const subscriptionBillingEvent = z.object({
  subscriptionInvoiceEvidence: providerPeriodInvoiceEvidence.optional(),
  subscriptionInvoiceObservationId: z.uuid().optional(),
  providerAccountId: z
    .string()
    .regex(/^(?:|acct_[A-Za-z0-9]+)$/)
    .max(200)
    .optional(),
  providerPlatformAccountId: paymentRouting.shape.providerPlatformAccountId,
  destinationAccountId: paymentRouting.shape.destinationAccountId,
  settlementMerchantAccountId: paymentRouting.shape.settlementMerchantAccountId,
  id: z.string().trim().min(1).max(500),
  kind: z.enum([
    "subscription_period_paid",
    "subscription_period_failed",
    "subscription_cancelled",
  ]),
  providerRef: z.string().trim().min(1).max(500),
  occurredAt: z.string().datetime(),
  amountMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  currency: currency.optional(),
  periodStart: z.string().datetime().optional(),
  periodEnd: z.string().datetime().optional(),
  invoiceProviderRef: z.string().trim().min(1).max(500).optional(),
  paymentProviderRef: z.string().trim().min(1).max(500).optional(),
  subscriptionChargeReceiptId: z.uuid().optional(),
  providerChargeRef: z.string().min(1).max(500).optional(),
  subscriptionChargeObservationId: z.uuid().optional(),
  customerChargeVerified: z.boolean().optional(),
  merchantRouteVerified: z.boolean().optional(),
  observedApplicationFeeMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  applicationFeeCurrency: currency.optional(),
  applicationFeeMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
});

export const payoutEvent = z.object({
  providerAccountId: z
    .string()
    .regex(/^(?:|acct_[A-Za-z0-9]+)$/)
    .max(200)
    .optional(),
  providerPlatformAccountId: paymentRouting.shape.providerPlatformAccountId,
  destinationAccountId: paymentRouting.shape.destinationAccountId,
  settlementMerchantAccountId: paymentRouting.shape.settlementMerchantAccountId,
  id: z.string().trim().min(1).max(500),
  kind: z.enum([
    "payout_pending",
    "payout_in_transit",
    "payout_paid",
    "payout_failed",
    "payout_cancelled",
  ]),
  providerRef: z.string().trim().min(1).max(500),
  amountMinor: positiveMinor,
  currency,
  occurredAt: z.string().datetime(),
  expectedAt: z.string().datetime().optional(),
  statementRef: z.string().trim().min(1).max(500).optional(),
  failureReason: z.string().trim().min(1).max(1_000).optional(),
});

export const providerEvent = z.union([
  paymentEvent,
  refundEvent,
  disputeEvent,
  savedMethodEvent,
  payoutEvent,
  subscriptionBillingEvent,
]);

export function adapterFailure(error: unknown): never {
  if (error instanceof ServiceError) throw error;
  if (error instanceof AdapterError) {
    throw new ServiceError(
      error.code === "rate_limited"
        ? "rate_limited"
        : error.code === "invalid_request"
          ? "validation"
          : "conflict",
      error.message,
      error.code === "rate_limited" ? 30 : undefined,
    );
  }
  throw error;
}

export function sameInstanceUrl(value: string): string {
  let candidate: URL;
  let instance: URL;
  try {
    candidate = new URL(value);
    instance = new URL(env().APP_URL);
  } catch {
    throw new ServiceError("validation", "Checkout return addresses must be valid absolute URLs.");
  }
  if (candidate.origin !== instance.origin) {
    throw new ServiceError(
      "validation",
      "Checkout return addresses must stay on this Freeholder instance.",
    );
  }
  return candidate.toString();
}

export function paymentEventScope(
  event: { providerAccountId?: string; providerPlatformAccountId?: string },
  legacyOnly = false,
) {
  const legacy = and(
    isNull(merchantPaymentRoutes.paymentId),
    isNull(merchantAgreementPaymentRoutes.paymentId),
    isNull(merchantInvoicePaymentRoutes.paymentId),
    eq(
      sql<string>`coalesce(${paymentMerchantRoutes.providerAccountId}, '')`,
      event.providerAccountId ?? "",
    ),
  );
  if (legacyOnly || !event.providerPlatformAccountId) return legacy;
  return or(
    legacy,
    and(
      eq(
        sql<string>`coalesce(${invoiceMerchantCollections.providerPlatformAccountId}, ${merchantAgreementPaymentRoutes.providerPlatformAccountId}, ${invoiceMerchantScopes.providerPlatformAccountId})`,
        event.providerPlatformAccountId,
      ),
      eq(
        sql<string>`coalesce(${invoiceMerchantCollections.chargeAccountId}, ${merchantAgreementPaymentRoutes.chargeAccountId}, ${invoiceMerchantScopes.chargeAccountId}, '')`,
        event.providerAccountId ?? "",
      ),
    ),
  );
}

export async function paymentByEvent(
  tx: Tx,
  providerId: string,
  event: z.infer<typeof paymentEvent>,
) {
  const refs = [event.providerRef, event.checkoutRef].filter((value): value is string =>
    Boolean(value),
  );
  const filters = refs.flatMap((ref) => [
    eq(payments.providerRef, ref),
    eq(payments.providerCheckoutRef, ref),
  ]);
  if (event.paymentAttemptId) filters.push(eq(payments.id, event.paymentAttemptId));
  const query = () =>
    tx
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
      .leftJoin(
        merchantInvoicePaymentRoutes,
        eq(merchantInvoicePaymentRoutes.paymentId, payments.id),
      )
      .leftJoin(
        invoiceMerchantScopes,
        eq(invoiceMerchantScopes.invoiceId, merchantInvoicePaymentRoutes.invoiceId),
      );
  let rows = filters.length
    ? await query()
        .where(and(eq(payments.provider, providerId), paymentEventScope(event), or(...filters)))
        .limit(2)
    : [];
  if (
    rows.length === 0 &&
    event.invoiceId &&
    !event.providerPlatformAccountId &&
    !event.paymentAttemptId
  ) {
    // Historical invoice-only fallback never adopts a newly scoped charge.
    rows = await query()
      .where(
        and(
          eq(payments.provider, providerId),
          paymentEventScope(event, true),
          eq(payments.invoiceId, event.invoiceId),
          inArray(payments.status, ["created", "processing"]),
        ),
      )
      .orderBy(desc(payments.createdAt))
      .limit(2);
  }
  if (rows.length !== 1 || (event.paymentAttemptId && rows[0]?.id !== event.paymentAttemptId)) {
    throw new ServiceError(
      "conflict",
      rows.length === 0
        ? "The authenticated provider event arrived before its payment was ready; retry it."
        : "The provider event does not identify one original payment.",
    );
  }
  return rows[0]!;
}

export function assertMovement(
  payment: typeof payments.$inferSelect,
  event: { amountMinor?: number; currency?: string },
): void {
  if (event.amountMinor !== undefined && event.amountMinor !== payment.amountMinor) {
    throw new ServiceError(
      "conflict",
      "The authenticated provider amount does not match the payment ledger; settlement was refused.",
    );
  }
  if (event.currency !== undefined && event.currency !== payment.currency) {
    throw new ServiceError(
      "conflict",
      "The authenticated provider currency does not match the payment ledger; settlement was refused.",
    );
  }
}

export async function upsertProviderCustomer(
  tx: Tx,
  contactId: string,
  providerId: string,
  providerCustomerRef?: string,
  providerAccountId = "",
  providerPlatformAccountId?: string,
): Promise<boolean> {
  await lockContactIdentity(tx);
  const [contact] = await tx
    .select({ source: contacts.source })
    .from(contacts)
    .where(eq(contacts.id, contactId))
    .limit(1);
  if (!contact || contact.source === "privacy-erasure") return false;
  if (!providerCustomerRef) return true;
  const [created] = await tx
    .insert(paymentProviderCustomers)
    .values({
      contactId,
      provider: providerId,
      providerAccountId,
      providerPlatformAccountId: providerPlatformAccountId ?? null,
      providerCustomerRef,
    })
    .onConflictDoNothing()
    .returning({ id: paymentProviderCustomers.id });
  if (created) return true;
  const [existing] = await tx
    .select()
    .from(paymentProviderCustomers)
    .where(
      and(
        eq(paymentProviderCustomers.provider, providerId),
        originalProviderPlatform(
          paymentProviderCustomers.providerPlatformAccountId,
          providerPlatformAccountId,
        ),
        eq(paymentProviderCustomers.providerAccountId, providerAccountId),
        eq(paymentProviderCustomers.providerCustomerRef, providerCustomerRef),
      ),
    )
    .limit(1);
  if (existing && existing.contactId !== contactId) {
    throw new ServiceError(
      "conflict",
      "The payment provider customer is already linked to a different contact.",
    );
  }
  if (!existing)
    throw new ServiceError("conflict", "The payment provider customer could not be linked safely.");
  return true;
}

export async function resolveMethodContact(
  tx: Tx,
  providerId: string,
  explicitContactId?: string,
  providerCustomerRef?: string,
  providerAccountId = "",
  providerPlatformAccountId?: string,
): Promise<string | undefined> {
  if (explicitContactId && !providerAccountId) {
    const [contact] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(eq(contacts.id, explicitContactId))
      .limit(1);
    if (contact) return contact.id;
  }
  if (!providerCustomerRef) return undefined;
  const rows = await tx
    .select({ contactId: paymentProviderCustomers.contactId })
    .from(paymentProviderCustomers)
    .where(
      and(
        eq(paymentProviderCustomers.provider, providerId),
        originalProviderPlatform(
          paymentProviderCustomers.providerPlatformAccountId,
          providerPlatformAccountId,
        ),
        eq(paymentProviderCustomers.providerAccountId, providerAccountId),
        eq(paymentProviderCustomers.providerCustomerRef, providerCustomerRef),
      ),
    )
    .limit(2);
  return rows.length === 1 && (!explicitContactId || rows[0]!.contactId === explicitContactId)
    ? rows[0]!.contactId
    : undefined;
}

export async function persistMethod(
  tx: Tx,
  providerId: string,
  contactId: string,
  evidence: SavedPaymentMethodEvidence,
  kind: "saved_method_added" | "saved_method_removed",
  occurredAt: Date,
  providerAccountId = "",
  providerPlatformAccountId?: string,
): Promise<string> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`payment-method:${providerId}:${providerPlatformAccountId ?? ""}:${providerAccountId}:${evidence.providerRef}`}))`,
  );
  const [existing] = await tx
    .select()
    .from(paymentMethods)
    .where(
      and(
        eq(paymentMethods.provider, providerId),
        originalProviderPlatform(
          paymentMethods.providerPlatformAccountId,
          providerPlatformAccountId,
        ),
        eq(paymentMethods.providerAccountId, providerAccountId),
        eq(paymentMethods.providerMethodRef, evidence.providerRef),
      ),
    )
    .limit(1);
  if (existing && existing.contactId !== contactId) {
    throw new ServiceError(
      "conflict",
      "The saved payment method is already linked to a different contact.",
    );
  }
  if (existing && existing.providerStatusAt > occurredAt) return existing.id;
  const status = kind === "saved_method_added" ? ("active" as const) : ("revoked" as const);
  const values = {
    contactId,
    provider: providerId,
    providerAccountId,
    providerPlatformAccountId: providerPlatformAccountId ?? null,
    providerMethodRef: evidence.providerRef,
    providerCustomerRef: evidence.providerCustomerRef,
    kind: evidence.kind,
    label: evidence.label,
    brand: evidence.brand,
    last4: evidence.last4,
    expiryMonth: evidence.expiryMonth,
    expiryYear: evidence.expiryYear,
    status,
    consentSource: "provider_checkout",
    consentedAt: occurredAt,
    providerStatusAt: occurredAt,
    revokedAt: status === "revoked" ? occurredAt : null,
  };
  if (existing) {
    await tx.update(paymentMethods).set(values).where(eq(paymentMethods.id, existing.id));
    return existing.id;
  } else {
    const [created] = await tx
      .insert(paymentMethods)
      .values(values)
      .returning({ id: paymentMethods.id });
    return created!.id;
  }
}

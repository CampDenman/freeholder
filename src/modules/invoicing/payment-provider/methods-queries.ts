// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { paymentAdapter } from "@/adapters/payments";
import { LEDGER_PAYMENT_PROVIDER_IDS } from "@/adapters/payments/providers";
import { listed, row, timestamp, uuid } from "@/core/contract";
import {
  actorString,
  defineOrchestratedService,
  defineService,
  ServiceError,
} from "@/core/service";
import { invoiceRow, paymentMethodRow, paymentRow } from "../contract";
import { invoices, paymentMethods, payments } from "../schema";
import { initiatedBy } from "./refusals";
import { adapterFailure, idempotencyKey } from "./shared";

export const listSavedPaymentMethods = defineService({
  name: "invoicing.listSavedPaymentMethods",
  summary: "List masked, consented payment-method references for one contact.",
  kind: "query",
  permission: "scoped",
  input: z.object({
    contactId: z.string().uuid().optional(),
    includeRevoked: z.boolean().default(false),
    limit: z.number().int().min(1).max(1_000).default(200),
  }),
  output: listed(
    row({
      id: uuid,
      contactId: uuid,
      provider: z.string(),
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
      label: z.string(),
      brand: z.string().nullable(),
      last4: z.string().nullable(),
      expiryMonth: z.number().int().nullable(),
      expiryYear: z.number().int().nullable(),
      status: z.enum(["active", "revoked", "expired"]),
      consentedAt: timestamp,
      revokedAt: timestamp.nullable(),
      createdAt: timestamp,
      updatedAt: timestamp,
    }),
  ),
  handler: (input, ctx) =>
    ctx.tx
      .select({
        id: paymentMethods.id,
        contactId: paymentMethods.contactId,
        provider: paymentMethods.provider,
        kind: paymentMethods.kind,
        label: paymentMethods.label,
        brand: paymentMethods.brand,
        last4: paymentMethods.last4,
        expiryMonth: paymentMethods.expiryMonth,
        expiryYear: paymentMethods.expiryYear,
        status: paymentMethods.status,
        consentedAt: paymentMethods.consentedAt,
        revokedAt: paymentMethods.revokedAt,
        createdAt: paymentMethods.createdAt,
        updatedAt: paymentMethods.updatedAt,
      })
      .from(paymentMethods)
      .where(
        and(
          input.contactId ? eq(paymentMethods.contactId, input.contactId) : undefined,
          input.includeRevoked ? undefined : eq(paymentMethods.status, "active"),
        ),
      )
      .orderBy(desc(paymentMethods.createdAt))
      .limit(input.limit),
});

export const listPayments = defineService({
  name: "invoicing.listPayments",
  summary: "List payment attempts with their invoice and contact pointers.",
  kind: "query",
  permission: "scoped",
  input: z.object({
    invoiceId: z.string().uuid().optional(),
    provider: z.enum(LEDGER_PAYMENT_PROVIDER_IDS).optional(),
    status: z.enum(["created", "processing", "succeeded", "failed", "cancelled"]).optional(),
    limit: z.number().int().min(1).max(5_000).default(200),
  }),
  output: listed(
    z.object({
      payment: paymentRow,
      invoiceNumber: z.string().nullable(),
      contactId: uuid,
    }),
  ),
  handler: (input, ctx) =>
    ctx.tx
      .select({
        payment: payments,
        invoiceNumber: invoices.number,
        contactId: invoices.contactId,
      })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .where(
        and(
          input.invoiceId ? eq(payments.invoiceId, input.invoiceId) : undefined,
          input.provider ? eq(payments.provider, input.provider) : undefined,
          input.status ? eq(payments.status, input.status) : undefined,
        ),
      )
      .orderBy(desc(payments.createdAt))
      .limit(input.limit),
});

export const getPayment = defineService({
  name: "invoicing.getPayment",
  summary: "Read one payment attempt with its invoice pointer.",
  kind: "query",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: z.object({
    payment: paymentRow,
    invoice: invoiceRow,
  }),
  handler: async (input, ctx) => {
    const [row] = await ctx.tx
      .select({ payment: payments, invoice: invoices })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .where(eq(payments.id, input.id))
      .limit(1);
    if (!row) throw new ServiceError("not_found", "That payment is not here.");
    return row;
  },
});

export const savedPaymentMethodSource = defineService({
  name: "invoicing.savedPaymentMethodSource",
  summary: "Read one saved payment method before revoking it with its provider.",
  kind: "query",
  permission: "system",
  input: z.object({ id: z.string().uuid() }),
  output: paymentMethodRow.extend({
    providerAccountId: z.string().max(200),
    providerPlatformAccountId: z.string().max(200).nullable(),
  }),
  handler: async (input, ctx) => {
    const [method] = await ctx.tx
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.id, input.id))
      .limit(1);
    if (!method) throw new ServiceError("not_found", "That saved payment method is not here.");
    return method;
  },
});

export const applySavedPaymentMethodRevocation = defineService({
  name: "invoicing.applySavedPaymentMethodRevocation",
  summary: "Record that the provider revoked a saved payment method.",
  kind: "mutation",
  permission: "system",
  input: z.object({ id: z.string().uuid(), initiatedBy }),
  output: paymentMethodRow.strip(),
  handler: async (input, ctx) => {
    const [method] = await ctx.tx
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.id, input.id))
      .limit(1)
      .for("update");
    if (!method) throw new ServiceError("not_found", "That saved payment method is not here.");
    if (method.status === "revoked") return method;
    const now = new Date();
    const [updated] = await ctx.tx
      .update(paymentMethods)
      .set({ status: "revoked", revokedAt: now, providerStatusAt: now })
      .where(eq(paymentMethods.id, method.id))
      .returning();
    return updated!;
  },
});

/**
 * Provider revocation is idempotent under its key. A crash after the provider
 * answered leaves the method `active` here until a same-key retry or the
 * provider's `saved_method_removed` event records the revocation.
 */
export const revokeSavedPaymentMethod = defineOrchestratedService({
  name: "invoicing.revokeSavedPaymentMethod",
  summary: "Revoke a provider token and retain only masked revocation evidence.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  input: z.object({ id: z.string().uuid(), idempotencyKey }),
  output: paymentMethodRow.strip(),
  handler: async (input, caller) => {
    const system = { kind: "system", request: caller.request } as const;
    const method = await savedPaymentMethodSource.call({ id: input.id }, system);
    if (method.status === "revoked") return method;
    try {
      await paymentAdapter(method.provider).revokeSavedMethod({
        providerAccountId: method.providerAccountId || undefined,
        providerPlatformAccountId: method.providerPlatformAccountId ?? undefined,
        providerRef: method.providerMethodRef,
        idempotencyKey: input.idempotencyKey,
      });
    } catch (error) {
      return adapterFailure(error);
    }
    return applySavedPaymentMethodRevocation.call(
      { id: method.id, initiatedBy: actorString(caller) },
      system,
    );
  },
});

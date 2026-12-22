// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { captureInvoiceMarketPolicy } from "../market-policy";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { defineService, ServiceError } from "@/core/service";
import { invoiceBundle as invoiceBundleOutput, invoiceRow } from "../contract";
import { invoiceLines, invoices, payments, taxLines } from "../schema";
import { quoteTax } from "../tax/tax-service";
import { calculateInvoiceAmounts } from "../invoice-amounts";
import { prepareMerchantInvoiceTax, freezeMerchantInvoiceTax } from "../tax/merchant-tax-invoice";
import {
  address,
  allocateNumber,
  boundedObject,
  currency,
  idempotencyKey,
  invoiceBundle,
  lineInput,
  lock,
  minor,
  requestHash,
  stateEvent,
  taxChoice,
} from "./shared";

const createDraftInput = z.object({
  contactId: z.string().uuid(),
  currency,
  sourceType: z
    .enum([
      "order",
      "quote",
      "booking",
      "subscription",
      "manual",
      "deposit",
      "balance",
      "tip",
      "pay_what_you_want",
      "late_fee",
      "unlock",
      "ad_campaign",
      "event",
    ])
    .default("manual"),
  sourceId: z.string().trim().max(240).optional(),
  idempotencyKey,
  lines: z.array(lineInput).min(1).max(1_000),
  shippingMinor: minor.default(0),
  billingAddress: address.optional(),
  customerTaxId: z.string().trim().max(200).optional(),
  memo: z.string().trim().max(4_000).optional(),
  schedule: boundedObject.optional(),
  depositOfInvoiceId: z.string().uuid().optional(),
  dueAt: z.coerce.date().optional(),
  tax: taxChoice,
});

export const createDraftInvoice = defineService({
  name: "invoicing.createDraft",
  summary: "Create one idempotent draft with fixed-point lines and explicit tax treatment.",
  kind: "mutation",
  permission: "scoped",
  auditInputFields: [
    "contactId",
    "currency",
    "sourceType",
    "sourceId",
    "shippingMinor",
    "depositOfInvoiceId",
    "dueAt",
  ],
  input: createDraftInput,
  output: invoiceBundleOutput,
  handler: async (input, ctx) => {
    const hash = requestHash(input);
    await lock(ctx.tx, "invoice-idempotency", input.idempotencyKey);
    const [existing] = await ctx.tx
      .select({ id: invoices.id, requestHash: invoices.requestHash })
      .from(invoices)
      .where(eq(invoices.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing) {
      if (existing.requestHash !== hash) {
        throw new ServiceError(
          "conflict",
          "That invoice idempotency key was already used for different contents.",
        );
      }
      return invoiceBundle(ctx.tx, existing.id);
    }

    if (input.depositOfInvoiceId) {
      if (input.sourceType !== "balance") {
        throw new ServiceError(
          "validation",
          "Only a balance invoice can point to its deposit invoice.",
        );
      }
      const [deposit] = await ctx.tx
        .select()
        .from(invoices)
        .where(eq(invoices.id, input.depositOfInvoiceId))
        .limit(1);
      if (!deposit) throw new ServiceError("not_found", "That deposit invoice is not here.");
      if (deposit.sourceType !== "deposit") {
        throw new ServiceError(
          "validation",
          "A balance invoice must point to an invoice created as a deposit.",
        );
      }
      if (deposit.contactId !== input.contactId || deposit.currency !== input.currency) {
        throw new ServiceError(
          "validation",
          "A deposit and its balance must belong to the same contact and currency.",
        );
      }
    }

    const itemKeys = input.lines.map((_, index) => `line:${index}`);
    const taxInput = {
      currency: input.currency,
      contactId: input.contactId,
      items: input.lines.map((line, index) => ({
        id: itemKeys[index]!,
        quantityMicros: line.quantityMicros,
        unitAmountMinor: line.unitAmountMinor,
        discountMinor: line.discountMinor,
        category: line.taxCategoryCode,
        requiresShipping: line.requiresShipping,
      })),
      shippingMinor: input.shippingMinor,
    };
    const merchantTax =
      input.tax.mode === "merchant"
        ? await prepareMerchantInvoiceTax(
            {
              ...input,
              destination: input.tax.destination,
              expectedQuoteDigest: input.tax.quoteDigest,
            },
            ctx,
          )
        : null;
    const quote =
      merchantTax?.quote ??
      (input.tax.mode === "calculate"
        ? await ctx.call(quoteTax, {
            ...taxInput,
            origin: input.tax.origin,
            destination: input.tax.destination,
          })
        : {
            provider: "explicit_none" as const,
            currency: input.currency,
            lines: [],
            totalTaxMinor: 0,
            includedTaxMinor: 0,
            explanation: [input.tax.mode === "not_applicable" ? input.tax.reason : ""],
            zone: null,
          });
    const preDiscountQuote =
      merchantTax?.preDiscountQuote ??
      (input.tax.mode === "calculate" && quote.lines.some((line) => line.inclusive)
        ? await ctx.call(quoteTax, {
            ...taxInput,
            items: taxInput.items.map((line) => ({ ...line, discountMinor: 0 })),
            origin: input.tax.origin,
            destination: input.tax.destination,
          })
        : quote);

    const {
      calculatedLines,
      subtotalMinor,
      discountMinor,
      shippingMinor: netShippingMinor,
      taxMinor,
      totalMinor,
    } = calculateInvoiceAmounts(
      input.lines,
      input.shippingMinor,
      quote,
      preDiscountQuote,
      itemKeys,
    );
    const quoteDetails = quote as typeof quote & {
      registration?: { number: string | null };
      exemption?: { kind: string } | null;
      registrationNumbers?: Array<{ lineIndex: number; number: string | null }>;
      lineExemptions?: Array<{ lineIndex: number; kind: string }>;
    };
    const [invoice] = await ctx.tx
      .insert(invoices)
      .values({
        contactId: input.contactId,
        currency: input.currency,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        idempotencyKey: input.idempotencyKey,
        requestHash: hash,
        subtotalMinor,
        discountMinor,
        shippingMinor: netShippingMinor,
        taxMinor,
        taxZoneId: quote.zone?.id,
        totalMinor,
        billingAddress: input.billingAddress,
        customerTaxId: input.customerTaxId,
        requiredTaxLegend:
          quoteDetails.exemption?.kind === "reverse_charge"
            ? "Tax not charged — reverse charge applies."
            : input.tax.mode === "not_applicable"
              ? input.tax.reason
              : quote.totalTaxMinor === 0
                ? quote.explanation.join(" ").slice(0, 4_000)
                : undefined,
        memo: input.memo,
        schedule: input.schedule,
        depositOfInvoiceId: input.depositOfInvoiceId,
        dueAt: input.dueAt,
      })
      .returning();
    const savedLines = await ctx.tx
      .insert(invoiceLines)
      .values(
        calculatedLines.map((line) => ({
          invoiceId: invoice!.id,
          position: line.position,
          sourceType: line.input.sourceType,
          sourceId: line.input.sourceId,
          description: line.input.description,
          quantityMicros: line.input.quantityMicros,
          unitAmountMinor: line.input.unitAmountMinor,
          subtotalMinor: line.subtotalMinor,
          discountMinor: line.discountMinor,
          taxMinor: line.taxMinor,
          totalMinor: line.totalMinor,
          taxCategoryCode: line.input.taxCategoryCode,
          snapshot: line.input.snapshot,
        })),
      )
      .returning();
    const lineIdByKey = new Map(savedLines.map((line) => [itemKeys[line.position]!, line.id]));
    if (quote.lines.length) {
      await ctx.tx.insert(taxLines).values(
        quote.lines.map((line, lineIndex) => ({
          invoiceId: invoice!.id,
          invoiceLineId: line.itemId ? lineIdByKey.get(line.itemId) : undefined,
          kind:
            quoteDetails.lineExemptions?.some((row) => row.lineIndex === lineIndex) ||
            quoteDetails.exemption
              ? ("exemption" as const)
              : line.itemId
                ? ("item" as const)
                : ("shipping" as const),
          rateName: line.name,
          ratePpm: line.ratePartsPerMillion,
          taxableMinor: line.taxableMinor,
          amountMinor: line.taxMinor,
          jurisdiction: line.jurisdiction,
          registrationNumber:
            quoteDetails.registrationNumbers?.find((row) => row.lineIndex === lineIndex)?.number ??
            quoteDetails.registration?.number ??
            undefined,
          inclusive: line.inclusive,
          compound: line.compound,
          priority: line.priority,
          exemptionKind:
            quoteDetails.lineExemptions?.find((row) => row.lineIndex === lineIndex)?.kind ??
            quoteDetails.exemption?.kind,
          explanation: quote.explanation.join(" ").slice(0, 4_000),
        })),
      );
    }
    if (merchantTax) await freezeMerchantInvoiceTax(merchantTax, invoice!, savedLines, ctx);
    await stateEvent(ctx, "invoice", invoice!.id, null, "draft", "created");
    await ctx.emitTimeline({
      contactId: input.contactId,
      eventType: "invoice.created",
      subjectType: "invoice",
      subjectId: invoice!.id,
      payload: { currency: input.currency, totalMinor, sourceType: input.sourceType },
    });
    ctx.queueEvent("invoice.created", {
      invoiceId: invoice!.id,
      contactId: input.contactId,
      totalMinor,
      currency: input.currency,
    });
    ctx.setSubject("invoice", invoice!.id);
    return invoiceBundle(ctx.tx, invoice!.id);
  },
});

export const issueInvoice = defineService({
  name: "invoicing.issue",
  summary: "Allocate a gapless number and issue an immutable draft invoice.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ id: z.string().uuid(), dueAt: z.coerce.date().optional() }),
  output: invoiceBundleOutput,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "invoice", input.id);
    const [invoice] = await ctx.tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.id))
      .limit(1);
    if (!invoice) throw new ServiceError("not_found", "That invoice is not here.");
    if (invoice.status !== "draft") {
      if (invoice.number) return invoiceBundle(ctx.tx, invoice.id);
      throw new ServiceError("conflict", "Only a draft invoice can be issued.");
    }
    await ctx.callAsSystem(captureInvoiceMarketPolicy, { invoiceId: invoice.id });
    const number = await allocateNumber(ctx.tx, invoice.sequenceKey, "INV-");
    const issuedAt = new Date();
    const zero = invoice.totalMinor === 0;
    const [updated] = await ctx.tx
      .update(invoices)
      .set({
        number,
        status: zero ? "paid" : "sent",
        issuedAt,
        dueAt: input.dueAt ?? invoice.dueAt,
        ...(zero ? { paidAt: issuedAt } : {}),
      })
      .where(and(eq(invoices.id, invoice.id), eq(invoices.status, "draft")))
      .returning();
    if (!updated)
      throw new ServiceError("conflict", "That invoice changed while it was being issued.");
    await stateEvent(
      ctx,
      "invoice",
      updated.id,
      "draft",
      updated.status,
      zero ? "zero_total" : "issued",
    );
    await ctx.emitTimeline({
      contactId: updated.contactId,
      eventType: zero ? "invoice.paid" : "invoice.sent",
      subjectType: "invoice",
      subjectId: updated.id,
      payload: {
        number,
        currency: updated.currency,
        totalMinor: updated.totalMinor,
        sourceType: updated.sourceType,
      },
    });
    ctx.queueEvent(zero ? "invoice.paid" : "invoice.sent", {
      invoiceId: updated.id,
      contactId: updated.contactId,
      number,
    });
    if (zero && updated.sourceType === "unlock") {
      const { issueUnlock } = await import("@/core/entitlements/service");
      await ctx.callAsSystem(issueUnlock, {
        contactId: updated.contactId,
        invoiceId: updated.id,
        name: number,
        resource: { kind: "content", selector: updated.sourceId ?? updated.id },
      });
    }
    ctx.setSubject("invoice", updated.id);
    return invoiceBundle(ctx.tx, updated.id);
  },
});

export const markInvoiceViewed = defineService({
  name: "invoicing.markViewed",
  summary: "Record the first verified customer view of a sent invoice.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: invoiceRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "invoice", input.id);
    const [invoice] = await ctx.tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.id))
      .limit(1);
    if (!invoice) throw new ServiceError("not_found", "That invoice is not here.");
    if (invoice.status === "viewed" || invoice.viewedAt) return invoice;
    if (!["sent", "overdue", "partially_paid"].includes(invoice.status))
      throw new ServiceError("conflict", "Only an open invoice can be marked viewed.");
    const status = invoice.status === "sent" ? "viewed" : invoice.status;
    const [updated] = await ctx.tx
      .update(invoices)
      .set({ status, viewedAt: new Date() })
      .where(eq(invoices.id, invoice.id))
      .returning();
    if (status !== invoice.status)
      await stateEvent(ctx, "invoice", invoice.id, invoice.status, status);
    await ctx.emitTimeline({
      contactId: invoice.contactId,
      eventType: "invoice.viewed",
      subjectType: "invoice",
      subjectId: invoice.id,
      payload: { number: invoice.number },
    });
    ctx.queueEvent("invoice.viewed", { invoiceId: invoice.id, contactId: invoice.contactId });
    ctx.setSubject("invoice", invoice.id);
    return updated!;
  },
});

export const markInvoiceOverdue = defineService({
  name: "invoicing.markOverdue",
  summary: "Mark a due, unpaid issued invoice overdue without changing its balance.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ id: z.string().uuid(), asOf: z.coerce.date().default(() => new Date()) }),
  output: invoiceRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "invoice", input.id);
    const [invoice] = await ctx.tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.id))
      .limit(1);
    if (!invoice) throw new ServiceError("not_found", "That invoice is not here.");
    if (invoice.status === "overdue") return invoice;
    if (
      !inArrayValue(invoice.status, ["sent", "viewed", "partially_paid"]) ||
      !invoice.dueAt ||
      invoice.dueAt >= input.asOf
    ) {
      throw new ServiceError("conflict", "That invoice is not both unpaid and past due.");
    }
    const [updated] = await ctx.tx
      .update(invoices)
      .set({ status: "overdue" })
      .where(eq(invoices.id, invoice.id))
      .returning();
    await stateEvent(ctx, "invoice", invoice.id, invoice.status, "overdue", "past_due");
    ctx.queueEvent("invoice.overdue", { invoiceId: invoice.id, contactId: invoice.contactId });
    ctx.setSubject("invoice", invoice.id);
    return updated!;
  },
});

export function inArrayValue<T extends string>(value: string, choices: readonly T[]): value is T {
  return choices.includes(value as T);
}

export const voidInvoice = defineService({
  name: "invoicing.void",
  writeClass: "destructive",
  summary: "Void an unpaid invoice while retaining its issued number and audit trail.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  input: z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(1_000) }),
  output: invoiceRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "invoice", input.id);
    const [invoice] = await ctx.tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.id))
      .limit(1);
    if (!invoice) throw new ServiceError("not_found", "That invoice is not here.");
    if (invoice.status === "void") return invoice;
    if (
      invoice.status === "paid" ||
      invoice.status === "refunded" ||
      invoice.paidMinor > 0 ||
      invoice.creditedMinor > 0
    ) {
      throw new ServiceError(
        "conflict",
        "An invoice with real cash or applied original credit cannot be voided. Preserve and reconcile its actual consideration and credit promise.",
      );
    }
    const [activeAttempt] = await ctx.tx
      .select({ id: payments.id })
      .from(payments)
      .where(
        and(
          eq(payments.invoiceId, invoice.id),
          inArray(payments.status, ["created", "processing"]),
        ),
      )
      .limit(1);
    if (activeAttempt)
      throw new ServiceError(
        "conflict",
        "A payment attempt is still active. Reconcile or cancel it before voiding the invoice.",
      );
    const [updated] = await ctx.tx
      .update(invoices)
      .set({ status: "void", voidedAt: new Date() })
      .where(eq(invoices.id, invoice.id))
      .returning();
    await stateEvent(ctx, "invoice", invoice.id, invoice.status, "void", input.reason);
    await ctx.emitTimeline({
      contactId: invoice.contactId,
      eventType: "invoice.voided",
      subjectType: "invoice",
      subjectId: invoice.id,
      payload: { reason: input.reason },
    });
    ctx.queueEvent("invoice.voided", { invoiceId: invoice.id, contactId: invoice.contactId });
    ctx.setSubject("invoice", invoice.id);
    return updated!;
  },
});

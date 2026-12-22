// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { invoiceCreditApplications, invoiceCreditReservations } from "../credits/credit-application-schema";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { contacts } from "@/core/contacts/schema";
import { defineService, permits, ServiceError } from "@/core/service";
import { listed, uuid } from "@/core/contract";
import { invoiceBundle as invoiceBundleOutput, invoiceRow, paymentReceipt } from "../contract";
import { invoices, payments, refunds } from "../schema";
import { sumMinor } from "../money";
import { invoiceBundle } from "./shared";

const invoiceListRow = invoiceRow.extend({
  sequenceKey: z.string().optional(),
  idempotencyKey: z.string().optional(),
  requestHash: z.string().optional(),
});

export const listInvoices = defineService({
  name: "invoicing.list",
  summary: "List invoices by contact or lifecycle state.",
  kind: "query",
  permission: "scoped",
  // C8.11: the customer this asks about may ask it themselves. The
  // contract layer verifies the field is present and is their own contact
  // before the handler runs, so this widens what a customer can *see*
  // about themselves and nothing else.
  selfService: { contactField: "contactId" },
  input: z.object({
    contactId: z.string().uuid().optional(),
    status: z
      .enum(["draft", "sent", "viewed", "partially_paid", "paid", "overdue", "void", "refunded"])
      .optional(),
    limit: z.number().int().min(1).max(500).default(100),
  }),
  output: listed(invoiceListRow),
  handler: async (input, ctx): Promise<z.output<typeof invoiceListRow>[]> => {
    const staffRead = permits(ctx.actor, "scoped", "invoicing.list", "query");
    const filters = [
      input.contactId ? eq(invoices.contactId, input.contactId) : undefined,
      input.status ? eq(invoices.status, input.status) : undefined,
      staffRead
        ? undefined
        : and(ne(invoices.status, "draft"), sql`${invoices.issuedAt} is not null`),
    ].filter((value): value is NonNullable<typeof value> => Boolean(value));
    const found = await ctx.tx
      .select()
      .from(invoices)
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(desc(invoices.createdAt))
      .limit(input.limit);
    if (staffRead) return found;
    // Named projection: future provider/workflow columns must not silently
    // become customer-visible just because this shared query gains a column.
    return found.map((invoice) => ({
      id: invoice.id,
      contactId: invoice.contactId,
      number: invoice.number,
      sourceType: invoice.sourceType,
      sourceId: invoice.sourceId,
      status: invoice.status,
      currency: invoice.currency,
      subtotalMinor: invoice.subtotalMinor,
      discountMinor: invoice.discountMinor,
      shippingMinor: invoice.shippingMinor,
      taxMinor: invoice.taxMinor,
      taxZoneId: invoice.taxZoneId,
      totalMinor: invoice.totalMinor,
      paidMinor: invoice.paidMinor,
      creditedMinor: invoice.creditedMinor,
      refundedMinor: invoice.refundedMinor,
      billingAddress: invoice.billingAddress,
      customerTaxId: invoice.customerTaxId,
      requiredTaxLegend: invoice.requiredTaxLegend,
      memo: invoice.memo,
      schedule: invoice.schedule,
      depositOfInvoiceId: invoice.depositOfInvoiceId,
      dueAt: invoice.dueAt,
      issuedAt: invoice.issuedAt,
      viewedAt: invoice.viewedAt,
      paidAt: invoice.paidAt,
      voidedAt: invoice.voidedAt,
      createdAt: invoice.createdAt,
      updatedAt: invoice.updatedAt,
    }));
  },
});

export const getInvoice = defineService({
  name: "invoicing.get",
  summary: "Read one invoice with immutable lines, tax evidence, payments, refunds, and credits.",
  kind: "query",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: invoiceBundleOutput,
  handler: (input, ctx) => invoiceBundle(ctx.tx, input.id),
});

export const getPaymentReceipt = defineService({
  name: "invoicing.receipt",
  summary: "Build the stable receipt record for one successful payment.",
  kind: "query",
  permission: "scoped",
  input: z.object({ paymentId: z.string().uuid() }),
  output: paymentReceipt,
  handler: async (input, ctx) => {
    const [payment] = await ctx.tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.paymentId))
      .limit(1);
    if (!payment) throw new ServiceError("not_found", "That payment is not here.");
    if (payment.status !== "succeeded" || !payment.processedAt || !payment.providerRef) {
      throw new ServiceError("conflict", "A receipt exists only after payment succeeds.");
    }
    const bundle = await invoiceBundle(ctx.tx, payment.invoiceId);
    if (!bundle.invoice.number || !bundle.invoice.issuedAt) {
      throw new ServiceError("conflict", "That payment does not belong to an issued invoice.");
    }
    const [customer] = await ctx.tx
      .select({ id: contacts.id, name: contacts.name, email: contacts.email })
      .from(contacts)
      .where(eq(contacts.id, bundle.invoice.contactId))
      .limit(1);
    const paymentRefunds = bundle.refunds.filter(
      (refund) => refund.paymentId === payment.id && refund.status === "succeeded",
    );
    return {
      receiptNumber: `${bundle.invoice.number}-PAY-${payment.id.slice(0, 8).toUpperCase()}`,
      issuedAt: payment.processedAt,
      invoice: {
        id: bundle.invoice.id,
        number: bundle.invoice.number,
        issuedAt: bundle.invoice.issuedAt,
        currency: bundle.invoice.currency,
        totalMinor: bundle.invoice.totalMinor,
      },
      customer: customer ?? { id: bundle.invoice.contactId, name: null, email: null },
      payment: {
        id: payment.id,
        provider: payment.provider,
        providerRef: payment.providerRef,
        method: payment.method,
        amountMinor: payment.amountMinor,
        refundedMinor: payment.refundedMinor,
        netMinor: payment.amountMinor - payment.refundedMinor,
      },
      lines: bundle.lines,
      taxLines: bundle.taxLines,
      refunds: paymentRefunds,
      requiredTaxLegend: bundle.invoice.requiredTaxLegend,
    };
  },
});

export const reconcileMoney = defineService({
  name: "invoicing.reconciliation",
  summary: "Reconcile invoice and payment balances against successful money movements.",
  kind: "query",
  permission: "scoped",
  input: z.object({ limit: z.number().int().min(1).max(5_000).default(1_000) }),
  output: z.object({
    balanced: z.boolean(),
    checked: z.object({
      invoices: z.number().int(),
      payments: z.number().int(),
      refunds: z.number().int(),
      creditApplications: z.number().int(),
    }),
    discrepancies: listed(
      z.object({
        subjectType: z.enum(["invoice", "payment"]),
        subjectId: uuid,
        field: z.string(),
        recordedMinor: z.number().int(),
        calculatedMinor: z.number().int(),
      }),
    ),
  }),
  handler: async (input, ctx) => {
    const invoiceRows = await ctx.tx
      .select()
      .from(invoices)
      .orderBy(desc(invoices.createdAt))
      .limit(input.limit);
    const invoiceIds = invoiceRows.map((invoice) => invoice.id);
    const [paymentRows, refundRows] = invoiceIds.length
      ? await Promise.all([
          ctx.tx.select().from(payments).where(inArray(payments.invoiceId, invoiceIds)),
          ctx.tx.select().from(refunds).where(inArray(refunds.invoiceId, invoiceIds)),
        ])
      : [[], []];
    const appliedCredits = invoiceIds.length
      ? await ctx.tx
          .select({
            invoiceId: invoiceCreditApplications.invoiceId,
            amountMinor: invoiceCreditReservations.amountMinor,
          })
          .from(invoiceCreditApplications)
          .innerJoin(
            invoiceCreditReservations,
            eq(invoiceCreditReservations.id, invoiceCreditApplications.reservationId),
          )
          .where(inArray(invoiceCreditApplications.invoiceId, invoiceIds))
          .limit(5001)
      : [];
    if (appliedCredits.length > 5000)
      throw new ServiceError(
        "conflict",
        "Reconcile this bounded original credit inventory in a smaller exact invoice cohort.",
      );
    const discrepancies: Array<{
      subjectType: "invoice" | "payment";
      subjectId: string;
      field: string;
      recordedMinor: number;
      calculatedMinor: number;
    }> = [];
    for (const invoice of invoiceRows) {
      const calculatedPaid = sumMinor(
        paymentRows
          .filter((payment) => payment.invoiceId === invoice.id && payment.status === "succeeded")
          .map((payment) => payment.amountMinor),
        "Reconciled invoice payments",
      );
      const calculatedRefunded = sumMinor(
        refundRows
          .filter((refund) => refund.invoiceId === invoice.id && refund.status === "succeeded")
          .map((refund) => refund.amountMinor),
        "Reconciled invoice refunds",
      );
      const calculatedCredited = sumMinor(
        appliedCredits.filter((row) => row.invoiceId === invoice.id).map((row) => row.amountMinor),
        "Reconciled original applied credit",
      );
      if (invoice.creditedMinor !== calculatedCredited)
        discrepancies.push({
          subjectType: "invoice",
          subjectId: invoice.id,
          field: "creditedMinor",
          recordedMinor: invoice.creditedMinor,
          calculatedMinor: calculatedCredited,
        });
      if (invoice.paidMinor !== calculatedPaid) {
        discrepancies.push({
          subjectType: "invoice",
          subjectId: invoice.id,
          field: "paidMinor",
          recordedMinor: invoice.paidMinor,
          calculatedMinor: calculatedPaid,
        });
      }
      if (invoice.refundedMinor !== calculatedRefunded) {
        discrepancies.push({
          subjectType: "invoice",
          subjectId: invoice.id,
          field: "refundedMinor",
          recordedMinor: invoice.refundedMinor,
          calculatedMinor: calculatedRefunded,
        });
      }
    }
    for (const payment of paymentRows) {
      const calculatedRefunded = sumMinor(
        refundRows
          .filter((refund) => refund.paymentId === payment.id && refund.status === "succeeded")
          .map((refund) => refund.amountMinor),
        "Reconciled payment refunds",
      );
      if (payment.refundedMinor !== calculatedRefunded) {
        discrepancies.push({
          subjectType: "payment",
          subjectId: payment.id,
          field: "refundedMinor",
          recordedMinor: payment.refundedMinor,
          calculatedMinor: calculatedRefunded,
        });
      }
    }
    return {
      balanced: discrepancies.length === 0,
      checked: {
        invoices: invoiceRows.length,
        payments: paymentRows.length,
        refunds: refundRows.length,
        creditApplications: appliedCredits.length,
      },
      discrepancies,
    };
  },
});

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Transaction-safe invoice, payment, refund, and credit-note state machines.

import { createHash } from "node:crypto";
import { captureInvoiceMarketPolicy, getInvoiceMarketPolicy } from "./market-policy";
import { captureOriginalMerchantRefund } from "./merchant-refund-capture";
import { lockMerchantRefundCash } from "./merchant-refund-origin";
import { allowOriginalMerchantRefundWrites } from "./merchant-refund-store";
import { merchantRefundRequests } from "./merchant-refund-schema";
import type { LegacyBankStatus } from "./legacy-bank-current-proof";
import { legacyBankCurrentReceipts, legacyBankReadFacts } from "./legacy-bank-read-schema";
import { assertLegacyBankRefundCapacity, legacyRefundBankState } from "./legacy-bank-current-state";
import { merchantRefundCurrentReceipts } from "./merchant-refund-current-schema";
import {
  assertOriginalMerchantRefundResult,
  assertOriginalMerchantRefundStart,
  retireOriginalMerchantRefund,
} from "./merchant-refund-core-guards";
import { queueMerchantFeeReconciliation } from "./merchant-fee-service";
import { reserveMerchantCharge } from "./merchant-charge";
import { lockControlledOrdinaryCollectionParent } from "./controlled-ordinary-collection-parent";
import { requireControlledOrdinaryCollectionAuthority } from "./controlled-ordinary-collection-authority";
import { commercialPaymentRecorded, commercialRefundRecorded } from "./commercial-attestations";
import { exportControlledFinancialHistory } from "./controlled-provider-financial-witness";
import { exportProrationMoney } from "./proration-money-export";
import {
  exportProrationCardHistory,
  subscriptionProrationCardWitnesses,
} from "@/modules/subscriptions/proration-card-witnesses";
import { assertFinancialExportBound } from "./financial-export-bound";
import { invoiceCreditApplications, invoiceCreditReservations } from "./credit-application-schema";
import { isHostedPaymentProvider } from "@/adapters/payments/providers";
import { assertLegacyRefundRelease, refundReservationMarker } from "./legacy-refund-dispatch";
import { and, asc, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { registerContactReference, type ContactReference } from "@/core/contacts/service";
import { lockContactFinancialUndo } from "./contact-undo-financial-lock";
import { contacts } from "@/core/contacts/schema";
import { eraseBuyerMoneySource } from "./buyer-money-erasure";
import { registerContactPrivacySource } from "@/core/privacy/service";
import { clipSnippet, matchesIlike, registerSearchSource } from "@/core/search/registry";
import {
  actorString,
  defineService,
  permits,
  ServiceError,
  type ServiceContext,
  type Tx,
} from "@/core/service";
import { listed, uuid } from "@/core/contract";
import { exportAgreementFeeHistory } from "./agreement-fee-witnesses";
import { captureAgreementFeeCashAssignment } from "./agreement-fee-store";
import { invoiceOutstanding, invoiceSettled } from "./invoice-balance";
import {
  creditNoteRow,
  invoiceBundle as invoiceBundleOutput,
  invoiceRow,
  paymentReceipt,
  paymentRow,
  refundRow,
} from "./contract";
import {
  creditNoteLines,
  creditNotes,
  invoiceLines,
  invoiceSequences,
  invoices,
  moneyStateEvents,
  paymentMethods,
  paymentProviderCustomers,
  payments,
  paymentMerchantRoutes,
  refunds,
  taxExemptions,
  taxLines,
} from "./schema";
import { sumMinor } from "./money";
import { quoteTax } from "./tax-service";
import { calculateInvoiceAmounts } from "./invoice-amounts";
import { prepareMerchantInvoiceTax, freezeMerchantInvoiceTax } from "./merchant-tax-invoice";
import { allowMerchantTaxWrites } from "./merchant-tax-store";
import {
  captureMerchantPaymentRequest,
  assertMerchantPaymentTerminal,
  assertInvoiceMerchantCreatorsQuiesced,
} from "./merchant-payment-request";
import {
  invoiceMerchantDependencyFingerprints,
  exportMerchantRecoveryHistory,
} from "./merchant-payment-dependencies";
import { allocateSettledPayment } from "./payment-plan-ledger";

const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/);
const minor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const positiveMinor = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const quantityMicros = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const idempotencyKey = z.string().trim().min(1).max(240);
const boundedObject = z.record(z.string().min(1).max(100), z.unknown()).refine((value) => {
  try {
    return JSON.stringify(value).length <= 65_536;
  } catch {
    return false;
  }
}, "Metadata must be JSON and no larger than 64 KiB.");
const address = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  street1: z.string().trim().min(1).max(300).optional(),
  street2: z.string().trim().max(300).optional(),
  city: z.string().trim().max(200).optional(),
  region: z.string().trim().toUpperCase().max(100).optional(),
  postalCode: z.string().trim().toUpperCase().max(30).optional(),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
});
const taxAddress = address.pick({ city: true, region: true, postalCode: true, country: true });
const lineInput = z.object({
  sourceType: z.string().trim().max(80).optional(),
  sourceId: z.string().trim().max(240).optional(),
  description: z.string().trim().min(1).max(1_000),
  quantityMicros,
  unitAmountMinor: minor,
  discountMinor: minor.default(0),
  taxCategoryCode: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/)
    .max(80)
    .default("standard"),
  requiresShipping: z.boolean().default(false),
  snapshot: boundedObject.default({}),
});
const taxChoice = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("merchant"),
    destination: taxAddress,
    quoteDigest: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
  z.object({
    mode: z.literal("calculate"),
    origin: taxAddress,
    destination: taxAddress,
  }),
  z.object({
    mode: z.literal("not_applicable"),
    reason: z.string().trim().min(3).max(1_000),
  }),
]);

function canonical(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function requestHash(value: unknown): string {
  return createHash("sha256").update(canonical(value), "utf8").digest("hex");
}

async function lock(tx: Tx, kind: string, id: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${kind}:${id}`}))`);
}

async function stateEvent(
  ctx: ServiceContext,
  subjectType:
    | "invoice"
    | "payment"
    | "refund"
    | "credit_note"
    | "dispute"
    | "payment_plan"
    | "payout",
  subjectId: string,
  fromState: string | null,
  toState: string,
  reason?: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await ctx.tx.insert(moneyStateEvents).values({
    subjectType,
    subjectId,
    fromState,
    toState,
    reason,
    actor: actorString(ctx.actor),
    metadata,
  });
}

async function allocateNumber(tx: Tx, key: string, prefix: string): Promise<string> {
  await tx
    .insert(invoiceSequences)
    .values({ key, prefix, nextValue: 1, padding: 6 })
    .onConflictDoNothing();
  const [sequence] = await tx
    .select()
    .from(invoiceSequences)
    .where(eq(invoiceSequences.key, key))
    .for("update");
  if (!sequence) throw new Error(`Invoice sequence ${key} disappeared.`);
  await tx
    .update(invoiceSequences)
    .set({ nextValue: sequence.nextValue + 1 })
    .where(eq(invoiceSequences.key, key));
  return `${sequence.prefix}${String(sequence.nextValue).padStart(sequence.padding, "0")}`;
}

async function invoiceBundle(tx: Tx, id: string) {
  const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, id)).limit(1);
  if (!invoice) throw new ServiceError("not_found", "That invoice is not here.");
  const [lines, taxes, invoicePayments, invoiceRefunds, notes] = await Promise.all([
    tx
      .select()
      .from(invoiceLines)
      .where(eq(invoiceLines.invoiceId, id))
      .orderBy(asc(invoiceLines.position)),
    tx.select().from(taxLines).where(eq(taxLines.invoiceId, id)).orderBy(asc(taxLines.priority)),
    tx.select().from(payments).where(eq(payments.invoiceId, id)).orderBy(asc(payments.createdAt)),
    tx.select().from(refunds).where(eq(refunds.invoiceId, id)).orderBy(asc(refunds.createdAt)),
    tx
      .select()
      .from(creditNotes)
      .where(eq(creditNotes.invoiceId, id))
      .orderBy(asc(creditNotes.createdAt)),
  ]);
  return {
    invoice,
    lines,
    taxLines: taxes,
    payments: invoicePayments,
    refunds: invoiceRefunds,
    creditNotes: notes,
  };
}

interface PointerRow {
  id: string;
  contactId: string;
  fingerprint?: string;
}

function registerPointer(
  table: "invoices" | "tax_exemptions" | "payment_provider_customers" | "payment_methods",
  selectRows: (tx: Tx, ids: string[]) => Promise<PointerRow[] | null>,
  repointRows: (tx: Tx, from: string, to: string) => Promise<unknown>,
): void {
  const prepareUndo: NonNullable<ContactReference["prepareUndo"]> = async (
    tx,
    beforeState,
    afterState,
    duplicateId,
    survivingId,
  ) => {
    const schema = z.array(
      z.object({
        id: z.string().uuid(),
        contactId: z.string().uuid(),
        fingerprint: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
      }),
    );
    const before = schema.parse(beforeState);
    const after = schema.parse(afterState);
    const current = await selectRows(tx, [duplicateId, survivingId]);
    const currentById = new Map(current?.map((row) => [row.id, row]) ?? []);
    if (
      current === null ||
      current.length !== after.length ||
      after.some(
        (row) =>
          currentById.get(row.id)?.contactId !== row.contactId ||
          currentById.get(row.id)?.fingerprint !== row.fingerprint,
      )
    ) {
      throw new ServiceError(
        "conflict",
        `A ${table.replaceAll("_", " ")} record changed after this merge. Leave the merge in place or restore that record first.`,
      );
    }
    const movedIds = before.filter((row) => row.contactId === duplicateId).map((row) => row.id);

    return async () => {
      if (movedIds.length === 0) return;
      if (table === "invoices") {
        await tx
          .update(invoices)
          .set({ contactId: duplicateId })
          .where(inArray(invoices.id, movedIds));
      } else if (table === "tax_exemptions") {
        await allowMerchantTaxWrites(tx);
        await tx
          .update(taxExemptions)
          .set({ contactId: duplicateId })
          .where(inArray(taxExemptions.id, movedIds));
      } else if (table === "payment_provider_customers") {
        await tx
          .update(paymentProviderCustomers)
          .set({ contactId: duplicateId })
          .where(inArray(paymentProviderCustomers.id, movedIds));
      } else {
        await tx
          .update(paymentMethods)
          .set({ contactId: duplicateId })
          .where(inArray(paymentMethods.id, movedIds));
      }
    };
  };
  registerContactReference({
    table,
    repoint: repointRows,
    captureForUndo: async (tx, duplicateId, survivingId) => {
      const state = await selectRows(tx, [duplicateId, survivingId]);
      return {
        state: state ?? [],
        undoable: state !== null,
        ...(state === null
          ? { blocker: "Original invoice financial dependencies exceed the bounded undo limit." }
          : {}),
      };
    },
    lockForUndo: lockContactFinancialUndo,
    prepareUndo,
    restoreAfterUndo: async (tx, beforeState, afterState, duplicateId, survivingId) => {
      await lockContactFinancialUndo(tx, duplicateId, survivingId);
      await (
        await prepareUndo(tx, beforeState, afterState, duplicateId, survivingId)
      )();
    },
  });
}

registerPointer(
  "invoices",
  async (tx, ids) => {
    const rows = await tx
      .select({ id: invoices.id, contactId: invoices.contactId })
      .from(invoices)
      .where(inArray(invoices.contactId, ids))
      .orderBy(asc(invoices.id))
      .limit(5001);
    if (rows.length > 5000) return null;
    const fingerprints = await invoiceMerchantDependencyFingerprints(
      tx,
      rows.map((row) => row.id),
    );
    return fingerprints === null
      ? null
      : rows.map((row) => ({
          ...row,
          ...(fingerprints.has(row.id) ? { fingerprint: fingerprints.get(row.id)! } : {}),
        }));
  },
  (tx, from, to) => tx.update(invoices).set({ contactId: to }).where(eq(invoices.contactId, from)),
);
registerPointer(
  "tax_exemptions",
  (tx, ids) =>
    tx
      .select({ id: taxExemptions.id, contactId: taxExemptions.contactId })
      .from(taxExemptions)
      .where(inArray(taxExemptions.contactId, ids)),
  async (tx, from, to) => {
    await allowMerchantTaxWrites(tx);
    return tx.update(taxExemptions).set({ contactId: to }).where(eq(taxExemptions.contactId, from));
  },
);
registerPointer(
  "payment_provider_customers",
  (tx, ids) =>
    tx
      .select({ id: paymentProviderCustomers.id, contactId: paymentProviderCustomers.contactId })
      .from(paymentProviderCustomers)
      .where(inArray(paymentProviderCustomers.contactId, ids)),
  (tx, from, to) =>
    tx
      .update(paymentProviderCustomers)
      .set({ contactId: to })
      .where(eq(paymentProviderCustomers.contactId, from)),
);
registerPointer(
  "payment_methods",
  (tx, ids) =>
    tx
      .select({ id: paymentMethods.id, contactId: paymentMethods.contactId })
      .from(paymentMethods)
      .where(inArray(paymentMethods.contactId, ids)),
  (tx, from, to) =>
    tx.update(paymentMethods).set({ contactId: to }).where(eq(paymentMethods.contactId, from)),
);

registerSearchSource({
  kind: "invoice",
  readService: "invoicing.list",
  module: "invoicing",
  tables: ["invoices"],
  search: async ({ tx, pattern, limit }) => {
    const rows = await tx
      .select({
        id: invoices.id,
        number: invoices.number,
        memo: invoices.memo,
        contactId: invoices.contactId,
      })
      .from(invoices)
      .where(or(matchesIlike(invoices.number, pattern), matchesIlike(invoices.memo, pattern)))
      .orderBy(desc(invoices.updatedAt))
      .limit(limit);
    return rows.map((row) => ({
      kind: "invoice",
      id: row.id,
      title: row.number ?? clipSnippet(row.memo) ?? "Invoice",
      href: `/admin/invoices/${row.id}`,
      snippet: clipSnippet(row.memo),
      contactId: row.contactId,
      module: "invoicing",
    }));
  },
});

registerContactPrivacySource({
  scope: "commerce.money",
  retentionScopes: ["subscriptions.agreements"],
  tables: [
    "invoices",
    "tax_exemptions",
    "payment_provider_customers",
    "payment_methods",
    "merchant_payment_requests",
    "merchant_payment_dispatches",
    "merchant_payment_creation_refusals",
    "merchant_payment_retirement_acks",
    "merchant_payment_terminal_receipts",
    "merchant_payment_observations",
    "merchant_fee_refunds",
    "merchant_fee_observations",
    "commercial_payment_attestations",
    "commercial_refund_attestations",
    "commercial_fee_attestations",
    "invoice_credit_funding",
    "invoice_credit_reservations",
    "invoice_credit_applications",
    "invoice_credit_releases",
    "agreement_fee_duties",
    "agreement_fee_credit_assignments",
    "agreement_fee_cash_assignments",
    "agreement_fee_eligibility",
    "agreement_fee_remittances",
    "subscription_proration_payment_protocols",
    "subscription_proration_card_mandates",
    "subscription_proration_card_attempts",
    "subscription_proration_card_jobs",
    "subscription_proration_card_reads",
    "subscription_proration_card_read_finishes",
    "subscription_proration_card_read_stops",
  ],
  exportData: async (tx, contactId) => {
    const owned = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(eq(invoices.contactId, contactId))
      .orderBy(invoices.id)
      .limit(5001);
    const ids = owned.map((row) => row.id);
    assertFinancialExportBound({ invoices: owned });
    const bundles = await Promise.all(ids.map((id) => invoiceBundle(tx, id)));
    const card = await subscriptionProrationCardWitnesses(tx, ids);
    if (card.incomplete)
      throw new ServiceError(
        "conflict",
        "Restore the complete bounded original payment-caller history before issuing the subject archive.",
      );
    const controlled = await exportControlledFinancialHistory(tx, { invoiceIds: ids });
    const families = {
      ...(controlled.selected.entries.length
        ? { originalControlledProvider: controlled.exported }
        : {}),
      merchantRecovery: await exportMerchantRecoveryHistory(tx, ids),
      originalCreditAndExternalMoney: await exportProrationMoney(tx, ids),
      originalCommissionAssignments: await exportAgreementFeeHistory(tx, ids),
      originalPaymentCallers: exportProrationCardHistory(card),
      taxExemptions: await tx
        .select()
        .from(taxExemptions)
        .where(eq(taxExemptions.contactId, contactId)),
      paymentProviderCustomers: await tx
        .select()
        .from(paymentProviderCustomers)
        .where(eq(paymentProviderCustomers.contactId, contactId)),
      paymentMethods: await tx
        .select()
        .from(paymentMethods)
        .where(eq(paymentMethods.contactId, contactId)),
    };
    // Count every actual family together: independent per-helper limits do
    // not bound a subject archive containing several complete histories.
    assertFinancialExportBound(
      families,
      ...bundles.map(({ invoice, ...children }) => ({ invoice: [invoice], ...children })),
    );
    return { invoices: bundles, ...families };
  },
  erase: eraseBuyerMoneySource,
});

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

function inArrayValue<T extends string>(value: string, choices: readonly T[]): value is T {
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
      const { merchantPaymentRoutes } = await import("./merchant-collection-schema");
      await ctx.tx
        .insert(merchantPaymentRoutes)
        .values({
          paymentId: created!.id,
          allocationId: routing.merchantAllocationId,
          applicationFeeMinor: routing.applicationFeeMinor,
        });
    } else if (routing.invoiceScopeId) {
      const { merchantInvoicePaymentRoutes } = await import("./merchant-invoice-scope-schema");
      await ctx.tx
        .insert(merchantInvoicePaymentRoutes)
        .values({
          paymentId: created!.id,
          invoiceId: routing.invoiceScopeId,
          applicationFeeMinor: routing.applicationFeeMinor,
        });
    } else if ("agreementSubscriptionId" in routing && routing.agreementSubscriptionId) {
      const { merchantAgreementPaymentRoutes } = await import("./merchant-agreement-schema");
      await ctx.tx
        .insert(merchantAgreementPaymentRoutes)
        .values({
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
      await ctx.tx
        .insert(paymentMerchantRoutes)
        .values({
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

const creditLine = z.object({
  invoiceLineId: z.string().uuid().optional(),
  description: z.string().trim().min(1).max(1_000),
  quantityMicros,
  subtotalMinor: minor,
  taxMinor: minor.default(0),
});

export const createCreditNote = defineService({
  name: "invoicing.createCreditNote",
  summary: "Create an idempotent draft credit note bounded by the original invoice.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  input: z.object({
    invoiceId: z.string().uuid(),
    idempotencyKey,
    reason: z.string().trim().min(3).max(1_000),
    lines: z.array(creditLine).min(1).max(1_000),
  }),
  output: creditNoteRow,
  handler: async (input, ctx) => {
    const hash = requestHash(input);
    await lock(ctx.tx, "credit-idempotency", input.idempotencyKey);
    const [duplicate] = await ctx.tx
      .select()
      .from(creditNotes)
      .where(eq(creditNotes.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (duplicate) {
      if (duplicate.requestHash !== hash)
        throw new ServiceError(
          "conflict",
          "That credit-note idempotency key was already used for different contents.",
        );
      return duplicate;
    }
    await lock(ctx.tx, "invoice", input.invoiceId);
    const [invoice] = await ctx.tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.invoiceId))
      .limit(1);
    if (!invoice) throw new ServiceError("not_found", "That invoice is not here.");
    if (invoice.status === "draft" || invoice.status === "void")
      throw new ServiceError(
        "conflict",
        "Only an issued, non-void invoice can receive a credit note.",
      );
    const originalLines = await ctx.tx
      .select()
      .from(invoiceLines)
      .where(eq(invoiceLines.invoiceId, invoice.id));
    const originalById = new Map(originalLines.map((line) => [line.id, line]));
    for (const line of input.lines) {
      if (line.invoiceLineId && !originalById.has(line.invoiceLineId)) {
        throw new ServiceError("validation", "A credit line points outside this invoice.");
      }
    }
    const subtotalMinor = sumMinor(
      input.lines.map((line) => line.subtotalMinor),
      "Credit subtotal",
    );
    const taxMinor = sumMinor(
      input.lines.map((line) => line.taxMinor),
      "Credit tax",
    );
    const totalMinor = sumMinor([subtotalMinor, taxMinor], "Credit total");
    const prior = await ctx.tx
      .select({ totalMinor: creditNotes.totalMinor })
      .from(creditNotes)
      .where(and(eq(creditNotes.invoiceId, invoice.id), ne(creditNotes.status, "void")));
    if (
      sumMinor([...prior.map((row) => row.totalMinor), totalMinor], "Total invoice credits") >
      invoice.totalMinor
    ) {
      throw new ServiceError(
        "validation",
        "Credit notes cannot exceed the original invoice total.",
      );
    }
    const [created] = await ctx.tx
      .insert(creditNotes)
      .values({
        invoiceId: invoice.id,
        idempotencyKey: input.idempotencyKey,
        requestHash: hash,
        currency: invoice.currency,
        reason: input.reason,
        subtotalMinor,
        taxMinor,
        totalMinor,
      })
      .returning();
    await ctx.tx.insert(creditNoteLines).values(
      input.lines.map((line, position) => ({
        creditNoteId: created!.id,
        invoiceLineId: line.invoiceLineId,
        position,
        description: line.description,
        quantityMicros: line.quantityMicros,
        subtotalMinor: line.subtotalMinor,
        taxMinor: line.taxMinor,
        totalMinor: sumMinor([line.subtotalMinor, line.taxMinor], "Credit line total"),
      })),
    );
    await stateEvent(ctx, "credit_note", created!.id, null, "draft", input.reason);
    ctx.queueEvent("creditNote.created", {
      creditNoteId: created!.id,
      invoiceId: invoice.id,
      contactId: invoice.contactId,
    });
    ctx.setSubject("creditNote", created!.id);
    return created!;
  },
});

export const issueCreditNote = defineService({
  name: "invoicing.issueCreditNote",
  summary: "Allocate a gapless credit-note number and freeze its draft.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  input: z.object({ id: z.string().uuid() }),
  output: creditNoteRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "credit-note", input.id);
    const [note] = await ctx.tx
      .select()
      .from(creditNotes)
      .where(eq(creditNotes.id, input.id))
      .limit(1);
    if (!note) throw new ServiceError("not_found", "That credit note is not here.");
    if (note.status === "issued") return note;
    if (note.status !== "draft")
      throw new ServiceError("conflict", "Only a draft credit note can be issued.");
    const number = await allocateNumber(ctx.tx, note.sequenceKey, "CN-");
    const [updated] = await ctx.tx
      .update(creditNotes)
      .set({ status: "issued", number, issuedAt: new Date() })
      .where(eq(creditNotes.id, note.id))
      .returning();
    await stateEvent(ctx, "credit_note", note.id, "draft", "issued");
    const [invoice] = await ctx.tx
      .select({ contactId: invoices.contactId })
      .from(invoices)
      .where(eq(invoices.id, note.invoiceId));
    ctx.queueEvent("creditNote.issued", {
      creditNoteId: note.id,
      invoiceId: note.invoiceId,
      contactId: invoice?.contactId,
      number,
    });
    ctx.setSubject("creditNote", note.id);
    return updated!;
  },
});

/** Automatic provider reconciliation is narrower than an owner's credit UI. */
export const reconcilePluginRefund = defineService({
  name: "invoicing.reconcilePluginRefund",
  summary: "Record a provider refund credit only on that plugin's imported invoice.",
  kind: "mutation",
  permission: "system",
  external: false,
  pluginAccess: "manage",
  input: z.object({
    invoiceId: z.string().uuid(),
    refundRef: z.string().min(1).max(500),
    amountMinor: positiveMinor,
    currency: z.string().regex(/^[A-Z]{3}$/),
    reason: z.string().trim().min(3).max(1_000),
  }),
  output: creditNoteRow,
  handler: async (input, ctx) => {
    if (ctx.actor.kind !== "plugin")
      throw new ServiceError(
        "permission",
        "Only an importing plugin can reconcile its own provider refund.",
      );
    const [invoice] = await ctx.tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.invoiceId))
      .limit(1);
    if (
      !invoice ||
      invoice.sourceType !== "order" ||
      !invoice.sourceId?.startsWith(`${ctx.actor.name}:`)
    ) {
      throw new ServiceError(
        "permission",
        "A plugin can credit only its own imported order invoice.",
      );
    }
    if (input.currency !== invoice.currency)
      throw new ServiceError(
        "validation",
        "The provider refund currency must match its imported invoice.",
      );
    const identity = createHash("sha256")
      .update(JSON.stringify([ctx.actor.name, invoice.id, input.refundRef]))
      .digest("hex");
    const note = await ctx.callAsSystem(createCreditNote, {
      invoiceId: invoice.id,
      idempotencyKey: `plugin-refund:${identity}`,
      reason: input.reason,
      lines: [
        {
          description: input.reason,
          quantityMicros: 1_000_000,
          subtotalMinor: input.amountMinor,
          taxMinor: 0,
        },
      ],
    });
    return ctx.callAsSystem(issueCreditNote, { id: note.id });
  },
});

export const voidCreditNote = defineService({
  name: "invoicing.voidCreditNote",
  writeClass: "destructive",
  summary: "Void an issued credit note without deleting its legal number or history.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  input: z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(1_000) }),
  output: creditNoteRow,
  handler: async (input, ctx) => {
    await lock(ctx.tx, "credit-note", input.id);
    const [note] = await ctx.tx
      .select()
      .from(creditNotes)
      .where(eq(creditNotes.id, input.id))
      .limit(1);
    if (!note) throw new ServiceError("not_found", "That credit note is not here.");
    if (note.status === "void") return note;
    if (note.status !== "issued")
      throw new ServiceError("conflict", "Issue this credit note before voiding it.");
    const [updated] = await ctx.tx
      .update(creditNotes)
      .set({ status: "void", voidedAt: new Date() })
      .where(eq(creditNotes.id, note.id))
      .returning();
    await stateEvent(ctx, "credit_note", note.id, "issued", "void", input.reason);
    ctx.queueEvent("creditNote.voided", { creditNoteId: note.id, invoiceId: note.invoiceId });
    ctx.setSubject("creditNote", note.id);
    return updated!;
  },
});

export default [
  listInvoices,
  getInvoice,
  getPaymentReceipt,
  reconcileMoney,
  createDraftInvoice,
  issueInvoice,
  markInvoiceViewed,
  markInvoiceOverdue,
  voidInvoice,
  createPayment,
  startPayment,
  failPayment,
  cancelPayment,
  settlePayment,
  createRefund,
  reserveRefundBatch,
  startRefund,
  failRefund,
  cancelRefund,
  settleRefund,
  applyCurrentMerchantRefundState,
  applyLegacyCurrentRefundState,
  createCreditNote,
  issueCreditNote,
  reconcilePluginRefund,
  voidCreditNote,
];

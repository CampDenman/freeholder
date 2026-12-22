// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { exportControlledFinancialHistory } from "../controlled/controlled-provider-financial-witness";
import { exportProrationMoney } from "../proration/proration-money-export";
import {
  exportProrationCardHistory,
  subscriptionProrationCardWitnesses,
} from "@/modules/subscriptions/proration/proration-card-witnesses";
import { assertFinancialExportBound } from "../financial-export-bound";
import { asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { registerContactReference, type ContactReference } from "@/core/contacts/service";
import { lockContactFinancialUndo } from "../contact-undo-financial-lock";
import { eraseBuyerMoneySource } from "../buyer-money-erasure";
import { registerContactPrivacySource } from "@/core/privacy/service";
import { clipSnippet, matchesIlike, registerSearchSource } from "@/core/search/registry";
import { actorString, ServiceError, type ServiceContext, type Tx } from "@/core/service";
import { exportAgreementFeeHistory } from "../merchant/agreement-fee-witnesses";
import {
  creditNotes,
  invoiceLines,
  invoiceSequences,
  invoices,
  moneyStateEvents,
  paymentMethods,
  paymentProviderCustomers,
  payments,
  refunds,
  taxExemptions,
  taxLines,
} from "../schema";
import { allowMerchantTaxWrites } from "../tax/merchant-tax-store";
import {
  invoiceMerchantDependencyFingerprints,
  exportMerchantRecoveryHistory,
} from "../merchant/merchant-payment-dependencies";

export const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/);

export const minor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

export const positiveMinor = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const quantityMicros = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const idempotencyKey = z.string().trim().min(1).max(240);

export const boundedObject = z.record(z.string().min(1).max(100), z.unknown()).refine((value) => {
  try {
    return JSON.stringify(value).length <= 65_536;
  } catch {
    return false;
  }
}, "Metadata must be JSON and no larger than 64 KiB.");

export const address = z.object({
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

export const lineInput = z.object({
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

export const taxChoice = z.discriminatedUnion("mode", [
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

export function requestHash(value: unknown): string {
  return createHash("sha256").update(canonical(value), "utf8").digest("hex");
}

export async function lock(tx: Tx, kind: string, id: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${kind}:${id}`}))`);
}

export async function stateEvent(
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

export async function allocateNumber(tx: Tx, key: string, prefix: string): Promise<string> {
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

export async function invoiceBundle(tx: Tx, id: string) {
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

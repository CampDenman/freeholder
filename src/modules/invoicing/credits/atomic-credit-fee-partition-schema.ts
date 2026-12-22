// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// C12.38/C9.33: purpose child preserves every historical parent physical hash.
import { sql } from "drizzle-orm";
import { check, foreignKey, index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAtColumn } from "@/core/db/columns";
import { creditNotes, creditNoteLines, invoices, payments } from "../schema";
import { invoiceCreditFunding, invoiceCreditApplications } from "./credit-application-schema";
import { subscriptionProviderChargeReceipts } from "@/modules/subscriptions/schema";
import {
  merchantCashReturnInspections,
  merchantCashReturnObservations,
} from "../refunds/merchant-refund-schema";
import type {
  AtomicCreditFeeCurrentEntry,
  AtomicCreditFeeStoredEconomics,
} from "./atomic-credit-fee-partition-contract";
export const invoiceCreditFundingAtomicFeePartitions = pgTable(
  "invoice_credit_funding_atomic_fee_partitions",
  {
    fundingId: uuid("funding_id").primaryKey(),
    sourcePaymentId: uuid("source_payment_id").notNull(),
    sourceApplicationId: uuid("source_application_id"),
    sourceInvoiceId: uuid("source_invoice_id").notNull(),
    creditNoteId: uuid("credit_note_id").notNull(),
    creditNoteLineId: uuid("credit_note_line_id").notNull(),
    originalChargeReceiptId: uuid("original_charge_receipt_id").notNull(),
    bankInspectionId: uuid("bank_inspection_id").notNull(),
    bankObservationId: uuid("bank_observation_id").notNull(),
    protocol: text("protocol").notNull(),
    parentFingerprint: text("parent_fingerprint").notNull(),
    economics: jsonb("economics").$type<AtomicCreditFeeStoredEconomics>().notNull(),
    beforeEntries: jsonb("before_entries").$type<AtomicCreditFeeCurrentEntry[]>().notNull(),
    admissionTransactionId: text("admission_transaction_id").notNull(),
    digest: text("digest").notNull(),
    authentication: text("authentication").notNull(),
    createdAt: createdAtColumn(),
  },
  (t) => [
    foreignKey({
      name: "credit_atomic_fee_funding_fk",
      columns: [t.fundingId],
      foreignColumns: [invoiceCreditFunding.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "credit_atomic_fee_payment_fk",
      columns: [t.sourcePaymentId],
      foreignColumns: [payments.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "credit_atomic_fee_source_application_fk",
      columns: [t.sourceApplicationId],
      foreignColumns: [invoiceCreditApplications.reservationId],
    }).onDelete("restrict"),
    foreignKey({
      name: "credit_atomic_fee_source_invoice_fk",
      columns: [t.sourceInvoiceId],
      foreignColumns: [invoices.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "credit_atomic_fee_note_fk",
      columns: [t.creditNoteId],
      foreignColumns: [creditNotes.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "credit_atomic_fee_line_fk",
      columns: [t.creditNoteLineId],
      foreignColumns: [creditNoteLines.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "credit_atomic_fee_receipt_fk",
      columns: [t.originalChargeReceiptId],
      foreignColumns: [subscriptionProviderChargeReceipts.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "credit_atomic_fee_inspection_fk",
      columns: [t.bankInspectionId],
      foreignColumns: [merchantCashReturnInspections.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "credit_atomic_fee_observation_fk",
      columns: [t.bankObservationId],
      foreignColumns: [merchantCashReturnObservations.id],
    }).onDelete("restrict"),
    index("credit_atomic_fee_payment").on(t.sourcePaymentId, t.fundingId),
    index("credit_atomic_fee_parent_source").on(
      t.sourcePaymentId,
      t.sourceApplicationId,
      t.fundingId,
    ),
    index("credit_atomic_fee_note").on(t.creditNoteId, t.creditNoteLineId, t.fundingId),
    index("credit_atomic_fee_receipt").on(t.originalChargeReceiptId, t.fundingId),
    index("credit_atomic_fee_inspection").on(t.bankInspectionId, t.fundingId),
    check(
      "credit_atomic_fee_protocol",
      sql`${t.protocol}='freeholder.atomic-credit-fee-partition.v1' and ${t.admissionTransactionId} ~ '^[0-9]+$'`,
    ),
    check(
      "credit_atomic_fee_fingerprints",
      sql`${t.parentFingerprint} ~ '^[a-f0-9]{64}$' and ${t.digest} ~ '^[a-f0-9]{64}$' and ${t.authentication} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "credit_atomic_fee_economics",
      sql`(jsonb_typeof(${t.economics})='object' and ${t.economics}->'plan'->>'protocol'='freeholder.atomic-credit-fee-partition.v1' and (${t.economics}->'plan'->>'originalPrincipalMinor')::numeric between 1 and 9007199254740991 and (${t.economics}->'plan'->>'originalFeeMinor')::numeric between 0 and (${t.economics}->'plan'->>'originalPrincipalMinor')::numeric and (${t.economics}->'plan'->>'takeNominalFeeMinor')::numeric=(${t.economics}->'plan'->>'takeRetiredFeeMinor')::numeric+(${t.economics}->'plan'->>'takeAssignedFeeMinor')::numeric and (${t.economics}->'plan'->>'takeAssignedFeeMinor')::numeric=(${t.economics}->'plan'->>'takeProvenCollectedMinor')::numeric+(${t.economics}->'plan'->>'takeOwedFeeMinor')::numeric) is true`,
    ),
    check(
      "credit_atomic_fee_before_entries",
      sql`jsonb_typeof(${t.beforeEntries})='array' and jsonb_array_length(${t.beforeEntries})<=5000`,
    ),
  ],
);

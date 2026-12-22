// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { defineService, ServiceError } from "@/core/service";
import { creditNoteRow } from "../contract";
import { creditNoteLines, creditNotes, invoiceLines, invoices } from "../schema";
import { sumMinor } from "../money";
import {
  allocateNumber,
  idempotencyKey,
  lock,
  minor,
  positiveMinor,
  quantityMicros,
  requestHash,
  stateEvent,
} from "./shared";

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

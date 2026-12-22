// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// Genuine staged money runtime boundary contracts.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTROLLED_CASH_APPLICATION_SHAPE_SHA } from "@/modules/invoicing/controlled/controlled-cash-application-complete-proof";
import { CONTROLLED_CASH_BATCH_MARKER, controlledCashBatchPointer } from "@/modules/subscriptions/controlled/controlled-cash-batch-pointer";
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const admission = read("src/modules/invoicing/controlled/controlled-cash-application-admission.ts");
const writer = read("src/modules/invoicing/controlled/controlled-receipt-batch-application.ts");
const atomic = read("db/migrations/0086_controlled_safe_response.sql");
const latestStart = atomic.indexOf("CREATE OR REPLACE FUNCTION freeholder_controlled_cash_application_shape(");
const latestEnd = atomic.indexOf("\nEND $$;", latestStart) + 8;
const latestComplete = atomic.slice(latestStart, latestEnd);
describe("genuine staged money source boundaries", () => {
  it("pins the applied migration 0086 replacement body rather than accepting a marker flag", () => {
    const start = latestComplete.indexOf("AS $$") + 5, end = latestComplete.lastIndexOf("$$;");
    expect(start).toBeGreaterThan(4);
    expect(createHash("sha256").update(latestComplete.slice(start, end)).digest("hex")).toBe(CONTROLLED_CASH_APPLICATION_SHAPE_SHA);
    expect(latestComplete).toContain("stage=freeholder_controlled_cash_stage(current_batch.id,null,null)");
    expect(latestComplete).toContain("current_batch_count<>1");
    expect(latestComplete).toContain("original_entry->>'fingerprint'=encode(sha256(convert_to(to_jsonb(payment_row)::text,'UTF8')),'hex')");
    expect(latestComplete).not.toContain("current_setting(");
  });
  it("requires every real immediate/deferred protocol guard and original route capability before the first admission mutation", () => {
    const compact = (text: string) => text.replace(/\s+/g, "");
    const compactAdmission = compact(admission);
    expect(admission).toContain("count(*)=13 and bool_and(coalesce(");
    expect(admission).toContain("t.tgfoid=to_regprocedure(e.fn_signature)");
    expect(admission).toContain("t.tgdeferrable=e.is_deferrable and t.tginitdeferred=e.is_deferred");
    expect(admission).toContain("p.prosrc");
    expect(admission).toContain("CONTROLLED_CASH_APPLICATION_SHAPE_SHA");
    expect(admission.indexOf("requireControlledCashApplicationRuntime(ctx)")).toBeLessThan(
      admission.indexOf(".insert(controlledCashApplicationBatches)"),
    );
    expect(compactAdmission).toContain(
      compact("const final = await readControlledCashApplicationEvaluation(ctx, request)"),
    );
  });
  it("takes actual original observation FKs and exact PG before timestamps without manufacturing a payment UUID", () => {
    const compact = (text: string) => text.replace(/\s+/g, "");
    const compactWriter = compact(writer);
    expect(admission).toContain("inspection.subscriptionChargeObservationId");
    expect(admission).toContain("to_jsonb(i)->>'updated_at'");
    expect(admission).toContain("signControlledCashBatch(batch)");
    expect(admission).toContain("signControlledCashReceipt(body)");
    expect(writer).not.toContain("randomUUID");
    expect(compactWriter).toContain(compact("paymentId: created.id"));
    expect(writer).toContain("freeholder_controlled_cash_before_settlement");
    expect(compactWriter).toContain(
      compact("readControlledCashApplicationStage(ctx, { batchId: batch.id })"),
    );
    expect(compactWriter).not.toContain(compact("readControlledCashApplicationBank(ctx"));
  });
  it("keeps lookup primitives free of runtime money/registration dependencies and rejects old scalar authorization", () => {
    const pointer = read("src/modules/subscriptions/controlled/controlled-cash-batch-pointer.ts");
    expect(pointer).not.toMatch(/from .*?(?:stage|service|schema|proof|route)/);
    expect(CONTROLLED_CASH_BATCH_MARKER).toBe("freeholder.controlled_cash_application_batch_v1");
    expect(controlledCashBatchPointer.safeParse({ collectionId: "same-amount", receiptId: "same-amount", revision: "a".repeat(64) }).success).toBe(false);
    expect(writer).toContain('from "@/modules/subscriptions/controlled/controlled-cash-batch-pointer"');
    expect(writer).not.toContain("freeholder.controlled_cash_application_v1");
  });
});

// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// Distinct signed atomic application policy controls.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { controlledCashBatchBody } from "@/modules/invoicing/controlled/controlled-cash-application-protocol-proof";
import {
  CONTROLLED_CASH_ATOMIC_PROTOCOL,
  CONTROLLED_CASH_LEGACY_PROTOCOL,
  isControlledCashApplicationProtocol,
} from "@/modules/invoicing/controlled/controlled-cash-application-protocol";
import { merchantTaxDigest } from "@/modules/invoicing/tax/merchant-tax-store";
import {
  signOriginalCashRecovery,
  verifyOriginalCashRecovery,
} from "@/modules/invoicing/refunds/original-cash-recovery-proof";
const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
function batch(protocol: string): Parameters<typeof controlledCashBatchBody>[0] {
  const id = "00000000-0000-4000-8000-000000000001",
    sha = "a".repeat(64);
  return {
    id,
    collectionId: id,
    quoteId: id,
    resourceId: id,
    subscriptionId: id,
    invoiceId: id,
    termsId: id,
    protocol,
    admissionTransactionId: "1",
    bankRevision: sha,
    parentRevision: sha,
    parentPgRevision: sha,
    preApplicationRevision: sha,
    acceptedQuoteDigest: sha,
    canonicalTargetDigest: sha,
    beforeEntries: [{ table: "invoices", id, fingerprint: sha, hashDomain: "postgres_row" }],
    mutableBeforeRows: [],
    requestedReceiptIds: [id],
    rawBindings: [],
    invoiceBeforeFingerprint: sha,
    invoiceBeforeStatus: "sent",
    invoiceBeforePaidMinor: 0,
    invoiceBeforeCreditedMinor: 0,
    invoiceBeforeRefundedMinor: 0,
    invoiceBeforePaidAt: null,
    invoiceBeforeUpdatedAt: "2026-11-13 00:00:00.000001+00",
    expectedCashMinor: 4200,
    expectedFeeMinor: 400,
    currency: "CAD",
    createdAt: new Date("2026-11-13T00:00:00Z"),
  };
}
describe("distinct signed atomic application policy", () => {
  it("binds each version into the unchanged authentic batch purpose and refuses a copied old signature", () => {
    const key = "prepared-explicit-HMAC-key",
      original = batch(CONTROLLED_CASH_LEGACY_PROTOCOL),
      digest = merchantTaxDigest(controlledCashBatchBody(original));
    const signed = {
      ...original,
      digest,
      authentication: signOriginalCashRecovery(
        "controlled_cash_application_batch.v1",
        { ...original, digest },
        key,
      ),
    };
    expect(
      verifyOriginalCashRecovery(
        "controlled_cash_application_batch.v1",
        signed,
        controlledCashBatchBody(original),
        [key],
      ),
    ).toBe(true);
    expect(
      verifyOriginalCashRecovery(
        "controlled_cash_application_batch.v1",
        signed,
        controlledCashBatchBody({ ...original, protocol: CONTROLLED_CASH_ATOMIC_PROTOCOL }),
        [key],
      ),
    ).toBe(false);
    const atomic = batch(CONTROLLED_CASH_ATOMIC_PROTOCOL),
      atomicDigest = merchantTaxDigest(controlledCashBatchBody(atomic)),
      actual = {
        ...atomic,
        digest: atomicDigest,
        authentication: signOriginalCashRecovery(
          "controlled_cash_application_batch.v1",
          { ...atomic, digest: atomicDigest },
          key,
        ),
      };
    expect(
      verifyOriginalCashRecovery(
        "controlled_cash_application_batch.v1",
        actual,
        controlledCashBatchBody(atomic),
        ["rotated", key],
      ),
    ).toBe(true);
    expect(
      verifyOriginalCashRecovery(
        "controlled_cash_application_batch.v1",
        actual,
        controlledCashBatchBody({ ...atomic, expectedFeeMinor: 399 }),
        [key],
      ),
    ).toBe(false);
    expect(isControlledCashApplicationProtocol("controlled_cash_atomic.v2")).toBe(false);
    expect(isControlledCashApplicationProtocol(CONTROLLED_CASH_LEGACY_PROTOCOL)).toBe(true);
  });
  it("keeps target v1 and legacy exported readers strict while only the internal batch path observes actual per-charge fees", () => {
    const compact = (text: string) => text.replace(/\s+/g, "").replace(/,(?=[)\]}])/g, "");
    const bank = compact(read("src/modules/subscriptions/controlled/controlled-provider-collection-cash.ts"));
    const context = compact(read("src/modules/invoicing/controlled/controlled-cash-prospective-context.ts"));
    expect(bank).toContain(compact("return readControlledCollectionCash(ctx, input, false)"));
    expect(bank).toContain(compact("return readControlledCollectionCash(ctx, input, true)"));
    expect(bank).toContain(compact("protocol: CONTROLLED_COLLECTION_PROTOCOL"));
    expect(bank).toContain(compact("sqlBank.current_evidence.fee?.amountMinor ?? 0"));
    expect(bank).toContain(
      compact("controlledCashBankApplicationEvidence(originalExpectation, facts.evidence)"),
    );
    expect(bank).toContain("controlledAtomicFeeAmounts(");
    expect(context).toContain(compact("readControlledAtomicCollectionCashAuthority(ctx, request)"));
    expect(context).not.toContain("atomic:");
  });
});

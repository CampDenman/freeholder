// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Real signature/identity and no-clock namespace order controls.
import { describe, expect, it } from "vitest";
import { merchantTaxDigest } from "@/modules/invoicing/tax/merchant-tax-store";
import type { merchantCashReturnInspections } from "@/modules/invoicing/refunds/merchant-refund-schema";
import {
  controlledCashInspectionLineageBody,
  controlledCashLineageChain,
  controlledCashLineageCovers,
  signControlledCashInspectionLineage,
  verifiedControlledCashInspectionLineage,
  exportControlledCashInspectionLineages,
  type ControlledCashInspectionLineage,
} from "@/modules/subscriptions/controlled/controlled-cash-inspection-lineage-proof";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  key = "synthetic-lineage-key",
  sha = "a".repeat(64);
function fixture(n = 1) {
  const admission: typeof merchantCashReturnInspections.$inferSelect = {
    id: id(n),
    paymentId: null,
    originalObservationId: null,
    subscriptionChargeReceiptId: id(90),
    subscriptionChargeObservationId: id(91),
    providerPlatformAccountId: "acct_original",
    chargeAccountId: null,
    providerApiVersion: "2026-10-28.endive",
    originalPaymentRef: "pi_original",
    originalCashAmountMinor: 500,
    currency: "CAD",
    sourceHistoryDigest: sha,
    caller: {
      id: id(80),
      host: "synthetic",
      pid: 100,
      startedAt: "2026-11-13T10:00:00.000Z",
      bootId: "synthetic-boot",
      pidNamespace: "synthetic-namespace",
      startTicks: "1000",
    },
    completionNonceHash: sha,
    createdAt: new Date("2026-11-13T10:00:00.000Z"),
  };
  const body = {
    inspectionId: admission.id,
    resourceId: id(70),
    receiptId: id(90),
    namespaceKey: "acct_original::pi_original",
    admissionSequence: n,
    predecessorInspectionId: null,
    predecessorDigest: null,
    closedInspectionIds: [],
    closedHistoryDigest: sha,
    callerInstanceId: admission.caller.id,
    admissionDigest: merchantTaxDigest(admission),
    admissionFingerprint: sha,
  };
  const retained = {
    ...body,
    digest: merchantTaxDigest(controlledCashInspectionLineageBody(body)),
    createdAt: new Date("2026-11-13T10:00:00.000Z"),
  };
  const lineage: ControlledCashInspectionLineage = {
    ...retained,
    authentication: signControlledCashInspectionLineage(retained, key),
  };
  return { admission, lineage };
}
describe("signed actual inspection lineage", () => {
  it("authenticates the exact caller/admission and separately signed retained time", () => {
    const f = fixture();
    expect(verifiedControlledCashInspectionLineage(f.admission, f.lineage, [key])).toBe(true);
    expect(
      verifiedControlledCashInspectionLineage(
        f.admission,
        { ...f.lineage, createdAt: new Date("2026-11-13T11:00:00Z") },
        [key],
      ),
    ).toBe(false);
  });
  it("refuses a foreign process even with the same original payment namespace", () => {
    const f = fixture();
    expect(
      verifiedControlledCashInspectionLineage(
        { ...f.admission, caller: { ...f.admission.caller, id: id(81) } },
        f.lineage,
        [key],
      ),
    ).toBe(false);
  });
  it("refuses a copied signature after sequence/predecessor/closed-history changes", () => {
    const f = fixture();
    for (const changed of [
      { admissionSequence: 2 },
      { predecessorInspectionId: id(2) },
      { closedHistoryDigest: "b".repeat(64) },
      { closedInspectionIds: [id(3)] },
    ])
      expect(
        verifiedControlledCashInspectionLineage(f.admission, { ...f.lineage, ...changed }, [key]),
      ).toBe(false);
  });
  it("supports retained previous signing keys without re-signing history", () => {
    const f = fixture();
    expect(verifiedControlledCashInspectionLineage(f.admission, f.lineage, ["new-key", key])).toBe(
      true,
    );
    expect(verifiedControlledCashInspectionLineage(f.admission, f.lineage, ["new-key"])).toBe(
      false,
    );
  });
  it("orders by actual admission sequence despite reversed timestamps", () => {
    const first = fixture(1).lineage,
      second = {
        ...fixture(2).lineage,
        predecessorInspectionId: first.inspectionId,
        predecessorDigest: first.digest,
        createdAt: new Date("2026-11-12T00:00:00Z"),
      };
    expect(controlledCashLineageChain([second, first])).toBe(true);
    expect(
      controlledCashLineageChain([first, { ...second, predecessorDigest: "f".repeat(64) }]),
    ).toBe(false);
  });
  it("rejects a fork, missing predecessor, equal sequence and foreign namespace", () => {
    const first = fixture(1).lineage,
      second = {
        ...fixture(2).lineage,
        predecessorInspectionId: first.inspectionId,
        predecessorDigest: first.digest,
      };
    for (const changed of [
      { predecessorInspectionId: null },
      { admissionSequence: 1 },
      { namespaceKey: "acct_foreign::pi_original" },
    ])
      expect(controlledCashLineageChain([first, { ...second, ...changed }])).toBe(false);
    expect(controlledCashLineageChain([second])).toBe(false);
  });
  it("retains unknown/unsequenced admissions instead of assuming they are older", () => {
    const f = fixture(),
      latest = { ...f.lineage, closedInspectionIds: [id(2)] };
    expect(controlledCashLineageCovers(latest, [id(1), id(2)], sha)).toBe(true);
    expect(controlledCashLineageCovers(latest, [id(1), id(2), id(3)], sha)).toBe(false);
    expect(controlledCashLineageCovers(latest, [id(1), id(2)], "b".repeat(64))).toBe(false);
  });
  it("rejects removal and duplicate admission identities", () => {
    const f = fixture(),
      latest = { ...f.lineage, closedInspectionIds: [id(2)] };
    expect(controlledCashLineageCovers(latest, [id(1)], sha)).toBe(false);
    expect(controlledCashLineageCovers(latest, [id(1), id(2), id(2)], sha)).toBe(false);
  });
  it("exports exact safe ownership without global sequence, process, nonce or private proof", () => {
    const f = fixture();
    expect(exportControlledCashInspectionLineages([f.lineage])).toEqual([
      {
        inspectionId: f.admission.id,
        receiptId: id(90),
        recordedAt: f.lineage.createdAt,
        lineageRetained: true,
        suppliesPaymentAuthority: false,
      },
    ]);
    expect(JSON.stringify(exportControlledCashInspectionLineages([f.lineage]))).not.toMatch(
      /sequence|namespace|caller|nonce|predecessor|fingerprint|authentication|digest/i,
    );
  });
});

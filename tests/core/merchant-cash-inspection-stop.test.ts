// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN. Genuine process-birth and immutable signature controls.
import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import {
  merchantPhysicalCaller,
  merchantCallerLiveness,
} from "@/modules/invoicing/merchant/merchant-physical-caller";
import { merchantTaxDigest } from "@/modules/invoicing/tax/merchant-tax-store";
import {
  cashInspectionStopBody,
  cashInspectionStopVerdict,
  observableCashInspectionBirth,
  signCashInspectionStop,
  verifiedCashInspectionStop,
} from "@/modules/invoicing/merchant/merchant-cash-inspection-stop-proof";
import type { merchantCashReturnInspections } from "@/modules/invoicing/refunds/merchant-refund-schema";
const original = (): typeof merchantCashReturnInspections.$inferSelect => ({
  id: randomUUID(),
  paymentId: randomUUID(),
  originalObservationId: randomUUID(),
  subscriptionChargeReceiptId: null,
  subscriptionChargeObservationId: null,
  providerPlatformAccountId: "acct_originalStopFixture",
  chargeAccountId: null,
  providerApiVersion: "2026-02-25.clover",
  originalPaymentRef: "pi_originalStopFixture",
  originalCashAmountMinor: 100,
  currency: "CAD",
  sourceHistoryDigest: "1".repeat(64),
  caller: merchantPhysicalCaller(),
  completionNonceHash: "2".repeat(64),
  createdAt: new Date(),
});
function signed(admission: ReturnType<typeof original>) {
  const body = {
      inspectionId: admission.id,
      callerInstanceId: admission.caller.id,
      admissionDigest: merchantTaxDigest(admission),
      admissionFingerprint: "3".repeat(64),
      sourceRevision: "4".repeat(64),
      mechanicalCheck: "original_process_absent" as const,
      hostingEvidenceDigest: "5".repeat(64),
      reviewedBy: `user:${randomUUID()}`,
    },
    retained = {
      ...body,
      digest: merchantTaxDigest(cashInspectionStopBody(body)),
      createdAt: new Date(),
    };
  return {
    ...retained,
    authentication: signCashInspectionStop(retained, "synthetic_stop_key_not_a_credential"),
  };
}
const verdict = () => ({
  expectedCallerId: "caller",
  actualCallerId: "caller",
  expectedAdmissionDigest: "admission",
  actualAdmissionDigest: "admission",
  expectedSourceRevision: "source",
  actualSourceRevision: "source",
  finished: false,
  originalBirthKnown: true,
  liveness: "absent" as "live" | "absent" | "unobservable",
  runtimeEvidence: true,
});
describe("independent exact original cash inspection stop", () => {
  it.runIf(process.platform === "linux")(
    "observes this actual original process as live and cannot approve it",
    () => {
      const caller = merchantPhysicalCaller();
      expect(observableCashInspectionBirth(caller)).toBe(true);
      expect(merchantCallerLiveness(caller)).toBe("live");
      expect(
        cashInspectionStopVerdict({ ...verdict(), liveness: merchantCallerLiveness(caller) }),
      ).toBe("live");
    },
  );
  it("refuses an unknown historical birth even when a caller UUID and namespace match", () => {
    expect(cashInspectionStopVerdict({ ...verdict(), originalBirthKnown: false })).toBe(
      "original_birth_unknown",
    );
  });
  it("requires actual runtime review when this host cannot observe the original process", () => {
    expect(
      cashInspectionStopVerdict({ ...verdict(), liveness: "unobservable", runtimeEvidence: false }),
    ).toBe("missing_runtime_evidence");
  });
  it("does not infer a remote process exit from textual runtime evidence", () => {
    expect(
      cashInspectionStopVerdict({ ...verdict(), liveness: "unobservable", runtimeEvidence: true }),
    ).toBe("unobservable");
  });
  it("does not accept a stale source revision, foreign caller or genuine prior finish", () => {
    expect(cashInspectionStopVerdict({ ...verdict(), actualSourceRevision: "later" })).toBe(
      "changed_or_finished",
    );
    expect(cashInspectionStopVerdict({ ...verdict(), actualCallerId: "foreign" })).toBe(
      "changed_or_finished",
    );
    expect(cashInspectionStopVerdict({ ...verdict(), finished: true })).toBe("changed_or_finished");
  });
  it.runIf(process.platform === "linux")(
    "authenticates one exact original admission with its retained historical key",
    () => {
      const admission = original(),
        receipt = signed(admission);
      expect(
        verifiedCashInspectionStop(admission, receipt, [
          "wrong",
          "synthetic_stop_key_not_a_credential",
        ]),
      ).toBe(true);
      expect(verifiedCashInspectionStop(admission, receipt, ["wrong"])).toBe(false);
    },
  );
  it.runIf(process.platform === "linux")(
    "cannot adopt a different admission nonce, original cash or reused PID birth",
    () => {
      const admission = original(),
        receipt = signed(admission),
        keys = ["synthetic_stop_key_not_a_credential"];
      expect(
        verifiedCashInspectionStop(
          { ...admission, completionNonceHash: "6".repeat(64) },
          receipt,
          keys,
        ),
      ).toBe(false);
      expect(
        verifiedCashInspectionStop({ ...admission, originalCashAmountMinor: 101 }, receipt, keys),
      ).toBe(false);
      expect(
        verifiedCashInspectionStop(
          { ...admission, caller: { ...admission.caller, startTicks: "999" } },
          receipt,
          keys,
        ),
      ).toBe(false);
    },
  );
  it.runIf(process.platform === "linux")(
    "cannot rewrite a signed review actor, mechanical verdict, evidence or full-row fingerprint",
    () => {
      const admission = original(),
        receipt = signed(admission),
        keys = ["synthetic_stop_key_not_a_credential"];
      expect(
        verifiedCashInspectionStop(
          admission,
          { ...receipt, reviewedBy: `user:${randomUUID()}` },
          keys,
        ),
      ).toBe(false);
      expect(
        verifiedCashInspectionStop(
          admission,
          { ...receipt, hostingEvidenceDigest: "7".repeat(64) },
          keys,
        ),
      ).toBe(false);
      expect(
        verifiedCashInspectionStop(
          admission,
          { ...receipt, admissionFingerprint: "8".repeat(64) },
          keys,
        ),
      ).toBe(false);
    },
  );
});

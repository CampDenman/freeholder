// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN: projections do not grant subject or financial authority.
import { describe, expect, it } from "vitest";
import {
  atomicCreditFundingArchive,
  atomicCreditReservationArchive,
} from "@/modules/invoicing/credits/atomic-credit-fee-archive";
const id = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, "0")}`,
  createdAt = new Date("2026-11-14T00:00:00Z");
function source() {
  return {
    fundingId: id(1),
    sourcePaymentId: id(2),
    sourceApplicationId: id(3),
    sourceInvoiceId: id(4),
    creditNoteId: id(5),
    creditNoteLineId: id(6),
    originalChargeReceiptId: id(7),
    createdAt,
    beforeEntries: [{ privatePreimage: "PRIVATE_PREIMAGE" }],
    authentication: "PRIVATE_MAC",
    admissionTransactionId: "PRIVATE_TX",
    hosting: { nonce: "PRIVATE_NONCE" },
    economics: {
      currentParentRevision: "PRIVATE_PARENT",
      birthDeclaration: { authentication: "PRIVATE_DECLARATION_MAC" },
      plan: {
        takePrincipalMinor: 4199,
        takeNominalFeeMinor: 400,
        takeRetiredFeeMinor: 1,
        takeAssignedFeeMinor: 399,
        takeProvenCollectedMinor: 399,
        takeOwedFeeMinor: 0,
        sourceBank: { account: "PRIVATE_ACCOUNT", method: "PRIVATE_METHOD" },
      },
    },
  };
}
function reservation() {
  return {
    reservationId: id(8),
    fundingId: id(1),
    rootFundingId: id(1),
    sourcePaymentId: id(2),
    sourceApplicationId: id(3),
    createdAt,
    authentication: "PRIVATE_MAC",
    beforeEntries: [{ raw: "PRIVATE_PREIMAGE" }],
    economics: {
      amountMinor: 21,
      nominalFeeMinor: 2,
      retiredFeeMinor: 0,
      assignedFeeMinor: 2,
      provenCollectedMinor: 2,
      owedFeeMinor: 0,
      postgresSourceRevision: "PRIVATE_REVISION",
      segments: [
        {
          epochFundingId: id(1),
          epochStartMinor: 0,
          epochEndMinor: 4199,
          epochAssignedFeeMinor: 399,
          epochProvenCollectedMinor: 399,
          startMinor: 0,
          endMinor: 21,
          nominalFeeMinor: 2,
          retiredFeeMinor: 0,
          assignedFeeMinor: 2,
          provenCollectedMinor: 2,
          owedFeeMinor: 0,
          bank: { token: "PRIVATE_TOKEN" },
        },
      ],
    },
  };
}
describe("explicit B credit purpose archives", () => {
  it("keeps buyer-owned business identities, principal, currency and time without fee or private bodies", () => {
    const actual = atomicCreditFundingArchive(source(), "CAD", false);
    expect(actual).toEqual({
      fundingId: id(1),
      sourcePaymentId: id(2),
      sourceApplicationId: id(3),
      sourceInvoiceId: id(4),
      creditNoteId: id(5),
      creditNoteLineId: id(6),
      originalChargeReceiptId: id(7),
      amountMinor: 4199,
      currency: "CAD",
      createdAt: createdAt.toISOString(),
    });
    expect(JSON.stringify(actual)).not.toContain("PRIVATE_");
  });
  it("retains exact authorized merchant nominal/retired/collected/owed totals without rewriting original Fi", () => {
    const actual = atomicCreditFundingArchive(source(), "CAD", true);
    expect(actual).toMatchObject({
      amountMinor: 4199,
      nominalFeeMinor: 400,
      retiredFeeMinor: 1,
      assignedFeeMinor: 399,
      provenCollectedFeeMinor: 399,
      owedFeeMinor: 0,
    });
    expect(JSON.stringify(actual)).not.toContain("PRIVATE_");
  });
  it("keeps buyer reservation ancestry while excluding the private fee coordinate system", () => {
    const actual = atomicCreditReservationArchive(reservation(), "CAD", false);
    expect(actual).toEqual({
      reservationId: id(8),
      fundingId: id(1),
      rootFundingId: id(1),
      sourcePaymentId: id(2),
      sourceApplicationId: id(3),
      amountMinor: 21,
      currency: "CAD",
      createdAt: createdAt.toISOString(),
    });
    expect(JSON.stringify(actual)).not.toContain("PRIVATE_");
  });
  it("whitelists merchant interval endpoints and exact capacities without spreading nested evidence", () => {
    const actual = atomicCreditReservationArchive(reservation(), "CAD", true);
    expect(actual).toMatchObject({
      amountMinor: 21,
      nominalFeeMinor: 2,
      assignedFeeMinor: 2,
      segments: [
        {
          epochFundingId: id(1),
          epochStartMinor: 0,
          epochEndMinor: 4199,
          epochAssignedFeeMinor: 399,
          epochProvenCollectedFeeMinor: 399,
          startMinor: 0,
          endMinor: 21,
          nominalFeeMinor: 2,
          retiredFeeMinor: 0,
          assignedFeeMinor: 2,
          provenCollectedFeeMinor: 2,
          owedFeeMinor: 0,
        },
      ],
    });
    expect(JSON.stringify(actual)).not.toContain("PRIVATE_");
  });
});

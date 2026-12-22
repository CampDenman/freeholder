// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN: arithmetic does not authenticate or own a funding receipt.
import { describe, expect, it } from "vitest";
import {
  atomicCreditFeeCapacities,
  type AtomicCreditFeeLoan,
} from "@/modules/invoicing/credits/atomic-credit-fee-amounts";
const first = "11111111-1111-4111-8111-111111111111",
  second = "22222222-2222-4222-8222-222222222222";
const base = {
  originalPrincipalMinor: 4199,
  originalFeeMinor: 400,
  acceptedRetiredFeeMinor: 1,
  actualCollectedFeeMinor: 399,
  loans: [],
  takeMinor: 4199,
};
describe("actual retired fee and original cumulative credit epoch", () => {
  it("makes a full unused loan nominal400 minus explicit retired1 without changing original Fi", () => {
    expect(atomicCreditFeeCapacities(base)).toMatchObject({
      originalFeeMinor: 400,
      takeNominalFeeMinor: 400,
      takeRetiredFeeMinor: 1,
      takeAssignedFeeMinor: 399,
      takeProvenCollectedMinor: 399,
      remainingActualFeeMinor: 0,
    });
  });
  it("preserves original partial rounding instead of repricing each partial at399/4199", () => {
    const prefix = atomicCreditFeeCapacities({ ...base, takeMinor: 100 });
    expect(prefix).toMatchObject({
      takeNominalFeeMinor: 9,
      takeRetiredFeeMinor: 0,
      takeAssignedFeeMinor: 9,
    });
    const loan: AtomicCreditFeeLoan = {
      kind: "atomic",
      fundingId: first,
      principalMinor: 100,
      assignedFeeMinor: 9,
      provenCollectedMinor: 9,
      nominalFeeMinor: 9,
      retiredShareMinor: 0,
      retiredAtBirthMinor: 1,
      priorFundingIds: [],
    };
    expect(atomicCreditFeeCapacities({ ...base, loans: [loan], takeMinor: 4099 })).toMatchObject({
      takeNominalFeeMinor: 391,
      takeRetiredFeeMinor: 1,
      takeAssignedFeeMinor: 390,
      afterAssignedFeeMinor: 399,
    });
  });
  it("keeps the original cent boundary when the repriced399 ratio would lose a cent", () => {
    expect(atomicCreditFeeCapacities({ ...base, takeMinor: 21 })).toMatchObject({
      takeNominalFeeMinor: 2,
      takeRetiredFeeMinor: 0,
      takeAssignedFeeMinor: 2,
    });
  });
  it("refuses an already loaned400 against actual399", () => {
    expect(() =>
      atomicCreditFeeCapacities({
        ...base,
        loans: [
          {
            kind: "legacy",
            fundingId: first,
            principalMinor: 4199,
            assignedFeeMinor: 400,
            provenCollectedMinor: 400,
          },
        ],
        takeMinor: 0,
      }),
    ).toThrow();
  });
  it("does not reinterpret an unexplained old399 as a retirement receipt", () => {
    expect(() =>
      atomicCreditFeeCapacities({
        ...base,
        loans: [
          {
            kind: "legacy",
            fundingId: first,
            principalMinor: 4199,
            assignedFeeMinor: 399,
            provenCollectedMinor: 399,
          },
        ],
        takeMinor: 0,
      }),
    ).toThrow();
  });
  it("requires the exact real prior ID set and refuses ambiguous branches", () => {
    const loan: AtomicCreditFeeLoan = {
      kind: "atomic",
      fundingId: first,
      principalMinor: 100,
      assignedFeeMinor: 9,
      provenCollectedMinor: 9,
      nominalFeeMinor: 9,
      retiredShareMinor: 0,
      retiredAtBirthMinor: 1,
      priorFundingIds: [],
    };
    expect(() =>
      atomicCreditFeeCapacities({
        ...base,
        loans: [loan, { ...loan, fundingId: second }],
        takeMinor: 0,
      }),
    ).toThrow();
    expect(() =>
      atomicCreditFeeCapacities({
        ...base,
        loans: [{ ...loan, priorFundingIds: [second] }],
        takeMinor: 0,
      }),
    ).toThrow();
  });
  it("does not lend an old owed allocation's collection capacity a second time", () => {
    expect(
      atomicCreditFeeCapacities({
        ...base,
        actualCollectedFeeMinor: 5,
        loans: [
          {
            kind: "legacy",
            fundingId: first,
            principalMinor: 100,
            assignedFeeMinor: 9,
            provenCollectedMinor: 0,
          },
        ],
        takeMinor: 100,
      }),
    ).toMatchObject({
      currentOwedAssignedFeeMinor: 4,
      takeAssignedFeeMinor: 10,
      takeProvenCollectedMinor: 0,
      takeOwedFeeMinor: 10,
    });
  });
  it("replays actual prefix membership rather than timestamps or supplied order", () => {
    const a: AtomicCreditFeeLoan = {
        kind: "atomic",
        fundingId: first,
        principalMinor: 100,
        assignedFeeMinor: 9,
        provenCollectedMinor: 9,
        nominalFeeMinor: 9,
        retiredShareMinor: 0,
        retiredAtBirthMinor: 1,
        priorFundingIds: [],
      },
      b: AtomicCreditFeeLoan = {
        ...a,
        fundingId: second,
        principalMinor: 4099,
        assignedFeeMinor: 390,
        provenCollectedMinor: 390,
        nominalFeeMinor: 391,
        retiredShareMinor: 1,
        priorFundingIds: [first],
      };
    expect(atomicCreditFeeCapacities({ ...base, loans: [b, a], takeMinor: 0 })).toEqual(
      atomicCreditFeeCapacities({ ...base, loans: [a, b], takeMinor: 0 }),
    );
  });
  it("refuses unbounded input instead of truncating real funding", () => {
    expect(() =>
      atomicCreditFeeCapacities({
        ...base,
        loans: Array.from({ length: 5001 }, (_, i) => ({
          kind: "legacy" as const,
          fundingId: String(i),
          principalMinor: 1,
          assignedFeeMinor: 0,
          provenCollectedMinor: 0,
        })),
        takeMinor: 0,
      }),
    ).toThrow();
  });
});

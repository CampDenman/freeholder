// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN. Pure segment arithmetic is not an authenticated money reader.
import { describe, expect, it } from "vitest";
import {
  originalAtomicCreditFeeSegment,
  selectAtomicCreditFeeSegments,
} from "@/modules/invoicing/credits/atomic-credit-reservation-segments";
const root = { originalPrincipalMinor: 4199, originalFeeMinor: 400 },
  id = "11111111-1111-4111-8111-111111111111";
const epoch = {
  epochFundingId: id,
  epochStartMinor: 0,
  epochEndMinor: 4199,
  epochAssignedFeeMinor: 399,
  epochProvenCollectedMinor: 399,
};
const whole = () => originalAtomicCreditFeeSegment(root, epoch, 0, 4199);
describe("original absolute fee intervals and immutable original caps", () => {
  it("keeps first21 fee2 and total399 rather than repricing at399/4199", () => {
    const result = selectAtomicCreditFeeSegments({
      ...root,
      sourceSegments: [whole()],
      occupied: [],
      takeMinor: 21,
    });
    expect(result.selected).toMatchObject({
      amountMinor: 21,
      nominalFeeMinor: 2,
      assignedFeeMinor: 2,
      retiredFeeMinor: 0,
    });
    expect(result.remaining).toMatchObject({
      amountMinor: 4178,
      nominalFeeMinor: 398,
      assignedFeeMinor: 397,
      retiredFeeMinor: 1,
    });
  });
  it("uses absolute104/105 in nonzero original epoch100, not s added twice", () => {
    const nonzero = {
      ...epoch,
      epochStartMinor: 100,
      epochEndMinor: 200,
      epochAssignedFeeMinor: 9,
      epochProvenCollectedMinor: 8,
    };
    expect(originalAtomicCreditFeeSegment(root, nonzero, 104, 105)).toMatchObject({
      startMinor: 104,
      endMinor: 105,
      nominalFeeMinor: 1,
      assignedFeeMinor: 1,
      provenCollectedMinor: 1,
    });
  });
  it("preserves original cap anchors across nested child slices", () => {
    const outer = originalAtomicCreditFeeSegment(root, epoch, 100, 4199);
    const first = selectAtomicCreditFeeSegments({
      ...root,
      sourceSegments: [outer],
      occupied: [],
      takeMinor: 100,
    });
    const nested = selectAtomicCreditFeeSegments({
      ...root,
      sourceSegments: first.remainingSegments,
      occupied: [],
      takeMinor: 100,
    });
    expect(nested.segments).toEqual([originalAtomicCreditFeeSegment(root, epoch, 200, 300)]);
    expect(nested.segments[0]?.epochStartMinor).toBe(0);
  });
  it("splits whole application2100+2099 conserving nominal400 retired1 assigned399", () => {
    const result = selectAtomicCreditFeeSegments({
      ...root,
      sourceSegments: [whole()],
      occupied: [],
      takeMinor: 2100,
    });
    expect(result.selected).toMatchObject({
      nominalFeeMinor: 200,
      assignedFeeMinor: 200,
      retiredFeeMinor: 0,
    });
    expect(result.remaining).toMatchObject({
      nominalFeeMinor: 200,
      assignedFeeMinor: 199,
      retiredFeeMinor: 1,
    });
  });
  it("keeps retired suffix and proven/owed capacity separate", () => {
    const incomplete = { ...epoch, epochProvenCollectedMinor: 398 };
    expect(originalAtomicCreditFeeSegment(root, incomplete, 4188, 4199)).toMatchObject({
      nominalFeeMinor: 2,
      assignedFeeMinor: 1,
      provenCollectedMinor: 0,
      owedFeeMinor: 1,
      retiredFeeMinor: 1,
    });
  });
  it("retains exact holes rather than collapsing them into a new prefix", () => {
    const occupied = [
      { reservationId: "active", segments: [originalAtomicCreditFeeSegment(root, epoch, 10, 20)] },
    ];
    const result = selectAtomicCreditFeeSegments({
      ...root,
      sourceSegments: [whole()],
      occupied,
      takeMinor: 15,
    });
    expect(result.segments.map((row) => [row.startMinor, row.endMinor])).toEqual([
      [0, 10],
      [20, 25],
    ]);
    expect(result.occupied.amountMinor).toBe(10);
    expect(
      result.selected.amountMinor + result.remaining.amountMinor + result.occupied.amountMinor,
    ).toBe(4199);
  });
  it("can reuse a genuinely released interval only when actual caller omits it from occupied", () => {
    const active = {
      reservationId: "still-applied",
      segments: [originalAtomicCreditFeeSegment(root, epoch, 0, 21)],
    };
    expect(
      selectAtomicCreditFeeSegments({
        ...root,
        sourceSegments: [whole()],
        occupied: [active],
        takeMinor: 1,
      }).segments.map((row) => row.startMinor),
    ).toEqual([21]);
    expect(
      selectAtomicCreditFeeSegments({
        ...root,
        sourceSegments: [whole()],
        occupied: [],
        takeMinor: 1,
      }).segments.map((row) => row.startMinor),
    ).toEqual([0]);
  });
  it("refuses overlapping/foreign occupied intervals and duplicate source ranges", () => {
    const a = originalAtomicCreditFeeSegment(root, epoch, 0, 21),
      b = originalAtomicCreditFeeSegment(root, epoch, 20, 30);
    expect(() =>
      selectAtomicCreditFeeSegments({
        ...root,
        sourceSegments: [whole()],
        occupied: [
          { reservationId: "a", segments: [a] },
          { reservationId: "b", segments: [b] },
        ],
        takeMinor: 0,
      }),
    ).toThrow();
    expect(() =>
      selectAtomicCreditFeeSegments({
        ...root,
        sourceSegments: [a, a],
        occupied: [],
        takeMinor: 1,
      }),
    ).toThrow();
    expect(() =>
      selectAtomicCreditFeeSegments({
        ...root,
        sourceSegments: [a],
        occupied: [{ reservationId: "outside", segments: [b] }],
        takeMinor: 0,
      }),
    ).toThrow();
  });
  it("refuses a changed cap or declared fee instead of forgiving a cent", () => {
    expect(() =>
      selectAtomicCreditFeeSegments({
        ...root,
        sourceSegments: [whole()],
        occupied: [
          {
            reservationId: "tampered",
            segments: [
              { ...originalAtomicCreditFeeSegment(root, epoch, 0, 21), epochAssignedFeeMinor: 398 },
            ],
          },
        ],
        takeMinor: 1,
      }),
    ).toThrow();
    expect(() =>
      selectAtomicCreditFeeSegments({
        ...root,
        sourceSegments: [{ ...whole(), assignedFeeMinor: 400 }],
        occupied: [],
        takeMinor: 1,
      }),
    ).toThrow();
  });
  it("refuses overdraw, negative/endless intervals and unbounded actual inventory", () => {
    expect(() =>
      selectAtomicCreditFeeSegments({
        ...root,
        sourceSegments: [whole()],
        occupied: [],
        takeMinor: 4200,
      }),
    ).toThrow();
    expect(() => originalAtomicCreditFeeSegment(root, epoch, -1, 1)).toThrow();
    expect(() => originalAtomicCreditFeeSegment(root, epoch, 1, 1)).toThrow();
    expect(() =>
      selectAtomicCreditFeeSegments({
        ...root,
        sourceSegments: Array.from({ length: 5001 }, whole),
        occupied: [],
        takeMinor: 1,
      }),
    ).toThrow();
  });
});

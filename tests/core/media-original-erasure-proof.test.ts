// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vitest";
import {
  firstOriginalMediaMembership,
  intactOriginalMediaMembership,
  originalMediaBirthDebt,
  originalMediaReservationCaptured,
} from "@/core/media/originals/original-erasure-proof";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const first = "00000000-0000-4000-8000-000000000001",
  later = "00000000-0000-4000-8000-000000000002",
  reservation = "00000000-0000-4000-8000-000000000003",
  request = "00000000-0000-4000-8000-000000000004";
const empty = () =>
  firstOriginalMediaMembership({ receipts: [], resources: [], uploads: [], reservations: [] });
describe("C1.12/C11.08 immutable first original media membership", () => {
  it("seals a truly empty first capture without inventing reservation or physical birth", () => {
    const value = empty();
    expect(value).toEqual({
      format: "freeholder.original-media-erasure/v1",
      legacyScopes: [],
      receipts: [],
      resources: [],
      uploads: [],
      reservations: [],
      legacyReservations: [],
    });
    expect(originalMediaBirthDebt(value)).toBe(false);
  });
  it("keeps an empty first capture unchanged when a separately captured later generation appears", () => {
    const value = empty(),
      digest = transferDigest(value),
      next = firstOriginalMediaMembership({
        receipts: [{ id: later, originalReservationId: reservation }],
        resources: [],
        uploads: [],
        reservations: [],
      });
    expect(intactOriginalMediaMembership(value, digest)).toEqual(value);
    expect(transferDigest(next)).not.toBe(digest);
    expect(originalMediaReservationCaptured(value, reservation)).toBe(false);
  });
  it("sorts exact immutable IDs without mutating the source rows", () => {
    const receipts = [
        { id: later, originalReservationId: reservation },
        { id: first, originalReservationId: reservation },
      ],
      before = structuredClone(receipts),
      value = firstOriginalMediaMembership({
        receipts,
        resources: [],
        uploads: [],
        reservations: [],
      });
    expect(value.receipts.map((row) => row.id)).toEqual([first, later]);
    expect(receipts).toEqual(before);
  });
  it("retains old NULL births as debt instead of copying a current reservation identity", () => {
    const value = firstOriginalMediaMembership({
      receipts: [{ id: first, originalReservationId: null }],
      resources: [],
      uploads: [],
      reservations: [{ key: "legacy/original.bin", reservationId: null }],
    });
    expect(value.receipts[0]?.reservationId).toBeNull();
    expect(value.reservations).toEqual([]);
    expect(value.legacyReservations).toHaveLength(1);
    expect(originalMediaBirthDebt(value)).toBe(true);
    expect(originalMediaReservationCaptured(value, reservation)).toBe(false);
  });
  it("recognizes only the actual original reservation, never another current equal-key generation", () => {
    const value = firstOriginalMediaMembership({
      receipts: [{ id: first, originalReservationId: reservation }],
      resources: [],
      uploads: [],
      reservations: [],
    });
    expect(originalMediaReservationCaptured(value, reservation)).toBe(true);
    expect(originalMediaReservationCaptured(value, later)).toBe(false);
  });
  it("refuses missing or corrupt first membership rather than refilling it from current rows", () => {
    const value = empty();
    expect(() => intactOriginalMediaMembership(value, "f".repeat(64))).toThrow(
      "complete first original media capture",
    );
    expect(() =>
      intactOriginalMediaMembership(
        {
          ...value,
          receipts: [{ id: first, reservationId: reservation, witness: "a".repeat(64) }],
        },
        transferDigest(value),
      ),
    ).toThrow("complete first original media capture");
  });
  it("refuses conflicting repeated original IDs", () =>
    expect(() =>
      firstOriginalMediaMembership({
        receipts: [
          { id: first, originalReservationId: reservation },
          { id: first, originalReservationId: later },
        ],
        resources: [],
        uploads: [],
        reservations: [],
      }),
    ).toThrow("repeated or out of order"));
  it("refuses two pointers claiming one reservation UUID even when their keys differ", () =>
    expect(() =>
      firstOriginalMediaMembership({
        receipts: [],
        resources: [],
        uploads: [],
        reservations: [
          { key: "one.bin", reservationId: reservation },
          { key: "other.bin", reservationId: reservation },
        ],
      }),
    ).toThrow("repeated or out of order"));
  it("keeps an earlier missing legacy scope explicit without converting it into a new empty proof", () => {
    const value = firstOriginalMediaMembership({
      receipts: [],
      resources: [],
      uploads: [],
      reservations: [],
      legacyScopes: [
        { requestId: request, scope: "media.storageOperations", artifactDigest: null },
      ],
    });
    expect(originalMediaBirthDebt(value)).toBe(true);
    expect(value.legacyScopes[0]).toMatchObject({ requestId: request, artifactDigest: null });
  });
  it("refuses duplicate historical scope claims even if their artifact digests agree", () =>
    expect(() =>
      firstOriginalMediaMembership({
        receipts: [],
        resources: [],
        uploads: [],
        reservations: [],
        legacyScopes: [
          { requestId: request, scope: "media.storageOperations", artifactDigest: null },
          { requestId: request, scope: "media.storageOperations", artifactDigest: null },
        ],
      }),
    ).toThrow("repeated or out of order"));
  it("retains only key and first witness digests, not raw private locator strings", () => {
    const key = "private/fictional-person-name.bin",
      value = firstOriginalMediaMembership({
        receipts: [],
        resources: [],
        uploads: [],
        reservations: [{ key, reservationId: reservation }],
      });
    expect(JSON.stringify(value)).not.toContain(key);
    expect(value.reservations[0]?.witness).toMatch(/^[a-f0-9]{64}$/);
  });
});

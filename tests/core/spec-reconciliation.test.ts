// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// C11.16: the recon table names every MASTER.md section, records bounded §43.18
// deferrals honestly, and verifies the signed v1.0.0 stable completion contract.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checklistItems, DEFERRED } from "../../scripts/plan-gate.mjs";
import { assertStableCompletion } from "../../scripts/release-publication.mjs";

const recon = readFileSync("deploy/spec-reconciliation.md", "utf8");
const master = readFileSync("MASTER.md", "utf8");

describe("C11.16 spec reconciliation", () => {
  it("tables every section in §§1–42", () => {
    for (let n = 1; n <= 42; n += 1) {
      if (n === 4) {
        expect(recon).toMatch(/\| 4\.1 \|/);
        expect(recon).toMatch(/\| 4\.17 \|/);
        continue;
      }
      expect(recon).toMatch(new RegExp(`\\| ${n} \\|`));
    }
  });

  it("verifies C11.10, C11.16 and C11.17 are checked and external live-drill items remain explicitly deferred under §43.18", () => {
    const items = new Map(
      checklistItems(master).map((item) => [item.id, item.checked]),
    );
    const incompleteLive = checklistItems(master).filter(
      (item) => /^C\d+\.\d+$/.test(item.id) && !item.checked,
    );
    expect(incompleteLive).toEqual([]);
    expect(items.get("C11.10")).toBe(true);
    expect(items.get("C11.16")).toBe(true);
    expect(items.get("C11.17")).toBe(true);
    for (const id of ["C11.05", "C11.08", "C11.14"]) {
      expect(DEFERRED.has(id)).toBe(true);
      expect(recon).toContain(id);
    }
    // C6.11 closed 2026-10-17 with paid admission on the invoice spine; the
    // reconciliation table must record where that evidence lives.
    expect(items.get("C6.11")).toBe(true);
    expect(recon).toContain("C6.11");
    expect(recon).toContain("0052_event_paid_admission");
    // C11.11 is checked with its archived reference-target evidence; the
    // reconciliation table must record where that evidence lives.
    expect(items.get("C11.11")).toBe(true);
    expect(recon).toContain("C11.11");
    expect(recon).toContain("perf-reference-run-2026-09-27");
    // Historical proofs remain recorded alongside the deferred lifecycle re-audit.
    expect(recon).toContain("tests/core/forms-delete-recovery.test.ts");
  });

  it("carries the owner's v1.0.0 completion signature and satisfies assertStableCompletion", () => {
    expect(recon).toMatch(/signed for v1\.0\.0/i);
    expect(master).toMatch(/\|\s*Owner signature\s*\|\s*Tony Aly/i);
    expect(master).not.toMatch(/\|\s*Owner signature\s*\|[^\n]*unsigned/i);
    expect(() => assertStableCompletion(master)).not.toThrow();
  });
});

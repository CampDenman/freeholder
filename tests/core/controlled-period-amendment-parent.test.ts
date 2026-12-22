// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN: source preservation, not real amendment/provider acceptance.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const compact = (text: string) => text.replace(/\s+/g, "");
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const rawHelper = read("src/modules/invoicing/controlled/controlled-period-amendment-parent.ts");
const helper = compact(rawHelper);
const authority = compact(
  read("src/modules/invoicing/controlled/controlled-provider-collection-authority.ts"),
);

describe("actual activated terms parent reader", () => {
  it("uses the genuine existing factory calendar and governing-terms readers with exact original row ancestry", () => {
    expect(helper).toContain(compact("await commercialBillingStart(ctx, parent)"));
    expect(helper).toContain(compact("await originalMerchantTerms(ctx, parent, calendar.start)"));
    for (const exact of [
      "pending.amendment.subscriptionId !== parent.id",
      "pending.amendment.planId !== parent.pendingPlanId",
      "pending.amendment.termsId !== terms.id",
      "pending.terms.subscriptionId !== parent.id",
      "pending.terms.previousTermsId !== pending.amendment.previousTermsId",
      "previous.subscriptionId !== parent.id",
      "previous.revision + 1 !== pending.terms.revision",
      "pending.amendment.acceptedQuoteDigest !== pending.terms.acceptedQuoteDigest",
    ])
      expect(helper).toContain(compact(exact));
    expect(helper).toContain(compact('pending.amendment.state !== "activated"'));
    expect(helper).toContain(compact('pending.terms.acceptanceSource !== "amendment"'));
    expect(helper).toContain(compact("calendar.start <= parent.currentPeriodEnd"));
    expect(rawHelper).not.toMatch(
      /amountMinor|providerAccountId|callAsSystem|defineService|\.insert\(|\.update\(/,
    );
  });

  it("preserves old boundary shape before any additional query and keeps all real rows in the current parent hash", () => {
    expect(rawHelper.indexOf("return null;")).toBeLessThan(
      rawHelper.indexOf("await commercialBillingStart"),
    );
    expect(helper).toContain(
      compact("governingTerms: accepted, previousTerms: previous, amendment: pending.amendment"),
    );
    const parent = read("src/modules/invoicing/controlled/controlled-provider-financial-parent.ts");
    expect(parent).toContain("'subscription_commercial_amendments'");
    expect(parent).toContain("'subscription_commercial_resumptions'");
  });

  it("retains both actual date checks, current safety and final exact re-read without changing observational authority", () => {
    expect(authority).toContain(
      compact("periodAmendment = await readControlledPeriodAmendment(ctx, source)"),
    );
    expect(authority).toContain(compact("await readControlledPeriodAmendment(ctx, currentTarget)"));
    expect(authority).toContain(
      compact("merchantTaxDigest(currentAmendment) !== merchantTaxDigest(periodAmendment)"),
    );
    expect(authority.split("controlledPeriodAdmission({")).toHaveLength(3);
    expect(authority).toContain(compact("if (!observing) {"));
    expect(authority).toContain(compact("if (raw.unresolvedFactIds.length) refuse()"));
    expect(authority).toContain(compact("history.unfinished.length || history.closures.length"));
    expect(authority).toContain("actualDebt.pending");
    expect(authority).toContain("privateState?.ready");
  });
});

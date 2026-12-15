// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Regression tests for security boundaries, storefront checkout formatting,
// telemetry filtering, dependency-audit binary execution, and owner setup.
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { registerOwner } from "@/core/auth/service";
import { redactCspPath } from "@/core/security/csp-reports";
import { defineService, type Actor } from "@/core/service";
import { shopperCheckout } from "@/modules/catalog/storefront";
import { countryOptions } from "@/ui/pickers";
import { formatDeliveryPrice } from "../../app/(public)/checkout/DeliveryMethods";
import { POST as vitalsPost } from "../../app/api/analytics/vitals/route";
import { resolvePnpmInvocation } from "../../scripts/dependency-audit.mjs";
import {
  ANONYMOUS,
  closeDb,
  failure,
  hasDatabase,
  truncateSpine,
} from "../helpers/spine";

describe("security and UX remediation contracts", () => {
  it("redacts compact tokens and sensitive-route parameters in CSP paths without mangling slugs", () => {
    expect(redactCspPath("/reset/0123456789abcdef")).toBe("/reset/:value");
    expect(redactCspPath("/share/AbCd1234EfGh5678")).toBe("/share/:value");
    expect(redactCspPath("/portal/appointments/secret-token-1")).toBe("/portal/appointments/:value");
    expect(redactCspPath("/invitations/shorttok1")).toBe("/invitations/:value");
    expect(redactCspPath("/unsubscribe/abc123def")).toBe("/unsubscribe/:value");

    // Human-readable routes and static paths stay actionable for diagnosis.
    expect(redactCspPath("/products/driftwood-dawn-print")).toBe("/products/driftwood-dawn-print");
    expect(redactCspPath("/products/coastal-calendar-2027")).toBe("/products/coastal-calendar-2027");
    expect(redactCspPath("/admin/invitations")).toBe("/admin/invitations");
    expect(redactCspPath("/orders/confirm")).toBe("/orders/confirm");
    expect(redactCspPath("/_next/static/chunks/app.js")).toBe("/_next/static/chunks/app.js");
  });

  it("refuses personal API keys on stepUp services", async () => {
    const guarded = defineService({
      name: "test.stepUpBoundaryCheck",
      summary: "Synthetic step-up probe.",
      kind: "mutation",
      permission: "authenticated",
      stepUp: true,
      input: z.object({}),
      output: z.object({ ok: z.literal(true) }),
      handler: async () => ({ ok: true as const }),
    });

    const personalKeyActor: Actor = {
      kind: "user",
      userId: "00000000-0000-4000-8000-000000000099",
      role: "owner",
      grants: [{ module: "*", access: "manage" }],
      keyScopes: ["test.stepUpBoundaryCheck"],
      keyId: "00000000-0000-4000-8000-0000000000aa",
    };

    const err = await failure(guarded.call({}, personalKeyActor));
    expect(err.code).toBe("permission");
    expect(err.message).toMatch(/Sign in as a person/);
  });

  it("resolves the public shell actor from SESSION_COOKIE rather than analytics SESSION_COOKIE_NAME", () => {
    const layout = readFileSync("app/(public)/layout.tsx", "utf8");
    expect(layout).not.toMatch(/actorFromToken\(\s*cookieJar\.get\(SESSION_COOKIE_NAME\)/);
    expect(layout).toContain("actorFromToken(cookieJar.get(SESSION_COOKIE)?.value)");
  });

  it("formats delivery prices using ISO-4217 exponents without float division", () => {
    expect(formatDeliveryPrice(5000, "JPY", "en-US")).toMatch(/5,000/);
    expect(formatDeliveryPrice(5000, "JPY", "en-US")).not.toMatch(/50(?:\.00)?$/);
    expect(formatDeliveryPrice(1250, "CAD", "en-CA")).toContain("12.50");
    expect(formatDeliveryPrice(1500, "KWD", "en-US")).toContain("1.500");
    expect(formatDeliveryPrice(0, "USD", "en-US")).toContain("0.00");
  });

  it("watches both input and change events for live delivery method quoting", () => {
    const source = readFileSync("app/(public)/checkout/DeliveryMethods.tsx", "utf8");
    expect(source).toContain('addEventListener("input", schedule)');
    expect(source).toContain('addEventListener("change", schedule)');
    expect(source).not.toContain("/ 100");
  });

  it("provides localized country picker options and preserves the current value", () => {
    const options = countryOptions("en", "ZZ");
    expect(options[0]?.value).toBe("ZZ");
    expect(options.some((entry) => entry.value === "CA" && entry.label.includes("Canada"))).toBe(true);
    expect(options.some((entry) => entry.value === "JP" && entry.label.includes("Japan"))).toBe(true);
  });

  it("filters non-Core Web Vitals in the client reporter", () => {
    const runtime = readFileSync("app/(public)/AnalyticsRuntime.tsx", "utf8");
    expect(runtime).toContain("CORE_WEB_VITALS");
    expect(runtime).toContain("Math.max(0, metric.delta)");
  });

  it("invokes standalone pnpm binaries directly instead of passing them to node", () => {
    expect(resolvePnpmInvocation("/opt/homebrew/bin/pnpm", "/usr/local/bin/node", "darwin")).toEqual({
      command: "/opt/homebrew/bin/pnpm",
      args: ["audit", "--json"],
    });
    expect(resolvePnpmInvocation("/usr/lib/node_modules/pnpm/bin/pnpm.cjs", "/usr/local/bin/node", "linux")).toEqual({
      command: "/usr/local/bin/node",
      args: ["/usr/lib/node_modules/pnpm/bin/pnpm.cjs", "audit", "--json"],
    });
    expect(resolvePnpmInvocation(undefined, "/usr/local/bin/node", "win32")).toEqual({
      command: "pnpm.cmd",
      args: ["audit", "--json"],
    });
  });

  it("binds shopperCheckout rate limits to client IP for anonymous HTTP requests", () => {
    const subject = shopperCheckout.def.rateLimit?.subject;
    expect(subject).toBeTypeOf("function");
    const baseInput = {
      cartId: "00000000-0000-4000-8000-000000000001",
      email: "buyer@example.test",
      acceptedTerms: true as const,
      idempotencyKey: "idem-key-12345678",
    };
    const httpAnon: Actor = {
      kind: "anonymous",
      request: { trustedIp: "203.0.113.10" },
    };
    const keyA = subject!(baseInput, httpAnon);
    const keyB = subject!({ ...baseInput, cartId: "00000000-0000-4000-8000-000000000002" }, httpAnon);
    expect(keyA).toBe(keyB);
    expect(keyA).not.toContain(baseInput.cartId);
  });
});

describe.runIf(hasDatabase)("database-backed remediation regressions", () => {
  beforeEach(async () => {
    await truncateSpine();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("allows claiming the owner account even when non-owner staff users already exist", async () => {
    await db().insert(users).values({
      email: "seeded.staff@example.test",
      passwordHash: "not-a-login-hash",
      role: "staff",
    });

    const claimed = await registerOwner.call(
      { email: "owner@example.test", password: "StrongOwnerPassword!2026" },
      ANONYMOUS,
    );
    expect(claimed.userId).toBeTruthy();

    const second = await failure(
      registerOwner.call(
        { email: "second.owner@example.test", password: "StrongOwnerPassword!2026" },
        ANONYMOUS,
      ),
    );
    expect(second.code).toBe("conflict");
    expect(second.message).toMatch(/already has an owner/);
  });

  it("silently discards unsupported Next.js custom metrics at /api/analytics/vitals with 204", async () => {
    const req = new NextRequest("https://example.test/api/analytics/vitals", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "fh_an_consent=granted; fh_anon=anon-1; fh_sid=sid-1",
      },
      body: JSON.stringify({
        id: "v1-hydration",
        metric: "Next.js-hydration",
        value: 42.1,
        delta: 42.1,
        rating: "good",
        navigationType: "navigate",
      }),
    });
    const res = await vitalsPost(req);
    expect(res.status).toBe(204);
  });
});

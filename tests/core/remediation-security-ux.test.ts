// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Regression tests for security boundaries, payment webhook hardening,
// storefront checkout formatting, telemetry filtering, dependency-audit
// binary execution, owner setup, and exact SQL storefront overview stats.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { products } from "@/modules/catalog/schema";
import { registerOwner } from "@/core/auth/service";
import { createMyKey } from "@/core/apikeys/personal";
import { readCookie } from "@/core/http/cookies";
import { previewLandingPath } from "@/core/preview/private-preview";
import { createRole, updateRole } from "@/core/roles/service";
import {
  assertSafeModelBaseUrl,
  assertSafeModelCredentialRef,
  isSafeModelCredentialRef,
  sharesOfficialProviderOrigin,
} from "@/core/security/credential-ref";
import { redactCspPath } from "@/core/security/csp-reports";
import { defineService, type Actor } from "@/core/service";
import { handleMcp } from "@/mcp/server";
import { createMolliePayments } from "@/adapters/payments/mollie";
import { createPayPalPayments } from "@/adapters/payments/paypal";
import { createRazorpayPayments } from "@/adapters/payments/razorpay";
import { storefrontStats } from "@/modules/catalog/orders";
import { createProduct } from "@/modules/catalog/service";
import { shopperCheckout } from "@/modules/catalog/storefront";
import { countryOptions } from "@/ui/pickers";
import { formatDeliveryPrice } from "../../app/(public)/checkout/DeliveryMethods";
import { POST as vitalsPost } from "../../app/api/analytics/vitals/route";
import { resolvePnpmInvocation } from "../../scripts/dependency-audit.mjs";
import {
  ANONYMOUS,
  OWNER,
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

  it("blocks platform secrets in model credentialRef and blocks private/metadata SSRF in baseUrl", () => {
    for (const secret of [
      "DATABASE_URL",
      "SESSION_SECRET",
      "CREDENTIAL_KEY",
      "BOOTSTRAP_SECRET",
      "STRIPE_SECRET_KEY",
      "AWS_SECRET_ACCESS_KEY",
      "GITHUB_TOKEN",
      "S3_SECRET_ACCESS_KEY",
      "RESEND_API_KEY",
      "PATH",
    ]) {
      expect(isSafeModelCredentialRef(secret), secret).toBe(false);
      expect(() => assertSafeModelCredentialRef(secret)).toThrow(/cannot be used as a model credential/);
    }
    for (const allowed of ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "AGENT_GATEWAY_API_KEY", "MY_CUSTOM_MODEL_KEY"]) {
      expect(isSafeModelCredentialRef(allowed), allowed).toBe(true);
      expect(assertSafeModelCredentialRef(allowed)).toBe(allowed);
    }
    for (const unsafe of [
      "http://api.openai.com/v1",
      "https://localhost/v1",
      "https://127.0.0.1/v1",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.5/v1",
      "https://[::1]/v1",
      "https://user:pass@api.openai.com/v1",
    ]) {
      expect(() => assertSafeModelBaseUrl(unsafe), unsafe).toThrow();
    }
    expect(assertSafeModelBaseUrl("https://llm-proxy.example.com/v1/")).toBe("https://llm-proxy.example.com/v1");
    expect(sharesOfficialProviderOrigin("openai", "https://api.openai.com/v1")).toBe(true);
    expect(sharesOfficialProviderOrigin("openai", "https://evil.example.com/v1")).toBe(false);
    expect(sharesOfficialProviderOrigin("anthropic", "https://api.anthropic.com/v1")).toBe(true);
    expect(sharesOfficialProviderOrigin("anthropic", "https://evil.example.com/v1")).toBe(false);
  });

  it("refuses personal API keys on stepUp services and rejects ambient viaSelfService escalation", async () => {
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

    const selfService = defineService({
      name: "test.selfServiceBoundaryCheck",
      summary: "Synthetic self-service probe.",
      kind: "query",
      permission: "scoped",
      selfService: { contactField: "contactId" },
      input: z.object({ contactId: z.string().uuid() }),
      output: z.object({ ok: z.literal(true) }),
      handler: async () => ({ ok: true as const }),
    });

    const unrelatedKeyActor: Actor = {
      kind: "user",
      userId: "00000000-0000-4000-8000-000000000099",
      role: "owner",
      grants: [{ module: "*", access: "manage" }],
      keyScopes: ["contacts.list"],
      keyId: "00000000-0000-4000-8000-0000000000ab",
    };

    const selfErr = await failure(
      selfService.call({ contactId: "00000000-0000-4000-8000-000000000001" }, unrelatedKeyActor),
    );
    expect(selfErr.code).toBe("permission");
  });

  it("caps MCP JSON-RPC batch amplification at 10 requests", async () => {
    const oversized = Array.from({ length: 11 }, (_, index) => ({
      jsonrpc: "2.0",
      id: index + 1,
      method: "ping",
    }));
    const req = new Request("https://example.test/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(oversized),
    });
    const res = await handleMcp(req, { name: "freeholder", version: "1.0.0" });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: { message?: string } };
    expect(body.error?.message).toMatch(/maximum of 10/);
  });

  it("survives malformed percent-encoding in cookies without throwing URIError", () => {
    const req = new Request("https://example.test/", {
      headers: { cookie: "bad=%E0%A4%A; good=hello%20world" },
    });
    expect(readCookie(req, "bad")).toBeUndefined();
    expect(readCookie(req, "good")).toBe("hello world");
  });

  it("rejects control-character and protocol-relative open redirects in previewLandingPath", () => {
    expect(previewLandingPath("/about")).toBe("/about");
    expect(previewLandingPath("\t//evil.example/phish")).toBe("/");
    expect(previewLandingPath("//evil.example/phish")).toBe("/");
    expect(previewLandingPath("/\\evil.example/phish")).toBe("/");
    expect(previewLandingPath("https://evil.example/phish")).toBe("/");
  });

  it("hardens Razorpay, Mollie, and PayPal webhook verification boundaries", async () => {
    // Razorpay: unsigned x-razorpay-event-id header cannot override signed body event ID.
    const razorpaySecret = "rzp-test-secret-0123456789";
    const razorpayBody = JSON.stringify({
      event: "payment.captured",
      created_at: 1_700_000_000,
      payload: {
        payment: {
          entity: {
            id: "pay_test_123",
            status: "captured",
            amount: 2500,
            currency: "INR",
            created_at: 1_700_000_000,
          },
        },
      },
    });
    const razorpaySig = createHmac("sha256", razorpaySecret).update(razorpayBody).digest("hex");
    const razorpay = createRazorpayPayments({
      keyId: "rzp_test_key",
      keySecret: "rzp_test_secret",
      webhookSecrets: [razorpaySecret],
    });
    const toBytes = (text: string): Uint8Array<ArrayBuffer> => {
      const buf = new ArrayBuffer(Buffer.byteLength(text, "utf8"));
      const view = new Uint8Array(buf);
      view.set(Buffer.from(text, "utf8"));
      return view;
    };
    const nowIso = new Date().toISOString();

    const rzpA = await razorpay.verifyWebhook({
      body: toBytes(razorpayBody),
      headers: { "x-razorpay-signature": razorpaySig, "x-razorpay-event-id": "spoofed-a" },
      receivedAt: nowIso,
    });
    const rzpB = await razorpay.verifyWebhook({
      body: toBytes(razorpayBody),
      headers: { "x-razorpay-signature": razorpaySig, "x-razorpay-event-id": "spoofed-b" },
      receivedAt: nowIso,
    });
    expect(rzpA).toHaveLength(1);
    expect(rzpA[0]?.id).toBe(rzpB[0]?.id);
    expect(rzpA[0]?.id).not.toContain("spoofed");

    // Mollie: refuses unsigned JSON next-gen requests when webhookSecrets are configured.
    const mollie = createMolliePayments({
      apiKey: "test_mollie_key_01234567890123456789",
      webhookSecrets: ["mollie-webhook-secret"],
      fetch: async () => {
        throw new Error("should not call Mollie API on unsigned JSON request when secrets are configured");
      },
    });
    await expect(
      mollie.verifyWebhook({
        body: toBytes(JSON.stringify({ resource: "payment", id: "tr_test123" })),
        headers: { "content-type": "application/json" },
        receivedAt: nowIso,
      }),
    ).rejects.toThrow(/signature/i);

    // PayPal: refuses stale transmission timestamps before making outbound verification calls.
    const paypal = createPayPalPayments({
      clientId: "pp-client",
      clientSecret: "pp-secret",
      webhookId: "WH-TEST-123",
      fetch: async () => {
        throw new Error("should not call PayPal API for a stale webhook timestamp");
      },
    });
    const staleIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    await expect(
      paypal.verifyWebhook({
        body: toBytes(JSON.stringify({ id: "WH-EVT-1", event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: "cap_1" } })),
        headers: {
          "paypal-transmission-id": "tx-1",
          "paypal-transmission-time": staleIso,
          "paypal-transmission-sig": "sig-1",
          "paypal-cert-url": "https://api.paypal.com/cert.pem",
          "paypal-auth-algo": "SHA256withRSA",
        },
        receivedAt: nowIso,
      }),
    ).rejects.toThrow(/outside the allowed replay window|timestamp/i);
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
      command: "/usr/lib/node_modules/pnpm/bin/pnpm.cjs".includes(".cjs") ? "/usr/local/bin/node" : "/usr/lib/node_modules/pnpm/bin/pnpm.cjs",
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

  it("prevents delegated roles:manage staff from escalating privileges or modifying owner", async () => {
    const staffActor: Actor = {
      kind: "user",
      userId: "00000000-0000-4000-8000-000000000055",
      role: "staff",
      grants: [{ module: "roles", access: "manage" }],
      security: {
        twoFactorRequired: true,
        twoFactorEnrolled: true,
        twoFactorVerified: true,
        stepUpValid: true,
      },
    };

    const escalate = await failure(
      createRole.call(
        {
          name: "Sneaky Super",
          grants: [{ module: "invoicing", access: "manage" }],
        },
        staffActor,
      ),
    );
    expect(escalate.code).toBe("permission");

    const touchOwner = await failure(
      updateRole.call(
        {
          key: "owner",
          name: "Hijacked",
          grants: [{ module: "roles", access: "manage" }],
        },
        staffActor,
      ),
    );
    expect(touchOwner.code).toBe("permission");
  });

  it("refuses stepUp and non-agentCallable scopes in personal API keys", async () => {
    const [ownerRow] = await db()
      .insert(users)
      .values({
        email: "keyowner@example.test",
        passwordHash: "not-a-login-hash",
        role: "owner",
      })
      .returning({ id: users.id });

    const ownerActor: Actor = {
      kind: "user",
      userId: ownerRow!.id,
      role: "owner",
      grants: [{ module: "*", access: "manage" }],
      security: {
        twoFactorRequired: true,
        twoFactorEnrolled: true,
        twoFactorVerified: true,
        stepUpValid: true,
      },
    };

    const stepUpScope = await failure(
      createMyKey.call({ name: "bad-stepup", scopes: ["roles.create"] }, ownerActor),
    );
    expect(stepUpScope.code).toBe("validation");
  });

  it("computes storefrontStats via exact SQL aggregation", async () => {
    const published = await createProduct.call(
      {
        name: "Published Print",
        slug: "published-print",
        kind: "physical",
      },
      OWNER,
    );
    await db().update(products).set({ status: "active", publishedAt: new Date() }).where(eq(products.id, published.id));
    await createProduct.call(
      {
        name: "Draft Print",
        slug: "draft-print",
        kind: "physical",
      },
      OWNER,
    );

    const stats = await storefrontStats.call({}, OWNER);
    expect(stats.activeProducts).toBe(1);
    expect(stats.totalOrders).toBe(0);
    expect(stats.openOrders).toBe(0);
    expect(stats.fulfilledOrders).toBe(0);
  });
});

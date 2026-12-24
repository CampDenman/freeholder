// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { requestContextProxy } from "../../proxy";
import { passportConfig, safePassportConfig } from "@/core/passport/config";
import { env, resetEnvForTests } from "@/core/env";
import { normalizePassportOrigin, safePassportReturnPath, shouldProbePassport } from "@/core/passport/probe";
import {
  passportMac,
  hashSpokeSecret,
  verifySpokeSecret,
  derivePkceChallenge,
  generatePkceVerifier,
  verifyPkceVerifier,
  signPassportWebhook,
  verifyPassportWebhook,
} from "@/core/passport/crypto";
import { safeCustomerReturnPath } from "@/core/portal/return-path";

describe("Passport boundaries", () => {
  it("honours explicit deployment settings and always disables the playground", async () => {
    try {
      vi.stubEnv("FREEHOLDER_PASSPORT_MODE", "spoke");
      vi.stubEnv("APP_URL", "https://shop.example");
      vi.stubEnv("FREEHOLDER_PASSPORT_HUB_URL", "https://accounts.example/");
      vi.stubEnv("FREEHOLDER_PASSPORT_CLIENT_ID", "fhp_1234567890abcdef");
      vi.stubEnv("FREEHOLDER_PASSPORT_CLIENT_SECRET", generatePkceVerifier());
      resetEnvForTests();
      expect(await passportConfig()).toMatchObject({
        managed: true,
        mode: "spoke",
        probe: true,
        hubUrl: "https://accounts.example",
      });
      vi.stubEnv("FREEHOLDER_PASSPORT_PROBE", "false");
      resetEnvForTests();
      expect((await passportConfig()).probe).toBe(false);
      vi.stubEnv("FREEHOLDER_PLAYGROUND", "1");
      resetEnvForTests();
      expect((await passportConfig()).mode).toBe("off");
    } finally {
      vi.unstubAllEnvs();
      resetEnvForTests();
    }
  });
  it("separates probe state, cookie, browser logout and delivery keys", () => {
    const secret = generatePkceVerifier();
    const tags = (["tx-cookie", "probe-state", "logout-redirect", "backchannel-logout"] as const).map((p) =>
      passportMac(secret, p, "123.data"),
    );
    expect(new Set(tags).size).toBe(4);
    expect(verifyPassportWebhook(secret, 123, "data", tags[0]!, 123)).toBe(false);
  });
  it("probes only fresh document navigations", () => {
    const fresh = { mode: "spoke", method: "GET", secFetchDest: "document", path: "/shop" };
    expect(shouldProbePassport(fresh)).toBe(true);
    for (const override of [
      { mode: "off" },
      { mode: "hub" },
      { probe: false },
      { hasSession: true },
      { probed: true },
      { prefetch: true },
      { userAgent: "Googlebot" },
      { method: "POST" },
      { secFetchDest: null },
      { secFetchDest: "image" },
    ])
      expect(shouldProbePassport({ ...fresh, ...override })).toBe(false);
    for (const path of [
      "/api/x",
      "/_next/a",
      "/admin",
      "/login",
      "/setup",
      "/preview",
      "/portal/login",
      "/fr/portal/magic",
      "/robots.txt",
      "/sitemap.xml",
      "/.well-known/test",
      "/favicon.ico",
      "/photo.webp",
    ])
      expect(shouldProbePassport({ ...fresh, path }), path).toBe(false);
  });
  it("projects an environment probe before rendering, without a bounce loop", () => {
    try {
      vi.stubEnv("FREEHOLDER_PASSPORT_MODE", "spoke");
      resetEnvForTests();
      vi.stubEnv("APP_URL", "https://site.example");
      vi.stubEnv("FREEHOLDER_PASSPORT_HUB_URL", "https://hub.example");
      vi.stubEnv("FREEHOLDER_PASSPORT_CLIENT_ID", "fhp_1234567890abcdef");
      vi.stubEnv("FREEHOLDER_PASSPORT_CLIENT_SECRET", generatePkceVerifier());
      resetEnvForTests();
      const visit = (cookie = "") =>
        requestContextProxy(
          new NextRequest("https://site.example/shop?q=a", {
            headers: { "sec-fetch-dest": "document", cookie },
          }),
        );
      expect(visit().headers.get("location")).toBe(
        "https://site.example/api/passport/probe?returnTo=%2Fshop%3Fq%3Da",
      );
      const recovery = new NextRequest("https://site.example/?fh_passport_skip=1", {
        headers: { "sec-fetch-dest": "document" },
      });
      expect(requestContextProxy(recovery).status).toBe(200);
      expect(visit("fh_passport_probed=1").status).toBe(200);
      expect(visit("freeholder_session=token").status).toBe(200);
      vi.stubEnv("FREEHOLDER_PASSPORT_MODE", "off");
      resetEnvForTests();
      expect(visit().status).toBe(200);
    } finally {
      vi.unstubAllEnvs();
      resetEnvForTests();
    }
  });
  it("isolates invalid managed settings from public and local login requests", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      vi.stubEnv("APP_URL", "https://shop.example");
      vi.stubEnv("FREEHOLDER_PASSPORT_MODE", "spoke");
      vi.stubEnv("FREEHOLDER_PASSPORT_CLIENT_ID", "fhp_1234567890abcdef");
      for (const [url, key] of [
        ["https://accounts.example/path", generatePkceVerifier()],
        ["https://accounts.example", "short"],
      ] as const) {
        vi.stubEnv("FREEHOLDER_PASSPORT_HUB_URL", url);
        vi.stubEnv("FREEHOLDER_PASSPORT_CLIENT_SECRET", key);
        resetEnvForTests();
        expect(() => env()).not.toThrow();
        await expect(passportConfig()).rejects.toThrow();
        for (const path of ["/", "/portal/login", "/admin"]) {
          expect(
            requestContextProxy(
              new NextRequest("https://shop.example" + path, { headers: { "sec-fetch-dest": "document" } }),
            ).status,
          ).toBeLessThan(400);
          expect((await safePassportConfig()).mode).toBe("off");
        }
      }
      expect(warning).toHaveBeenCalledTimes(1);
    } finally {
      warning.mockRestore();
      vi.unstubAllEnvs();
      resetEnvForTests();
    }
  });
  it("limits redirects to canonical origins and relative paths", () => {
    expect(normalizePassportOrigin("https://EXAMPLE.org:443/")).toBe("https://example.org");
    expect(normalizePassportOrigin("http://localhost:3000", true)).toBe("http://localhost:3000");
    for (const u of [
      "http://localhost",
      "https://user@example.org",
      "https://a/b",
      "https://a#x",
      "https://a?x",
      "http://example.org",
    ])
      expect(() => normalizePassportOrigin(u)).toThrow();
    for (const p of [
      "//evil.org",
      "/\\evil.org",
      "/https:evil",
      "/%2fexample",
      "/\n",
      "/" + "a".repeat(2048),
      "/..//evil",
    ])
      expect(safePassportReturnPath(p)).toBe("/");
    expect(safePassportReturnPath("/shop?q=hat")).toBe("/shop?q=hat");
    expect(safePassportReturnPath("/book?time=10:00#slot:1")).toBe("/book?time=10:00#slot:1");
    expect(safePassportReturnPath("/book:bad?time=10:00")).toBe("/");
    const resume = "/api/passport/authorize?redirect_uri=https%3A%2F%2Fa.example";
    expect(safeCustomerReturnPath(resume)).toBe(resume);
    expect(safeCustomerReturnPath("/api/passport/logout?x")).toBe("/portal");
  });
  it("binds secret, verifier, timestamp and exact body", () => {
    const key = generatePkceVerifier(),
      hash = hashSpokeSecret(key);
    expect(hashSpokeSecret(key)).not.toBe(hash);
    expect(verifySpokeSecret(key, hash)).toBe(true);
    expect(verifySpokeSecret("wrong", hash)).toBe(false);
    const challenge = derivePkceChallenge(key);
    expect(verifyPkceVerifier(key, challenge)).toBe(true);
    expect(verifyPkceVerifier(generatePkceVerifier(), challenge)).toBe(false);
    const sig = signPassportWebhook(key, 500, "{}");
    expect(verifyPassportWebhook(key, 500, "{}", sig, 800)).toBe(true);
    for (const now of [199, 801]) expect(verifyPassportWebhook(key, 500, "{}", sig, now)).toBe(false);
    expect(verifyPassportWebhook(key, 500, "{ }", sig, 500)).toBe(false);
  });
});

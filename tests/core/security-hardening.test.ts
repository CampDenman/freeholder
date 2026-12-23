// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createApiKey } from "@/core/apikeys/service";
import { completeTwoFactorLogin, confirmTotpEnrollment, verifyStepUpCode } from "@/core/auth/two-factor";
import { findMeStillContactId, verifyFindMeStillDocument } from "@/core/findmestill/discovery";
import { logUnhandledFailure } from "@/core/safe-failure-log";
import { defineService, redact, type ServiceError } from "@/core/service";

describe("security hardening invariants", () => {
  it("fails closed when a step-up service receives a user actor with missing security context", async () => {
    const guarded = defineService({
      name: "test.stepUpFailClosed",
      summary: "Test step-up fail-closed behavior.",
      kind: "query",
      permission: "authenticated",
      stepUp: true,
      input: z.object({}),
      handler: async () => ({ ok: true }),
    });

    await expect(
      guarded.call({}, {
        kind: "user",
        userId: "00000000-0000-4000-8000-000000000099",
        role: "owner",
        grants: [{ module: "*", access: "manage" }],
      }),
    ).rejects.toMatchObject({ code: "step_up_required" } satisfies Partial<ServiceError>);
  });

  it("redacts 2FA codes, pins, cookies, and authorization headers without over-redacting benign codes", () => {
    const result = redact({
      code: "123456",
      pin: "9999",
      authorization: "Bearer secret",
      cookie: "sid=abc",
      totpCode: "654321",
      recoveryCode: "ABCD-EFGH",
      countryCode: "CA",
      currencyCode: "CAD",
      postalCode: "V0R 1T0",
      nested: { code: "111222", token: "tok_123" },
    });

    expect(result).toEqual({
      code: "[redacted]",
      pin: "[redacted]",
      authorization: "[redacted]",
      cookie: "[redacted]",
      totpCode: "[redacted]",
      recoveryCode: "[redacted]",
      countryCode: "CA",
      currencyCode: "CAD",
      postalCode: "V0R 1T0",
      nested: { code: "[redacted]", token: "[redacted]" },
    });
  });

  it("declares empty auditInputFields on credential/2FA verification services", () => {
    expect(completeTwoFactorLogin.def.auditInputFields).toEqual([]);
    expect(confirmTotpEnrollment.def.auditInputFields).toEqual([]);
    expect(verifyStepUpCode.def.auditInputFields).toEqual([]);
  });

  it("does not expose tokenHash in apikeys.create output schema", () => {
    const shape = (createApiKey.def.output as z.ZodObject<Record<string, z.ZodType>>).shape;
    expect(shape).not.toHaveProperty("tokenHash");
    expect(shape).toHaveProperty("token");
    expect(shape).toHaveProperty("prefix");
  });

  it("emits structured webhook failure logs with a UUID requestId and no raw error object", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      logUnhandledFailure("webhook");
      expect(spy).toHaveBeenCalledTimes(1);
      const logged = spy.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(logged.event).toBe("unhandled_failure");
      expect(logged.surface).toBe("webhook");
      expect(logged.category).toBe("internal");
      expect(logged.code).toBe("internal");
      expect(logged.requestId).toMatch(/^[a-f0-9-]{36}$/);
    } finally {
      spy.mockRestore();
    }
  });

  it("enforces canonical RFC 7638 base64url trailing bits and valid clock in FindMeStill discovery", () => {
    // 43rd base64url char of a 32-byte digest must have its 2 trailing bits zero ([AEIMQUYcgkosw048]).
    expect(findMeStillContactId.safeParse(`fms1-${"A".repeat(42)}A`).success).toBe(true);
    expect(findMeStillContactId.safeParse(`fms1-${"A".repeat(42)}B`).success).toBe(false);
    expect(() => verifyFindMeStillDocument(Buffer.from('["invalid"]'), `fms1-${"A".repeat(43)}`, 0)).toThrow(
      "valid UTC clock",
    );
  });
});

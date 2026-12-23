// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vitest";
import { hashPassword, passwordNeedsRehash, verifyPassword } from "@/core/auth/passwords";

describe("password hashing", () => {
  it("verifies the password it hashed", async () => {
    const stored = await hashPassword("correct horse battery staple");
    await expect(
      verifyPassword("correct horse battery staple", stored),
    ).resolves.toBe(true);
  });

  it("rejects the wrong password", async () => {
    const stored = await hashPassword("correct horse battery staple");
    await expect(verifyPassword("Correct horse battery staple", stored))
      .resolves.toBe(false);
    await expect(verifyPassword("", stored)).resolves.toBe(false);
  });

  it("salts, so identical passwords hash differently", async () => {
    const a = await hashPassword("same password twice");
    const b = await hashPassword("same password twice");
    expect(a).not.toBe(b);
    await expect(verifyPassword("same password twice", a)).resolves.toBe(true);
    await expect(verifyPassword("same password twice", b)).resolves.toBe(true);
  });

  it("stores OWASP-aligned parameters and flags legacy cost hashes for rehash", async () => {
    const stored = await hashPassword("whatever");
    const [scheme, n, r, p, salt, key] = stored.split(":");
    expect(scheme).toBe("scrypt");
    expect(Number(n)).toBeGreaterThanOrEqual(65536);
    expect(Number(r)).toBeGreaterThanOrEqual(8);
    expect(Number(p)).toBeGreaterThanOrEqual(2);
    expect(salt).toBeTruthy();
    expect(key).toBeTruthy();
    expect(passwordNeedsRehash(stored)).toBe(false);
    expect(passwordNeedsRehash("scrypt:16384:8:1:c2FsdA==:a2V5")).toBe(true);
  });

  it("never treats a malformed or adversarial-cost stored value as a match", async () => {
    for (const junk of [
      "",
      "not-a-hash",
      "scrypt:16384:8:1:onlyfiveparts",
      "bcrypt:16384:8:1:c2FsdA==:a2V5",
      "scrypt::::::",
      // Corrupted records must answer "no", not throw.
      "scrypt:16384:8:1::",
      "scrypt:16384:8:1::a2V5",
      "scrypt:abc:8:1:c2FsdA==:a2V5",
      "scrypt:0:8:1:c2FsdA==:a2V5",
      "scrypt:16384:0:1:c2FsdA==:a2V5",
      // Non-power-of-two or excessive CPU/memory cost (including boundary
      // values where OpenSSL memory overhead exceeds maxmem) must fail closed.
      "scrypt:12345:8:1:c2FsdA==:a2V5",
      "scrypt:131072:8:1:c2FsdA==:a2V5",
      "scrypt:1048576:8:1:c2FsdA==:a2V5",
      "scrypt:65536:64:1:c2FsdA==:a2V5",
      "scrypt:65536:8:99:c2FsdA==:a2V5",
    ]) {
      await expect(verifyPassword("anything", junk)).resolves.toBe(false);
    }
  });
});

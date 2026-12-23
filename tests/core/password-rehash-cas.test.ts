// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Regression tests proving opportunistic password rehashing on login upgrades
// legacy scrypt hashes and uses compare-and-set so a concurrent password change
// or reset can never be overwritten by an older password.
import { randomBytes, scryptSync } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as passwords from "@/core/auth/passwords";
import { users } from "@/core/auth/schema";
import { login } from "@/core/auth/service";
import { closeDb, db } from "@/core/db";
import { ready } from "@/core/runtime";
import { ANONYMOUS, failure, hasDatabase, truncateSpine } from "../helpers/spine";

function legacyHash(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt:16384:8:1:${salt.toString("base64")}:${key.toString("base64")}`;
}

describe.runIf(hasDatabase)("opportunistic login password rehash CAS", () => {
  beforeEach(async () => {
    await ready();
    await truncateSpine();
  }, 60_000);

  afterAll(closeDb);

  it("upgrades a legacy N=16384 hash to OWASP-aligned parameters on successful login", async () => {
    const email = "rehash-upgrade@example.test";
    const oldPassword = "correct-horse-legacy-pass";
    const oldHash = legacyHash(oldPassword);
    await db().insert(users).values({ email, role: "customer", passwordHash: oldHash });

    const session = await login.call({ email, password: oldPassword }, ANONYMOUS);
    expect(session.token).toBeTruthy();

    const [row] = await db().select({ passwordHash: users.passwordHash }).from(users).where(eq(users.email, email));
    expect(row?.passwordHash).toBeTruthy();
    expect(row?.passwordHash).not.toBe(oldHash);
    expect(passwords.passwordNeedsRehash(row!.passwordHash!)).toBe(false);
    await expect(passwords.verifyPassword(oldPassword, row!.passwordHash!)).resolves.toBe(true);
  });

  it("never overwrites a concurrent password change when a legacy login finishes rehashing", async () => {
    const email = "rehash-race@example.test";
    const oldPassword = "old-compromised-password-1";
    const newPassword = "fresh-rotated-password-2";
    const oldHash = legacyHash(oldPassword);
    const newHash = await passwords.hashPassword(newPassword);
    await db().insert(users).values({ email, role: "customer", passwordHash: oldHash });

    // Simulate a password reset committing right before login's rehash UPDATE runs.
    const realHashPassword = passwords.hashPassword;
    const spy = vi.spyOn(passwords, "hashPassword").mockImplementationOnce(async (pw: string) => {
      await db().update(users).set({ passwordHash: newHash }).where(eq(users.email, email));
      return realHashPassword(pw);
    });

    try {
      const err = await failure(login.call({ email, password: oldPassword }, ANONYMOUS));
      expect(err.code).toBe("permission");
    } finally {
      spy.mockRestore();
    }

    const [row] = await db().select({ passwordHash: users.passwordHash }).from(users).where(eq(users.email, email));
    expect(row?.passwordHash).toBe(newHash);
    await expect(passwords.verifyPassword(newPassword, row!.passwordHash!)).resolves.toBe(true);
    await expect(passwords.verifyPassword(oldPassword, row!.passwordHash!)).resolves.toBe(false);
  });
});

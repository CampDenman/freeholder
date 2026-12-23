// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Password hashing (MASTER.md §9: hand-rolled thin, no auth SaaS). scrypt
// from node:crypto — zero dependencies, memory-hard, boring. The stored
// format is self-describing so parameters can be raised over time and older
// hashes opportunistically rehashed when their owners next log in.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

// OWASP-aligned parameters: N=2^16, r=8, p=2 (64 MiB per derivation — same CPU
// cost as N=2^17, r=8, p=1 while fitting comfortably on 2 GB self-hosted VPSs).
const N = 65536;
const r = 8;
const p = 2;
const KEYLEN = 32;
const MAX_VERIFIED_N = 262144;
const MAX_VERIFIED_R = 16;
const MAX_VERIFIED_P = 8;
const MAXMEM = 128 * 1024 * 1024;

// Constant-cost dummy hash for unknown accounts so failed logins always spend
// one full scrypt derivation rather than returning early.
const DUMMY_HASH =
  "scrypt:65536:8:2:AAAAAAAAAAAAAAAAAAAAAA==:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

function isPowerOfTwo(value: number): boolean {
  return Number.isInteger(value) && value >= 2 && (value & (value - 1)) === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, { N, r, p, maxmem: MAXMEM });
  return `scrypt:${N}:${r}:${p}:${salt.toString("base64")}:${key.toString("base64")}`;
}

export function passwordNeedsRehash(stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return true;
  const storedN = Number(parts[1]);
  const storedR = Number(parts[2]);
  const storedP = Number(parts[3]);
  return storedN < N || storedR < r || storedP < p;
}

export async function verifyDummyPassword(password: string): Promise<void> {
  await verifyPassword(password, DUMMY_HASH);
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, nStr, rStr, pStr, saltB64, keyB64] = parts;
  const salt = Buffer.from(saltB64!, "base64");
  const expected = Buffer.from(keyB64!, "base64");
  const cost = { N: Number(nStr), r: Number(rStr), p: Number(pStr) };
  // A truncated, corrupted, or adversarial-cost record fails closed so a
  // tampered hash row cannot crash the process or trigger excessive memory use.
  if (salt.length === 0 || expected.length === 0 || expected.length > 128) return false;
  if (!isPowerOfTwo(cost.N) || cost.N > MAX_VERIFIED_N) return false;
  if (!Number.isInteger(cost.r) || cost.r < 1 || cost.r > MAX_VERIFIED_R) return false;
  if (!Number.isInteger(cost.p) || cost.p < 1 || cost.p > MAX_VERIFIED_P) return false;
  // OpenSSL reserves a small overhead beyond 128 * N * r; enforce a strict
  // bound and fail closed on any OpenSSL/libcrypto rejection.
  if (128 * cost.N * (cost.r + 1) > MAXMEM) return false;

  try {
    const key = await scrypt(password, salt, expected.length, {
      ...cost,
      maxmem: MAXMEM,
    });
    return timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

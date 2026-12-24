// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { createHash, randomBytes, createHmac, timingSafeEqual } from "node:crypto";
export const randomToken = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export function equal(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export function hashSpokeSecret(secret: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + sha256(salt + ":" + secret);
}
export function verifySpokeSecret(secret: string, stored: string) {
  const [salt, hash] = stored.split(":");
  return /^[a-f0-9]{32}:[a-f0-9]{64}$/.test(stored) && equal(hash!, sha256(salt + ":" + secret));
}
export const generatePkceVerifier = randomToken;
export const derivePkceChallenge = (s: string) => createHash("sha256").update(s).digest("base64url");
export const verifyPkceVerifier = (s: string, c: string) =>
  /^[A-Za-z0-9._~-]{43,128}$/.test(s) && equal(derivePkceChallenge(s), c);
type Purpose = "probe-state" | "tx-cookie" | "logout-redirect" | "backchannel-logout" | "password-resume";
export function passportMac(secret: string, purpose: Purpose, message: string) {
  const key = createHmac("sha256", secret)
    .update("freeholder-passport:" + purpose + ":v1")
    .digest();
  return createHmac("sha256", key).update(message).digest("hex");
}
export const signPassportWebhook = (secret: string, timestampSec: number, rawBody: string) =>
  passportMac(secret, "backchannel-logout", timestampSec + "." + rawBody);
export function verifyPassportWebhook(
  secret: string,
  timestampSec: number,
  rawBody: string,
  signature: string,
  now = Math.floor(Date.now() / 1000),
) {
  return (
    Number.isSafeInteger(timestampSec) &&
    Math.abs(now - timestampSec) <= 300 &&
    equal(signature, signPassportWebhook(secret, timestampSec, rawBody))
  );
}

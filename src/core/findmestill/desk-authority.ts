// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Browser- and server-safe implementation of FindMeStill Desk Device Authority v0.1
// (`findmestill-desk-device-v0.1`) and fixed-bucket delivery envelope padding (`fms-delivery-v0.1`).
// Uses standard Web Crypto only so `"use client"` components and server code share exact bytes.

export const DESK_DEVICE_PROFILE = "findmestill-desk-device-v0.1" as const;
export const MAX_AUTHORIZATION_BYTES = 2048;
export const MAX_AUTHORIZATION_LIFETIME_SECONDS = 366 * 86_400;
export const CLOCK_SKEW_SECONDS = 300;
export const ALLOWED_DESK_SCOPES = ["desk.call", "desk.message"] as const;
export type DeskScope = (typeof ALLOWED_DESK_SCOPES)[number];
export const ENVELOPE_BUCKETS = [1024, 4096, 16384, 65536] as const;

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const contactIdPattern = /^fms1-[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

export interface Ed25519Jwk {
  crv: "Ed25519";
  kty: "OKP";
  x: string;
}

export interface VerifiedDeskDeviceAuthorization {
  profile: typeof DESK_DEVICE_PROFILE;
  identity: string;
  rootPublicKey: Ed25519Jwk;
  deviceId: string;
  memberId: string;
  devicePublicKey: string;
  scopes: DeskScope[];
  issuedAt: number;
  expiresAt: number;
  compactJws: string;
}

export class DeskAuthorityError extends Error {
  readonly code: string;
  constructor(code: string, message = code) {
    super(message);
    this.name = "DeskAuthorityError";
    this.code = code;
  }
}

function need(condition: unknown, code = "invalid_authorization"): asserts condition {
  if (!condition) throw new DeskAuthorityError(code);
}

export function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeBase64Url(segment: string, maxLength: number): Uint8Array {
  need(
    typeof segment === "string"
      && segment.length > 0
      && segment.length <= maxLength
      && !/[^A-Za-z0-9_-]/.test(segment)
      && segment.length % 4 !== 1,
    "invalid_encoding",
  );
  const raw = atob(segment.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  need(encodeBase64Url(bytes) === segment, "invalid_encoding");
  return bytes;
}

const protectedHeaderSegment = encodeBase64Url(
  encoder.encode(`{"alg":"Ed25519","typ":"${DESK_DEVICE_PROFILE}"}`),
);

function canonicalJwk(jwk: unknown): Ed25519Jwk {
  need(jwk && typeof jwk === "object" && !Array.isArray(jwk) && Object.keys(jwk).length === 3);
  const record = jwk as { crv?: unknown; kty?: unknown; x?: unknown };
  need(record.crv === "Ed25519" && record.kty === "OKP" && typeof record.x === "string");
  need(decodeBase64Url(record.x, 43).length === 32);
  return { crv: "Ed25519", kty: "OKP", x: record.x };
}

function validateScopes(scopes: unknown): DeskScope[] {
  need(Array.isArray(scopes) && scopes.length >= 1 && scopes.length <= ALLOWED_DESK_SCOPES.length, "invalid_scope");
  const seen = new Set<string>();
  const checked: DeskScope[] = [];
  for (const scope of scopes as unknown[]) {
    need(
      typeof scope === "string"
        && (ALLOWED_DESK_SCOPES as readonly string[]).includes(scope)
        && !seen.has(scope),
      "invalid_scope",
    );
    seen.add(scope);
    checked.push(scope as DeskScope);
  }
  const sorted = [...checked].sort();
  need(checked.every((scope, index) => scope === sorted[index]), "invalid_scope");
  return sorted;
}

export async function deriveContactId(jwk: Ed25519Jwk): Promise<string> {
  const canonical = canonicalJwk(jwk);
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(JSON.stringify(canonical)));
  return `fms1-${encodeBase64Url(new Uint8Array(digest))}`;
}

export async function signDeskDeviceAuthorization(input: {
  privateKey: CryptoKey;
  publicJwk: Ed25519Jwk;
  deviceId: string;
  memberId: string;
  devicePublicKey: string;
  scopes?: readonly DeskScope[];
  issuedAt: number;
  expiresAt: number;
}): Promise<string> {
  const jwk = canonicalJwk(input.publicJwk);
  const identity = await deriveContactId(jwk);
  need(uuidPattern.test(input.deviceId));
  need(uuidPattern.test(input.memberId));
  need(input.devicePublicKey.length === 43 && decodeBase64Url(input.devicePublicKey, 43).length === 32);
  const scopes = validateScopes([...(input.scopes ?? ["desk.message"])].sort());
  need(Number.isSafeInteger(input.issuedAt) && input.issuedAt >= 1, "invalid_clock");
  need(
    Number.isSafeInteger(input.expiresAt)
      && input.expiresAt > input.issuedAt
      && input.expiresAt - input.issuedAt <= MAX_AUTHORIZATION_LIFETIME_SECONDS,
    "invalid_lifetime",
  );
  const payload = [
    DESK_DEVICE_PROFILE,
    identity,
    jwk,
    input.deviceId,
    input.memberId,
    input.devicePublicKey,
    scopes,
    input.issuedAt,
    input.expiresAt,
  ];
  const payloadSegment = encodeBase64Url(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${protectedHeaderSegment}.${payloadSegment}`;
  const signature = new Uint8Array(await crypto.subtle.sign("Ed25519", input.privateKey, encoder.encode(signingInput)));
  need(signature.length === 64, "invalid_signature");
  const compactJws = `${signingInput}.${encodeBase64Url(signature)}`;
  need(compactJws.length <= MAX_AUTHORIZATION_BYTES, "authorization_too_large");
  return compactJws;
}

export async function verifyDeskDeviceAuthorization(
  compactJws: string,
  expectedIdentity: string,
  now: number,
  options: {
    expectedRootPublicKeyX?: string;
    requiredScope?: DeskScope;
    allowExpired?: boolean;
  } = {},
): Promise<VerifiedDeskDeviceAuthorization> {
  need(contactIdPattern.test(expectedIdentity), "invalid_id");
  need(Number.isSafeInteger(now) && now >= 1, "invalid_clock");
  need(typeof compactJws === "string" && compactJws.length > 0 && compactJws.length <= MAX_AUTHORIZATION_BYTES);

  const parts = compactJws.split(".");
  need(parts.length === 3);
  const [headerSegment, payloadSegment, signatureSegment] = parts as [string, string, string];
  need(headerSegment === protectedHeaderSegment);

  const signature = decodeBase64Url(signatureSegment, 86);
  need(signature.length === 64);

  const payloadBytes = decodeBase64Url(payloadSegment, MAX_AUTHORIZATION_BYTES);
  let text: string;
  let fields: unknown;
  try {
    text = decoder.decode(payloadBytes);
    fields = JSON.parse(text);
  } catch {
    throw new DeskAuthorityError("invalid_authorization");
  }
  need(Array.isArray(fields) && fields.length === 9);
  const tuple = fields as unknown[];
  const [profile, identity, rawJwk, deviceId, memberId, devicePublicKey, rawScopes, issuedAt, expiresAt] = tuple;
  need(profile === DESK_DEVICE_PROFILE);
  need(typeof identity === "string" && contactIdPattern.test(identity), "invalid_id");
  need(identity === expectedIdentity, "identity_mismatch");
  const rootPublicKey = canonicalJwk(rawJwk);
  need(typeof deviceId === "string" && uuidPattern.test(deviceId));
  need(typeof memberId === "string" && uuidPattern.test(memberId));
  need(typeof devicePublicKey === "string" && devicePublicKey.length === 43 && decodeBase64Url(devicePublicKey, 43).length === 32);
  const scopes = validateScopes(rawScopes);
  need(typeof issuedAt === "number" && Number.isSafeInteger(issuedAt) && issuedAt >= 1);
  need(
    typeof expiresAt === "number"
      && Number.isSafeInteger(expiresAt)
      && expiresAt > issuedAt
      && expiresAt - issuedAt <= MAX_AUTHORIZATION_LIFETIME_SECONDS,
  );

  const canonical = JSON.stringify([
    DESK_DEVICE_PROFILE,
    identity,
    rootPublicKey,
    deviceId,
    memberId,
    devicePublicKey,
    scopes,
    issuedAt,
    expiresAt,
  ]);
  need(canonical === text);
  need((await deriveContactId(rootPublicKey)) === identity, "identity_mismatch");

  if (options.expectedRootPublicKeyX !== undefined) {
    need(rootPublicKey.x === options.expectedRootPublicKeyX, "identity_mismatch");
  }
  if (options.requiredScope !== undefined) {
    need(scopes.includes(options.requiredScope), "missing_scope");
  }
  need(issuedAt <= now + CLOCK_SKEW_SECONDS, "future_authorization");
  if (!options.allowExpired) {
    need(expiresAt > now, "expired_authorization");
  }

  const key = await crypto.subtle.importKey("jwk", rootPublicKey, "Ed25519", false, ["verify"]);
  const verified = await crypto.subtle.verify(
    "Ed25519",
    key,
    signature as BufferSource,
    encoder.encode(`${headerSegment}.${payloadSegment}`),
  );
  need(verified, "invalid_signature");

  return {
    profile: DESK_DEVICE_PROFILE,
    identity,
    rootPublicKey,
    deviceId,
    memberId,
    devicePublicKey,
    scopes,
    issuedAt,
    expiresAt,
    compactJws,
  };
}

/** Pad opaque ciphertext to the smallest fixed bucket (`1/4/16/64 KiB`). */
export function padEnvelopePayload(payload: Uint8Array): Uint8Array {
  need(payload instanceof Uint8Array, "invalid_envelope");
  const needed = 4 + payload.length;
  const bucket = ENVELOPE_BUCKETS.find((size) => size >= needed);
  need(bucket !== undefined, "envelope_too_large");
  const out = new Uint8Array(bucket);
  new DataView(out.buffer).setUint32(0, payload.length, false);
  out.set(payload, 4);
  return out;
}

/** Unpad a fixed-bucket envelope, failing closed on non-canonical bucket sizes or non-zero padding. */
export function unpadEnvelopePayload(padded: Uint8Array): Uint8Array {
  need(padded instanceof Uint8Array && (ENVELOPE_BUCKETS as readonly number[]).includes(padded.length), "invalid_envelope");
  const length = new DataView(padded.buffer, padded.byteOffset, padded.byteLength).getUint32(0, false);
  need(length <= padded.length - 4, "invalid_envelope");
  const expectedBucket = ENVELOPE_BUCKETS.find((size) => size >= 4 + length);
  need(expectedBucket === padded.length, "invalid_envelope");
  for (let i = 4 + length; i < padded.length; i += 1) {
    need(padded[i] === 0, "invalid_envelope");
  }
  return padded.subarray(4, 4 + length);
}

/** SHA-256 hex digest using standard Web Crypto. */
export async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Generate a 256-bit cryptographically random unpadded base64url opaque token. */
export function randomOpaqueToken(): string {
  return encodeBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Convert standard base64 to unpadded base64url (used to align OpenMLS 32-byte raw keys). */
export function base64ToBase64Url(value: string): string {
  return value.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Convert unpadded base64url to standard padded base64 (used when passing raw keys to OpenMLS). */
export function base64UrlToBase64(value: string): string {
  const base = value.replaceAll("-", "+").replaceAll("_", "/");
  const remainder = base.length % 4;
  return remainder === 0 ? base : base + "=".repeat(4 - remainder);
}

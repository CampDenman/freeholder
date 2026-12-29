// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Browser- and server-safe implementation of FindMeStill Oblivious HTTP (`findmestill-ohttp-v1`,
// RFC 9458 IP-blinding flow using standard Web Crypto ECDH P-256 + HKDF-SHA256 + AES-256-GCM).

import { decodeBase64Url, encodeBase64Url } from "./desk-authority";

export const OHTTP_PROFILE = "findmestill-ohttp-v1" as const;
export const OHTTP_REQUEST_MEDIA_TYPE = "message/ohttp-req" as const;
export const OHTTP_RESPONSE_MEDIA_TYPE = "message/ohttp-res" as const;
export const OHTTP_ALG_P256_HKDF_SHA256_AES256GCM = 1 as const;
export const MAX_OHTTP_BYTES = 256 * 1024;

export interface OhttpKeyConfig {
  profile: typeof OHTTP_PROFILE;
  keyId: number;
  algId: typeof OHTTP_ALG_P256_HKDF_SHA256_AES256GCM;
  publicKey: string;
}

export interface OhttpContext {
  sharedSecret: Uint8Array;
  header: Uint8Array;
  reqNonce: Uint8Array;
}

export interface OhttpInnerRequest {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  headers?: [string, string][] | Record<string, string>;
  body?: Uint8Array | string;
}

export interface OhttpInnerResponse {
  status: number;
  headers?: [string, string][] | Record<string, string>;
  body?: Uint8Array | string;
}

export class OhttpError extends Error {
  readonly code: string;
  constructor(code: string, message = code) {
    super(message);
    this.name = "OhttpError";
    this.code = code;
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const reqSalt = encoder.encode("findmestill-ohttp-v1:req-salt");
const reqInfo = encoder.encode("findmestill-ohttp-v1:req-key");
const resInfo = encoder.encode("findmestill-ohttp-v1:res-key");
const reqAadPrefix = encoder.encode("findmestill-ohttp-v1:req:");
const resAadPrefix = encoder.encode("findmestill-ohttp-v1:res:");
const rawPubKeyBytes = 65;
const headerBytes = 2 + rawPubKeyBytes;
const nonceBytes = 12;
const tagBytes = 16;

function need(condition: unknown, code = "invalid_ohttp"): asserts condition {
  if (!condition) throw new OhttpError(code);
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function sanitizeHeaders(headers?: unknown): [string, string][] {
  if (!headers) return [];
  const entries = Array.isArray(headers)
    ? headers
    : typeof headers === "object"
      ? Object.entries(headers as Record<string, unknown>)
      : [];
  const out: [string, string][] = [];
  for (const pair of entries) {
    need(Array.isArray(pair) && pair.length === 2, "invalid_headers");
    const [k, v] = pair as [unknown, unknown];
    need(
      typeof k === "string"
        && typeof v === "string"
        && k.length >= 1
        && k.length <= 128
        && v.length <= 4096
        && !/[\r\n]/.test(k)
        && !/[\r\n]/.test(v),
      "invalid_headers",
    );
    out.push([k.toLowerCase(), v]);
  }
  return out;
}

async function deriveAesKey(
  sharedSecret: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  usage: "encrypt" | "decrypt",
): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey("raw", sharedSecret as BufferSource, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: info as BufferSource },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

export async function exportOhttpKeyConfig(publicKey: CryptoKey, keyId = 1): Promise<OhttpKeyConfig> {
  need(Number.isInteger(keyId) && keyId >= 0 && keyId <= 255, "invalid_key_id");
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", publicKey));
  need(raw.length === rawPubKeyBytes && raw[0] === 0x04, "invalid_key_config");
  return {
    profile: OHTTP_PROFILE,
    keyId,
    algId: OHTTP_ALG_P256_HKDF_SHA256_AES256GCM,
    publicKey: encodeBase64Url(raw),
  };
}

export function validateOhttpKeyConfig(config: unknown): {
  keyId: number;
  algId: number;
  rawPublicKey: Uint8Array;
} {
  need(config && typeof config === "object" && !Array.isArray(config), "invalid_key_config");
  const c = config as Partial<OhttpKeyConfig>;
  need(c.profile === OHTTP_PROFILE, "invalid_key_config");
  need(typeof c.keyId === "number" && Number.isInteger(c.keyId) && c.keyId >= 0 && c.keyId <= 255, "invalid_key_config");
  need(c.algId === OHTTP_ALG_P256_HKDF_SHA256_AES256GCM, "unsupported_algorithm");
  need(typeof c.publicKey === "string", "invalid_key_config");
  const raw = decodeBase64Url(c.publicKey, 128);
  need(raw.length === rawPubKeyBytes && raw[0] === 0x04, "invalid_key_config");
  return { keyId: c.keyId, algId: c.algId, rawPublicKey: raw };
}

export async function encapsulateOhttpRequest(
  keyConfig: OhttpKeyConfig,
  request: OhttpInnerRequest,
): Promise<{ encapsulatedRequest: Uint8Array; clientContext: OhttpContext }> {
  const cfg = validateOhttpKeyConfig(keyConfig);
  const method = request.method.toUpperCase();
  need(["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method), "invalid_method");
  need(typeof request.path === "string" && request.path.startsWith("/") && !request.path.startsWith("//"), "invalid_path");
  const headers = sanitizeHeaders(request.headers);
  const bodyBytes = request.body instanceof Uint8Array
    ? request.body
    : typeof request.body === "string"
      ? encoder.encode(request.body)
      : new Uint8Array(0);

  const plain = encoder.encode(
    JSON.stringify([method, request.path, headers, bodyBytes.length > 0 ? encodeBase64Url(bodyBytes) : ""]),
  );
  need(headerBytes + nonceBytes + plain.length + tagBytes <= MAX_OHTTP_BYTES, "request_too_large");

  const gatewayPub = await crypto.subtle.importKey(
    "raw",
    cfg.rawPublicKey as BufferSource,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ephemeral = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const ephemeralPubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", ephemeral.publicKey));
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: gatewayPub }, ephemeral.privateKey, 256),
  );

  const header = new Uint8Array(headerBytes);
  header[0] = cfg.keyId;
  header[1] = cfg.algId;
  header.set(ephemeralPubRaw, 2);

  const reqNonce = crypto.getRandomValues(new Uint8Array(nonceBytes));
  const reqKey = await deriveAesKey(sharedSecret, concatBytes(reqSalt, header), reqInfo, "encrypt");
  const aad = concatBytes(reqAadPrefix, header);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: reqNonce as BufferSource, additionalData: aad as BufferSource },
      reqKey,
      plain,
    ),
  );
  plain.fill(0);

  return {
    encapsulatedRequest: concatBytes(header, reqNonce, ciphertext),
    clientContext: { sharedSecret, header, reqNonce },
  };
}

export async function decapsulateOhttpRequest(
  gatewayPrivateKey: CryptoKey,
  expectedKeyId: number,
  encapsulatedRequest: Uint8Array,
): Promise<{
  request: { method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; path: string; headers: [string, string][]; body: Uint8Array };
  serverContext: OhttpContext;
}> {
  need(
    encapsulatedRequest instanceof Uint8Array
      && encapsulatedRequest.length > headerBytes + nonceBytes + tagBytes
      && encapsulatedRequest.length <= MAX_OHTTP_BYTES,
    "invalid_ohttp",
  );
  const header = encapsulatedRequest.subarray(0, headerBytes);
  need(header[0] === expectedKeyId, "unknown_key_id");
  need(header[1] === OHTTP_ALG_P256_HKDF_SHA256_AES256GCM, "unsupported_algorithm");
  const clientPubRaw = header.subarray(2, headerBytes);
  need(clientPubRaw[0] === 0x04, "invalid_ohttp");
  const reqNonce = encapsulatedRequest.subarray(headerBytes, headerBytes + nonceBytes);
  const ciphertext = encapsulatedRequest.subarray(headerBytes + nonceBytes);

  let sharedSecret: Uint8Array;
  let decrypted: Uint8Array;
  try {
    const clientPub = await crypto.subtle.importKey(
      "raw",
      clientPubRaw as BufferSource,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
    sharedSecret = new Uint8Array(
      await crypto.subtle.deriveBits({ name: "ECDH", public: clientPub }, gatewayPrivateKey, 256),
    );
    const reqKey = await deriveAesKey(sharedSecret, concatBytes(reqSalt, header), reqInfo, "decrypt");
    const aad = concatBytes(reqAadPrefix, header);
    decrypted = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: reqNonce as BufferSource, additionalData: aad as BufferSource },
        reqKey,
        ciphertext as BufferSource,
      ),
    );
  } catch {
    throw new OhttpError("decryption_failed");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(decoder.decode(decrypted));
  } catch {
    throw new OhttpError("invalid_request");
  } finally {
    decrypted.fill(0);
  }
  need(Array.isArray(parsed) && parsed.length === 4, "invalid_request");
  const [method, path, rawHeaders, bodyB64] = parsed as unknown[];
  need(
    typeof method === "string" && ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method),
    "invalid_method",
  );
  need(typeof path === "string" && path.startsWith("/") && !path.startsWith("//"), "invalid_path");
  const headers = sanitizeHeaders(rawHeaders);
  const body = typeof bodyB64 === "string" && bodyB64.length > 0
    ? decodeBase64Url(bodyB64, MAX_OHTTP_BYTES * 2)
    : new Uint8Array(0);

  return {
    request: {
      method: method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
      path,
      headers,
      body,
    },
    serverContext: {
      sharedSecret,
      header: new Uint8Array(header),
      reqNonce: new Uint8Array(reqNonce),
    },
  };
}

export async function encapsulateOhttpResponse(
  serverContext: OhttpContext,
  response: OhttpInnerResponse,
): Promise<Uint8Array> {
  need(Number.isInteger(response.status) && response.status >= 100 && response.status <= 599, "invalid_status");
  const headers = sanitizeHeaders(response.headers);
  const bodyBytes = response.body instanceof Uint8Array
    ? response.body
    : typeof response.body === "string"
      ? encoder.encode(response.body)
      : new Uint8Array(0);

  const plain = encoder.encode(
    JSON.stringify([response.status, headers, bodyBytes.length > 0 ? encodeBase64Url(bodyBytes) : ""]),
  );
  need(nonceBytes + plain.length + tagBytes <= MAX_OHTTP_BYTES, "response_too_large");

  const resNonce = crypto.getRandomValues(new Uint8Array(nonceBytes));
  const resKey = await deriveAesKey(
    serverContext.sharedSecret,
    concatBytes(serverContext.reqNonce, resNonce, serverContext.header),
    resInfo,
    "encrypt",
  );
  const aad = concatBytes(resAadPrefix, resNonce);
  try {
    const ciphertext = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: resNonce as BufferSource, additionalData: aad as BufferSource },
        resKey,
        plain,
      ),
    );
    return concatBytes(resNonce, ciphertext);
  } finally {
    plain.fill(0);
    serverContext.sharedSecret.fill(0);
  }
}

export async function decapsulateOhttpResponse(
  clientContext: OhttpContext,
  encapsulatedResponse: Uint8Array,
): Promise<{ status: number; headers: [string, string][]; body: Uint8Array }> {
  need(
    encapsulatedResponse instanceof Uint8Array
      && encapsulatedResponse.length > nonceBytes + tagBytes
      && encapsulatedResponse.length <= MAX_OHTTP_BYTES,
    "invalid_ohttp",
  );
  const resNonce = encapsulatedResponse.subarray(0, nonceBytes);
  const ciphertext = encapsulatedResponse.subarray(nonceBytes);

  let decrypted: Uint8Array;
  try {
    const resKey = await deriveAesKey(
      clientContext.sharedSecret,
      concatBytes(clientContext.reqNonce, resNonce, clientContext.header),
      resInfo,
      "decrypt",
    );
    const aad = concatBytes(resAadPrefix, resNonce);
    decrypted = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: resNonce as BufferSource, additionalData: aad as BufferSource },
        resKey,
        ciphertext as BufferSource,
      ),
    );
  } catch {
    throw new OhttpError("decryption_failed");
  } finally {
    clientContext.sharedSecret.fill(0);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(decoder.decode(decrypted));
  } catch {
    throw new OhttpError("invalid_response");
  } finally {
    decrypted.fill(0);
  }
  need(Array.isArray(parsed) && parsed.length === 3, "invalid_response");
  const [status, rawHeaders, bodyB64] = parsed as unknown[];
  need(typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599, "invalid_status");
  const headers = sanitizeHeaders(rawHeaders);
  const body = typeof bodyB64 === "string" && bodyB64.length > 0
    ? decodeBase64Url(bodyB64, MAX_OHTTP_BYTES * 2)
    : new Uint8Array(0);

  return { status, headers, body };
}

/** Browser helper: send an IP-blinded FindMeStill request through an OHTTP relay. */
export async function fetchViaOhttpRelay(
  relayUrl: string,
  gatewayUrl: string,
  keyConfig: OhttpKeyConfig,
  request: OhttpInnerRequest,
): Promise<{ status: number; headers: [string, string][]; body: Uint8Array }> {
  const { encapsulatedRequest, clientContext } = await encapsulateOhttpRequest(keyConfig, request);
  const res = await fetch(relayUrl, {
    method: "POST",
    headers: {
      "Content-Type": OHTTP_REQUEST_MEDIA_TYPE,
      "X-FindMeStill-Gateway": gatewayUrl,
    },
    body: encapsulatedRequest as BodyInit,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new OhttpError("relay_failed", `OHTTP relay returned ${res.status}`);
  }
  const resBytes = new Uint8Array(await res.arrayBuffer());
  return decapsulateOhttpResponse(clientContext, resBytes);
}

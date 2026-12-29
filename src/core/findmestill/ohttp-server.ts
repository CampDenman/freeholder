// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Server-side Oblivious HTTP (OHTTP) gateway key derivation and strict allowlisted
// internal FindMeStill dispatcher. Never forwards visitor IP addresses.
import { createECDH, hkdfSync } from "node:crypto";
import { env } from "@/core/env";
import {
  decapsulateOhttpRequest,
  encapsulateOhttpResponse,
  exportOhttpKeyConfig,
  type OhttpKeyConfig,
} from "./ohttp";

const OHTTP_KEY_ID = 1;
const IDENTITY_SEGMENT = "fms1-[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]";
const UUID_SEGMENT = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

const BUNDLE_RE = new RegExp(`^/api/findmestill/desk/(${IDENTITY_SEGMENT})/bundle$`);
const INTAKE_RE = new RegExp(`^/api/findmestill/desk/(${IDENTITY_SEGMENT})/intake$`);
const ATTACHMENT_GET_RE = new RegExp(`^/api/findmestill/mailbox/attachments/(${UUID_SEGMENT})$`);
const DISCOVERY_V01_RE = new RegExp(`^/api/findmestill/discovery/(${IDENTITY_SEGMENT})$`);
const DISCOVERY_V11_RE = new RegExp(`^/api/findmestill/discovery-v1\\.1/(${IDENTITY_SEGMENT})$`);

const ALLOWED_INNER_HEADERS = new Set(["authorization", "content-type", "accept"]);

export interface ServerOhttpGatewayKey {
  keyId: number;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicKeyConfig: OhttpKeyConfig;
}

/**
 * Derive a deterministic P-256 ECDH gateway keypair from the site's server secret
 * so multi-replica Freeholder deployments share identical OHTTP keys without extra config.
 */
export async function getOhttpGatewayKey(): Promise<ServerOhttpGatewayKey> {
  const secret = env().CREDENTIAL_KEY || env().SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET or CREDENTIAL_KEY is required for OHTTP gateway.");
  }
  const seed = Buffer.from(
    hkdfSync("sha256", Buffer.from(secret, "utf8"), Buffer.from("freeholder:fms-ohttp:v1", "utf8"), Buffer.from("p256-key", "utf8"), 32),
  );
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(seed);
  const pubRaw = ecdh.getPublicKey(); // 65-byte uncompressed 0x04 || x || y
  const x = pubRaw.subarray(1, 33).toString("base64url");
  const y = pubRaw.subarray(33, 65).toString("base64url");
  const d = seed.toString("base64url");

  const privateKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x, y, d },
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x, y },
    { name: "ECDH", namedCurve: "P-256" },
    true,
    [],
  );
  const publicKeyConfig = await exportOhttpKeyConfig(publicKey, OHTTP_KEY_ID);
  seed.fill(0);
  return { keyId: OHTTP_KEY_ID, privateKey, publicKey, publicKeyConfig };
}

export function isAllowedOhttpPath(method: string, pathWithQuery: string): boolean {
  if (!pathWithQuery.startsWith("/") || pathWithQuery.startsWith("//") || pathWithQuery.includes("..")) {
    return false;
  }
  const q = pathWithQuery.indexOf("?");
  const pathname = q === -1 ? pathWithQuery : pathWithQuery.slice(0, q);
  if (method === "GET" && BUNDLE_RE.test(pathname)) return true;
  if (method === "POST" && INTAKE_RE.test(pathname)) return true;
  if ((method === "GET" || method === "POST") && pathname === "/api/findmestill/mailbox/envelopes") return true;
  if (method === "POST" && pathname === "/api/findmestill/mailbox/ack") return true;
  if (method === "POST" && pathname === "/api/findmestill/mailbox/attachments") return true;
  if (method === "GET" && ATTACHMENT_GET_RE.test(pathname)) return true;
  if (method === "POST" && pathname === "/api/findmestill/mailbox/nudge") return true;
  if (method === "POST" && pathname === "/api/findmestill/mailbox/call-seat") return true;
  if ((method === "GET" || method === "PUT" || method === "DELETE") && pathname === "/api/findmestill/vault") return true;
  if (method === "GET" && (DISCOVERY_V01_RE.test(pathname) || DISCOVERY_V11_RE.test(pathname))) return true;
  return false;
}

export async function handleOhttpGatewayPacket(
  encapsulatedRequest: Uint8Array,
  dispatch: (request: Request, pathname: string) => Promise<Response>,
): Promise<Uint8Array> {
  const gateway = await getOhttpGatewayKey();
  const { request: inner, serverContext } = await decapsulateOhttpRequest(
    gateway.privateKey,
    gateway.keyId,
    encapsulatedRequest,
  );

  if (!isAllowedOhttpPath(inner.method, inner.path)) {
    return encapsulateOhttpResponse(serverContext, {
      status: 403,
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ error: "Path is not permitted via the FindMeStill OHTTP gateway." }),
    });
  }

  const headers = new Headers();
  for (const [k, v] of inner.headers) {
    if (ALLOWED_INNER_HEADERS.has(k.toLowerCase())) {
      headers.set(k.toLowerCase(), v);
    }
  }
  const url = new URL(inner.path, env().APP_URL);
  const synthesized = new Request(url.href, {
    method: inner.method,
    headers,
    body: inner.method === "GET" || inner.method === "DELETE"
      ? undefined
      : (inner.body as BodyInit),
  });

  const innerRes = await dispatch(synthesized, url.pathname);
  const resBody = new Uint8Array(await innerRes.arrayBuffer());
  const outHeaders: [string, string][] = [];
  const ct = innerRes.headers.get("content-type");
  if (ct) outHeaders.push(["content-type", ct]);
  return encapsulateOhttpResponse(serverContext, {
    status: innerRes.status,
    headers: outHeaders,
    body: resBody,
  });
}

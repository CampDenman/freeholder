// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import {
  deleteFindMeStillRecoveryVault,
  getFindMeStillRecoveryVault,
  putFindMeStillRecoveryVault,
} from "@/core/findmestill/phase2";
import { readBoundedText } from "@/core/http/body";
import { requestMetadata } from "@/core/http/request-metadata";
import { errorResponse, json } from "@/core/http/respond";
import { ServiceError, type Actor } from "@/core/service";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 5_800_000;
const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

function requireVaultToken(request: Request): string {
  const auth = request.headers.get("authorization");
  if (!auth || !auth.startsWith("Bearer ")) {
    throw new ServiceError("permission", "Bearer recovery vault token is required.");
  }
  const token = auth.slice(7).trim();
  if (token.length < 32 || token.length > 128 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    throw new ServiceError("permission", "Recovery vault token format is invalid.");
  }
  return token;
}

export async function GET(request: Request) {
  const actor: Actor = { kind: "anonymous", request: requestMetadata(request) };
  try {
    const vaultToken = requireVaultToken(request);
    const result = await getFindMeStillRecoveryVault.call({ vaultToken }, actor);
    return json(result, 200, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

export async function PUT(request: Request) {
  const actor: Actor = { kind: "anonymous", request: requestMetadata(request) };
  try {
    const vaultToken = requireVaultToken(request);
    const text = await readBoundedText(request, MAX_BODY_BYTES);
    let body: Record<string, unknown> = {};
    if (text) {
      try {
        const value: unknown = JSON.parse(text);
        if (value && typeof value === "object" && !Array.isArray(value)) {
          body = value as Record<string, unknown>;
        }
      } catch {
        body = {};
      }
    }
    const { vaultToken: _ignored, ...safeBody } = body;
    const result = await putFindMeStillRecoveryVault.call({ ...safeBody, vaultToken }, actor);
    return json(result, 200, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

export async function DELETE(request: Request) {
  const actor: Actor = { kind: "anonymous", request: requestMetadata(request) };
  try {
    const vaultToken = requireVaultToken(request);
    const result = await deleteFindMeStillRecoveryVault.call({ vaultToken }, actor);
    return json(result, 200, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

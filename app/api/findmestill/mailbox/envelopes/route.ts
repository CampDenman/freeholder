// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { pollFindMeStillMailbox, submitFindMeStillMailboxEnvelope } from "@/core/findmestill/messaging";
import { actorFromRequest } from "@/core/http/actor";
import { readBoundedText } from "@/core/http/body";
import { requireCsrf } from "@/core/http/csrf";
import { requestMetadata } from "@/core/http/request-metadata";
import { errorResponse, json } from "@/core/http/respond";
import type { Actor } from "@/core/service";

export const dynamic = "force-dynamic";

const MAX_ENVELOPE_BODY_BYTES = 120_000;
const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

function readBearerCapability(request: Request): string | undefined {
  const auth = request.headers.get("authorization");
  if (!auth || !auth.startsWith("Bearer ")) return undefined;
  const token = auth.slice(7).trim();
  return token.length >= 32 && /^[A-Za-z0-9_-]+$/.test(token) ? token : undefined;
}

export async function GET(request: Request) {
  const capability = readBearerCapability(request);
  const actor: Actor = capability
    ? { kind: "anonymous", request: requestMetadata(request) }
    : await actorFromRequest(request);
  try {
    const url = new URL(request.url);
    const threadId = url.searchParams.get("threadId") ?? undefined;
    const afterParam = url.searchParams.get("after");
    const limitParam = url.searchParams.get("limit");
    const after = afterParam !== null ? Number(afterParam) : 0;
    const limit = limitParam !== null ? Number(limitParam) : 50;
    const result = await pollFindMeStillMailbox.call(
      {
        ...(threadId ? { threadId } : {}),
        ...(capability ? { capability } : {}),
        after: Number.isFinite(after) ? Math.trunc(after) : 0,
        limit: Number.isFinite(limit) ? Math.trunc(limit) : 50,
      },
      actor,
    );
    return json(result, 200, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

export async function POST(request: Request) {
  const capability = readBearerCapability(request);
  const actor: Actor = capability
    ? { kind: "anonymous", request: requestMetadata(request) }
    : await actorFromRequest(request);
  try {
    if (!capability) {
      requireCsrf(request);
    }
    const text = await readBoundedText(request, MAX_ENVELOPE_BODY_BYTES);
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
    const { capability: _ignoredBodyCap, ...safeBody } = body;
    const result = await submitFindMeStillMailboxEnvelope.call(
      {
        ...safeBody,
        ...(capability ? { capability } : {}),
      },
      actor,
    );
    return json(result, result.deduplicated ? 200 : 201, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

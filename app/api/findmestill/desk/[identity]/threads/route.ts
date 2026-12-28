// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { findMeStillContactId } from "@/core/findmestill/discovery";
import { listFindMeStillDeskThreads, setFindMeStillGuestThreadStatus } from "@/core/findmestill/messaging";
import { assignFindMeStillDeskThread } from "@/core/findmestill/phase2";
import { actorFromRequest } from "@/core/http/actor";
import { readBoundedText } from "@/core/http/body";
import { requireCsrf } from "@/core/http/csrf";
import { errorResponse, json } from "@/core/http/respond";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 16_384;
const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

export async function GET(
  request: Request,
  context: { params: Promise<{ identity: string }> },
) {
  const actor = await actorFromRequest(request);
  try {
    const parsed = findMeStillContactId.safeParse((await context.params).identity);
    if (!parsed.success) {
      return json({ error: "Invalid FindMeStill contact ID." }, 404, { headers: HEADERS });
    }
    const limitParam = new URL(request.url).searchParams.get("limit");
    const limit = limitParam !== null ? Number(limitParam) : 50;
    const threads = await listFindMeStillDeskThreads.call(
      { identity: parsed.data, limit: Number.isFinite(limit) ? Math.trunc(limit) : 50 },
      actor,
    );
    return json({ threads }, 200, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ identity: string }> },
) {
  const actor = await actorFromRequest(request);
  try {
    requireCsrf(request);
    const parsed = findMeStillContactId.safeParse((await context.params).identity);
    if (!parsed.success) {
      return json({ error: "Invalid FindMeStill contact ID." }, 404, { headers: HEADERS });
    }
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
    if ("assignedUserId" in body && !("status" in body)) {
      const result = await assignFindMeStillDeskThread.call(body, actor);
      return json(result, 200, { headers: HEADERS });
    }
    const result = await setFindMeStillGuestThreadStatus.call(body, actor);
    return json(result, 200, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

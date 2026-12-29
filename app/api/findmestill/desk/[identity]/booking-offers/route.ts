// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { findMeStillContactId } from "@/core/findmestill/discovery";
import {
  listFindMeStillBookingOffers,
  setFindMeStillDeskBookingCards,
} from "@/core/findmestill/phase2";
import { actorFromRequest } from "@/core/http/actor";
import { readBoundedText } from "@/core/http/body";
import { requireCsrf } from "@/core/http/csrf";
import { errorResponse, json } from "@/core/http/respond";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4_096;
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
    const result = await listFindMeStillBookingOffers.call({ identity: parsed.data }, actor);
    return json(result, 200, { headers: HEADERS });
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
    let enabled = false;
    if (text) {
      try {
        const value: unknown = JSON.parse(text);
        if (value && typeof value === "object" && !Array.isArray(value)) {
          enabled = Boolean((value as { enabled?: unknown }).enabled);
        }
      } catch {
        enabled = false;
      }
    }
    const result = await setFindMeStillDeskBookingCards.call(
      { identity: parsed.data, enabled },
      actor,
    );
    return json(result, 200, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

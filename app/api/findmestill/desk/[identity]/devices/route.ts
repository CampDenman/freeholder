// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { findMeStillContactId } from "@/core/findmestill/discovery";
import { registerFindMeStillDeskDevice, revokeFindMeStillDeskDevice } from "@/core/findmestill/messaging";
import { actorFromRequest } from "@/core/http/actor";
import { readBoundedText } from "@/core/http/body";
import { requireCsrf } from "@/core/http/csrf";
import { errorResponse, json } from "@/core/http/respond";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 180_000;
const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

async function readObject(request: Request): Promise<Record<string, unknown>> {
  const text = await readBoundedText(request, MAX_BODY_BYTES);
  if (!text) return {};
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function POST(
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
    const body = await readObject(request);
    const result = await registerFindMeStillDeskDevice.call(
      { ...body, identity: parsed.data },
      actor,
    );
    return json(result, 201, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

export async function DELETE(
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
    const body = await readObject(request);
    const result = await revokeFindMeStillDeskDevice.call(
      { ...body, identity: parsed.data },
      actor,
    );
    return json(result, 200, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

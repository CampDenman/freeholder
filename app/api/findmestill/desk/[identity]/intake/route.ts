// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { findMeStillContactId } from "@/core/findmestill/discovery";
import { openFindMeStillGuestThread } from "@/core/findmestill/messaging";
import { readBoundedText } from "@/core/http/body";
import { requestMetadata } from "@/core/http/request-metadata";
import { errorResponse, json } from "@/core/http/respond";
import type { Actor } from "@/core/service";

export const dynamic = "force-dynamic";

const MAX_INTAKE_BODY_BYTES = 200_000;
const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

export async function POST(
  request: Request,
  context: { params: Promise<{ identity: string }> },
) {
  const actor: Actor = { kind: "anonymous", request: requestMetadata(request) };
  try {
    const parsed = findMeStillContactId.safeParse((await context.params).identity);
    if (!parsed.success) {
      return json({ error: "Invalid FindMeStill contact ID." }, 404, { headers: HEADERS });
    }
    const text = await readBoundedText(request, MAX_INTAKE_BODY_BYTES);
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
    const result = await openFindMeStillGuestThread.call(
      { ...body, identity: parsed.data },
      actor,
    );
    return json(result, 201, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

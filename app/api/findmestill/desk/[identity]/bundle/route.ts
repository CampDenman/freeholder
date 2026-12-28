// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { findMeStillContactId } from "@/core/findmestill/discovery";
import { claimFindMeStillDeskBundle } from "@/core/findmestill/messaging";
import { requestMetadata } from "@/core/http/request-metadata";
import { errorResponse, json } from "@/core/http/respond";
import type { Actor } from "@/core/service";

export const dynamic = "force-dynamic";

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
  const actor: Actor = { kind: "anonymous", request: requestMetadata(request) };
  try {
    const parsed = findMeStillContactId.safeParse((await context.params).identity);
    if (!parsed.success) {
      return json({ error: "Invalid FindMeStill contact ID." }, 404, { headers: HEADERS });
    }
    const bundle = await claimFindMeStillDeskBundle.call({ identity: parsed.data }, actor);
    if (!bundle) {
      return json({ error: "Private desk is not currently published." }, 404, { headers: HEADERS });
    }
    return json(bundle, 200, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

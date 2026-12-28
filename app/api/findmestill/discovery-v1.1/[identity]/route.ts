// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { findMeStillContactId } from "@/core/findmestill/discovery";
import { readPublishedFindMeStillDeskV11 } from "@/core/findmestill/phase2";
import { json } from "@/core/http/respond";

export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

export async function GET(
  _request: Request,
  context: { params: Promise<{ identity: string }> },
) {
  const parsed = findMeStillContactId.safeParse((await context.params).identity);
  if (!parsed.success) {
    return json({ error: "Invalid FindMeStill contact ID." }, 404, { headers: HEADERS });
  }
  const published = await readPublishedFindMeStillDeskV11.call(
    { identity: parsed.data },
    { kind: "anonymous" },
  );
  if (!published) {
    return json({ error: "Discovery v1.1 bundle not published for this identity." }, 404, { headers: HEADERS });
  }
  return json(published, 200, { headers: HEADERS });
}

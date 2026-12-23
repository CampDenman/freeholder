// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { findMeStillContactId } from "@/core/findmestill/discovery";
import { readPublishedFindMeStillDesk } from "@/core/findmestill/service";

export const dynamic = "force-dynamic";

const BASE_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

async function respond(context: { params: Promise<{ identity: string }> }, headOnly: boolean): Promise<Response> {
  const identity = findMeStillContactId.safeParse((await context.params).identity);
  const document = identity.success
    ? await readPublishedFindMeStillDesk.call({ identity: identity.data }, { kind: "anonymous" })
    : null;
  if (document === null) {
    return new Response(null, { status: 404, headers: BASE_HEADERS });
  }
  return new Response(headOnly ? null : document, {
    status: 200,
    headers: {
      ...BASE_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(document, "utf8")),
    },
  });
}

export async function GET(_request: Request, context: { params: Promise<{ identity: string }> }) {
  return respond(context, false);
}

export async function HEAD(_request: Request, context: { params: Promise<{ identity: string }> }) {
  return respond(context, true);
}

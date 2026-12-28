// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { downloadFindMeStillAttachment } from "@/core/findmestill/phase2";
import { actorFromRequest } from "@/core/http/actor";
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

function readBearerCapability(request: Request): string | undefined {
  const auth = request.headers.get("authorization");
  if (!auth || !auth.startsWith("Bearer ")) return undefined;
  const token = auth.slice(7).trim();
  return token.length >= 32 && /^[A-Za-z0-9_-]+$/.test(token) ? token : undefined;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const capability = readBearerCapability(request);
  const actor: Actor = capability
    ? { kind: "anonymous", request: requestMetadata(request) }
    : await actorFromRequest(request);
  try {
    const attachmentId = (await context.params).id;
    const threadId = new URL(request.url).searchParams.get("threadId") ?? undefined;
    const result = await downloadFindMeStillAttachment.call(
      {
        attachmentId,
        ...(threadId ? { threadId } : {}),
        ...(capability ? { capability } : {}),
      },
      actor,
    );
    return json(result, 200, { headers: HEADERS });
  } catch (error) {
    return errorResponse(error, actor);
  }
}

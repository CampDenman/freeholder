// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Consented Core Web Vitals collector (MASTER.md C1.18).
import type { NextRequest } from "next/server";
import { errorResponse } from "@/core/http/respond";
import { recordWebVital } from "@/modules/analytics/service";
import { currentAnalyticsSettings } from "@/modules/analytics/read";
import { analyticsCollectionAllowed } from "@/modules/analytics/settings";
import {
  ANALYTICS_CONSENT_COOKIE,
  ANON_COOKIE,
  SESSION_COOKIE_NAME,
  parseAnalyticsConsentState,
} from "@/modules/analytics/visitor";
import { readBoundedText, RequestBodyError } from "@/core/http/body";
import { requestMetadata } from "@/core/http/request-metadata";
import { env } from "@/core/env";

const ANONYMOUS = { kind: "anonymous" } as const;
const CORE_WEB_VITALS = new Set(["CLS", "FCP", "INP", "LCP", "TTFB"]);

export async function POST(request: NextRequest): Promise<Response> {
  // C1.38: the shared demo collects no visitor analytics. Accept and discard,
  // as for a visitor whose consent refused collection — a 401 on every public
  // page made the demo look broken in every browser console.
  if (env().FREEHOLDER_PLAYGROUND === "1") return new Response(null, { status: 204 });
  let rawBody: string;
  try {
    rawBody = await readBoundedText(request, 8_192);
  } catch (error) {
    const status = error instanceof RequestBodyError ? error.status : 400;
    return Response.json({ error: "Metric payload could not be read." }, { status });
  }
  const settings = await currentAnalyticsSettings();
  let body: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    // Invalid public telemetry is deliberately ignored below.
  }
  const consent = parseAnalyticsConsentState(
    request.cookies.get(ANALYTICS_CONSENT_COOKIE)?.value,
  );
  const anonId = request.cookies.get(ANON_COOKIE)?.value;
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (
    !analyticsCollectionAllowed(settings.consentPolicy, consent) ||
    !anonId ||
    !sessionId ||
    !body ||
    typeof body.metric !== "string" ||
    !CORE_WEB_VITALS.has(body.metric)
  ) {
    return new Response(null, { status: 204 });
  }

  const reqActor = { ...ANONYMOUS, request: requestMetadata(request) };
  try {
    const result = await recordWebVital.call(
      { ...body, anonId, sessionId },
      reqActor,
    );
    return Response.json(result, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error, reqActor);
  }
}

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { env } from "@/core/env";
import { getOhttpGatewayKey } from "@/core/findmestill/ohttp-server";
import { json } from "@/core/http/respond";

export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

export async function GET() {
  const gateway = await getOhttpGatewayKey();
  const gatewayUrl = new URL("/api/findmestill/ohttp/gateway", env().APP_URL).href;
  return json(
    {
      keyConfig: gateway.publicKeyConfig,
      gatewayUrl,
      relayUrl: env().FINDMESTILL_OHTTP_RELAY_URL ?? null,
    },
    200,
    { headers: HEADERS },
  );
}

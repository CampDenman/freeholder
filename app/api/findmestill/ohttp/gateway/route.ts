// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import {
  MAX_OHTTP_BYTES,
  OHTTP_RESPONSE_MEDIA_TYPE,
  OhttpError,
} from "@/core/findmestill/ohttp";
import { handleOhttpGatewayPacket } from "@/core/findmestill/ohttp-server";
import { readBoundedBytes, RequestBodyError } from "@/core/http/body";
import { json } from "@/core/http/respond";
import { GET as getBundle } from "../../desk/[identity]/bundle/route";
import { POST as postIntake } from "../../desk/[identity]/intake/route";
import { GET as getDiscoveryV01 } from "../../discovery/[identity]/route";
import { GET as getDiscoveryV11 } from "../../discovery-v1.1/[identity]/route";
import { POST as postAck } from "../../mailbox/ack/route";
import { POST as postAttachment } from "../../mailbox/attachments/route";
import { GET as getAttachment } from "../../mailbox/attachments/[id]/route";
import { POST as postCallSeat } from "../../mailbox/call-seat/route";
import {
  GET as getEnvelopes,
  POST as postEnvelopes,
} from "../../mailbox/envelopes/route";
import { POST as postNudge } from "../../mailbox/nudge/route";
import {
  DELETE as deleteVault,
  GET as getVault,
  PUT as putVault,
} from "../../vault/route";

export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

const BUNDLE_RE = /^\/api\/findmestill\/desk\/([^/]+)\/bundle$/;
const INTAKE_RE = /^\/api\/findmestill\/desk\/([^/]+)\/intake$/;
const ATTACH_GET_RE = /^\/api\/findmestill\/mailbox\/attachments\/([^/]+)$/;
const DISC_V01_RE = /^\/api\/findmestill\/discovery\/([^/]+)$/;
const DISC_V11_RE = /^\/api\/findmestill\/discovery-v1\.1\/([^/]+)$/;

async function dispatchAllowedFindMeStillRoute(request: Request, pathname: string): Promise<Response> {
  const m = request.method;
  const bundleMatch = BUNDLE_RE.exec(pathname);
  if (m === "GET" && bundleMatch?.[1]) {
    return getBundle(request, { params: Promise.resolve({ identity: bundleMatch[1] }) });
  }
  const intakeMatch = INTAKE_RE.exec(pathname);
  if (m === "POST" && intakeMatch?.[1]) {
    return postIntake(request, { params: Promise.resolve({ identity: intakeMatch[1] }) });
  }
  if (pathname === "/api/findmestill/mailbox/envelopes") {
    return m === "GET" ? getEnvelopes(request) : postEnvelopes(request);
  }
  if (m === "POST" && pathname === "/api/findmestill/mailbox/ack") {
    return postAck(request);
  }
  if (m === "POST" && pathname === "/api/findmestill/mailbox/attachments") {
    return postAttachment(request);
  }
  const attMatch = ATTACH_GET_RE.exec(pathname);
  if (m === "GET" && attMatch?.[1]) {
    return getAttachment(request, { params: Promise.resolve({ id: attMatch[1] }) });
  }
  if (m === "POST" && pathname === "/api/findmestill/mailbox/nudge") {
    return postNudge(request);
  }
  if (m === "POST" && pathname === "/api/findmestill/mailbox/call-seat") {
    return postCallSeat(request);
  }
  if (pathname === "/api/findmestill/vault") {
    if (m === "GET") return getVault(request);
    if (m === "PUT") return putVault(request);
    if (m === "DELETE") return deleteVault(request);
  }
  const v01Match = DISC_V01_RE.exec(pathname);
  if (m === "GET" && v01Match?.[1]) {
    return getDiscoveryV01(request, { params: Promise.resolve({ identity: v01Match[1] }) });
  }
  const v11Match = DISC_V11_RE.exec(pathname);
  if (m === "GET" && v11Match?.[1]) {
    return getDiscoveryV11(request, { params: Promise.resolve({ identity: v11Match[1] }) });
  }
  return json({ error: "Not found" }, 404, { headers: HEADERS });
}

export async function POST(request: Request) {
  try {
    const buf = await readBoundedBytes(request, MAX_OHTTP_BYTES);
    if (buf.length === 0) {
      return json({ error: "Invalid OHTTP request size." }, 400, { headers: HEADERS });
    }
    const encapsulatedResponse = await handleOhttpGatewayPacket(buf, dispatchAllowedFindMeStillRoute);
    return new Response(encapsulatedResponse as BodyInit, {
      status: 200,
      headers: {
        ...HEADERS,
        "Content-Type": OHTTP_RESPONSE_MEDIA_TYPE,
      },
    });
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return json({ error: error.message }, error.status, { headers: HEADERS });
    }
    if (error instanceof OhttpError) {
      return json({ error: error.code }, 400, { headers: HEADERS });
    }
    return json({ error: "OHTTP gateway failed." }, 500, { headers: HEADERS });
  }
}

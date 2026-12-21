// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Web Share Target for camera-roll / share-sheet ingest (C1.29).

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/core/auth/sessions";
import { actorFromToken } from "@/core/http/actor";
import { requireCsrf } from "@/core/http/csrf";
import { requestMetadata } from "@/core/http/request-metadata";
import { errorResponse } from "@/core/http/respond";
import { attachCaptureUpload, createUploadLink } from "@/core/media/capture";
import {
  readBoundedFormData,
  RequestBodyError,
} from "@/core/http/body";
import { PROXY_UPLOAD_LIMIT } from "@/core/media/validation";
import { originFor } from "@/core/seo/origin";

export const dynamic = "force-dynamic";

const SAFE_SESSION_TOKEN = /^[A-Za-z0-9_-]{12,200}$/;

export async function POST(request: Request) {
  const sessionCookieValue = (await cookies()).get(SESSION_COOKIE)?.value;
  if (sessionCookieValue) {
    const secFetchSite = request.headers.get("sec-fetch-site");
    const originHeader = request.headers.get("origin");
    if (secFetchSite === "cross-site") {
      return NextResponse.json({ error: "cross-site upload rejected" }, { status: 403 });
    }
    if (originHeader && originHeader !== originFor(request)) {
      return NextResponse.json({ error: "cross-origin upload rejected" }, { status: 403 });
    }
    // Enforce CSRF token when not submitted by a native same-origin share sheet
    // (or whenever the CSRF header is required by same-origin XHR).
    if (secFetchSite !== "same-origin") {
      try {
        requireCsrf(request);
      } catch {
        return NextResponse.json({ error: "CSRF check failed" }, { status: 403 });
      }
    }
  }
  const metadata = requestMetadata(request);
  const resolved = await actorFromToken(sessionCookieValue);
  const actor = { ...resolved, request: metadata };
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  if (token !== null && !SAFE_SESSION_TOKEN.test(token)) {
    return NextResponse.json({ error: "invalid upload token" }, { status: 400 });
  }
  let form: FormData;
  try {
    form = await readBoundedFormData(
      request,
      PROXY_UPLOAD_LIMIT + 1024 * 1024,
    );
  } catch (error) {
    const status = error instanceof RequestBodyError ? error.status : 400;
    return NextResponse.json({ error: "upload body could not be read" }, { status });
  }
  const files = form
    .getAll("media")
    .concat(form.getAll("file"))
    .filter((value): value is File => value instanceof File && value.size > 0);
  if (files.length === 0) {
    return NextResponse.json({ error: "missing file" }, { status: 400 });
  }
  try {
    let sessionToken = token;
    if (!sessionToken) {
      if (actor.kind !== "user") {
        return NextResponse.json({ error: "sign in or use an upload link" }, { status: 401 });
      }
      const created = await createUploadLink.call({ source: "share_sheet" }, actor);
      sessionToken = created.token;
    }
    const uploaded = [];
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await attachCaptureUpload.call(
        {
          token: sessionToken,
          filename: file.name || "shared.bin",
          contentType: file.type || "application/octet-stream",
          bytes,
        },
        actor,
      );
      uploaded.push(result.session.id);
    }
    return NextResponse.redirect(
      new URL(`/capture/${encodeURIComponent(sessionToken)}`, originFor(request)),
      303,
    );
  } catch (error) {
    return errorResponse(error, actor);
  }
}

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
export function normalizePassportOrigin(value: string, allowLocalHttp = false) {
  if (!/^https?:\/\/[^\s/?#@\\]+\/?$/i.test(value)) throw new Error("Invalid origin");
  const u = new URL(value);
  if (
    u.protocol !== "https:" &&
    !(allowLocalHttp && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/i.test(value))
  )
    throw new Error("HTTPS required");
  return u.origin;
}
export function safePassportReturnPath(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\:\s\p{Cc}]/u.test(value) ||
    /%(?:2f|5c|3a|25|0[\da-f]|1[\da-f]|7f)/i.test(value.split("?")[0]!)
  )
    return "/";
  const url = new URL(value, "https://local.invalid");
  return /^\/(?:\/|api\/passport(?:\/|$))/i.test(url.pathname) ? "/" : url.pathname + url.search;
}
export function shouldProbePassport(o: {
  mode?: string;
  probe?: boolean;
  method: string;
  secFetchDest: string | null;
  path: string;
  hasSession?: boolean;
  probed?: boolean;
  userAgent?: string;
  prefetch?: boolean;
}) {
  const path = o.path.split("?")[0]!.replace(/^\/[a-z]{2}(?:-[a-z]{2,4})?(?=\/)/i, "");
  return (
    o.mode === "spoke" &&
    o.probe !== false &&
    o.method === "GET" &&
    o.secFetchDest === "document" &&
    !o.hasSession &&
    !o.probed &&
    !o.prefetch &&
    !/bot|crawler|spider|slurp|lighthouse|headless/i.test(o.userAgent ?? "") &&
    !/^\/(?:api|_next|admin|login|setup|preview|portal\/(?:login|magic)|\.well-known|sitemap[^/]*)(?:\/|$)/i.test(
      path,
    ) &&
    !/\.[a-z0-9]{1,10}$/i.test(path)
  );
}
export function documentProbe(h: Headers, path: string, method: string, session: boolean, probed: boolean) {
  return shouldProbePassport({
    mode: "spoke",
    path,
    method,
    hasSession: session,
    probed,
    secFetchDest: h.get("sec-fetch-dest"),
    userAgent: h.get("user-agent") ?? "",
    prefetch:
      h.has("next-router-prefetch") ||
      h.has("rsc") ||
      /prefetch/i.test((h.get("purpose") ?? "") + (h.get("sec-purpose") ?? "")),
  });
}

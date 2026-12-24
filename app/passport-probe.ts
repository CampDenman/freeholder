// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { REQUEST_TARGET_HEADER } from "@/core/http/headers";
import { safePassportConfig } from "@/core/passport/config";
export async function maybePassportProbe() {
  const h = await headers();
  if (h.get("x-fh-passport-document") !== "1") return;
  const c = await safePassportConfig();
  if (c.mode === "spoke" && c.probe)
    redirect("/api/passport/probe?returnTo=" + encodeURIComponent(h.get(REQUEST_TARGET_HEADER) ?? "/"));
}

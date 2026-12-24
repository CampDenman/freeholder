// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { postWebhook } from "@/core/webhooks/transport";
import type { Config } from "./config";
export async function send(url: string, body: string, headers: Record<string, string>) {
  const u = new URL(url);
  return postWebhook(
    url,
    body,
    { "content-type": "application/json", ...headers },
    {
      timeoutMs: 5000,
      allowLocal: process.env.NODE_ENV !== "production" && ["127.0.0.1", "localhost"].includes(u.hostname),
    },
  );
}
export async function hub(c: Config, endpoint: string, data: unknown) {
  const res = await send(c.hubUrl + "/api/passport/" + endpoint, JSON.stringify(data), {
    "X-Freeholder-Passport-Auth": c.clientId + ":" + c.secret,
  });
  if (res.status !== 200) throw new Error("Passport refused");
  return JSON.parse(res.body) as unknown;
}

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { passportConfig, planLogout } from "@/core/passport/protocol";
import { cookie } from "@/core/passport/routes";
import { clearedCsrfCookie } from "@/core/http/csrf";
import { logout } from "@/core/auth/service";
import { clearedSessionCookie, readSessionToken } from "@/core/http/cookies";
import { serviceRoute } from "@/core/http/route";

// The token is taken from the cookie, never the body, a caller must not be
// able to name someone else's session, and holding the cookie is the proof.
// Signing out needs a CSRF token like any other state change: forcing somebody
// out of their session is a real nuisance attack.
const localLogout = serviceRoute(logout, {
  readInput: (request) => ({ token: readSessionToken(request) ?? "" }),
  present: () => ({
    body: { ok: true },
    cookies: [clearedSessionCookie(), clearedCsrfCookie()],
  }),
});

export async function POST(request: Request) {
  const config = await passportConfig().catch(() => undefined);
  const finish = config && await planLogout(readSessionToken(request) ?? "", config).catch(() => undefined);
  const response = await localLogout(request);
  if (response.ok) {
    await finish?.run().catch(() => undefined);
    if (config?.mode === "spoke") {
      response.headers.append("Set-Cookie", cookie("fh_passport_probed"));
      response.headers.append("Set-Cookie", cookie("fh_passport_tx"));
    }
  }
  return response;
}

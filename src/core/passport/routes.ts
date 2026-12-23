// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { db } from "@/core/db";
import { readBoundedText } from "@/core/http/body";
import { readCookie, readSessionToken, sessionCookie, clearedSessionCookie } from "@/core/http/cookies";
import { issueCsrfToken, csrfCookie, clearedCsrfCookie, requireCsrf } from "@/core/http/csrf";
import { decryptSecret } from "@/core/connections/crypto";
import { revokeSessionByToken, validateSession } from "@/core/auth/sessions";
import { passportConfig, localOrigin, protocol } from "./config";
import {
  derivePkceChallenge,
  randomToken,
  signPassportWebhook,
  verifyPassportWebhook,
  equal,
} from "./crypto";
import { safePassportReturnPath } from "./probe";
import {
  client,
  redemption,
  exchange,
  issue,
  notice,
  provision,
  receive,
  requireValid,
  planLogout,
  remoteLogout,
  logoutUrl,
} from "./protocol";
import { hub } from "./http";

const base = "/api/passport/";
const txCookie = "fh_passport_tx";
const probed = "fh_passport_probed";
export function cookie(name: string, value = "", age = 0) {
  return (
    name +
    "=" +
    encodeURIComponent(value) +
    "; Path=/; SameSite=Lax; HttpOnly; Max-Age=" +
    age +
    (process.env.NODE_ENV === "production" ? "; Secure" : "")
  );
}
const mark = () => cookie(probed, "1", 600);
const defaults = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
function go(url: string, ...cookies: string[]) {
  const response = new Response(null, { status: 303, headers: { ...defaults, Location: url } });
  for (const v of cookies) response.headers.append("Set-Cookie", v);
  return response;
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: defaults });
const field = z.string().regex(/^[\w~-]{16,128}$/);
const transaction = z.object({
  state: field,
  nonce: field,
  codeVerifier: field,
  returnTo: z.string(),
  mode: z.enum(["probe", "interactive"]),
  expires: z.number(),
});
export function route(endpoint: string) {
  return async (request: Request) => {
    const isCallback = endpoint === "callback";
    try {
      const c = await passportConfig();
      const u = new URL(request.url);
      const q = u.searchParams;
      const token = readSessionToken(request) ?? "";
      if (endpoint === "well-known")
        return json({
          protocol,
          mode: c.mode,
          networkName: c.networkName,
          issuerOrigin: c.hubUrl || localOrigin(),
          endpoints: Object.fromEntries(
            [
              "authorize",
              "exchange",
              "logout",
              "ping",
              "callback",
              "backchannel-logout",
              "probe",
              "login",
            ].map((k) => [k, localOrigin() + base + k]),
          ),
        });
      if (c.mode === "off") return json({ ok: false }, 404);
      const auth = request.headers.get("X-Freeholder-Passport-Auth");
      if (endpoint === "logout" && !auth) {
        if (request.method === "POST") requireCsrf(request);
        let target = c.mode === "spoke" ? logoutUrl(c) : "/portal/login";
        if (c.mode === "hub" && q.has("client_id")) {
          const s = await client(q.get("client_id")!);
          target = s.origin + "/portal/login";
          requireValid(q.get("post_logout_redirect_uri") === target);
          requireValid(
            verifyPassportWebhook(
              decryptSecret(s.signingCipher, s.clientId),
              Number(q.get("time")),
              "logout:" + target,
              q.get("signature") ?? "",
            ),
          );
        } else if (request.method === "GET")
          requireValid(!["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site") ?? ""));
        if (token) {
          const current = await db().transaction((tx) => validateSession(tx, token));
          if (current && (current.role !== "customer" || current.grants.length)) return go(target);
        }
        const finish = await planLogout(token, c);
        if (token) await db().transaction((tx) => revokeSessionByToken(tx, token));
        await finish?.().catch(() => undefined);
        return go(target, clearedSessionCookie(), clearedCsrfCookie(), cookie(probed), cookie(txCookie));
      }
      if (c.mode === "hub") {
        if (endpoint === "authorize") {
          const s = await client(q.get("client_id") ?? "");
          const redirectUri = s.origin + base + "callback";
          const state = field.parse(q.get("state")),
            nonce = field.parse(q.get("nonce"));
          const codeChallenge = field.length(43).parse(q.get("code_challenge"));
          const mode = z.enum(["probe", "interactive"]).parse(q.get("mode"));
          requireValid(q.get("redirect_uri") === redirectUri && q.get("code_challenge_method") === "S256");
          const code = token
            ? await issue(token, s, { state, nonce, codeChallenge, redirectUri })
            : undefined;
          if (!code && mode === "interactive") {
            const resume =
              base +
              "authorize?" +
              new URLSearchParams({
                client_id: s.clientId,
                redirect_uri: redirectUri,
                state,
                nonce,
                code_challenge: codeChallenge,
                code_challenge_method: "S256",
                mode,
              }).toString();
            return go("/portal/login?returnTo=" + encodeURIComponent(resume));
          }
          return go(
            redirectUri +
              "?" +
              new URLSearchParams(code ? { state, code } : { state, status: "anonymous" }).toString(),
          );
        }
        requireValid(auth && auth.includes(":"));
        const s = await client(auth.slice(0, auth.indexOf(":")), auth.slice(auth.indexOf(":") + 1));
        if (endpoint === "ping")
          return json({
            ok: true,
            networkName: c.networkName,
            spokeName: s.name,
            origin: s.origin,
            protocol,
          });
        const data: unknown = JSON.parse(await readBoundedText(request, 8192));
        if (endpoint === "exchange") return json(await exchange(s, redemption.parse(data)));
        if (endpoint === "logout") return json(await remoteLogout(s, data));
      } else {
        const redirect_uri = localOrigin() + base + "callback";
        if (endpoint === "probe" || endpoint === "login") {
          if (token && (await db().transaction((tx) => validateSession(tx, token))))
            return go(safePassportReturnPath(q.get("returnTo")));
          const tx = {
            state: randomToken(),
            nonce: randomToken(),
            codeVerifier: randomToken(),
            mode: endpoint === "probe" ? "probe" : "interactive",
            returnTo: safePassportReturnPath(q.get("returnTo")),
            expires: Date.now() + 900000,
          };
          const payload = Buffer.from(JSON.stringify(tx)).toString("base64url");
          const query = new URLSearchParams({
            client_id: c.clientId,
            redirect_uri,
            state: tx.state,
            nonce: tx.nonce,
            mode: tx.mode,
            code_challenge_method: "S256",
            code_challenge: derivePkceChallenge(tx.codeVerifier),
          });
          return go(
            c.hubUrl + base + "authorize?" + query.toString(),
            cookie(txCookie, payload + "." + signPassportWebhook(c.secret, 0, payload), 900),
          );
        }
        if (isCallback) {
          const [payload, sig] = (readCookie(request, txCookie) ?? "").split(".");
          requireValid(payload && sig && equal(sig, signPassportWebhook(c.secret, 0, payload)));
          const tx = transaction.parse(JSON.parse(Buffer.from(payload, "base64url").toString()));
          requireValid(tx.expires > Date.now() && tx.state === q.get("state"));
          if (tx.mode === "probe" && q.get("status") === "anonymous")
            return go(tx.returnTo, cookie(txCookie), mark());
          const data = await hub(
            c,
            "exchange",
            redemption.parse({ code: q.get("code"), redirect_uri, code_verifier: tx.codeVerifier }),
          );
          requireValid(!token || !(await db().transaction((tx) => validateSession(tx, token))));
          const session = await provision(c, data, tx.nonce);
          return go(
            tx.returnTo,
            cookie(txCookie),
            cookie(probed),
            sessionCookie(session.token, session.expiresAt),
            csrfCookie(issueCsrfToken(), session.expiresAt),
          );
        }
        if (endpoint === "backchannel-logout") {
          const body = await readBoundedText(request, 8192);
          requireValid(
            verifyPassportWebhook(
              c.secret,
              Number(request.headers.get("X-Passport-Timestamp")),
              body,
              request.headers.get("X-Passport-Signature") ?? "",
            ),
          );
          const n = notice.parse(JSON.parse(body));
          requireValid(n.hubOrigin === c.hubUrl);
          return json({ ok: true, revokedSessions: await receive(n) });
        }
      }
      return json({ ok: false }, 404);
    } catch {
      const response = json({ ok: false }, 401);
      if (isCallback) response.headers.append("Set-Cookie", cookie(txCookie));
      return response;
    }
  };
}

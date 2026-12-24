// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { requestMetadataFromHeaders } from "@/core/http/request-metadata";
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
  sha256,
  passportMac,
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
// A 2048-byte relative URL takes at most 2731 base64url characters.
const probeState = z.string().regex(/^[\w-]{43}\.[\w-]{2,2731}\.[a-f0-9]{64}$/);
function signProbeState(secret: string, path: string) {
  const body = randomToken() + "." + Buffer.from(path).toString("base64url");
  return body + "." + passportMac(secret, "probe-state", body);
}
function recoverProbePath(secret: string | undefined, state: string | null) {
  if (!secret || !state || !probeState.safeParse(state).success) return "/";
  const [random, path, signature] = state.split(".");
  if (!equal(signature!, passportMac(secret, "probe-state", random + "." + path))) return "/";
  return safePassportReturnPath(Buffer.from(path!, "base64url").toString());
}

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
    let verified: z.infer<typeof transaction> | undefined;
    let recoverySecret: string | undefined;
    const isCallback = endpoint === "callback";
    let authorizationError: string | undefined;
    const q = new URL(request.url).searchParams;
    try {
      const token = readSessionToken(request) ?? "";
      if (endpoint === "authorize") {
        const s = await client(q.get("client_id") ?? "", undefined, "authorize");
        const redirectUri = s.origin + base + "callback";
        requireValid(q.get("redirect_uri") === redirectUri);
        const callback = new URL(redirectUri);
        callback.searchParams.set("state", (q.get("state") ?? "").slice(0, 2840));
        if (q.get("mode") === "probe") callback.searchParams.set("mode", "probe");
        callback.searchParams.set("status", "error");
        authorizationError = callback.href;
        requireValid((await passportConfig()).mode === "hub" && s.status === "active");
        const state = (q.get("mode") === "probe" ? probeState.or(field) : field).parse(q.get("state")),
          nonce = field.parse(q.get("nonce"));
        const codeChallenge = field.length(43).parse(q.get("code_challenge"));
        const mode = z.enum(["probe", "interactive"]).parse(q.get("mode"));
        requireValid(q.get("code_challenge_method") === "S256");
        const code = token ? await issue(token, s, { state, nonce, codeChallenge, redirectUri }) : undefined;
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
        if (code) {
          callback.searchParams.delete("status");
          callback.searchParams.set("code", code);
        } else callback.searchParams.set("status", "anonymous");
        return go(callback.href);
      }
      const c = await passportConfig();
      if (isCallback) requireValid(c.mode === "spoke");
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
        else
          requireValid(
            (request.headers.get("sec-fetch-mode") ?? "navigate") === "navigate" &&
              (request.headers.get("sec-fetch-dest") ?? "document") === "document",
          );
        let target = "/portal/login";
        const current = token ? await db().transaction((tx) => validateSession(tx, token)) : undefined;
        if (c.mode === "hub" && q.has("client_id")) {
          const s = await client(q.get("client_id")!, undefined, "logout");
          target = s.origin + "/portal/login";
          const time = Number(q.get("time"));
          const sid = z.string().uuid().parse(q.get("sid"));
          requireValid(
            (!current || current.sessionId === sid) &&
              q.get("post_logout_redirect_uri") === target &&
              Number.isSafeInteger(time) &&
              Math.abs(Date.now() / 1000 - time) <= 300,
          );
          requireValid(
            equal(
              q.get("signature") ?? "",
              passportMac(
                decryptSecret(s.signingCipher, s.clientId),
                "logout-redirect",
                JSON.stringify([time, sid, target]),
              ),
            ),
          );
          if (!current) return go(target, clearedSessionCookie(), clearedCsrfCookie());
        } else if (request.method === "GET") {
          requireValid(
            request.headers.get("sec-fetch-site") === "same-origin" &&
              request.headers.get("sec-fetch-mode") === "navigate",
          );
        }
        if (current && (current.role !== "customer" || current.grants.length)) return go("/portal/login");
        const finish = await planLogout(token, c);
        if (c.mode === "spoke" && finish?.sid) target = logoutUrl(c, finish.sid);
        if (token) await db().transaction((tx) => revokeSessionByToken(tx, token));
        await finish?.run().catch(() => undefined);
        return go(target, clearedSessionCookie(), clearedCsrfCookie(), cookie(probed), cookie(txCookie));
      }
      if (c.mode === "hub") {
        requireValid(auth && auth.includes(":"));
        const s = await client(
          auth.slice(0, auth.indexOf(":")),
          auth.slice(auth.indexOf(":") + 1),
          endpoint === "logout" ? "logout" : "active",
        );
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
          if (endpoint === "probe" && (!c.probe || readCookie(request, probed)))
            return go(safePassportReturnPath(q.get("returnTo")));
          if (token && (await db().transaction((tx) => validateSession(tx, token))))
            return go(safePassportReturnPath(q.get("returnTo")));
          // URL normalization can expand non-ASCII input into percent escapes.
          const path = safePassportReturnPath(q.get("returnTo"));
          const returnTo = path.length <= 2048 ? path : "/";
          const state = endpoint === "probe" ? signProbeState(c.secret, returnTo) : randomToken();
          const tx = {
            state: endpoint === "probe" ? sha256(state) : state,
            nonce: randomToken(),
            codeVerifier: randomToken(),
            mode: endpoint === "probe" ? "probe" : "interactive",
            returnTo,
            expires: Date.now() + 900000,
          };
          const payload = Buffer.from(JSON.stringify(tx)).toString("base64url");
          const query = new URLSearchParams({
            client_id: c.clientId,
            redirect_uri,
            state,
            nonce: tx.nonce,
            mode: tx.mode,
            code_challenge_method: "S256",
            code_challenge: derivePkceChallenge(tx.codeVerifier),
          });
          return go(
            c.hubUrl + base + "authorize?" + query.toString(),
            cookie(txCookie, payload + "." + passportMac(c.secret, "tx-cookie", payload), 900),
            ...(tx.mode === "probe" ? [mark()] : []),
          );
        }
        if (isCallback) {
          recoverySecret = c.secret;
          const parts = (readCookie(request, txCookie) ?? "").split(".");
          requireValid(parts.length === 2);
          const [payload, sig] = parts;
          requireValid(payload && sig && equal(sig, passportMac(c.secret, "tx-cookie", payload)));
          const tx = transaction.parse(JSON.parse(Buffer.from(payload, "base64url").toString()));
          const state = q.get("state") ?? "";
          requireValid(tx.expires > Date.now() && tx.state === (tx.mode === "probe" ? sha256(state) : state));
          verified = tx;
          if (tx.mode === "probe" && q.get("status") === "anonymous")
            return go(tx.returnTo, cookie(txCookie), mark());
          const data = await hub(
            c,
            "exchange",
            redemption.parse({ code: q.get("code"), redirect_uri, code_verifier: tx.codeVerifier }),
          );
          requireValid(!token || !(await db().transaction((tx) => validateSession(tx, token))));
          const session = await provision(c, data, tx.nonce, requestMetadataFromHeaders(request.headers));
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
      if (authorizationError) return go(authorizationError);
      if (endpoint === "probe")
        return go(
          safePassportReturnPath(new URL(request.url).searchParams.get("returnTo")),
          mark(),
          cookie(txCookie),
        );
      if (verified)
        return verified.mode === "probe"
          ? go(verified.returnTo, cookie(txCookie), mark())
          : go("/portal/login?passportError=1", cookie(txCookie));
      if (isCallback) {
        // A racing tab may own the current transaction. Never consume it on a state mismatch.
        if (q.get("mode") === "probe") {
          const back = new URL(recoverProbePath(recoverySecret, q.get("state")), "https://local.invalid");
          // A visitor who blocks all cookies needs a loop breaker on the recovery navigation itself.
          if (!readCookie(request, probed)) back.searchParams.set("fh_passport_skip", "1");
          return go(back.pathname + back.search + back.hash, mark());
        }
        return go("/portal/login?passport_error=expired");
      }
      return json({ ok: false }, 401);
    }
  };
}

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Safety boundaries for owner-named model credential references and custom
// model base URLs (MASTER.md §17, §31, §40).
//
// Storing the *name* of an environment variable keeps model secrets out of the
// database, but an unrestricted `process.env[ref]` lookup would let a misconfigured
// or compromised connection point at SESSION_SECRET, DATABASE_URL, payment keys,
// or cloud credentials and send them in an Authorization header to an arbitrary host.
import { isIP } from "node:net";
import { ServiceError } from "@/core/service";

/** Conventional environment variable names built into the platform's AI/workforce adapters. */
const ALLOWED_BUILTIN_MODEL_REFS = new Set([
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "AGENT_GATEWAY_API_KEY",
  "PARADISEMODERN_API_KEY",
]);

/** Sensitive platform, auth, database, payment, cloud, and runtime env prefixes that may never be read as model keys. */
const BLOCKED_CREDENTIAL_PREFIXES = [
  "SESSION_",
  "BOOTSTRAP_",
  "CREDENTIAL_",
  "DATABASE_",
  "TEST_DATABASE_",
  "POSTGRES_",
  "PG",
  "REDIS_",
  "STRIPE_",
  "PAYPAL_",
  "SQUARE_",
  "MOLLIE_",
  "RAZORPAY_",
  "PAYSTACK_",
  "FLUTTERWAVE_",
  "S3_",
  "R2_",
  "AWS_",
  "AZURE_",
  "GCP_",
  "GOOGLE_",
  "MICROSOFT_",
  "RESEND_",
  "POSTMARK_",
  "TWILIO_",
  "SMTP_",
  "MAILGUN_",
  "SENDGRID_",
  "LIVEKIT_",
  "DAILY_",
  "SHOPIFY_",
  "PRINTIFY_",
  "PHOTODNA_",
  "VAPID_",
  "WEB_PUSH_",
  "TURN_",
  "STUN_",
  "OAUTH_",
  "JWT_",
  "COOKIE_",
  "PRIVATE_",
  "SIGNING_",
  "SECRET_",
  "SSH_",
  "TLS_",
  "SSL_",
  "GITHUB_",
  "GH_",
  "GITLAB_",
  "FORGEJO_",
  "NPM_",
  "DO_",
  "DIGITALOCEAN_",
  "CLOUDFLARE_",
  "REPLIT_",
  "REPL_",
  "RAILWAY_",
  "FLY_",
  "RENDER_",
  "VERCEL_",
  "EXPO_",
  "DOCKER_",
  "KUBE",
  "FREEHOLDER_PREVIEW",
  "FREEHOLDER_UPDATE",
  "FREEHOLDER_PLAYGROUND",
  "FREEHOLDER_STORAGE",
  "FREEHOLDER_UNSAFE",
  "LOCAL_STORAGE_",
  "MALWARE_",
  "WEBHOOK_",
  "TRUSTED_",
  "APP_URL",
  "NODE_",
  "NEXT_",
  "PNPM_",
  "RUNNER_",
  "ACTIONS_",
];

const BLOCKED_EXACT = new Set([
  "HOME",
  "PATH",
  "USER",
  "LOGNAME",
  "SHELL",
  "PWD",
  "HOSTNAME",
  "PORT",
  "CI",
  "TZ",
  "LANG",
]);

const ENV_NAME = /^[A-Z][A-Z0-9_]{1,119}$/;

/** Whether `ref` is safe to dereference from `process.env` as an AI/workforce key. */
export function isSafeModelCredentialRef(ref: string | null | undefined): boolean {
  if (!ref) return false;
  const trimmed = ref.trim();
  if (!ENV_NAME.test(trimmed)) return false;
  if (ALLOWED_BUILTIN_MODEL_REFS.has(trimmed)) return true;
  if (BLOCKED_EXACT.has(trimmed)) return false;
  if (BLOCKED_CREDENTIAL_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
    return false;
  }
  return true;
}

export function assertSafeModelCredentialRef(ref: string | null | undefined): string | null {
  if (!ref || !ref.trim()) return null;
  const trimmed = ref.trim();
  if (!isSafeModelCredentialRef(trimmed)) {
    throw new ServiceError(
      "validation",
      `${trimmed} cannot be used as a model credential variable. Name a dedicated model API key variable (for example ANTHROPIC_API_KEY, OPENAI_API_KEY, or MY_MODEL_API_KEY).`,
    );
  }
  return trimmed;
}

function isPrivateOrLocalIp(host: string): boolean {
  const bare = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  const version = isIP(bare);
  if (version === 4) {
    const parts = bare.split(".").map(Number);
    const [a = 0, b = 0] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const lower = bare.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
      return true;
    }
    if (lower.startsWith("::ffff:")) {
      const mapped = lower.slice(7);
      if (isIP(mapped) === 4) return isPrivateOrLocalIp(mapped);
      return true;
    }
    return false;
  }
  return false;
}

/** Validate a custom AI/workforce base URL against SSRF and credential smuggling. */
export function assertSafeModelBaseUrl(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new ServiceError("validation", "Base URL must be a valid https:// address.");
  }
  if (parsed.protocol !== "https:") {
    throw new ServiceError("validation", "Base URL must use https://.");
  }
  if (parsed.username || parsed.password) {
    throw new ServiceError("validation", "Base URL must not include embedded credentials.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    isPrivateOrLocalIp(host)
  ) {
    throw new ServiceError(
      "validation",
      "Base URL cannot target loopback, link-local, or private network addresses.",
    );
  }
  return parsed.toString().replace(/\/+$/, "");
}

const OFFICIAL_ORIGINS: Record<"openai" | "anthropic", string> = {
  openai: "https://api.openai.com",
  anthropic: "https://api.anthropic.com",
};

/** Whether a custom baseUrl still points at the provider's own official origin. */
export function sharesOfficialProviderOrigin(
  provider: "openai" | "anthropic",
  baseUrl: string | null | undefined,
): boolean {
  if (!baseUrl || !baseUrl.trim()) return true;
  try {
    return new URL(baseUrl.trim()).origin === OFFICIAL_ORIGINS[provider];
  } catch {
    return false;
  }
}

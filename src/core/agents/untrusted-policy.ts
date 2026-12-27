// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Owner-controlled autonomous action policy for runs that read visitor content.
//
// Reading visitor text (contact forms, comments, reviews, inbox messages) must
// never allow prompt injection to edit pages, move money, delete records, or
// alter platform configuration. At the same time, an owner hiring an inbox or
// lead agent needs to pre-authorize specific routine actions (creating leads,
// adding notes, replying to customers, hiding spam, booking appointments) with
// a strict per-run volume cap so the agent can actually run the site while
// bounding blast radius.
import { ServiceError, type WriteClass } from "@/core/service";

export const DEFAULT_MAX_UNTRUSTED_WRITES_PER_RUN = 10;
export const MAX_UNTRUSTED_WRITES_PER_RUN_LIMIT = 100;

/**
 * One-click presets offered in the Admin UI when configuring which routine
 * actions an autonomous agent may still execute after reading visitor text.
 * Every service named here is a registered, non-destructive, non-money,
 * non-page-editing routine mutation.
 */
export const UNTRUSTED_WRITE_PRESETS = {
  strict: [] as readonly string[],
  lead_spam_triage: [
    "contacts.resolve",
    "contacts.update",
    "notes.write",
    "forms.reviewSubmission",
    "cms.moderateReaderComment",
    "reviews.moderate",
  ] as readonly string[],
  inbox_replies: [
    "contacts.resolve",
    "contacts.update",
    "notes.write",
    "forms.reviewSubmission",
    "conversations.reply",
    "conversations.markRead",
    "conversations.setStatus",
    "conversations.snooze",
    "messaging.postSiteChat",
    "reviews.reply",
  ] as readonly string[],
  booking_desk: [
    "contacts.resolve",
    "contacts.update",
    "notes.write",
    "forms.reviewSubmission",
    "conversations.reply",
    "conversations.markRead",
    "bookings.create",
  ] as readonly string[],
} as const;

export type UntrustedWritePresetKey = keyof typeof UNTRUSTED_WRITE_PRESETS;

const BLOCKED_NAMESPACE_PREFIXES = [
  "builder.",
  "settings.",
  "design.",
  "seo.",
  "redirects.",
  "auth.",
  "apikeys.",
  "roles.",
  "webhooks.",
  "plugins.",
  "agents.",
  "automations.",
  "payments.",
  "invoicing.",
  "subscriptions.",
  "retention.",
  "privacy.",
  "imports.",
] as const;

const ALLOWED_CMS_UNTRUSTED_SERVICES = new Set(["cms.moderateReaderComment"]);

const BLOCKED_FORM_SCHEMA_SERVICES = new Set([
  "forms.create",
  "forms.update",
  "forms.delete",
  "forms.loadDemoFixture",
  "forms.purgeDemoFixture",
]);

export interface UntrustedWriteCandidate {
  name: string;
  kind: "query" | "mutation";
  writeClass?: WriteClass;
  stepUp?: boolean;
  agentCallable?: boolean;
}

/**
 * Hard platform safety floor: mutations that must NEVER run autonomously once
 * a run has read untrusted visitor content, regardless of owner allowlists.
 *
 * Covers site/content edits (cms.* except comment moderation), money movement,
 * destructive actions, step-up/owner-only actions, undeclared writes, form
 * schema mutations, and all platform/security configuration namespaces.
 */
export function isBlockedUnderUntrustedInput(def: UntrustedWriteCandidate): boolean {
  if (def.kind !== "mutation") return true;
  if (!def.writeClass) return true;
  if (def.writeClass === "destructive" || def.writeClass === "money") return true;
  if (def.stepUp || def.agentCallable === false) return true;
  if (def.name.startsWith("cms.") && !ALLOWED_CMS_UNTRUSTED_SERVICES.has(def.name)) {
    return true;
  }
  if (BLOCKED_FORM_SCHEMA_SERVICES.has(def.name)) return true;
  return BLOCKED_NAMESPACE_PREFIXES.some((prefix) => def.name.startsWith(prefix));
}

/**
 * Validate and normalize an owner's allowlist of routine mutations permitted
 * after reading untrusted visitor data. Refuses wildcards, unknown services,
 * queries, and anything on the hard platform safety floor.
 */
export function validateUntrustedWriteScopes(
  scopes: readonly string[],
  services: ReadonlyMap<string, { def: UntrustedWriteCandidate }>,
): string[] {
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const raw of scopes) {
    const name = raw.trim();
    if (!name) continue;
    if (name.includes("*")) {
      throw new ServiceError(
        "validation",
        `Wildcard scope ${JSON.stringify(name)} cannot be granted for untrusted visitor input. List specific routine actions instead.`,
      );
    }
    const service = services.get(name);
    if (!service) {
      throw new ServiceError(
        "validation",
        `Unknown service ${JSON.stringify(name)} in untrustedWriteScopes.`,
      );
    }
    if (isBlockedUnderUntrustedInput(service.def)) {
      throw new ServiceError(
        "validation",
        `Service ${JSON.stringify(name)} cannot run autonomously after reading visitor content; high-risk site, money, destructive, and configuration changes always require owner approval.`,
      );
    }
    if (!seen.has(name)) {
      seen.add(name);
      normalized.push(name);
    }
  }
  return normalized;
}

export function allowsAutonomousUntrustedWrite(
  allowedScopes: readonly string[],
  def: UntrustedWriteCandidate,
): boolean {
  if (isBlockedUnderUntrustedInput(def)) return false;
  return allowedScopes.includes(def.name);
}

const WRAPPER_METADATA_KEYS = new Set([
  "total",
  "count",
  "limit",
  "offset",
  "hasMore",
  "nextCursor",
  "older",
]);

/**
 * True only when an untrusted query actually returned visitor content.
 * An empty list (for example checking a contact form with zero new
 * submissions) carries no visitor text and should not poison the run.
 */
export function hasNonEmptyUntrustedPayload(result: unknown): boolean {
  if (result === null || result === undefined) return false;
  if (Array.isArray(result)) return result.length > 0;
  if (typeof result === "string") return result.trim().length > 0;
  if (typeof result !== "object") return false;

  const entries = Object.entries(result as Record<string, unknown>);
  if (entries.length === 0) return false;

  let sawArray = false;
  let hasNonEmptyArray = false;
  for (const [key, value] of entries) {
    if (WRAPPER_METADATA_KEYS.has(key)) continue;
    if (Array.isArray(value)) {
      sawArray = true;
      if (value.length > 0) hasNonEmptyArray = true;
      continue;
    }
    if (value !== null && value !== undefined && value !== false && value !== "") {
      return true;
    }
  }
  return sawArray ? hasNonEmptyArray : false;
}

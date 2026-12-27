// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Client-safe constants and one-click presets for routine autonomous actions
// permitted after an agent reads visitor-authored content.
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

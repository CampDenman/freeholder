// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { pgTable, text, integer, uuid, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { users, sessions } from "@/core/auth/schema";
export const passportSpokes = pgTable("passport_spokes", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: text("client_id").notNull().unique(),
  name: text("name").notNull(),
  origin: text("origin").notNull().unique(),
  backchannelLogoutUrl: text("backchannel_logout_url").notNull(),
  secretHash: text("secret_hash").notNull(),
  signingCipher: text("signing_cipher").notNull(),
  status: text("status").notNull().default("active"),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const passportIdentities = pgTable("passport_identities", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  subject: text("subject").notNull().unique(),
  revocationEpoch: integer("revocation_epoch").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const passportAuthCodes = pgTable("passport_auth_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  codeHash: text("code_hash").notNull().unique(),
  spokeId: uuid("spoke_id")
    .notNull()
    .references(() => passportSpokes.id, { onDelete: "cascade" }),
  identityId: uuid("identity_id")
    .notNull()
    .references(() => passportIdentities.id, { onDelete: "cascade" }),
  hubSessionId: uuid("hub_session_id")
    .notNull()
    .references(() => sessions.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  state: text("state").notNull(),
  nonce: text("nonce").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  codeChallengeMethod: text("code_challenge_method").notNull().default("S256"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const passportSpokeGrants = pgTable(
  "passport_spoke_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identityId: uuid("identity_id")
      .notNull()
      .references(() => passportIdentities.id, { onDelete: "cascade" }),
    spokeId: uuid("spoke_id")
      .notNull()
      .references(() => passportSpokes.id, { onDelete: "cascade" }),
    hubSessionId: uuid("hub_session_id").notNull(),
    lastExchangedAt: timestamp("last_exchanged_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("passport_spoke_grants_idx0").on(t.identityId, t.spokeId)],
);
export const passportLogoutEvents = pgTable("passport_logout_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: text("event_id").notNull().unique(),
  identityId: uuid("identity_id")
    .notNull()
    .references(() => passportIdentities.id, { onDelete: "cascade" }),
  subject: text("subject").notNull(),
  revocationEpoch: integer("revocation_epoch").notNull(),
  originSpokeId: uuid("origin_spoke_id"),
  initiatedBy: text("initiated_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const passportLogoutDeliveries = pgTable(
  "passport_logout_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    logoutEventId: uuid("logout_event_id")
      .notNull()
      .references(() => passportLogoutEvents.id, { onDelete: "cascade" }),
    spokeId: uuid("spoke_id")
      .notNull()
      .references(() => passportSpokes.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    httpStatus: integer("http_status"),
    lastError: text("last_error"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("passport_logout_deliveries_due_idx").on(t.status, t.updatedAt),
    index("passport_logout_deliveries_event_idx").on(t.logoutEventId, t.spokeId),
  ],
);
export const passportSpokeLinks = pgTable(
  "passport_spoke_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hubOrigin: text("hub_origin").notNull(),
    subject: text("subject").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    minValidEpoch: integer("min_valid_epoch").notNull().default(1),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("passport_spoke_links_idx0").on(t.hubOrigin, t.subject),
    uniqueIndex("passport_spoke_links_idx1").on(t.hubOrigin, t.userId),
  ],
);
export const passportSpokeSessions = pgTable(
  "passport_spoke_sessions",
  {
    sessionId: uuid("session_id")
      .primaryKey()
      .references(() => sessions.id, { onDelete: "cascade" }),
    hubOrigin: text("hub_origin").notNull(),
    subject: text("subject").notNull(),
    hubSessionId: text("hub_session_id").notNull(),
    epoch: integer("epoch").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("passport_spoke_sessions_idx0").on(t.hubOrigin, t.subject, t.epoch),
    index("passport_spoke_sessions_idx1").on(t.hubOrigin, t.hubSessionId),
  ],
);
export const passportInboundLogoutEvents = pgTable("passport_inbound_logout_events", {
  eventId: text("event_id").primaryKey(),
  hubOrigin: text("hub_origin").notNull(),
  subject: text("subject").notNull(),
  revocationEpoch: integer("revocation_epoch").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
});

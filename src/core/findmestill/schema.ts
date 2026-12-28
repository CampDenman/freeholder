// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { boolean, index, integer, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "@/core/auth/schema";
import { contacts } from "@/core/contacts/schema";

/** One site's saved public desk card. Its portable identifier is independent of the CRM. */
export const findMeStillDesks = pgTable("findmestill_desks", {
  identity: text("identity").primaryKey(),
  compactJws: text("compact_jws").notNull(),
  publishedDocument: text("published_document"),
});

/** A local grant covers one desk's metadata. Private conversations have their own authority. */
export const findMeStillDeskGrants = pgTable("findmestill_desk_grants", {
  identity: text("identity").notNull().references(() => findMeStillDesks.identity, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
}, (table) => [primaryKey({ columns: [table.identity, table.userId] })]);

/** Private, explicitly adopted association with the ordinary CRM contact. */
export const findMeStillCustomerLinks = pgTable("findmestill_customer_links", {
  identity: text("identity").primaryKey().references(() => findMeStillDesks.identity, { onDelete: "cascade" }),
  contactId: uuid("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
});

/**
 * Staff MLS messaging device explicitly signed by a FindMeStill desk's `fms1-` root key
 * (`findmestill-desk-device-v0.1`), allowing guests to verify the device before encrypting.
 */
export const findMeStillDeskDevices = pgTable("findmestill_desk_devices", {
  id: uuid("id").primaryKey(),
  identity: text("identity").notNull().references(() => findMeStillDesks.identity, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  signatureKey: text("signature_key").notNull(),
  authorizationJws: text("authorization_jws").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("findmestill_desk_devices_identity_idx").on(table.identity).where(sql`${table.revokedAt} IS NULL`),
]);

/** Single-use and last-resort OpenMLS KeyPackages published for an authorized desk device. */
export const findMeStillDeskKeyPackages = pgTable("findmestill_desk_key_packages", {
  id: uuid("id").primaryKey(),
  deviceId: uuid("device_id").notNull().references(() => findMeStillDeskDevices.id, { onDelete: "cascade" }),
  keyPackage: text("key_package").notNull(),
  lastResort: boolean("last_resort").notNull().default(false),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("findmestill_desk_key_packages_avail_idx")
    .on(table.deviceId, table.lastResort, table.createdAt)
    .where(sql`${table.claimedAt} IS NULL`),
]);

/**
 * Pairwise random store-and-forward queue pair for one guest-to-desk private conversation.
 * Carries zero customer PII, zero email, zero phone number, and zero global sender IDs.
 */
export const findMeStillGuestThreads = pgTable("findmestill_guest_threads", {
  id: uuid("id").primaryKey(),
  identity: text("identity").notNull().references(() => findMeStillDesks.identity, { onDelete: "cascade" }),
  deskQueueId: text("desk_queue_id").notNull().unique(),
  guestQueueId: text("guest_queue_id").notNull().unique(),
  guestWriteCapHash: text("guest_write_cap_hash").notNull().unique(),
  guestReadCapHash: text("guest_read_cap_hash").notNull().unique(),
  mlsEpoch: integer("mls_epoch").notNull().default(0),
  status: text("status").notNull().default("open"),
  retentionDays: integer("retention_days").notNull().default(30),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("findmestill_guest_threads_identity_idx").on(table.identity, table.updatedAt),
]);

/** Fixed-bucket padded MLS ciphertext envelopes held under an explicit retention window. */
export const findMeStillMailboxEnvelopes = pgTable("findmestill_mailbox_envelopes", {
  id: uuid("id").primaryKey(),
  threadId: uuid("thread_id").notNull().references(() => findMeStillGuestThreads.id, { onDelete: "cascade" }),
  queueId: text("queue_id").notNull(),
  seq: integer("seq").notNull(),
  clientMessageId: text("client_message_id").notNull(),
  mlsEpoch: integer("mls_epoch").notNull(),
  kind: text("kind").notNull(),
  paddedCiphertext: text("padded_ciphertext").notNull(),
  frankTag: text("frank_tag"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ackedAt: timestamp("acked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("findmestill_mailbox_envelopes_thread_seq_uniq").on(table.threadId, table.seq),
  unique("findmestill_mailbox_envelopes_idempotency_uniq").on(table.threadId, table.queueId, table.clientMessageId),
  index("findmestill_mailbox_envelopes_queue_seq_idx").on(table.queueId, table.seq),
  index("findmestill_mailbox_envelopes_expires_idx").on(table.expiresAt),
]);

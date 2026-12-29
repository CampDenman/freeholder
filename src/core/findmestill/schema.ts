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
  bookingCardsEnabled: boolean("booking_cards_enabled").notNull().default(false),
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
 * Carries zero customer PII by default; email nudge is strictly opt-in and content-free.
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
  assignedUserId: uuid("assigned_user_id").references(() => users.id, { onDelete: "set null" }),
  nudgeEmail: text("nudge_email"),
  nudgeEnabled: boolean("nudge_enabled").notNull().default(false),
  deskRepliedAt: timestamp("desk_replied_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("findmestill_guest_threads_identity_idx").on(table.identity, table.updatedAt),
  index("findmestill_guest_threads_assigned_idx")
    .on(table.identity, table.assignedUserId)
    .where(sql`${table.assignedUserId} IS NOT NULL`),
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

/**
 * Bounded client-encrypted attachment ciphertext (voice notes, images, files).
 * Server never sees filename, MIME type, or AES-256-GCM key; those stay inside MLS.
 */
export const findMeStillEncryptedAttachments = pgTable("findmestill_encrypted_attachments", {
  id: uuid("id").primaryKey(),
  threadId: uuid("thread_id").notNull().references(() => findMeStillGuestThreads.id, { onDelete: "cascade" }),
  uploaderRole: text("uploader_role").notNull(),
  byteSize: integer("byte_size").notNull(),
  sha256: text("sha256").notNull(),
  ciphertextB64: text("ciphertext_b64").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("findmestill_encrypted_attachments_thread_idx")
    .on(table.threadId, table.createdAt)
    .where(sql`${table.deletedAt} IS NULL`),
  index("findmestill_encrypted_attachments_expires_idx")
    .on(table.expiresAt)
    .where(sql`${table.deletedAt} IS NULL`),
]);

/**
 * Zero-knowledge FindMeStill Encrypted Recovery Vault blobs (`findmestill.recovery-vault.v1`),
 * keyed only by SHA-256 of an opaque Bearer token.
 */
export const findMeStillRecoveryVaults = pgTable("findmestill_recovery_vaults", {
  id: text("id").primaryKey(),
  authTokenHash: text("auth_token_hash").notNull().unique(),
  ciphertextB64: text("ciphertext_b64").notNull(),
  byteSize: integer("byte_size").notNull(),
  version: integer("version").notNull().default(1),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("findmestill_recovery_vaults_expires_idx").on(table.expiresAt),
]);

/** Published FindMeStill Discovery v1.1 state (`findmestill-id-v1` + `findmestill-loc-v1`). */
export const findMeStillDeskV11Publications = pgTable("findmestill_desk_v11_publications", {
  identity: text("identity").primaryKey().references(() => findMeStillDesks.identity, { onDelete: "cascade" }),
  idChainJson: text("id_chain_json").notNull(),
  locatorJws: text("locator_jws").notNull(),
  locSequence: integer("loc_sequence").notNull(),
  locExpiresAt: timestamp("loc_expires_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// FindMeStill Phase 2 + Phase 3 Foundations:
// - Client-encrypted attachments (voice notes, images, files) with post-reply guest unlock
// - Zero-knowledge Encrypted Recovery Vault storage (`findmestill.recovery-vault.v1`)
// - Opt-in content-free email reply nudges (zero plaintext)
// - Shared desk teammate thread assignment (granted staff only)
// - Discovery v1.1 governance + locator publication (`findmestill-id-v1` + `findmestill-loc-v1`)
// - Opt-in booking offer cards inside MLS
// - Phase 3 always-relayed LiveKit E2EE call seats with opaque room/seat IDs and empty names
import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, gt, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { env } from "@/core/env";
import { calendars } from "@/core/scheduling/schema";
import { defineService, hasModuleAccess, ServiceError, type ServiceContext } from "@/core/service";
import { products, serviceOfferings } from "@/modules/catalog/schema";
import { sfu } from "@/modules/members/sfu";
import { randomOpaqueToken, sha256Hex } from "./desk-authority";
import { findMeStillContactId } from "./discovery";
import { selectDiscoveryV11 } from "./discovery-v1.1";
import { requireActiveDeskGrant, resolveThreadAccess } from "./messaging";
import { hasVaultHeader, MAX_VAULT_BYTES } from "./recovery-vault";
import {
  findMeStillDeskGrants,
  findMeStillDeskV11Publications,
  findMeStillDesks,
  findMeStillEncryptedAttachments,
  findMeStillGuestThreads,
  findMeStillRecoveryVaults,
} from "./schema";

const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const MAX_ATTACHMENT_B64_CHARS = Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 16;
const MAX_ATTACHMENTS_PER_THREAD = 50;
const MAX_VAULT_B64_CHARS = Math.ceil((MAX_VAULT_BYTES * 4) / 3) + 16;
const CALL_SEAT_TTL_SECONDS = 900;

const capabilityToken = z.string().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/);
const standardBase64 = z.string().min(4).regex(/^[A-Za-z0-9+/]+=*$/);
const sha256HexSchema = z.string().length(64).regex(/^[0-9a-f]{64}$/);
const opaqueCallRoom = z.string().min(20).max(96).regex(/^fms-call-[A-Za-z0-9_-]{12,84}$/);
const nudgeEmailSchema = z.string().trim().email().toLowerCase().max(320);

const currentUnixSeconds = () => Math.floor(Date.now() / 1_000);

function signedInUser(ctx: ServiceContext): string {
  if (ctx.actor.kind !== "user") {
    throw new ServiceError("permission", "Sign in as a person to manage FindMeStill desks.");
  }
  return ctx.actor.userId;
}

export function findMeStillV11PublicationUrl(identity: string): string {
  return new URL(`/api/findmestill/discovery-v1.1/${identity}`, env().APP_URL).href;
}

function decodeStrictBase64(value: string, maxBytes: number): Buffer {
  const buf = Buffer.from(value, "base64");
  if (buf.length === 0 || buf.length > maxBytes || buf.toString("base64") !== value) {
    throw new ServiceError("validation", "Encrypted payload must be canonical base64 within size limits.");
  }
  return buf;
}

function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const at = email.indexOf("@");
  if (at <= 1) return `***${email.slice(Math.max(0, at))}`;
  return `${email.slice(0, 2)}***${email.slice(at)}`;
}

/**
 * Upload a client-encrypted attachment (voice note, photo, or file) for an open private thread.
 * Anti-spam gate without phone numbers: guests may upload attachments only after the desk replies.
 */
export const uploadFindMeStillAttachment = defineService({
  name: "findMeStill.uploadAttachment",
  summary: "Store a bounded client-encrypted attachment ciphertext for a FindMeStill private thread.",
  kind: "mutation",
  permission: "public",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["threadId"],
  rateLimit: {
    limit: 30,
    windowSeconds: 300,
    message: "Too many encrypted attachment uploads. Please wait a few minutes.",
    subject: (input, actor) => actor.request?.ip ?? input.threadId ?? "anon",
  },
  input: z.object({
    threadId: z.uuid().optional(),
    capability: capabilityToken.optional(),
    ciphertextB64: standardBase64.max(MAX_ATTACHMENT_B64_CHARS),
    sha256: sha256HexSchema.optional(),
  }).strict(),
  output: z.object({
    attachmentId: z.uuid(),
    threadId: z.uuid(),
    byteSize: z.int().positive(),
    sha256: sha256HexSchema,
    expiresAt: z.iso.datetime(),
  }),
  handler: async (input, ctx) => {
    const access = await resolveThreadAccess(ctx, {
      threadId: input.threadId,
      capability: input.capability,
      mode: "write",
    });
    const { thread } = access;
    if (thread.status !== "open") {
      throw new ServiceError("permission", "This private conversation is no longer accepting uploads.");
    }
    if (access.role === "guest" && !thread.deskRepliedAt) {
      throw new ServiceError(
        "permission",
        "Voice notes and file uploads unlock once the desk replies to your first message.",
      );
    }

    const bytes = decodeStrictBase64(input.ciphertextB64, MAX_ATTACHMENT_BYTES);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (input.sha256 && input.sha256 !== digest) {
      throw new ServiceError("validation", "Encrypted attachment digest does not match payload bytes.");
    }

    const [countRow] = await ctx.tx
      .select({ count: sql<number>`count(*)` })
      .from(findMeStillEncryptedAttachments)
      .where(and(
        eq(findMeStillEncryptedAttachments.threadId, thread.id),
        isNull(findMeStillEncryptedAttachments.deletedAt),
      ));
    if (Number(countRow?.count ?? 0) >= MAX_ATTACHMENTS_PER_THREAD) {
      throw new ServiceError("conflict", "Attachment limit reached for this conversation.");
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + thread.retentionDays * 86_400_000);
    const attachmentId = randomUUID();

    await ctx.tx.insert(findMeStillEncryptedAttachments).values({
      id: attachmentId,
      threadId: thread.id,
      uploaderRole: access.role,
      byteSize: bytes.length,
      sha256: digest,
      ciphertextB64: input.ciphertextB64,
      expiresAt,
      createdAt: now,
    });

    ctx.setSubject("findmestill_guest_thread", thread.id);
    return {
      attachmentId,
      threadId: thread.id,
      byteSize: bytes.length,
      sha256: digest,
      expiresAt: expiresAt.toISOString(),
    };
  },
});

/** Download an encrypted attachment ciphertext using the thread's read capability or staff desk grant. */
export const downloadFindMeStillAttachment = defineService({
  name: "findMeStill.downloadAttachment",
  summary: "Fetch one client-encrypted attachment ciphertext for a FindMeStill private thread.",
  kind: "query",
  permission: "public",
  external: false,
  agentCallable: false,
  input: z.object({
    attachmentId: z.uuid(),
    threadId: z.uuid().optional(),
    capability: capabilityToken.optional(),
  }).strict(),
  output: z.object({
    attachmentId: z.uuid(),
    threadId: z.uuid(),
    byteSize: z.int().positive(),
    sha256: sha256HexSchema,
    ciphertextB64: z.string(),
    expiresAt: z.iso.datetime(),
  }),
  handler: async (input, ctx) => {
    const access = await resolveThreadAccess(ctx, {
      threadId: input.threadId,
      capability: input.capability,
      mode: "read",
    });
    const { thread } = access;
    if (access.role === "guest" && thread.status === "blocked") {
      throw new ServiceError("permission", "This private conversation is no longer accessible.");
    }
    const [row] = await ctx.tx
      .select()
      .from(findMeStillEncryptedAttachments)
      .where(and(
        eq(findMeStillEncryptedAttachments.id, input.attachmentId),
        eq(findMeStillEncryptedAttachments.threadId, thread.id),
        isNull(findMeStillEncryptedAttachments.deletedAt),
        gt(findMeStillEncryptedAttachments.expiresAt, sql`now()`),
      ));
    if (!row) {
      throw new ServiceError("not_found", "That encrypted attachment is no longer available.");
    }
    return {
      attachmentId: row.id,
      threadId: row.threadId,
      byteSize: row.byteSize,
      sha256: row.sha256,
      ciphertextB64: row.ciphertextB64,
      expiresAt: row.expiresAt.toISOString(),
    };
  },
});

/** Delete expired or soft-deleted encrypted attachments under stated retention rules. */
export const purgeExpiredFindMeStillAttachments = defineService({
  name: "findMeStill.purgeExpiredAttachments",
  summary: "Purge expired FindMeStill encrypted attachment ciphertexts past their retention window.",
  kind: "mutation",
  permission: "scoped",
  external: false,
  agentCallable: false,
  writeClass: "write",
  input: z.object({}).strict(),
  output: z.object({ deleted: z.int().min(0) }),
  handler: async (_input, ctx) => {
    signedInUser(ctx);
    if (!hasModuleAccess(ctx.actor, "findMeStill", "manage")) {
      throw new ServiceError("permission", "Your role does not have permission to manage findMeStill.");
    }
    const now = new Date();
    const deleted = await ctx.tx
      .delete(findMeStillEncryptedAttachments)
      .where(or(
        lte(findMeStillEncryptedAttachments.expiresAt, now),
        isNotNull(findMeStillEncryptedAttachments.deletedAt),
      ))
      .returning({ id: findMeStillEncryptedAttachments.id });
    return { deleted: deleted.length };
  },
});

/** Store or update a zero-knowledge FindMeStill Recovery Vault v1 blob keyed by an opaque token hash. */
export const putFindMeStillRecoveryVault = defineService({
  name: "findMeStill.putRecoveryVault",
  summary: "Store or replace a zero-knowledge FindMeStill Encrypted Recovery Vault blob.",
  kind: "mutation",
  permission: "public",
  external: false,
  agentCallable: false,
  writeClass: "write",
  rateLimit: {
    limit: 30,
    windowSeconds: 300,
    message: "Too many recovery vault updates. Please wait a few minutes.",
    subject: (_input, actor) => actor.request?.ip ?? "vault",
  },
  input: z.object({
    vaultToken: capabilityToken,
    ciphertextB64: standardBase64.max(MAX_VAULT_B64_CHARS),
    retentionDays: z.int().min(7).max(365).default(90),
  }).strict(),
  output: z.object({
    vaultId: z.string(),
    version: z.int().positive(),
    byteSize: z.int().positive(),
    expiresAt: z.iso.datetime(),
  }),
  handler: async (input, ctx) => {
    const bytes = decodeStrictBase64(input.ciphertextB64, MAX_VAULT_BYTES);
    if (!hasVaultHeader(bytes)) {
      throw new ServiceError("validation", "Recovery vault payload must use the encrypted findmestill.recovery-vault.v1 format.");
    }
    const tokenHash = await sha256Hex(input.vaultToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + input.retentionDays * 86_400_000);

    const [existing] = await ctx.tx
      .select()
      .from(findMeStillRecoveryVaults)
      .where(eq(findMeStillRecoveryVaults.authTokenHash, tokenHash));

    if (existing) {
      const nextVersion = existing.version + 1;
      await ctx.tx
        .update(findMeStillRecoveryVaults)
        .set({
          ciphertextB64: input.ciphertextB64,
          byteSize: bytes.length,
          version: nextVersion,
          expiresAt,
          updatedAt: now,
        })
        .where(eq(findMeStillRecoveryVaults.id, existing.id));
      return {
        vaultId: existing.id,
        version: nextVersion,
        byteSize: bytes.length,
        expiresAt: expiresAt.toISOString(),
      };
    }

    const vaultId = `fmsv-${randomOpaqueToken().slice(0, 24)}`;
    await ctx.tx.insert(findMeStillRecoveryVaults).values({
      id: vaultId,
      authTokenHash: tokenHash,
      ciphertextB64: input.ciphertextB64,
      byteSize: bytes.length,
      version: 1,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });
    return {
      vaultId,
      version: 1,
      byteSize: bytes.length,
      expiresAt: expiresAt.toISOString(),
    };
  },
});

/** Retrieve an encrypted recovery vault blob using its opaque Bearer token. */
export const getFindMeStillRecoveryVault = defineService({
  name: "findMeStill.getRecoveryVault",
  summary: "Fetch a zero-knowledge FindMeStill Encrypted Recovery Vault blob by opaque token.",
  kind: "query",
  permission: "public",
  external: false,
  agentCallable: false,
  input: z.object({
    vaultToken: capabilityToken,
  }).strict(),
  output: z.object({
    vaultId: z.string(),
    version: z.int().positive(),
    byteSize: z.int().positive(),
    ciphertextB64: z.string(),
    updatedAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
  }),
  handler: async ({ vaultToken }, ctx) => {
    const tokenHash = await sha256Hex(vaultToken);
    const [row] = await ctx.tx
      .select()
      .from(findMeStillRecoveryVaults)
      .where(and(
        eq(findMeStillRecoveryVaults.authTokenHash, tokenHash),
        gt(findMeStillRecoveryVaults.expiresAt, sql`now()`),
      ));
    if (!row) {
      throw new ServiceError("permission", "No active recovery vault matches that token.");
    }
    return {
      vaultId: row.id,
      version: row.version,
      byteSize: row.byteSize,
      ciphertextB64: row.ciphertextB64,
      updatedAt: row.updatedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    };
  },
});

/** Permanently delete an encrypted recovery vault blob using its opaque Bearer token. */
export const deleteFindMeStillRecoveryVault = defineService({
  name: "findMeStill.deleteRecoveryVault",
  summary: "Delete a zero-knowledge FindMeStill Encrypted Recovery Vault blob.",
  kind: "mutation",
  permission: "public",
  external: false,
  agentCallable: false,
  writeClass: "write",
  input: z.object({
    vaultToken: capabilityToken,
  }).strict(),
  output: z.object({ deleted: z.boolean() }),
  handler: async ({ vaultToken }, ctx) => {
    const tokenHash = await sha256Hex(vaultToken);
    const removed = await ctx.tx
      .delete(findMeStillRecoveryVaults)
      .where(eq(findMeStillRecoveryVaults.authTokenHash, tokenHash))
      .returning({ id: findMeStillRecoveryVaults.id });
    if (removed.length === 0) {
      throw new ServiceError("permission", "No recovery vault matches that token.");
    }
    return { deleted: true };
  },
});

/**
 * Opt in or opt out of strictly content-free email reply nudges for a private guest thread.
 * Turning nudges off clears the stored email address immediately.
 */
export const setFindMeStillGuestNudge = defineService({
  name: "findMeStill.setGuestNudge",
  summary: "Enable or disable content-free reply email alerts for a FindMeStill guest conversation.",
  kind: "mutation",
  permission: "public",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["threadId", "enabled"],
  rateLimit: {
    limit: 20,
    windowSeconds: 300,
    message: "Too many alert preference changes. Please wait a few minutes.",
    subject: (input, actor) => actor.request?.ip ?? input.threadId ?? "nudge",
  },
  input: z.object({
    threadId: z.uuid().optional(),
    capability: capabilityToken.optional(),
    enabled: z.boolean(),
    email: nudgeEmailSchema.nullable().optional(),
  }).strict(),
  output: z.object({
    threadId: z.uuid(),
    enabled: z.boolean(),
    emailMasked: z.string().nullable(),
  }),
  handler: async (input, ctx) => {
    const access = await resolveThreadAccess(ctx, {
      threadId: input.threadId,
      capability: input.capability,
      mode: "write",
    });
    const { thread } = access;
    if (thread.status !== "open") {
      throw new ServiceError("permission", "This private conversation is no longer open.");
    }
    if (access.role !== "guest" && input.enabled) {
      throw new ServiceError("permission", "Only the visitor can opt in to email reply alerts.");
    }
    if (input.enabled && !input.email) {
      throw new ServiceError("validation", "Provide an email address to turn on content-free reply alerts.");
    }
    const nextEmail = input.enabled ? (input.email ?? null) : null;
    await ctx.tx
      .update(findMeStillGuestThreads)
      .set({
        nudgeEnabled: input.enabled,
        nudgeEmail: nextEmail,
        updatedAt: new Date(),
      })
      .where(eq(findMeStillGuestThreads.id, thread.id));
    ctx.setSubject("findmestill_guest_thread", thread.id);
    return {
      threadId: thread.id,
      enabled: input.enabled,
      emailMasked: maskEmail(nextEmail),
    };
  },
});

/** Assign or unassign a private desk thread to a teammate who holds an active desk grant. */
export const assignFindMeStillDeskThread = defineService({
  name: "findMeStill.assignDeskThread",
  summary: "Assign a FindMeStill private visitor thread to an actively granted staff member.",
  kind: "mutation",
  permission: "authenticated",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["threadId", "assignedUserId"],
  input: z.object({
    threadId: z.uuid(),
    assignedUserId: z.uuid().nullable(),
  }).strict(),
  output: z.object({
    threadId: z.uuid(),
    assignedUserId: z.uuid().nullable(),
  }),
  handler: async ({ threadId, assignedUserId }, ctx) => {
    const [thread] = await ctx.tx
      .select()
      .from(findMeStillGuestThreads)
      .where(eq(findMeStillGuestThreads.id, threadId));
    if (!thread) {
      throw new ServiceError("not_found", "That private conversation is not available.");
    }
    await requireActiveDeskGrant(ctx, thread.identity);

    if (assignedUserId !== null) {
      const [targetGrant] = await ctx.tx
        .select({ userId: findMeStillDeskGrants.userId })
        .from(findMeStillDeskGrants)
        .where(and(
          eq(findMeStillDeskGrants.identity, thread.identity),
          eq(findMeStillDeskGrants.userId, assignedUserId),
          or(isNull(findMeStillDeskGrants.expiresAt), gt(findMeStillDeskGrants.expiresAt, sql`now()`)),
        ));
      if (!targetGrant) {
        throw new ServiceError(
          "permission",
          "Cannot assign this conversation to a staff member without an active desk grant.",
        );
      }
    }

    await ctx.tx
      .update(findMeStillGuestThreads)
      .set({ assignedUserId, updatedAt: new Date() })
      .where(eq(findMeStillGuestThreads.id, threadId));
    ctx.setSubject("findmestill_guest_thread", threadId);
    return { threadId, assignedUserId };
  },
});

/**
 * Publish a verified FindMeStill Discovery v1.1 governance chain + operational-key locator record.
 * Enforces fork detection, delegation revocation, monotonic sequence, and `"move"` scope.
 */
export const publishFindMeStillDeskV11 = defineService({
  name: "findMeStill.publishDeskV11",
  summary: "Publish a verified FindMeStill Discovery v1.1 governance chain and locator record.",
  kind: "mutation",
  permission: "scoped",
  external: false,
  agentCallable: false,
  stepUp: true,
  writeClass: "write",
  auditInputFields: ["identity"],
  input: z.object({
    identity: findMeStillContactId,
    idChain: z.array(z.string().min(16).max(4090)).min(1).max(64),
    locator: z.string().min(16).max(4090),
  }).strict(),
  output: z.object({
    identity: findMeStillContactId,
    governanceRevision: z.int().positive(),
    locatorSequence: z.int().positive(),
    expiresAt: z.iso.datetime(),
  }),
  handler: async (input, ctx) => {
    signedInUser(ctx);
    await ctx.tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`findmestill-v11:${input.identity}`}, 0))`);

    const [desk] = await ctx.tx
      .select({ identity: findMeStillDesks.identity })
      .from(findMeStillDesks)
      .where(eq(findMeStillDesks.identity, input.identity));
    if (!desk) {
      throw new ServiceError("not_found", "Pin or publish the desk identity first before attaching Discovery v1.1.");
    }

    const [existing] = await ctx.tx
      .select()
      .from(findMeStillDeskV11Publications)
      .where(eq(findMeStillDeskV11Publications.identity, input.identity));

    let existingPin: { idHeadJws?: string; locJws?: string } | null = null;
    if (existing) {
      try {
        const prevChain = JSON.parse(existing.idChainJson) as string[];
        existingPin = { idHeadJws: prevChain.at(-1), locJws: existing.locatorJws };
      } catch {
        existingPin = null;
      }
    }

    const now = currentUnixSeconds();
    let selected;
    try {
      selected = await selectDiscoveryV11(
        input.identity,
        [{ idChain: input.idChain, locator: input.locator }],
        { pin: existingPin, now },
      );
    } catch {
      throw new ServiceError(
        "validation",
        "Discovery v1.1 governance chain or locator failed verification or conflicted with the saved pin.",
      );
    }

    if (selected.locator.primary !== findMeStillV11PublicationUrl(input.identity)) {
      throw new ServiceError(
        "validation",
        "Publish a current Discovery v1.1 locator pointing to this site's exact v1.1 URL.",
      );
    }
    if (existing && selected.locator.sequence < existing.locSequence) {
      throw new ServiceError("conflict", "A newer Discovery v1.1 locator sequence is already published.");
    }

    const canonicalChain = JSON.stringify(selected.governance.events.map((e) => e.compactJws));
    const locExpiresAt = new Date(selected.locator.expiresAt * 1_000);

    await ctx.tx
      .insert(findMeStillDeskV11Publications)
      .values({
        identity: input.identity,
        idChainJson: canonicalChain,
        locatorJws: selected.locator.compactJws,
        locSequence: selected.locator.sequence,
        locExpiresAt,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: findMeStillDeskV11Publications.identity,
        set: {
          idChainJson: canonicalChain,
          locatorJws: selected.locator.compactJws,
          locSequence: selected.locator.sequence,
          locExpiresAt,
          updatedAt: new Date(),
        },
      });

    ctx.setSubject("findmestill_desk", input.identity);
    return {
      identity: input.identity,
      governanceRevision: selected.governance.head.revision,
      locatorSequence: selected.locator.sequence,
      expiresAt: locExpiresAt.toISOString(),
    };
  },
});

/** Read the public Discovery v1.1 governance chain + locator bundle published by this site. */
export const readPublishedFindMeStillDeskV11 = defineService({
  name: "findMeStill.readPublishedDeskV11",
  summary: "Read the public FindMeStill Discovery v1.1 governance chain and locator published by this site.",
  kind: "query",
  permission: "public",
  external: false,
  input: z.object({ identity: findMeStillContactId }).strict(),
  output: z.object({
    identity: findMeStillContactId,
    idChain: z.array(z.string()),
    locator: z.string(),
    locatorSequence: z.int().positive(),
    expiresAt: z.iso.datetime(),
  }).nullable(),
  handler: async ({ identity }, ctx) => {
    const [row] = await ctx.tx
      .select()
      .from(findMeStillDeskV11Publications)
      .where(eq(findMeStillDeskV11Publications.identity, identity));
    if (!row) return null;
    try {
      const idChain = JSON.parse(row.idChainJson) as string[];
      return {
        identity: row.identity,
        idChain,
        locator: row.locatorJws,
        locatorSequence: row.locSequence,
        expiresAt: row.locExpiresAt.toISOString(),
      };
    } catch {
      return null;
    }
  },
});

/** Enable or disable opt-in structured Booking Offer Cards inside a FindMeStill desk's private chat. */
export const setFindMeStillDeskBookingCards = defineService({
  name: "findMeStill.setDeskBookingCards",
  summary: "Enable or disable opt-in structured booking offer cards for a FindMeStill desk.",
  kind: "mutation",
  permission: "scoped",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["identity", "enabled"],
  input: z.object({
    identity: findMeStillContactId,
    enabled: z.boolean(),
  }).strict(),
  output: z.object({
    identity: findMeStillContactId,
    bookingCardsEnabled: z.boolean(),
  }),
  handler: async ({ identity, enabled }, ctx) => {
    signedInUser(ctx);
    if (!hasModuleAccess(ctx.actor, "findMeStill", "manage")) {
      throw new ServiceError("permission", "Your role does not have permission to manage findMeStill.");
    }
    const [updated] = await ctx.tx
      .update(findMeStillDesks)
      .set({ bookingCardsEnabled: enabled })
      .where(eq(findMeStillDesks.identity, identity))
      .returning({
        identity: findMeStillDesks.identity,
        bookingCardsEnabled: findMeStillDesks.bookingCardsEnabled,
      });
    if (!updated) {
      throw new ServiceError("not_found", "That desk is not available.");
    }
    ctx.setSubject("findmestill_desk", identity);
    return updated;
  },
});

/** List bookable service offer templates so granted staff can send structured booking cards inside MLS. */
export const listFindMeStillBookingOffers = defineService({
  name: "findMeStill.listBookingOffers",
  summary: "List active bookable services for sending structured booking offer cards inside private chat.",
  kind: "query",
  permission: "authenticated",
  external: false,
  agentCallable: false,
  input: z.object({
    identity: findMeStillContactId,
  }).strict(),
  output: z.object({
    enabled: z.boolean(),
    offers: z.array(z.object({
      title: z.string(),
      durationMin: z.int().positive(),
      calendarName: z.string(),
      bookingUrl: z.string(),
    })),
  }),
  handler: async ({ identity }, ctx) => {
    await requireActiveDeskGrant(ctx, identity);
    const [desk] = await ctx.tx
      .select({ bookingCardsEnabled: findMeStillDesks.bookingCardsEnabled })
      .from(findMeStillDesks)
      .where(eq(findMeStillDesks.identity, identity));
    if (!desk?.bookingCardsEnabled) {
      return { enabled: false, offers: [] };
    }

    const activeCalendars = await ctx.tx
      .select({ id: calendars.id, name: calendars.name })
      .from(calendars)
      .where(eq(calendars.status, "active"))
      .orderBy(asc(calendars.name))
      .limit(10);
    const defaultCalName = activeCalendars[0]?.name ?? "Appointments";

    const rows = await ctx.tx
      .select({
        name: products.name,
        slug: products.slug,
        durationMin: serviceOfferings.durationMin,
      })
      .from(serviceOfferings)
      .innerJoin(products, eq(products.id, serviceOfferings.productId))
      .where(and(eq(products.status, "active"), eq(products.kind, "service")))
      .orderBy(asc(products.name))
      .limit(15);

    const base = env().APP_URL;
    const offers = rows.map((row) => ({
      title: row.name,
      durationMin: row.durationMin,
      calendarName: defaultCalName,
      bookingUrl: new URL(`/book/${row.slug}`, base).href,
    }));

    if (offers.length === 0 && activeCalendars.length > 0) {
      offers.push({
        title: "Consultation",
        durationMin: 30,
        calendarName: defaultCalName,
        bookingUrl: new URL("/book", base).href,
      });
    }

    return { enabled: true, offers };
  },
});

/**
 * Phase 3 foundation: mint an always-relayed LiveKit E2EE call seat for an open private thread.
 * Uses a cryptographically random opaque room name, random opaque seat identity, and an empty
 * display name so the SFU never sees user IDs, device IDs, or display names.
 */
export const issueFindMeStillPrivateCallSeat = defineService({
  name: "findMeStill.issuePrivateCallSeat",
  summary: "Issue a short-lived opaque LiveKit E2EE call seat for an active FindMeStill private thread.",
  kind: "mutation",
  permission: "public",
  external: false,
  agentCallable: false,
  writeClass: "write",
  auditInputFields: ["threadId"],
  rateLimit: {
    limit: 20,
    windowSeconds: 300,
    message: "Too many private call seat requests. Please wait a few minutes.",
    subject: (input, actor) => actor.request?.ip ?? input.threadId ?? "call",
  },
  input: z.object({
    threadId: z.uuid().optional(),
    capability: capabilityToken.optional(),
    room: opaqueCallRoom.optional(),
  }).strict(),
  output: z.object({
    url: z.string(),
    token: z.string(),
    room: opaqueCallRoom,
    seatIdentity: z.string(),
    ttlSeconds: z.int().positive(),
    relayOnly: z.literal(true),
    e2eeRequired: z.literal(true),
  }),
  handler: async (input, ctx) => {
    const access = await resolveThreadAccess(ctx, {
      threadId: input.threadId,
      capability: input.capability,
      mode: "write",
    });
    const { thread } = access;
    if (thread.status !== "open") {
      throw new ServiceError("permission", "This private conversation is no longer open.");
    }
    if (access.role === "guest" && !thread.deskRepliedAt) {
      throw new ServiceError("permission", "Private voice and video calls unlock once the desk replies.");
    }
    const adapter = sfu();
    const room = input.room ?? `fms-call-${randomOpaqueToken().slice(0, 32)}`;
    const seatIdentity = `seat-${randomOpaqueToken().slice(0, 24)}`;

    if (adapter) {
      const token = adapter.issue({
        room,
        identity: seatIdentity,
        name: "",
        ttlSeconds: CALL_SEAT_TTL_SECONDS,
      });
      ctx.setSubject("findmestill_guest_thread", thread.id);
      return {
        url: adapter.url,
        token,
        room,
        seatIdentity,
        ttlSeconds: CALL_SEAT_TTL_SECONDS,
        relayOnly: true as const,
        e2eeRequired: true as const,
      };
    }

    const relayUrl = env().FINDMESTILL_CALL_RELAY_URL;
    const relayKey = env().FINDMESTILL_CALL_RELAY_KEY;
    if (relayUrl && relayKey) {
      let response: Response;
      try {
        response = await fetch(relayUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": relayKey,
          },
          body: JSON.stringify({
            room,
            seatIdentity,
            ttlSeconds: CALL_SEAT_TTL_SECONDS,
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new ServiceError("conflict", "Configured FindMeStill call relay is unreachable.");
      }
      if (!response.ok) {
        throw new ServiceError("conflict", "Configured FindMeStill call relay refused the seat request.");
      }
      const data: unknown = await response.json();
      const parsed = data && typeof data === "object"
        ? (data as { url?: unknown; token?: unknown })
        : {};
      if (typeof parsed.url !== "string" || typeof parsed.token !== "string" || !parsed.url || !parsed.token) {
        throw new ServiceError("conflict", "Configured FindMeStill call relay returned an invalid seat response.");
      }
      ctx.setSubject("findmestill_guest_thread", thread.id);
      return {
        url: parsed.url,
        token: parsed.token,
        room,
        seatIdentity,
        ttlSeconds: CALL_SEAT_TTL_SECONDS,
        relayOnly: true as const,
        e2eeRequired: true as const,
      };
    }

    throw new ServiceError("conflict", "Private calls require a configured LiveKit media relay on this site.");
  },
});

export const findMeStillPhase2Services = [
  uploadFindMeStillAttachment,
  downloadFindMeStillAttachment,
  purgeExpiredFindMeStillAttachments,
  putFindMeStillRecoveryVault,
  getFindMeStillRecoveryVault,
  deleteFindMeStillRecoveryVault,
  setFindMeStillGuestNudge,
  assignFindMeStillDeskThread,
  publishFindMeStillDeskV11,
  readPublishedFindMeStillDeskV11,
  setFindMeStillDeskBookingCards,
  listFindMeStillBookingOffers,
  issueFindMeStillPrivateCallSeat,
];

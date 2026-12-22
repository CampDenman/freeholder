// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { eq } from "drizzle-orm";
import { row, timestamp, uuid } from "@/core/contract";
import { hashPassword } from "@/core/auth/passwords";
import { users } from "@/core/auth/schema";
import { sendMail } from "@/core/mail/service";
import { env } from "@/core/env";
import { ServiceError, type Actor, type ServiceContext, type Tx } from "@/core/service";
import type {
  galleryArchives} from "../schema";
import {
  GALLERY_ACCESS_ACTIONS,
  GALLERY_ACCESS_MODES,
  GALLERY_DOWNLOAD_POLICIES,
  GALLERY_GUEST_ROLES,
  GALLERY_ARCHIVE_STATES,
  GALLERY_ROUND_STATES,
  GALLERY_SELECTION_KINDS,
  galleries,
  galleryAccessLogs
} from "../schema";

export const id = z.string().uuid();

export const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lower-case words separated by hyphens.")
  .max(120);

const pinSecret = z.string().regex(/^\d{4,8}$/, "A PIN is four to eight digits.");

const passwordSecret = z.string().min(8).max(200);

const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

export function requirePerson(actor: Actor): void {
  if (actor.kind !== "user" && actor.kind !== "system") {
    throw new ServiceError("permission", "Sign in to manage galleries.");
  }
}

/** Tests and API keys can be user-shaped without a users row. */
export async function actingUserId(ctx: ServiceContext): Promise<string | null> {
  if (ctx.actor.kind !== "user") return null;
  const [user] = await ctx.tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, ctx.actor.userId))
    .limit(1);
  return user?.id ?? null;
}

export function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 100) || "gallery"
  );
}

export function now(): Date {
  return new Date();
}

/**
 * Send the link, and report whether it went. A suppressed address or an
 * unconfigured mailbox is news for the owner, not a reason to refuse to
 * create the guest: the admin screen shows the link so it can be handed over
 * some other way.
 */
export async function sendGuestInvite(
  tx: Tx,
  input: {
    to: string;
    site: string;
    title: string;
    link: string;
    expiresAt: Date | null;
    idempotencyKey: string;
  },
): Promise<boolean> {
  try {
    const sent = await sendMail(
      tx,
      {
        to: input.to,
        subject: `${input.title} — your private gallery`,
        text: [
          `${input.site} has shared the gallery "${input.title}" with you.`,
          "",
          "Open it here:",
          input.link,
          "",
          input.expiresAt
            ? `This private link stops working ${input.expiresAt.toISOString()}.`
            : "This link is private to you. Please do not forward it.",
        ].join("\n"),
      },
      { requestedBy: "system", idempotencyKey: input.idempotencyKey },
    );
    return sent.delivers;
  } catch {
    return false;
  }
}

/**
 * The address a guest is actually sent. `/g/{slug}` renders the lock screen
 * with a redeem button rather than opening on GET: a link that mutates when
 * a mail scanner follows it is a link that is spent before it arrives.
 */
export function guestLink(slug: string, token: string): string {
  return `${env().APP_URL.replace(/\/+$/, "")}/g/${slug}?token=${encodeURIComponent(token)}`;
}

export function isExpired(at: Date | null | undefined): boolean {
  return Boolean(at && at.getTime() <= Date.now());
}

export function sessionExpiry(galleryExpiresAt: Date | null): Date {
  const cap = new Date(Date.now() + SESSION_MS);
  if (!galleryExpiresAt) return cap;
  return galleryExpiresAt.getTime() < cap.getTime() ? galleryExpiresAt : cap;
}

export const galleryRow = row({
  id: uuid,
  contactId: uuid.nullable(),
  title: z.string(),
  slug: z.string(),
  kind: z.literal("client_delivery"),
  coverAssetId: uuid.nullable(),
  access: z.enum(GALLERY_ACCESS_MODES),
  secretSet: z.boolean(),
  expiresAt: timestamp.nullable(),
  downloadPolicy: z.enum(GALLERY_DOWNLOAD_POLICIES),
  downloadLimit: z.number().int().nullable(),
  watermark: z.boolean(),
  clientCanInvitePartner: z.boolean(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const itemRow = row({
  id: uuid,
  galleryId: uuid,
  assetId: uuid,
  position: z.number().int(),
  canView: z.boolean(),
  canDownload: z.boolean(),
  filename: z.string().optional(),
  altText: z.string().nullable().optional(),
  mime: z.string().optional(),
  status: z.string().optional(),
});

export const liveItemRow = itemRow.extend({
  viewUrl: z.string(),
  downloadUrl: z.string().nullable(),
});

export const guestRow = row({
  id: uuid,
  galleryId: uuid,
  contactId: uuid,
  contactName: z.string().optional(),
  contactEmail: z.string().nullable().optional(),
  role: z.enum(GALLERY_GUEST_ROLES),
  canView: z.boolean(),
  canDownload: z.boolean(),
  expiresAt: timestamp.nullable(),
  revokedAt: timestamp.nullable(),
  invitedByContactId: uuid.nullable().optional(),
});

export const selectionRow = row({
  id: uuid,
  galleryId: uuid,
  contactId: uuid.nullable(),
  assetId: uuid,
  kind: z.enum(GALLERY_SELECTION_KINDS),
  comment: z.string().nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const snapshotEntry = z.object({
  assetId: uuid,
  kind: z.enum(GALLERY_SELECTION_KINDS),
  comment: z.string().nullable(),
});

export const roundRow = row({
  id: uuid,
  galleryId: uuid,
  sequence: z.number().int(),
  state: z.enum(GALLERY_ROUND_STATES),
  submittedByContactId: uuid.nullable(),
  note: z.string().nullable(),
  snapshot: z.array(snapshotEntry),
  submittedAt: timestamp.nullable(),
  decidedAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const archiveRow = row({
  id: uuid,
  galleryId: uuid,
  state: z.enum(GALLERY_ARCHIVE_STATES),
  bytes: z.number().int().nullable(),
  fileCount: z.number().int().nullable(),
  error: z.string().nullable(),
  builtAt: timestamp.nullable(),
});

/** The stored object is never named to the client; the route serves it. */
export function publicArchive(archive: typeof galleryArchives.$inferSelect) {
  const {
    storageKey: _storageKey,
    deliveryHash: _deliveryHash,
    createdAt: _c,
    updatedAt: _u,
    ...rest
  } = archive;
  return rest;
}

export const priceSheetRow = row({
  id: uuid,
  galleryId: uuid,
  variantId: uuid,
  position: z.number().int(),
});

export const logRow = row({
  id: uuid,
  galleryId: uuid,
  contactId: uuid.nullable(),
  action: z.enum(GALLERY_ACCESS_ACTIONS),
  assetId: uuid.nullable(),
  at: timestamp,
});

export function publicGallery(gallery: typeof galleries.$inferSelect): z.infer<typeof galleryRow> {
  const { secretHash, ...rest } = gallery;
  return {
    ...rest,
    kind: "client_delivery",
    secretSet: Boolean(secretHash),
  };
}

export async function loadGallery(ctx: ServiceContext, galleryId: string, lock = false) {
  const lookup = ctx.tx.select().from(galleries).where(eq(galleries.id, galleryId)).limit(1);
  const [gallery] = lock ? await lookup.for("update") : await lookup;
  if (!gallery) throw new ServiceError("not_found", "That gallery is not here.");
  return gallery;
}

export function assertLive(gallery: { expiresAt: Date | null }): void {
  if (isExpired(gallery.expiresAt)) {
    throw new ServiceError("permission", "This gallery is no longer available.");
  }
}

export async function logAccess(
  ctx: ServiceContext,
  input: {
    galleryId: string;
    contactId: string | null;
    action: (typeof GALLERY_ACCESS_ACTIONS)[number];
    assetId?: string | null;
  },
): Promise<void> {
  await ctx.tx.insert(galleryAccessLogs).values({
    galleryId: input.galleryId,
    contactId: input.contactId,
    action: input.action,
    assetId: input.assetId ?? null,
  });
  if (input.contactId) {
    await ctx.emitTimeline({
      contactId: input.contactId,
      eventType:
        input.action === "denied"
          ? "gallery.denied"
          : input.action === "download"
            ? "gallery.downloaded"
            : "gallery.viewed",
      subjectType: "gallery",
      subjectId: input.galleryId,
      payload: input.assetId ? { assetId: input.assetId } : {},
    });
  }
}

export async function hashSecret(
  access: (typeof GALLERY_ACCESS_MODES)[number],
  secret: string | null | undefined,
): Promise<string | null> {
  if (access === "login") {
    if (secret) {
      throw new ServiceError("validation", "A login gallery does not take a shared secret.");
    }
    return null;
  }
  if (!secret) {
    throw new ServiceError("validation", "Set a PIN or password before this gallery can open.");
  }
  if (access === "pin") {
    pinSecret.parse(secret);
  } else {
    passwordSecret.parse(secret);
  }
  return hashPassword(secret);
}

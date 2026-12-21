// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Private client galleries (MASTER.md §4.5, C8.03).
//
// Three access modes, one contact. PIN, magic-link and login all open the
// same gallery for the same person; a guest is also a Contact, resolved
// through the spine. Per-asset flags are a ceiling: a guest overlay cannot
// grant more than the item allows.
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, exists, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { contactForActor } from "@/core/portal/service";
import { registerPortalSection } from "@/core/portal/sections";
import { listed, okResult, row, timestamp, uuid } from "@/core/contract";
import { hashPassword, verifyPassword } from "@/core/auth/passwords";
import { users } from "@/core/auth/schema";
import { contacts } from "@/core/contacts/schema";
import { registerContactReference, resolveContact } from "@/core/contacts/service";
import { registerContactPrivacySource } from "@/core/privacy/service";
import { clipSnippet, matchesIlike, registerSearchSource } from "@/core/search/registry";
import { sendMail } from "@/core/mail/service";
import { businessProfile } from "@/core/settings/schema";
import { env } from "@/core/env";
import { assets, mediaObjects } from "@/core/media/schema";
import { putWithReceipt } from "@/core/media/write-ledger";
import { reservePendingMediaObject, registerPendingObjectOwner } from "@/core/media/object-ledger";
import { lockContactIdentityForRead } from "@/core/contacts/identity-lock";
import { requireManagedOriginalObject } from "@/core/media/managed-object-proof";
import {
  isRasterImage,
  pickRendition,
  publicRenditions,
  watermarkedRenditions,
  type VariantSet,
} from "@/core/media/variants";
import { db, isUniqueViolation } from "@/core/db";
import {
  defineOrchestratedService,
  defineService,
  ServiceError,
  type Actor,
  type ServiceContext,
  type Tx,
} from "@/core/service";
import demoServices from "./demo";
import {
  GALLERY_ACCESS_ACTIONS,
  GALLERY_ACCESS_MODES,
  GALLERY_DOWNLOAD_POLICIES,
  GALLERY_GUEST_ROLES,
  GALLERY_ARCHIVE_STATES,
  GALLERY_ROUND_STATES,
  GALLERY_SELECTION_KINDS,
  galleries,
  galleryAccessLogs,
  galleryGuests,
  galleryItems,
  galleryArchives,
  galleryPriceSheetItems,
  galleryRounds,
  gallerySelections,
  gallerySessions,
} from "./schema";
import { hashGalleryToken, newGalleryToken } from "./tokens";
import { buildZip, uniqueNames, zipCeilingExceeded } from "./archive";
import { storage } from "@/adapters/storage";
import { getService } from "@/core/service";
import { consentBlockedAssetIds } from "@/modules/projects/consent-gate";

const id = z.string().uuid();
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lower-case words separated by hyphens.")
  .max(120);
const pinSecret = z.string().regex(/^\d{4,8}$/, "A PIN is four to eight digits.");
const passwordSecret = z.string().min(8).max(200);
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

function requirePerson(actor: Actor): void {
  if (actor.kind !== "user" && actor.kind !== "system") {
    throw new ServiceError("permission", "Sign in to manage galleries.");
  }
}

/** Tests and API keys can be user-shaped without a users row. */
async function actingUserId(ctx: ServiceContext): Promise<string | null> {
  if (ctx.actor.kind !== "user") return null;
  const [user] = await ctx.tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, ctx.actor.userId))
    .limit(1);
  return user?.id ?? null;
}

function slugify(title: string): string {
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

function now(): Date {
  return new Date();
}

/**
 * Send the link, and report whether it went. A suppressed address or an
 * unconfigured mailbox is news for the owner, not a reason to refuse to
 * create the guest: the admin screen shows the link so it can be handed over
 * some other way.
 */
async function sendGuestInvite(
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
function guestLink(slug: string, token: string): string {
  return `${env().APP_URL.replace(/\/+$/, "")}/g/${slug}?token=${encodeURIComponent(token)}`;
}

function isExpired(at: Date | null | undefined): boolean {
  return Boolean(at && at.getTime() <= Date.now());
}

function sessionExpiry(galleryExpiresAt: Date | null): Date {
  const cap = new Date(Date.now() + SESSION_MS);
  if (!galleryExpiresAt) return cap;
  return galleryExpiresAt.getTime() < cap.getTime() ? galleryExpiresAt : cap;
}

const galleryRow = row({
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

const itemRow = row({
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

const liveItemRow = itemRow.extend({
  viewUrl: z.string(),
  downloadUrl: z.string().nullable(),
});

const guestRow = row({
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

const selectionRow = row({
  id: uuid,
  galleryId: uuid,
  contactId: uuid.nullable(),
  assetId: uuid,
  kind: z.enum(GALLERY_SELECTION_KINDS),
  comment: z.string().nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const snapshotEntry = z.object({
  assetId: uuid,
  kind: z.enum(GALLERY_SELECTION_KINDS),
  comment: z.string().nullable(),
});

const roundRow = row({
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

const archiveRow = row({
  id: uuid,
  galleryId: uuid,
  state: z.enum(GALLERY_ARCHIVE_STATES),
  bytes: z.number().int().nullable(),
  fileCount: z.number().int().nullable(),
  error: z.string().nullable(),
  builtAt: timestamp.nullable(),
});

/** The stored object is never named to the client; the route serves it. */
function publicArchive(archive: typeof galleryArchives.$inferSelect) {
  const {
    storageKey: _storageKey,
    deliveryHash: _deliveryHash,
    createdAt: _c,
    updatedAt: _u,
    ...rest
  } = archive;
  return rest;
}

const priceSheetRow = row({
  id: uuid,
  galleryId: uuid,
  variantId: uuid,
  position: z.number().int(),
});

const logRow = row({
  id: uuid,
  galleryId: uuid,
  contactId: uuid.nullable(),
  action: z.enum(GALLERY_ACCESS_ACTIONS),
  assetId: uuid.nullable(),
  at: timestamp,
});

function publicGallery(gallery: typeof galleries.$inferSelect): z.infer<typeof galleryRow> {
  const { secretHash, ...rest } = gallery;
  return {
    ...rest,
    kind: "client_delivery",
    secretSet: Boolean(secretHash),
  };
}

async function loadGallery(ctx: ServiceContext, galleryId: string, lock = false) {
  const lookup = ctx.tx.select().from(galleries).where(eq(galleries.id, galleryId)).limit(1);
  const [gallery] = lock ? await lookup.for("update") : await lookup;
  if (!gallery) throw new ServiceError("not_found", "That gallery is not here.");
  return gallery;
}

function assertLive(gallery: { expiresAt: Date | null }): void {
  if (isExpired(gallery.expiresAt)) {
    throw new ServiceError("permission", "This gallery is no longer available.");
  }
}

async function logAccess(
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

async function hashSecret(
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

/**
 * A gallery is looked at on a screen. 1600px is the widest rendition either
 * ladder builds, so asking for it means "the best rendition there is".
 */
const SERVE_WIDTH = 1600;

interface Delivery {
  storageKey: string;
  filename: string;
  mime: string;
  bytes: number;
}

/** A rendition is a different format; the name a client saves must say so. */
function renditionName(filename: string, format: string): string {
  return `${filename.replace(/\.[^.]+$/, "") || "file"}.${format}`;
}

/**
 * Which stored object a gallery hands over for one asset, or null when the
 * policy cannot be honoured.
 *
 * Null is the important case. A watermarked gallery whose asset has no marked
 * rendition must refuse rather than fall back to the master: falling back is
 * indistinguishable, from the client's side, from the owner never having asked
 * for a watermark, and it is the exact file the mark exists to withhold. The
 * same applies to `web_res` on a raster image with no renditions.
 */
function deliverableFor(
  asset: typeof assets.$inferSelect,
  gallery: {
    watermark: boolean;
    downloadPolicy: (typeof GALLERY_DOWNLOAD_POLICIES)[number];
  },
  purpose: "view" | "download",
): Delivery | null {
  const variants = (asset.variants ?? {}) as VariantSet;
  const master: Delivery = {
    storageKey: asset.storageKey,
    filename: asset.filename,
    mime: asset.mime,
    bytes: asset.bytes,
  };

  if (gallery.watermark) {
    // Watermark outranks resolution. An owner who asks for both a mark and
    // full-resolution files is asking for two incompatible things, and the
    // safe reading of that is the marked file.
    const marked = pickRendition(watermarkedRenditions(variants), SERVE_WIDTH);
    if (!marked) return null;
    return {
      storageKey: marked.key,
      filename: renditionName(asset.filename, "webp"),
      mime: "image/webp",
      bytes: marked.bytes,
    };
  }

  const web = pickRendition(
    publicRenditions(variants).flatMap(([, renditions]) => renditions),
    SERVE_WIDTH,
  );

  if (purpose === "view") {
    // Viewing always prefers a rendition when one exists — it is smaller and
    // the client is looking at it on a screen — and the master is a correct
    // fallback because an unwatermarked gallery is not withholding anything.
    if (!web) return master;
    return {
      storageKey: web.key,
      filename: renditionName(asset.filename, "webp"),
      mime: "image/webp",
      bytes: web.bytes,
    };
  }

  if (gallery.downloadPolicy === "web_res") {
    if (web) {
      return {
        storageKey: web.key,
        filename: renditionName(asset.filename, "webp"),
        mime: "image/webp",
        bytes: web.bytes,
      };
    }
    // There is no web resolution of a PDF or a video, so the master is what
    // "web-sized" means for them. A raster image with no renditions is a
    // different story: the master is the full-resolution file the owner
    // declined to hand over.
    return isRasterImage(asset.mime) ? null : master;
  }

  return master;
}

/** Bind a bundle to the files and policy that are currently deliverable. */
async function archiveContents(ctx: ServiceContext, gallery: typeof galleries.$inferSelect) {
  const rows = await ctx.tx
    .select({ item: galleryItems, asset: assets })
    .from(galleryItems)
    .innerJoin(assets, eq(assets.id, galleryItems.assetId))
    .where(eq(galleryItems.galleryId, gallery.id))
    .orderBy(asc(galleryItems.position), asc(galleryItems.id));
  const blocked = await consentBlockedAssetIds(
    ctx.tx,
    rows.map(({ asset }) => asset.id),
  );
  const deliverable = rows
    .filter(
      ({ item, asset }) =>
        gallery.downloadPolicy !== "none" &&
        asset.status === "ready" &&
        item.canView &&
        item.canDownload &&
        !blocked.has(asset.id),
    )
    .map((row) => ({ row, delivery: deliverableFor(row.asset, gallery, "download") }))
    .filter((entry): entry is typeof entry & { delivery: Delivery } => entry.delivery !== null);
  const deliveryHash = createHash("sha256")
    .update(
      JSON.stringify({
        policy: [gallery.downloadPolicy, gallery.downloadLimit, gallery.watermark],
        // Include excluded/removed items and asset state too: a restriction must
        // invalidate a ZIP containing bytes that are no longer in the live list.
        items: rows.map(({ item, asset }) => [
          item.id,
          item.assetId,
          item.position,
          item.canView,
          item.canDownload,
          asset.status,
          asset.updatedAt,
          asset.storageKey,
          asset.filename,
          asset.mime,
          asset.bytes,
          asset.checksumSha256,
          asset.variants,
        ]),
        blocked: [...blocked].sort(),
      }),
    )
    .digest("hex");
  return { deliverable, deliveryHash };
}

/** Called only with the gallery row locked, across every download session. */
async function hasDownloadAllowance(
  ctx: ServiceContext,
  gallery: typeof galleries.$inferSelect,
  count: number,
) {
  if (gallery.downloadPolicy !== "limit_n") return true;
  const [taken] = await ctx.tx
    .select({ count: sql<number>`count(*)::int` })
    .from(galleryAccessLogs)
    .where(
      and(eq(galleryAccessLogs.galleryId, gallery.id), eq(galleryAccessLogs.action, "download")),
    );
  return (taken?.count ?? 0) + count <= (gallery.downloadLimit ?? 0);
}

function itemAllowed(
  item: { canView: boolean; canDownload: boolean },
  guest: { canView: boolean; canDownload: boolean } | null,
  kind: "view" | "download",
): boolean {
  const itemOk = kind === "view" ? item.canView : item.canDownload;
  if (!itemOk) return false;
  if (!guest) return true;
  return kind === "view" ? guest.canView : guest.canDownload;
}

async function liveItems(
  ctx: ServiceContext,
  gallery: {
    id: string;
    slug: string;
    downloadPolicy: (typeof GALLERY_DOWNLOAD_POLICIES)[number];
    watermark: boolean;
  },
  guest: { canView: boolean; canDownload: boolean } | null,
) {
  const rows = await ctx.tx
    .select({
      item: galleryItems,
      asset: assets,
    })
    .from(galleryItems)
    .innerJoin(assets, eq(assets.id, galleryItems.assetId))
    .where(eq(galleryItems.galleryId, gallery.id))
    .orderBy(asc(galleryItems.position));
  return rows
    .filter((row) => row.asset.status === "ready" && itemAllowed(row.item, guest, "view"))
    .map((row) => {
      const canDownload =
        gallery.downloadPolicy !== "none" &&
        itemAllowed(row.item, guest, "download") &&
        deliverableFor(row.asset, gallery, "download") !== null;
      const path = `/g/${encodeURIComponent(gallery.slug)}`;
      return {
        id: row.item.id,
        galleryId: row.item.galleryId,
        assetId: row.item.assetId,
        position: row.item.position,
        canView: true,
        canDownload,
        viewUrl: `${path}/view/${row.item.id}`,
        downloadUrl: canDownload ? `${path}/download/${row.item.id}` : null,
        filename: row.asset.filename,
        altText: row.asset.altText,
        mime: row.asset.mime,
        status: row.asset.status,
      };
    });
}

/**
 * What this person has already said about this gallery.
 *
 * Scoped to the session's contact rather than the gallery: a partner guest
 * proofing alongside the client sees their own marks, not the client's, so
 * neither is nudged by the other's opinion before giving one.
 */
async function selectionsFor(ctx: ServiceContext, galleryId: string, contactId: string | null) {
  if (!contactId) return [];
  return ctx.tx
    .select()
    .from(gallerySelections)
    .where(
      and(eq(gallerySelections.galleryId, galleryId), eq(gallerySelections.contactId, contactId)),
    )
    .orderBy(asc(gallerySelections.createdAt));
}

/**
 * The round in play, or null when nothing has been submitted yet.
 *
 * Read-only on purpose. Every path that shows a client their gallery is a
 * query, and a query that inserts a row is a read with a side effect —
 * here it would have meant an anonymous page load creating records.
 */
async function currentRound(ctx: ServiceContext, galleryId: string) {
  const [existing] = await ctx.tx
    .select()
    .from(galleryRounds)
    .where(eq(galleryRounds.galleryId, galleryId))
    .orderBy(desc(galleryRounds.sequence))
    .limit(1);
  return existing ?? null;
}

/**
 * A round's `snapshot` column is jsonb, which drizzle types as unknown.
 * Parsing it here means every caller gets the shape the output schema
 * already promises, instead of each surface casting for itself.
 */
function shapeRound<T extends { snapshot: unknown }>(round: T) {
  return { ...round, snapshot: z.array(snapshotEntry).parse(round.snapshot) };
}

/**
 * The last round the owner decided.
 *
 * Reopening opens a *new* round, so the note explaining why lives on the
 * previous one. Without this the client would be told to look again and
 * never told what at.
 */
async function lastDecidedRound(ctx: ServiceContext, galleryId: string) {
  const [decided] = await ctx.tx
    .select()
    .from(galleryRounds)
    .where(
      and(
        eq(galleryRounds.galleryId, galleryId),
        inArray(galleryRounds.state, ["approved", "reopened"]),
      ),
    )
    .orderBy(desc(galleryRounds.sequence))
    .limit(1);
  return decided ?? null;
}

/**
 * The round in play, opened if the gallery has none. Mutations only.
 *
 * Created on first submit rather than at gallery creation: a gallery
 * delivered without ever being proofed should not carry an empty round
 * forever, and the first submit is the first moment a round means anything.
 */
async function openRound(ctx: ServiceContext, galleryId: string) {
  const existing = await currentRound(ctx, galleryId);
  if (existing) return existing;
  const [created] = await ctx.tx
    .insert(galleryRounds)
    .values({ galleryId, sequence: 1, state: "open" })
    .returning();
  return created!;
}

async function issueSession(
  ctx: ServiceContext,
  gallery: typeof galleries.$inferSelect,
  contactId: string | null,
  guestId: string | null,
) {
  assertLive(gallery);
  const token = newGalleryToken();
  await ctx.tx.insert(gallerySessions).values({
    galleryId: gallery.id,
    tokenHash: hashGalleryToken("session", token),
    contactId,
    guestId,
    expiresAt: sessionExpiry(gallery.expiresAt),
  });
  return token;
}

async function loadSession(ctx: ServiceContext, token: string, lockGallery = false) {
  let [session] = await ctx.tx
    .select()
    .from(gallerySessions)
    .where(eq(gallerySessions.tokenHash, hashGalleryToken("session", token)))
    .limit(1);
  if (!session || isExpired(session.expiresAt)) {
    throw new ServiceError("permission", "That did not work. Nothing has changed.");
  }
  const gallery = await loadGallery(ctx, session.galleryId, lockGallery);
  if (lockGallery) {
    // Secret rotation may have invalidated the session while this request
    // waited for the shared gallery allowance/policy lock.
    [session] = await ctx.tx
      .select()
      .from(gallerySessions)
      .where(eq(gallerySessions.id, session.id))
      .limit(1);
    if (!session || isExpired(session.expiresAt)) {
      throw new ServiceError("permission", "That did not work. Nothing has changed.");
    }
  }
  assertLive(gallery);
  const guest = session.guestId
    ? ((
        await ctx.tx
          .select()
          .from(galleryGuests)
          .where(eq(galleryGuests.id, session.guestId))
          .limit(1)
      )[0] ?? null)
    : null;
  if (guest && (guest.revokedAt || isExpired(guest.expiresAt))) {
    throw new ServiceError("permission", "That did not work. Nothing has changed.");
  }
  return { session, gallery, guest };
}

/**
 * The named client, or a client-role guest. A partner is the invitee, never
 * the inviter — otherwise one share becomes unbounded.
 */
function isClientSpeaker(
  gallery: { contactId: string | null },
  contactId: string | null,
  guest: { role: (typeof GALLERY_GUEST_ROLES)[number] } | null | undefined,
): boolean {
  if (!contactId) return false;
  if (guest?.role === "partner") return false;
  return contactId === gallery.contactId || guest?.role === "client";
}

async function partnersInvitedBy(ctx: ServiceContext, galleryId: string, contactId: string) {
  const rows = await ctx.tx
    .select({
      guest: galleryGuests,
      name: contacts.name,
      email: contacts.email,
    })
    .from(galleryGuests)
    .innerJoin(contacts, eq(contacts.id, galleryGuests.contactId))
    .where(
      and(
        eq(galleryGuests.galleryId, galleryId),
        eq(galleryGuests.invitedByContactId, contactId),
        eq(galleryGuests.role, "partner"),
        isNull(galleryGuests.revokedAt),
      ),
    )
    .orderBy(desc(galleryGuests.createdAt));
  return rows.map((row) => ({
    ...row.guest,
    contactName: row.name,
    contactEmail: row.email,
  }));
}

async function openedSessionPayload(
  ctx: ServiceContext,
  gallery: typeof galleries.$inferSelect,
  sessionToken: string,
  contactId: string | null,
  guest: typeof galleryGuests.$inferSelect | null,
) {
  const speakerIsClient = isClientSpeaker(gallery, contactId, guest);
  const items = await liveItems(ctx, gallery, guest);
  // A gallery is a publish surface like any other (C8.16): media whose
  // project consent no longer stands does not render here, whoever the
  // session belongs to. Withdrawal lands on this surface with no separate
  // step, because the filter reads the consent ledger, not a copied flag.
  const blocked = await consentBlockedAssetIds(
    ctx.tx,
    items.map((item) => item.assetId),
  );
  const visibleItems = items.filter((item) => !blocked.has(item.assetId));
  return {
    ok: true as const,
    sessionToken,
    gallery: publicGallery(gallery),
    items: visibleItems,
    archiveUrl: visibleItems.some((item) => item.canDownload)
      ? `/g/${encodeURIComponent(gallery.slug)}/archive`
      : null,
    selections: await selectionsFor(ctx, gallery.id, contactId),
    round: await currentRound(ctx, gallery.id),
    lastDecided: await lastDecidedRound(ctx, gallery.id),
    canInvitePartner: Boolean(gallery.clientCanInvitePartner && speakerIsClient),
    invitedPartners:
      speakerIsClient && contactId ? await partnersInvitedBy(ctx, gallery.id, contactId) : [],
  };
}

async function contactForUser(tx: Tx, userId: string): Promise<string | null> {
  const [contact] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(eq(contacts.userId, userId))
    .limit(1);
  return contact?.id ?? null;
}

export const createGallery = defineService({
  name: "galleries.create",
  summary: "Start a private client gallery.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({
    contactId: id,
    title: z.string().trim().min(1).max(160),
    slug: slug.optional(),
    access: z.enum(GALLERY_ACCESS_MODES),
    secret: z.string().min(1).max(200).optional(),
    expiresAt: z.iso.datetime().nullish(),
    downloadPolicy: z.enum(GALLERY_DOWNLOAD_POLICIES).default("none"),
    downloadLimit: z.number().int().positive().optional(),
    watermark: z.boolean().default(false),
    clientCanInvitePartner: z.boolean().default(false),
  }),
  output: galleryRow,
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    const [contact] = await ctx.tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(eq(contacts.id, input.contactId))
      .limit(1);
    if (!contact) throw new ServiceError("not_found", "No such contact.");
    const secretHash = await hashSecret(input.access, input.secret);
    const downloadPolicy = input.downloadPolicy;
    const downloadLimit = downloadPolicy === "limit_n" ? (input.downloadLimit ?? null) : null;
    if (downloadPolicy === "limit_n" && !downloadLimit) {
      throw new ServiceError("validation", "A limited gallery needs a download count.");
    }
    const candidate = input.slug ?? slugify(input.title);
    try {
      const [created] = await ctx.tx
        .insert(galleries)
        .values({
          contactId: input.contactId,
          title: input.title,
          slug: candidate,
          kind: "client_delivery",
          access: input.access,
          secretHash,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          downloadPolicy,
          downloadLimit,
          watermark: input.watermark,
          clientCanInvitePartner: input.clientCanInvitePartner,
          createdByUserId: await actingUserId(ctx),
        })
        .returning();
      ctx.setSubject("gallery", created!.id);
      await ctx.emitTimeline({
        contactId: input.contactId,
        eventType: "gallery.created",
        subjectType: "gallery",
        subjectId: created!.id,
      });
      ctx.queueEvent("gallery.created", { id: created!.id, contactId: input.contactId });
      return publicGallery(created!);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ServiceError("conflict", "That address is already in use.");
      }
      throw error;
    }
  },
});

export const updateGallery = defineService({
  name: "galleries.update",
  summary: "Change a gallery's access, expiry or download rules.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({
    id,
    title: z.string().trim().min(1).max(160).optional(),
    access: z.enum(GALLERY_ACCESS_MODES).optional(),
    secret: z.string().min(1).max(200).nullish(),
    expiresAt: z.iso.datetime().nullish(),
    downloadPolicy: z.enum(GALLERY_DOWNLOAD_POLICIES).optional(),
    downloadLimit: z.number().int().positive().nullish(),
    watermark: z.boolean().optional(),
    clientCanInvitePartner: z.boolean().optional(),
    coverAssetId: id.nullish(),
  }),
  output: galleryRow,
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    const gallery = await loadGallery(ctx, input.id);
    const access = input.access ?? gallery.access;
    let secretHash = gallery.secretHash;
    if (access === "login") {
      secretHash = null;
    } else if (input.secret) {
      secretHash = await hashSecret(access, input.secret);
    } else if (access !== gallery.access || !gallery.secretHash) {
      throw new ServiceError("validation", "Set a PIN or password before this gallery can open.");
    }
    const downloadPolicy = input.downloadPolicy ?? gallery.downloadPolicy;
    const downloadLimit =
      downloadPolicy === "limit_n" ? (input.downloadLimit ?? gallery.downloadLimit) : null;
    if (downloadPolicy === "limit_n" && !downloadLimit) {
      throw new ServiceError("validation", "A limited gallery needs a download count.");
    }
    const [updated] = await ctx.tx
      .update(galleries)
      .set({
        title: input.title ?? gallery.title,
        access,
        secretHash,
        expiresAt:
          input.expiresAt === undefined
            ? gallery.expiresAt
            : input.expiresAt
              ? new Date(input.expiresAt)
              : null,
        downloadPolicy,
        downloadLimit,
        watermark: input.watermark ?? gallery.watermark,
        clientCanInvitePartner: input.clientCanInvitePartner ?? gallery.clientCanInvitePartner,
        coverAssetId: input.coverAssetId === undefined ? gallery.coverAssetId : input.coverAssetId,
      })
      .where(eq(galleries.id, gallery.id))
      .returning();
    if (access !== gallery.access || secretHash !== gallery.secretHash) {
      // A changed door closes the ones already open: a session issued under
      // the old PIN is exactly what rotating the PIN is meant to end.
      await ctx.tx.delete(gallerySessions).where(eq(gallerySessions.galleryId, gallery.id));
    }
    ctx.setSubject("gallery", gallery.id);
    return publicGallery(updated!);
  },
});

export const listGalleries = defineService({
  name: "galleries.list",
  summary: "The private galleries this business is delivering.",
  kind: "query",
  permission: "scoped",
  input: z.object({ limit: z.number().int().min(1).max(200).default(100) }),
  output: listed(galleryRow),
  handler: async (input, ctx) => {
    const rows = await ctx.tx
      .select()
      .from(galleries)
      .where(eq(galleries.kind, "client_delivery"))
      .orderBy(desc(galleries.updatedAt))
      .limit(input.limit);
    return rows.map(publicGallery);
  },
});

/** C10.29: a customer sees only galleries their own login can open. */
export const myGalleries = defineService({
  name: "galleries.myGalleries",
  summary: "Your own unexpired client galleries and active guest invitations.",
  kind: "query",
  permission: "authenticated",
  input: z.object({ limit: z.number().int().min(1).max(200).default(100) }).strict(),
  output: listed(
    row({
      id: uuid,
      title: z.string(),
      slug: z.string(),
      expiresAt: timestamp.nullable(),
      updatedAt: timestamp,
    }),
  ),
  handler: async (input, ctx) => {
    const contact = await contactForActor(ctx);
    const now = new Date();
    const invited = ctx.tx
      .select({ id: galleryGuests.id })
      .from(galleryGuests)
      .where(
        and(
          eq(galleryGuests.galleryId, galleries.id),
          eq(galleryGuests.contactId, contact.id),
          isNull(galleryGuests.revokedAt),
          or(isNull(galleryGuests.expiresAt), gt(galleryGuests.expiresAt, now)),
        ),
      );
    return ctx.tx
      .select({
        id: galleries.id,
        title: galleries.title,
        slug: galleries.slug,
        expiresAt: galleries.expiresAt,
        updatedAt: galleries.updatedAt,
      })
      .from(galleries)
      .where(
        and(
          eq(galleries.kind, "client_delivery"),
          or(isNull(galleries.expiresAt), gt(galleries.expiresAt, now)),
          or(eq(galleries.contactId, contact.id), exists(invited)),
        ),
      )
      .orderBy(desc(galleries.updatedAt), desc(galleries.id))
      .limit(input.limit);
  },
});

registerPortalSection({
  key: "galleries",
  order: 65,
  load: async (ctx, _contactId, limit) => {
    const rows = await ctx.call(myGalleries, { limit });
    return rows.map((gallery) => ({
      id: gallery.id,
      title: gallery.title,
      status: null,
      at: gallery.updatedAt,
      href: `/g/${encodeURIComponent(gallery.slug)}`,
    }));
  },
});

export const getGallery = defineService({
  name: "galleries.get",
  summary: "One gallery, with its items, for the owner.",
  kind: "query",
  permission: "scoped",
  input: z.object({ id }),
  output: galleryRow.extend({ items: listed(itemRow) }),
  handler: async (input, ctx) => {
    const gallery = await loadGallery(ctx, input.id);
    const items = await liveItems(ctx, gallery, null);
    return { ...publicGallery(gallery), items };
  },
});

export const addGalleryItem = defineService({
  name: "galleries.addItem",
  summary: "Put a ready asset in a client gallery.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({
    galleryId: id,
    assetId: id,
    canView: z.boolean().default(true),
    canDownload: z.boolean().default(true),
  }),
  output: itemRow,
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    await loadGallery(ctx, input.galleryId);
    const [asset] = await ctx.tx
      .select({ id: assets.id, status: assets.status, filename: assets.filename })
      .from(assets)
      .where(eq(assets.id, input.assetId))
      .limit(1);
    if (!asset) throw new ServiceError("not_found", "That file is not in the library.");
    if (asset.status !== "ready") {
      throw new ServiceError("validation", "Only a ready file can go in a client gallery.");
    }
    // Privacy is durable: removing a gallery or disabling this module must
    // never turn a previously private client file into a public library URL.
    await ctx.tx.update(assets).set({ isPrivate: true }).where(eq(assets.id, asset.id));
    const [last] = await ctx.tx
      .select({ position: galleryItems.position })
      .from(galleryItems)
      .where(eq(galleryItems.galleryId, input.galleryId))
      .orderBy(desc(galleryItems.position))
      .limit(1);
    try {
      const [created] = await ctx.tx
        .insert(galleryItems)
        .values({
          galleryId: input.galleryId,
          assetId: input.assetId,
          position: (last?.position ?? -1) + 1,
          canView: input.canView,
          canDownload: input.canDownload,
        })
        .returning();
      ctx.setSubject("gallery", input.galleryId);
      return created!;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ServiceError("conflict", "That file is already in this gallery.");
      }
      throw error;
    }
  },
});

export const updateGalleryItem = defineService({
  name: "galleries.updateItem",
  summary: "Change what a guest may do with one file.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({
    id,
    canView: z.boolean().optional(),
    canDownload: z.boolean().optional(),
  }),
  output: itemRow,
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    const [item] = await ctx.tx
      .select()
      .from(galleryItems)
      .where(eq(galleryItems.id, input.id))
      .limit(1);
    if (!item) throw new ServiceError("not_found", "That file is not in this gallery.");
    const [updated] = await ctx.tx
      .update(galleryItems)
      .set({
        canView: input.canView ?? item.canView,
        canDownload: input.canDownload ?? item.canDownload,
      })
      .where(eq(galleryItems.id, item.id))
      .returning();
    ctx.setSubject("gallery", item.galleryId);
    return updated!;
  },
});

export const removeGalleryItem = defineService({
  name: "galleries.removeItem",
  summary: "Take a file out of a gallery.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({ id }),
  output: okResult,
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    const [removed] = await ctx.tx
      .delete(galleryItems)
      .where(eq(galleryItems.id, input.id))
      .returning({ id: galleryItems.id, galleryId: galleryItems.galleryId });
    if (!removed) throw new ServiceError("not_found", "That file is not in this gallery.");
    ctx.setSubject("gallery", removed.galleryId);
    return { ok: true as const };
  },
});

export const inviteGalleryGuest = defineService({
  name: "galleries.inviteGuest",
  summary: "Give a person scoped access to a gallery.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({
    galleryId: id,
    email: z.string().trim().email().toLowerCase(),
    name: z.string().trim().min(1).max(200).optional(),
    role: z.enum(GALLERY_GUEST_ROLES).default("partner"),
    canView: z.boolean().default(true),
    canDownload: z.boolean().default(false),
    expiresAt: z.iso.datetime().nullish(),
  }),
  output: guestRow.extend({
    token: z.string(),
    link: z.string(),
    delivers: z.boolean(),
  }),
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    const gallery = await loadGallery(ctx, input.galleryId);
    const resolved = await ctx.call(resolveContact, {
      email: input.email,
      name: input.name,
      source: "gallery-guest",
    });
    const token = newGalleryToken();
    const tokenHash = hashGalleryToken("guest", token);
    const existing = await ctx.tx
      .select()
      .from(galleryGuests)
      .where(
        and(
          eq(galleryGuests.galleryId, gallery.id),
          eq(galleryGuests.contactId, resolved.contact.id),
        ),
      )
      .limit(1);
    let guest: typeof galleryGuests.$inferSelect;
    if (existing[0]) {
      const [updated] = await ctx.tx
        .update(galleryGuests)
        .set({
          role: input.role,
          tokenHash,
          canView: input.canView,
          canDownload: input.canDownload,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : gallery.expiresAt,
          revokedAt: null,
          invitedByUserId: await actingUserId(ctx),
          invitedByContactId: null,
        })
        .where(eq(galleryGuests.id, existing[0].id))
        .returning();
      guest = updated!;
    } else {
      const [created] = await ctx.tx
        .insert(galleryGuests)
        .values({
          galleryId: gallery.id,
          contactId: resolved.contact.id,
          role: input.role,
          tokenHash,
          canView: input.canView,
          canDownload: input.canDownload,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : gallery.expiresAt,
          invitedByUserId: await actingUserId(ctx),
          invitedByContactId: null,
        })
        .returning();
      guest = created!;
    }
    const link = guestLink(gallery.slug, token);
    const [business] = await ctx.tx
      .select({ name: businessProfile.name })
      .from(businessProfile)
      .limit(1);
    const site = business?.name ?? "this Freeholder site";
    const sent = await sendGuestInvite(ctx.tx, {
      to: resolved.contact.email ?? input.email,
      site,
      title: gallery.title,
      link,
      expiresAt: guest.expiresAt,
      idempotencyKey: `gallery-guest:${guest.id}:${tokenHash.slice(0, 32)}`,
    });
    ctx.setSubject("gallery", gallery.id);
    await ctx.emitTimeline({
      contactId: resolved.contact.id,
      eventType: "gallery.guestInvited",
      subjectType: "gallery",
      subjectId: gallery.id,
      payload: { role: guest.role },
    });
    ctx.queueEvent("gallery.guestInvited", {
      id: guest.id,
      galleryId: gallery.id,
      contactId: resolved.contact.id,
    });
    return {
      ...guest,
      contactName: resolved.contact.name,
      contactEmail: resolved.contact.email,
      token,
      link,
      delivers: sent,
    };
  },
});

export const revokeGalleryGuest = defineService({
  name: "galleries.revokeGuest",
  summary: "Take a guest's access away.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({ id }),
  output: okResult,
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    const [guest] = await ctx.tx
      .update(galleryGuests)
      .set({ revokedAt: now(), tokenHash: null })
      .where(eq(galleryGuests.id, input.id))
      .returning();
    if (!guest) throw new ServiceError("not_found", "That guest is not here.");
    await ctx.tx.delete(gallerySessions).where(eq(gallerySessions.guestId, guest.id));
    ctx.setSubject("gallery", guest.galleryId);
    await ctx.emitTimeline({
      contactId: guest.contactId,
      eventType: "gallery.guestRevoked",
      subjectType: "gallery",
      subjectId: guest.galleryId,
    });
    ctx.queueEvent("gallery.guestRevoked", { id: guest.id, galleryId: guest.galleryId });
    return { ok: true as const };
  },
});

export const inviteGalleryPartner = defineService({
  name: "galleries.invitePartner",
  summary: "The client shares this gallery with a partner, when the owner has allowed it.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({
    sessionToken: z.string().min(20).max(200),
    email: z.string().trim().email().toLowerCase(),
    name: z.string().trim().min(1).max(200).optional(),
  }),
  rateLimit: {
    limit: 8,
    windowSeconds: 15 * 60,
    subject: (input) => `gallery-partner:${hashGalleryToken("session", input.sessionToken)}`,
    message: "Too many invites. Wait a few minutes and try again.",
  },
  output: guestRow.extend({
    token: z.string(),
    link: z.string(),
    delivers: z.boolean(),
  }),
  handler: async (input, ctx) => {
    const { session, gallery, guest: speaker } = await loadSession(ctx, input.sessionToken);
    if (
      !gallery.clientCanInvitePartner ||
      !session.contactId ||
      !isClientSpeaker(gallery, session.contactId, speaker)
    ) {
      throw new ServiceError("permission", "This gallery cannot be shared that way.");
    }
    const resolved = await ctx.callAsSystem(resolveContact, {
      email: input.email,
      name: input.name,
      source: "gallery-guest",
    });
    if (resolved.contact.id === session.contactId || resolved.contact.id === gallery.contactId) {
      throw new ServiceError("validation", "Invite someone else. This gallery is already yours.");
    }
    const token = newGalleryToken();
    const tokenHash = hashGalleryToken("guest", token);
    const existing = await ctx.tx
      .select()
      .from(galleryGuests)
      .where(
        and(
          eq(galleryGuests.galleryId, gallery.id),
          eq(galleryGuests.contactId, resolved.contact.id),
        ),
      )
      .limit(1);
    let guest: typeof galleryGuests.$inferSelect;
    if (existing[0]) {
      if (existing[0].role !== "partner" || existing[0].invitedByContactId !== session.contactId) {
        throw new ServiceError("conflict", "That person already has access to this gallery.");
      }
      const [updated] = await ctx.tx
        .update(galleryGuests)
        .set({
          tokenHash,
          canView: true,
          canDownload: false,
          expiresAt: gallery.expiresAt,
          revokedAt: null,
          invitedByUserId: null,
          invitedByContactId: session.contactId,
        })
        .where(eq(galleryGuests.id, existing[0].id))
        .returning();
      guest = updated!;
    } else {
      const [created] = await ctx.tx
        .insert(galleryGuests)
        .values({
          galleryId: gallery.id,
          contactId: resolved.contact.id,
          role: "partner",
          tokenHash,
          canView: true,
          canDownload: false,
          expiresAt: gallery.expiresAt,
          invitedByUserId: null,
          invitedByContactId: session.contactId,
        })
        .returning();
      guest = created!;
    }
    const link = guestLink(gallery.slug, token);
    const [business] = await ctx.tx
      .select({ name: businessProfile.name })
      .from(businessProfile)
      .limit(1);
    const site = business?.name ?? "this Freeholder site";
    const sent = await sendGuestInvite(ctx.tx, {
      to: resolved.contact.email ?? input.email,
      site,
      title: gallery.title,
      link,
      expiresAt: guest.expiresAt,
      idempotencyKey: `gallery-guest:${guest.id}:${tokenHash.slice(0, 32)}`,
    });
    ctx.setSubject("gallery", gallery.id);
    await ctx.emitTimeline({
      contactId: resolved.contact.id,
      eventType: "gallery.guestInvited",
      subjectType: "gallery",
      subjectId: gallery.id,
      payload: { role: guest.role, invitedBy: "client" },
    });
    ctx.queueEvent("gallery.guestInvited", {
      id: guest.id,
      galleryId: gallery.id,
      contactId: resolved.contact.id,
    });
    return {
      ...guest,
      contactName: resolved.contact.name,
      contactEmail: resolved.contact.email,
      token,
      link,
      delivers: sent,
    };
  },
});

export const revokeGalleryPartner = defineService({
  name: "galleries.revokePartner",
  summary: "The client takes back a partner invitation they issued.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({
    sessionToken: z.string().min(20).max(200),
    id,
  }),
  output: okResult,
  handler: async (input, ctx) => {
    const { session, gallery, guest: speaker } = await loadSession(ctx, input.sessionToken);
    if (!session.contactId || !isClientSpeaker(gallery, session.contactId, speaker)) {
      throw new ServiceError("permission", "This gallery cannot be shared that way.");
    }
    const [guest] = await ctx.tx
      .update(galleryGuests)
      .set({ revokedAt: now(), tokenHash: null })
      .where(
        and(
          eq(galleryGuests.id, input.id),
          eq(galleryGuests.galleryId, gallery.id),
          eq(galleryGuests.invitedByContactId, session.contactId),
          eq(galleryGuests.role, "partner"),
          isNull(galleryGuests.revokedAt),
        ),
      )
      .returning();
    if (!guest) throw new ServiceError("not_found", "That guest is not here.");
    await ctx.tx.delete(gallerySessions).where(eq(gallerySessions.guestId, guest.id));
    ctx.setSubject("gallery", guest.galleryId);
    await ctx.emitTimeline({
      contactId: guest.contactId,
      eventType: "gallery.guestRevoked",
      subjectType: "gallery",
      subjectId: guest.galleryId,
      payload: { invitedBy: "client" },
    });
    ctx.queueEvent("gallery.guestRevoked", { id: guest.id, galleryId: guest.galleryId });
    return { ok: true as const };
  },
});

export const listGalleryGuests = defineService({
  name: "galleries.listGuests",
  summary: "Who has been given access to a gallery.",
  kind: "query",
  permission: "scoped",
  input: z.object({ galleryId: id }),
  output: listed(guestRow),
  handler: async (input, ctx) => {
    await loadGallery(ctx, input.galleryId);
    const rows = await ctx.tx
      .select({
        guest: galleryGuests,
        name: contacts.name,
        email: contacts.email,
      })
      .from(galleryGuests)
      .innerJoin(contacts, eq(contacts.id, galleryGuests.contactId))
      .where(eq(galleryGuests.galleryId, input.galleryId))
      .orderBy(desc(galleryGuests.createdAt));
    return rows.map((row) => ({
      ...row.guest,
      contactName: row.name,
      contactEmail: row.email,
    }));
  },
});

export const listGalleryAccess = defineService({
  name: "galleries.listAccess",
  summary: "The access audit for one gallery.",
  kind: "query",
  permission: "scoped",
  input: z.object({ galleryId: id, limit: z.number().int().min(1).max(200).default(100) }),
  output: listed(logRow),
  handler: async (input, ctx) => {
    await loadGallery(ctx, input.galleryId);
    return ctx.tx
      .select()
      .from(galleryAccessLogs)
      .where(eq(galleryAccessLogs.galleryId, input.galleryId))
      .orderBy(desc(galleryAccessLogs.at))
      .limit(input.limit);
  },
});

const unlocked = z.object({
  ok: z.literal(true),
  sessionToken: z.string(),
  gallery: galleryRow.pick({
    id: true,
    title: true,
    slug: true,
    access: true,
    downloadPolicy: true,
    watermark: true,
    expiresAt: true,
  }),
  items: listed(liveItemRow),
  /** Controlled byte routes accept the session token as a Bearer credential. */
  archiveUrl: z.string().nullable(),
  /** This person's own marks, so the surface can render what they chose. */
  selections: listed(selectionRow),
  /** Where the approval conversation stands, which the client must see. */
  round: roundRow.nullable(),
  /** The last decided round, which carries the owner's note. */
  lastDecided: roundRow.nullable(),
  /**
   * The named client (or a client-role guest) may invite a partner only
   * when the owner has opted this gallery in. Partners never can.
   */
  canInvitePartner: z.boolean(),
  /** Partners this session's contact invited and has not revoked. */
  invitedPartners: listed(guestRow),
});
const unlockResult = z.union([unlocked, z.object({ ok: z.literal(false) })]);

async function denyUnlock(
  ctx: ServiceContext,
  galleryId: string,
  contactId: string | null,
): Promise<{ ok: false }> {
  // Recorded as the successful outcome of this call so the audit survives
  // commit. Throwing would roll the denial back, which is how a guessed PIN
  // would leave no trace.
  await logAccess(ctx, { galleryId, contactId, action: "denied" });
  return { ok: false };
}

export const unlockGallery = defineService({
  name: "galleries.unlock",
  summary: "Open a gallery with its PIN or password.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({
    slug,
    secret: z.string().min(1).max(200),
  }),
  rateLimit: {
    limit: 8,
    windowSeconds: 15 * 60,
    subject: (input) => `gallery-unlock:${input.slug}`,
    message: "Too many tries. Wait a few minutes and try again.",
  },
  output: unlockResult,
  handler: async (input, ctx) => {
    const [gallery] = await ctx.tx
      .select()
      .from(galleries)
      .where(and(eq(galleries.slug, input.slug), eq(galleries.kind, "client_delivery")))
      .limit(1);
    if (!gallery) throw new ServiceError("not_found", "That gallery is not here.");
    if (isExpired(gallery.expiresAt)) {
      await logAccess(ctx, { galleryId: gallery.id, contactId: null, action: "denied" });
      throw new ServiceError("permission", "This gallery is no longer available.");
    }
    if (gallery.access === "login" || !gallery.secretHash) {
      return denyUnlock(ctx, gallery.id, null);
    }
    const ok = await verifyPassword(input.secret, gallery.secretHash);
    // The audit records that the gallery refused someone. It does not record
    // that the client was refused: a wrong PIN is anonymous by definition.
    if (!ok) return denyUnlock(ctx, gallery.id, null);
    const token = await issueSession(ctx, gallery, gallery.contactId, null);
    await logAccess(ctx, { galleryId: gallery.id, contactId: gallery.contactId, action: "view" });
    ctx.setSubject("gallery", gallery.id);
    ctx.queueEvent("gallery.accessed", { id: gallery.id, via: gallery.access });
    return openedSessionPayload(ctx, gallery, token, gallery.contactId, null);
  },
});

export const redeemGalleryGuest = defineService({
  name: "galleries.redeemGuest",
  summary: "Open a gallery from a magic-link token.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({ token: z.string().min(20).max(200) }),
  rateLimit: {
    limit: 20,
    windowSeconds: 15 * 60,
    subject: (input) => `gallery-guest:${hashGalleryToken("guest", input.token)}`,
    message: "Too many tries. Wait a few minutes and try again.",
  },
  output: unlockResult,
  handler: async (input, ctx) => {
    const [guest] = await ctx.tx
      .select()
      .from(galleryGuests)
      .where(eq(galleryGuests.tokenHash, hashGalleryToken("guest", input.token)))
      .limit(1);
    if (!guest || guest.revokedAt || isExpired(guest.expiresAt)) {
      throw new ServiceError("permission", "That did not work. Nothing has changed.");
    }
    const gallery = await loadGallery(ctx, guest.galleryId);
    if (isExpired(gallery.expiresAt)) {
      await logAccess(ctx, { galleryId: gallery.id, contactId: guest.contactId, action: "denied" });
      throw new ServiceError("permission", "This gallery is no longer available.");
    }
    const token = await issueSession(ctx, gallery, guest.contactId, guest.id);
    await logAccess(ctx, { galleryId: gallery.id, contactId: guest.contactId, action: "view" });
    ctx.setSubject("gallery", gallery.id);
    ctx.queueEvent("gallery.accessed", { id: gallery.id, via: "magic-link" });
    return openedSessionPayload(ctx, gallery, token, guest.contactId, guest);
  },
});

export const openGalleryWithLogin = defineService({
  name: "galleries.openWithLogin",
  summary: "Open a gallery as the signed-in client or guest.",
  kind: "mutation",
  permission: "authenticated",
  writeClass: "write",
  input: z.object({ slug }),
  output: unlockResult,
  handler: async (input, ctx) => {
    if (ctx.actor.kind !== "user") {
      throw new ServiceError("permission", "Sign in to open this gallery.");
    }
    const [gallery] = await ctx.tx
      .select()
      .from(galleries)
      .where(and(eq(galleries.slug, input.slug), eq(galleries.kind, "client_delivery")))
      .limit(1);
    if (!gallery) throw new ServiceError("not_found", "That gallery is not here.");
    if (isExpired(gallery.expiresAt)) {
      await logAccess(ctx, { galleryId: gallery.id, contactId: null, action: "denied" });
      throw new ServiceError("permission", "This gallery is no longer available.");
    }
    const contactId = await contactForUser(ctx.tx, ctx.actor.userId);
    if (!contactId) return denyUnlock(ctx, gallery.id, null);
    const isClient = contactId === gallery.contactId;
    const [guest] = isClient
      ? []
      : await ctx.tx
          .select()
          .from(galleryGuests)
          .where(
            and(
              eq(galleryGuests.galleryId, gallery.id),
              eq(galleryGuests.contactId, contactId),
              isNull(galleryGuests.revokedAt),
              or(isNull(galleryGuests.expiresAt), gt(galleryGuests.expiresAt, new Date())),
            ),
          )
          .limit(1);
    if (!isClient && (!guest || isExpired(guest.expiresAt))) {
      return denyUnlock(ctx, gallery.id, contactId);
    }
    const token = await issueSession(ctx, gallery, contactId, guest?.id ?? null);
    await logAccess(ctx, { galleryId: gallery.id, contactId, action: "view" });
    ctx.setSubject("gallery", gallery.id);
    ctx.queueEvent("gallery.accessed", { id: gallery.id, via: "login" });
    return openedSessionPayload(ctx, gallery, token, contactId, guest ?? null);
  },
});

export const viewGallerySession = defineService({
  name: "galleries.viewSession",
  summary: "Read a gallery through a live session token.",
  kind: "query",
  permission: "public",
  input: z.object({ sessionToken: z.string().min(20).max(200) }),
  output: unlocked,
  handler: async (input, ctx) => {
    const { session, gallery, guest } = await loadSession(ctx, input.sessionToken);
    return openedSessionPayload(ctx, gallery, input.sessionToken, session.contactId, guest ?? null);
  },
});

export const downloadGalleryItem = defineService({
  name: "galleries.downloadItem",
  summary: "Download one gallery file the session is allowed to take.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  input: z.object({
    sessionToken: z.string().min(20).max(200),
    itemId: id,
    slug: slug.optional(),
  }),
  output: row({
    assetId: uuid,
    storageKey: z.string(),
    filename: z.string(),
    mime: z.string(),
    bytes: z.number(),
  }),
  handler: async (input, ctx) => {
    const { session, gallery, guest } = await loadSession(ctx, input.sessionToken, true);
    if (input.slug !== undefined && gallery.slug !== input.slug) {
      throw new ServiceError("not_found", "That file is not in this gallery.");
    }
    const [row] = await ctx.tx
      .select({ item: galleryItems, asset: assets })
      .from(galleryItems)
      .innerJoin(assets, eq(assets.id, galleryItems.assetId))
      .where(and(eq(galleryItems.id, input.itemId), eq(galleryItems.galleryId, gallery.id)))
      .limit(1);
    if (!row || row.asset.status !== "ready") {
      throw new ServiceError("not_found", "That file is not in this gallery.");
    }
    // C8.16: never hand out bytes the list would no longer show. Denied goes
    // in the access log like any other refused download, so the owner can see
    // the withdrawal being honoured.
    if ((await consentBlockedAssetIds(ctx.tx, [row.asset.id])).has(row.asset.id)) {
      await logAccess(ctx, {
        galleryId: gallery.id,
        contactId: session.contactId,
        action: "denied",
        assetId: row.asset.id,
      });
      throw new ServiceError("not_found", "That file is not in this gallery.");
    }
    const delivery =
      gallery.downloadPolicy === "none" || !itemAllowed(row.item, guest, "download")
        ? null
        : deliverableFor(row.asset, gallery, "download");
    if (!delivery) {
      await logAccess(ctx, {
        galleryId: gallery.id,
        contactId: session.contactId,
        action: "denied",
        assetId: row.asset.id,
      });
      throw new ServiceError("permission", "That file cannot be downloaded.");
    }
    if (gallery.downloadPolicy === "limit_n") {
      if (!(await hasDownloadAllowance(ctx, gallery, 1))) {
        await logAccess(ctx, {
          galleryId: gallery.id,
          contactId: session.contactId,
          action: "denied",
          assetId: row.asset.id,
        });
        throw new ServiceError("permission", "This gallery's download limit has been reached.");
      }
      // The limit is the gallery's; this column only records what this
      // session took, which is what the owner sees per visit.
      await ctx.tx
        .update(gallerySessions)
        .set({ downloadsUsed: session.downloadsUsed + 1 })
        .where(eq(gallerySessions.id, session.id));
    }
    await logAccess(ctx, {
      galleryId: gallery.id,
      contactId: session.contactId,
      action: "download",
      assetId: row.asset.id,
    });
    ctx.setSubject("gallery", gallery.id);
    return { assetId: row.asset.id, ...delivery };
  },
});

export const viewGalleryItem = defineService({
  name: "galleries.viewItem",
  summary: "Authorize one gallery image for a live session.",
  kind: "query",
  permission: "public",
  external: false,
  input: z.object({
    sessionToken: z.string().min(20).max(200),
    itemId: id,
    slug: slug.optional(),
  }),
  output: row({
    assetId: uuid,
    storageKey: z.string(),
    filename: z.string(),
    mime: z.string(),
    bytes: z.number().int(),
  }).nullable(),
  handler: async (input, ctx) => {
    const { gallery, guest } = await loadSession(ctx, input.sessionToken);
    if (input.slug !== undefined && gallery.slug !== input.slug) return null;
    const [found] = await ctx.tx
      .select({ item: galleryItems, asset: assets })
      .from(galleryItems)
      .innerJoin(assets, eq(assets.id, galleryItems.assetId))
      .where(and(eq(galleryItems.id, input.itemId), eq(galleryItems.galleryId, gallery.id)))
      .limit(1);
    if (!found || found.asset.status !== "ready") return null;
    if (!itemAllowed(found.item, guest, "view")) return null;
    // C8.16: a blocked asset is not in this gallery for rendering purposes,
    // however the session got here. The list above already hid it; this is
    // the same rule for a direct item id.
    if ((await consentBlockedAssetIds(ctx.tx, [found.asset.id])).has(found.asset.id)) {
      return null;
    }
    // Null when a watermarked gallery has nothing marked to show: the page
    // renders a gap rather than the unmarked original.
    const delivery = deliverableFor(found.asset, gallery, "view");
    if (!delivery) return null;
    return { assetId: found.asset.id, ...delivery };
  },
});

/**
 * Say something about one photograph (C8.05).
 *
 * The session carries who is speaking, so proofing needs no second login and
 * a magic-link guest can proof from a phone without an account. A person with
 * no contact behind their session cannot proof: an opinion nobody owns is not
 * one the owner can act on, and the spine is how it gets owned.
 *
 * Changing your mind updates the row rather than adding one, so the owner
 * never has to reconcile two answers from the same person about one frame.
 */
export const setGallerySelection = defineService({
  name: "galleries.setSelection",
  summary: "Mark a gallery photograph as a favourite, a select or a reject.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({
    sessionToken: z.string().min(20).max(200),
    itemId: id,
    kind: z.enum(GALLERY_SELECTION_KINDS),
    comment: z.string().trim().max(2000).nullish(),
  }),
  output: selectionRow,
  handler: async (input, ctx) => {
    const { session, gallery, guest } = await loadSession(ctx, input.sessionToken);
    if (!session.contactId) {
      throw new ServiceError("permission", "This gallery cannot record a choice for you.");
    }
    const [found] = await ctx.tx
      .select({ item: galleryItems, asset: assets })
      .from(galleryItems)
      .innerJoin(assets, eq(assets.id, galleryItems.assetId))
      .where(and(eq(galleryItems.id, input.itemId), eq(galleryItems.galleryId, gallery.id)))
      .limit(1);
    if (!found || found.asset.status !== "ready") {
      throw new ServiceError("not_found", "That file is not in this gallery.");
    }
    // Proofing follows the view ceiling: a frame the guest cannot see is not
    // one they can have an opinion about.
    if (!itemAllowed(found.item, guest, "view")) {
      throw new ServiceError("permission", "That file is not in this gallery.");
    }
    const comment = input.comment?.length ? input.comment : null;
    const [saved] = await ctx.tx
      .insert(gallerySelections)
      .values({
        galleryId: gallery.id,
        contactId: session.contactId,
        assetId: found.asset.id,
        kind: input.kind,
        comment,
      })
      .onConflictDoUpdate({
        target: [
          gallerySelections.galleryId,
          gallerySelections.contactId,
          gallerySelections.assetId,
        ],
        set: { kind: input.kind, comment, updatedAt: new Date() },
      })
      .returning();
    ctx.setSubject("gallery", gallery.id);
    await ctx.emitTimeline({
      contactId: session.contactId,
      eventType: "gallery.selected",
      subjectType: "gallery",
      subjectId: gallery.id,
      payload: { assetId: found.asset.id, kind: input.kind },
    });
    ctx.queueEvent("gallery.selected", {
      id: gallery.id,
      assetId: found.asset.id,
      kind: input.kind,
    });
    return saved!;
  },
});

/** Take a mark back. Undoing is not a fourth opinion. */
export const clearGallerySelection = defineService({
  name: "galleries.clearSelection",
  summary: "Remove this person's mark from a gallery photograph.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({
    sessionToken: z.string().min(20).max(200),
    itemId: id,
  }),
  output: okResult,
  handler: async (input, ctx) => {
    const { session, gallery } = await loadSession(ctx, input.sessionToken);
    if (!session.contactId) return { ok: true as const };
    const [found] = await ctx.tx
      .select({ assetId: galleryItems.assetId })
      .from(galleryItems)
      .where(and(eq(galleryItems.id, input.itemId), eq(galleryItems.galleryId, gallery.id)))
      .limit(1);
    if (!found) return { ok: true as const };
    await ctx.tx
      .delete(gallerySelections)
      .where(
        and(
          eq(gallerySelections.galleryId, gallery.id),
          eq(gallerySelections.contactId, session.contactId),
          eq(gallerySelections.assetId, found.assetId),
        ),
      );
    ctx.setSubject("gallery", gallery.id);
    return { ok: true as const };
  },
});

/**
 * Everything everyone has said about this gallery, for the owner.
 *
 * Unlike the client's own view this is not scoped to one person: deciding what
 * to deliver means seeing that the client chose a frame their partner
 * rejected.
 */
export const listGallerySelections = defineService({
  name: "galleries.listSelections",
  summary: "What the client and guests chose in one gallery.",
  kind: "query",
  permission: "scoped",
  input: z.object({ galleryId: id }),
  output: listed(
    selectionRow.extend({
      contactName: z.string().nullable().optional(),
      filename: z.string().nullable().optional(),
    }),
  ),
  handler: async (input, ctx) => {
    await loadGallery(ctx, input.galleryId);
    const rows = await ctx.tx
      .select({
        selection: gallerySelections,
        contactName: contacts.name,
        filename: assets.filename,
      })
      .from(gallerySelections)
      .leftJoin(contacts, eq(contacts.id, gallerySelections.contactId))
      .leftJoin(assets, eq(assets.id, gallerySelections.assetId))
      .where(eq(gallerySelections.galleryId, input.galleryId))
      .orderBy(desc(gallerySelections.updatedAt));
    return rows.map((row) => ({
      ...row.selection,
      contactName: row.contactName,
      filename: row.filename,
    }));
  },
});

/**
 * The client says "these are my choices" (C8.06).
 *
 * Freezes the selection set into the round, because selections stay editable
 * afterwards and a round that read them live would rewrite its own history
 * the next time the client changed their mind.
 */
export const submitGalleryRound = defineService({
  name: "galleries.submitRound",
  summary: "Submit this round's choices for the owner to decide.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({ sessionToken: z.string().min(20).max(200) }),
  output: roundRow,
  handler: async (input, ctx) => {
    const { session, gallery } = await loadSession(ctx, input.sessionToken);
    if (!session.contactId) {
      throw new ServiceError("permission", "This gallery cannot record a choice for you.");
    }
    const round = await openRound(ctx, gallery.id);
    if (round.state !== "open") {
      throw new ServiceError(
        "conflict",
        "This round has already been sent. Wait for a reply before sending again.",
      );
    }
    const chosen = await ctx.tx
      .select()
      .from(gallerySelections)
      .where(eq(gallerySelections.galleryId, gallery.id))
      .orderBy(asc(gallerySelections.createdAt));
    if (chosen.length === 0) {
      throw new ServiceError(
        "validation",
        "Mark at least one photograph before sending your choices.",
      );
    }
    const [saved] = await ctx.tx
      .update(galleryRounds)
      .set({
        state: "submitted",
        submittedByContactId: session.contactId,
        submittedAt: new Date(),
        // Everyone's marks, not just this person's: the owner decides on the
        // whole set, and a partner's reject is part of what they are judging.
        snapshot: chosen.map((selection) => ({
          assetId: selection.assetId,
          kind: selection.kind,
          comment: selection.comment,
        })),
        updatedAt: new Date(),
      })
      .where(eq(galleryRounds.id, round.id))
      .returning();
    ctx.setSubject("gallery", gallery.id);
    await ctx.emitTimeline({
      contactId: session.contactId,
      eventType: "gallery.roundSubmitted",
      subjectType: "gallery",
      subjectId: gallery.id,
      payload: { sequence: round.sequence, chosen: chosen.length },
    });
    // Selection submitted: the owner is the one waiting on this. Only the
    // person who set the gallery up is named on it, so a gallery seeded
    // without a user simply has nobody to tell.
    if (gallery.createdByUserId) {
      await ctx.callAsSystem(getService("notifications.create"), {
        recipient: { kind: "user", id: gallery.createdByUserId },
        topic: "gallery.selection-submitted",
        title: "A client sent their gallery choices",
        body: `${gallery.title}: round ${round.sequence}, ${chosen.length} chosen.`,
        href: `/admin/galleries/${gallery.id}`,
        idempotencyKey: `gallery-submitted:${round.id}`,
      });
    }
    ctx.queueEvent("gallery.roundSubmitted", {
      id: gallery.id,
      roundId: round.id,
      sequence: round.sequence,
    });
    return saved!;
  },
});

/** The owner finalizes. Approving ends the round and the conversation. */
export const approveGalleryRound = defineService({
  name: "galleries.approveRound",
  summary: "Approve the round the client submitted.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({ galleryId: id, note: z.string().trim().max(2000).nullish() }),
  output: roundRow,
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    const gallery = await loadGallery(ctx, input.galleryId);
    const round = await currentRound(ctx, gallery.id);
    if (round?.state !== "submitted") {
      throw new ServiceError("conflict", "There is nothing submitted to approve.");
    }
    const [saved] = await ctx.tx
      .update(galleryRounds)
      .set({
        state: "approved",
        note: input.note?.length ? input.note : null,
        decidedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(galleryRounds.id, round.id))
      .returning();
    ctx.setSubject("gallery", gallery.id);
    if (gallery.contactId) {
      await ctx.emitTimeline({
        contactId: gallery.contactId,
        eventType: "gallery.roundApproved",
        subjectType: "gallery",
        subjectId: gallery.id,
        payload: { sequence: round.sequence },
      });
    }
    // Round approved: the client has been waiting to hear.
    if (gallery.contactId) {
      await ctx.callAsSystem(getService("notifications.create"), {
        recipient: { kind: "contact", id: gallery.contactId },
        topic: "gallery.round-approved",
        title: "Your gallery choices were approved",
        body: `${gallery.title}: round ${round.sequence} is agreed.`,
        idempotencyKey: `gallery-approved:${round.id}`,
      });
    }
    ctx.queueEvent("gallery.roundApproved", {
      id: gallery.id,
      roundId: round.id,
      sequence: round.sequence,
    });
    return saved!;
  },
});

/**
 * The owner sends it back, and the next round opens.
 *
 * The reopened round keeps its snapshot, its note and its decision time. A
 * status field flipped back to `open` would lose exactly the thing an
 * approval round exists to record: what was asked for, and what was said
 * about it.
 */
export const reopenGalleryRound = defineService({
  name: "galleries.reopenRound",
  summary: "Send the round back to the client and open the next one.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({ galleryId: id, note: z.string().trim().max(2000).nullish() }),
  output: roundRow,
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    const gallery = await loadGallery(ctx, input.galleryId);
    const round = await currentRound(ctx, gallery.id);
    if (round?.state !== "submitted") {
      throw new ServiceError("conflict", "There is nothing submitted to send back.");
    }
    await ctx.tx
      .update(galleryRounds)
      .set({
        state: "reopened",
        note: input.note?.length ? input.note : null,
        decidedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(galleryRounds.id, round.id));
    const [next] = await ctx.tx
      .insert(galleryRounds)
      .values({ galleryId: gallery.id, sequence: round.sequence + 1, state: "open" })
      .returning();
    ctx.setSubject("gallery", gallery.id);
    if (gallery.contactId) {
      await ctx.emitTimeline({
        contactId: gallery.contactId,
        eventType: "gallery.roundReopened",
        subjectType: "gallery",
        subjectId: gallery.id,
        payload: { sequence: next!.sequence },
      });
    }
    ctx.queueEvent("gallery.roundReopened", {
      id: gallery.id,
      roundId: next!.id,
      sequence: next!.sequence,
    });
    return next!;
  },
});

/** Every round this gallery has been through, newest first. */
export const listGalleryRounds = defineService({
  name: "galleries.listRounds",
  summary: "The approval history of one gallery.",
  kind: "query",
  permission: "scoped",
  input: z.object({ galleryId: id }),
  output: listed(roundRow),
  handler: async (input, ctx) => {
    await loadGallery(ctx, input.galleryId);
    return ctx.tx
      .select()
      .from(galleryRounds)
      .where(eq(galleryRounds.galleryId, input.galleryId))
      .orderBy(desc(galleryRounds.sequence))
      .then((rows) => rows.map(shapeRound));
  },
});

/**
 * Ask for the gallery as one download (C8.07).
 *
 * Marks it building and returns; a job does the work. A wedding gallery is
 * gigabytes, and the client asking must not be holding a connection open
 * while it is assembled.
 */
export const requestGalleryArchive = defineService({
  name: "galleries.requestArchive",
  summary: "Ask for this gallery as a single download.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({ sessionToken: z.string().min(20).max(200) }),
  output: archiveRow,
  handler: async (input, ctx) => {
    const { gallery, guest } = await loadSession(ctx, input.sessionToken);
    if (gallery.downloadPolicy === "none" || (guest && (!guest.canView || !guest.canDownload))) {
      throw new ServiceError("permission", "This gallery is view-only.");
    }
    const [existing] = await ctx.tx
      .select()
      .from(galleryArchives)
      .where(eq(galleryArchives.galleryId, gallery.id))
      .limit(1);
    // Asking twice while one is building is the same request, not a queue.
    if (existing?.state === "building") return publicArchive(existing);
    const [queued] = await ctx.tx
      .insert(galleryArchives)
      .values({ galleryId: gallery.id, state: "building" })
      .onConflictDoUpdate({
        target: galleryArchives.galleryId,
        set: {
          state: "building",
          storageKey: null,
          bytes: null,
          fileCount: null,
          error: null,
          builtAt: null,
          deliveryHash: null,
          updatedAt: new Date(),
        },
      })
      .returning();
    ctx.setSubject("gallery", gallery.id);
    ctx.queueEvent("gallery.archiveRequested", { id: gallery.id });
    return publicArchive(queued!);
  },
});

/**
 * Package one gallery. System-only: it reads every deliverable file.
 *
 * Contents follow the same policy the single-file download follows, through
 * `deliverableFor` — a watermarked gallery packages marked renditions, and a
 * `web_res` gallery packages renditions rather than masters. An archive that
 * ignored the policy would be the hole every per-file check exists to close.
 */
async function failArchive(ctx: ServiceContext, galleryId: string, message: string) {
  const [failed] = await ctx.tx
    .update(galleryArchives)
    .set({ state: "failed", error: message, storageKey: null, updatedAt: new Date() })
    .where(eq(galleryArchives.galleryId, galleryId))
    .returning();
  return publicArchive(failed!);
}

function requireSystem(actor: { kind: string }): void {
  if (actor.kind !== "system") {
    throw new ServiceError("permission", "Only trusted platform work packages a gallery.");
  }
}

const buildArchiveSource = defineService({
  name: "galleries.buildArchiveSource",
  summary: "List a gallery's deliverable files before they are read from storage.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "write",
  input: z.object({ galleryId: id }),
  output: z.discriminatedUnion("outcome", [
    z.object({ outcome: z.literal("failed"), archive: archiveRow }),
    z.object({
      outcome: z.literal("package"),
      galleryId: uuid,
      slug: z.string(),
      deliveryHash: z.string(),
      entries: z.array(
        z.object({ storageKey: z.string(), name: z.string(), modifiedAt: z.date() }),
      ),
    }),
  ]),
  handler: async (input, ctx) => {
    requireSystem(ctx.actor);
    const gallery = await loadGallery(ctx, input.galleryId);
    const { deliverable, deliveryHash } = await archiveContents(ctx, gallery);
    if (deliverable.length === 0) {
      return {
        outcome: "failed" as const,
        archive: await failArchive(
          ctx,
          gallery.id,
          "There is nothing in this gallery that can be downloaded.",
        ),
      };
    }
    const names = uniqueNames(deliverable.map((entry) => entry.delivery.filename));
    return {
      outcome: "package" as const,
      galleryId: gallery.id,
      slug: gallery.slug,
      deliveryHash,
      entries: deliverable.map((entry, index) => ({
        storageKey: entry.delivery.storageKey,
        name: names[index]!,
        modifiedAt: entry.row.asset.createdAt,
      })),
    };
  },
});

// Business delivery work remains business-owned under the existing galleries
// privacy policy. Do not adopt its bytes as the current customer's resource.
registerPendingObjectOwner("gallery-archives/", async (key, _now, tx) => {
  const galleryId = key.split("/")[1];
  if (!galleryId || !/^[a-f0-9-]{36}$/.test(galleryId)) return false;
  const executor = tx ?? db(),
    [archive] = await executor
      .select()
      .from(galleryArchives)
      .where(eq(galleryArchives.galleryId, galleryId))
      .limit(1);
  return Boolean(archive && (archive.state === "building" || archive.storageKey === key));
});
const claimArchiveObject = defineService({
  name: "galleries.claimArchiveObject",
  summary: "Reserve the exact immutable physical generation for this authorized gallery package.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "write",
  input: z.object({
    galleryId: id,
    deliveryHash: z.string().regex(/^[a-f0-9]{64}$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    bytes: z.number().int().nonnegative(),
  }),
  output: z.object({ key: z.string(), reservationId: uuid }),
  handler: async (input, ctx) => {
    requireSystem(ctx.actor);
    await lockContactIdentityForRead(ctx.tx);
    const gallery = await loadGallery(ctx, input.galleryId, true),
      current = await archiveContents(ctx, gallery);
    if (current.deliveryHash !== input.deliveryHash || !current.deliverable.length)
      throw new ServiceError(
        "conflict",
        "The gallery changed before its original file reservation. Request a new archive.",
      );
    const prefix = `gallery-archives/${gallery.id}/${input.deliveryHash}/${input.sha256}/`,
      prior = await ctx.tx
        .select()
        .from(mediaObjects)
        .where(sql`${mediaObjects.key} like ${prefix + "%"}`)
        .limit(2)
        .for("update");
    if (prior.length > 1)
      throw new ServiceError(
        "conflict",
        "Recover the conflicting original archive reservations before rebuilding this package.",
      );
    if (prior[0]) {
      const original = prior[0];
      if (
        !original.reservationId ||
        original.ownerContactId !== null ||
        original.state !== "pending" ||
        original.bytes !== input.bytes ||
        original.contentType !== "application/zip"
      )
        throw new ServiceError(
          "conflict",
          "Restore the original archive reservation; a current key cannot supply missing birth or byte evidence.",
        );
      return { key: original.key, reservationId: original.reservationId };
    }
    const key = `${prefix}${randomUUID()}.zip`,
      birth = await reservePendingMediaObject(ctx, {
        key,
        role: "staged",
        contentType: "application/zip",
        bytes: input.bytes,
        requireNewBirth: true,
      });
    if (!birth.reservationId)
      throw new ServiceError("conflict", "The new archive reservation is missing.");
    ctx.setSubject("gallery", gallery.id);
    return { key, reservationId: birth.reservationId };
  },
});

const buildArchiveFail = defineService({
  name: "galleries.buildArchiveFail",
  summary: "Record why a gallery could not be packaged.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "write",
  input: z.object({ galleryId: id, message: z.string().min(1).max(500) }),
  output: archiveRow,
  handler: async (input, ctx) => {
    requireSystem(ctx.actor);
    return failArchive(ctx, input.galleryId, input.message);
  },
});

const buildArchiveApply = defineService({
  name: "galleries.buildArchiveApply",
  summary: "Publish a stored gallery package if the gallery has not changed since.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "write",
  input: z.object({
    galleryId: id,
    deliveryHash: z.string(),
    key: z.string().min(1).max(500),
    reservationId: uuid,
    bytes: z.number().int().nonnegative(),
    fileCount: z.number().int().nonnegative(),
    sha256: z.string(),
  }),
  output: z.object({ stale: z.boolean(), archive: archiveRow.nullable() }),
  handler: async (input, ctx) => {
    requireSystem(ctx.actor);
    await lockContactIdentityForRead(ctx.tx);
    const gallery = await loadGallery(ctx, input.galleryId, true);
    // The package is only right if it was built from what is deliverable
    // now; a restriction made while the bytes were read must not ship.
    const { deliveryHash } = await archiveContents(ctx, gallery);
    if (deliveryHash !== input.deliveryHash) return { stale: true, archive: null };
    if (
      !input.key.startsWith(`gallery-archives/${gallery.id}/${input.deliveryHash}/${input.sha256}/`)
    )
      throw new ServiceError(
        "conflict",
        "The stored archive belongs to another original package claim.",
      );
    await requireManagedOriginalObject(ctx.tx, {
      key: input.key,
      reservationId: input.reservationId,
      bytes: input.bytes,
      sha256: input.sha256,
      actor: "system",
    });
    const [ready] = await ctx.tx
      .update(galleryArchives)
      .set({
        state: "ready",
        storageKey: input.key,
        bytes: input.bytes,
        fileCount: input.fileCount,
        deliveryHash,
        error: null,
        builtAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(galleryArchives.galleryId, gallery.id))
      .returning();
    const zip = { sha256: input.sha256, bytes: input.bytes };

    // Gallery ready: the client asked for this, so they hear about it.
    if (gallery.contactId) {
      await ctx.callAsSystem(getService("notifications.create"), {
        recipient: { kind: "contact", id: gallery.contactId },
        topic: "gallery.ready",
        title: "Your gallery is ready to download",
        body: `${gallery.title} is packaged and waiting.`,
        idempotencyKey: `gallery-ready:${gallery.id}:${zip.sha256.slice(0, 16)}`,
      });
    }
    ctx.setSubject("gallery", gallery.id);
    ctx.queueEvent("gallery.ready", { id: gallery.id, bytes: zip.bytes });
    return { stale: false, archive: publicArchive(ready!) };
  },
});

/**
 * Package one gallery. System-only: it reads every deliverable file.
 *
 * Contents follow the same policy the single-file download follows, through
 * `deliverableFor` — a watermarked gallery packages marked renditions, and a
 * `web_res` gallery packages renditions rather than masters. An archive that
 * ignored the policy would be the hole every per-file check exists to close.
 *
 * The files are read, zipped and stored with no database transaction open
 * (§11). If the gallery changed meanwhile the package is discarded and the
 * archive stays queued for the next run.
 */
export const buildGalleryArchive = defineOrchestratedService({
  name: "galleries.buildArchive",
  summary: "Package a gallery's deliverable files into one download.",
  kind: "mutation",
  permission: "system",
  writeClass: "write",
  input: z.object({ galleryId: id }),
  output: archiveRow,
  handler: async (input, actor) => {
    requireSystem(actor);
    const source = await buildArchiveSource.call(input, actor);
    if (source.outcome === "failed") return source.archive;
    const fail = (message: string) =>
      buildArchiveFail.call({ galleryId: source.galleryId, message }, actor);

    const store = storage();
    const entries = [];
    for (const entry of source.entries) {
      const body = await store.get(entry.storageKey);
      // A missing object is the owner's problem to see, not something to
      // paper over by delivering an archive quietly short of files.
      if (!body) return fail(`A file in this gallery is missing: ${entry.name}`);
      entries.push({ name: entry.name, body, modifiedAt: entry.modifiedAt });
    }
    if (zipCeilingExceeded(entries)) {
      return fail("This gallery is too large for a single download. Deliver it in parts.");
    }

    const zip = buildZip(entries);
    const claimed = await claimArchiveObject.call(
        {
          galleryId: source.galleryId,
          deliveryHash: source.deliveryHash,
          sha256: zip.sha256,
          bytes: zip.bytes,
        },
        actor,
      ),
      key = claimed.key;
    await putWithReceipt(
      {
        key,
        body: zip.body,
        contentType: "application/zip",
        role: "staged",
        requiresReservation: true,
      },
      actor,
    );
    const applied = await buildArchiveApply.call(
      {
        galleryId: source.galleryId,
        deliveryHash: source.deliveryHash,
        key,
        reservationId: claimed.reservationId,
        bytes: zip.bytes,
        fileCount: zip.entries,
        sha256: zip.sha256,
      },
      actor,
    );
    if (applied.archive) return applied.archive;
    // Stale physical generations keep their original tracked reservation.
    // The shared orphan cleanup can retire them after their real callers close.
    const [current] = await db()
      .select()
      .from(galleryArchives)
      .where(eq(galleryArchives.galleryId, source.galleryId))
      .limit(1);
    return publicArchive(current!);
  },
});

/** Where the packaging has got to, for the client's own gallery. */
export const galleryArchiveState = defineService({
  name: "galleries.archiveState",
  summary: "Whether this gallery has been packaged yet.",
  kind: "query",
  permission: "public",
  input: z.object({ sessionToken: z.string().min(20).max(200) }),
  output: archiveRow.nullable(),
  handler: async (input, ctx) => {
    const { gallery, guest } = await loadSession(ctx, input.sessionToken);
    if (gallery.downloadPolicy === "none" || (guest && (!guest.canView || !guest.canDownload)))
      return null;
    const [archive] = await ctx.tx
      .select()
      .from(galleryArchives)
      .where(eq(galleryArchives.galleryId, gallery.id))
      .limit(1);
    if (!archive) return null;
    if (
      archive.state === "ready" &&
      (!archive.deliveryHash ||
        archive.deliveryHash !== (await archiveContents(ctx, gallery)).deliveryHash)
    ) {
      // Keep the old bundle offline and let the existing translated failed /
      // request-again surface offer recovery, rather than a ready 404 link.
      return {
        ...publicArchive(archive),
        state: "failed" as const,
        error: "The gallery changed. Request a new archive.",
      };
    }
    return publicArchive(archive);
  },
});

/** The bytes, through the session, exactly as a single file is served. */
export const downloadGalleryArchive = defineService({
  name: "galleries.downloadArchive",
  summary: "Download the packaged gallery.",
  kind: "mutation",
  writeClass: "write",
  permission: "public",
  external: false,
  input: z.object({ sessionToken: z.string().min(20).max(200), slug: slug.optional() }),
  output: row({ storageKey: z.string(), filename: z.string(), bytes: z.number().int() }).nullable(),
  handler: async (input, ctx) => {
    const { session, gallery, guest } = await loadSession(ctx, input.sessionToken, true);
    if (input.slug !== undefined && gallery.slug !== input.slug) return null;
    if (gallery.downloadPolicy === "none" || (guest && (!guest.canView || !guest.canDownload)))
      return null;
    const [archive] = await ctx.tx
      .select()
      .from(galleryArchives)
      .where(eq(galleryArchives.galleryId, gallery.id))
      .limit(1);
    if (archive?.state !== "ready" || !archive.storageKey || !archive.deliveryHash) return null;
    const current = await archiveContents(ctx, gallery);
    if (archive.deliveryHash !== current.deliveryHash || current.deliverable.length === 0)
      return null;
    if (!(await hasDownloadAllowance(ctx, gallery, current.deliverable.length))) return null;
    // A ZIP consumes one allowance per contained file, under the same lock
    // and log as individual downloads. Reopening a session cannot reset it.
    for (const { row } of current.deliverable) {
      await logAccess(ctx, {
        galleryId: gallery.id,
        contactId: session.contactId,
        action: "download",
        assetId: row.asset.id,
      });
    }
    if (gallery.downloadPolicy === "limit_n") {
      await ctx.tx
        .update(gallerySessions)
        .set({ downloadsUsed: session.downloadsUsed + current.deliverable.length })
        .where(eq(gallerySessions.id, session.id));
    }
    return {
      storageKey: archive.storageKey,
      filename: `${gallery.slug}.zip`,
      bytes: archive.bytes ?? 0,
    };
  },
});

/**
 * Offer a product on this gallery (§4.5, C8.08).
 *
 * A link and nothing more. The variant owns price, stock and tax; recording
 * a second opinion here is how two answers to one question get shipped.
 */
export const addGalleryPriceSheetItem = defineService({
  name: "galleries.addPriceSheetItem",
  summary: "Offer a product variant for sale from this gallery.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({
    galleryId: id,
    variantId: id,
    position: z.number().int().min(0).max(10_000).default(0),
  }),
  output: priceSheetRow,
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    const gallery = await loadGallery(ctx, input.galleryId);
    const [saved] = await ctx.tx
      .insert(galleryPriceSheetItems)
      .values({
        galleryId: gallery.id,
        variantId: input.variantId,
        position: input.position,
      })
      .onConflictDoUpdate({
        target: [galleryPriceSheetItems.galleryId, galleryPriceSheetItems.variantId],
        set: { position: input.position, updatedAt: new Date() },
      })
      .returning();
    ctx.setSubject("gallery", gallery.id);
    return saved!;
  },
});

/** Stop offering a product from this gallery. */
export const removeGalleryPriceSheetItem = defineService({
  name: "galleries.removePriceSheetItem",
  summary: "Stop offering a product variant from this gallery.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({ id }),
  output: okResult,
  handler: async (input, ctx) => {
    requirePerson(ctx.actor);
    const [removed] = await ctx.tx
      .delete(galleryPriceSheetItems)
      .where(eq(galleryPriceSheetItems.id, input.id))
      .returning();
    if (removed) ctx.setSubject("gallery", removed.galleryId);
    return { ok: true as const };
  },
});

/** What this gallery offers, for the owner and for the client's session. */
export const listGalleryPriceSheet = defineService({
  name: "galleries.listPriceSheet",
  summary: "The products this gallery sells.",
  kind: "query",
  permission: "scoped",
  input: z.object({ galleryId: id }),
  output: listed(priceSheetRow),
  handler: async (input, ctx) => {
    await loadGallery(ctx, input.galleryId);
    return ctx.tx
      .select()
      .from(galleryPriceSheetItems)
      .where(eq(galleryPriceSheetItems.galleryId, input.galleryId))
      .orderBy(asc(galleryPriceSheetItems.position));
  },
});

/**
 * Buy a print of one photograph (§4.5, C8.08).
 *
 * Goes through `catalog.addCartItem` rather than beside it. §4.5 forbids a
 * parallel commerce path, and this is what honouring that looks like: the
 * gallery decides *what may be bought and of which frame*, and commerce
 * decides price, stock, tax and the order — each answering only the question
 * it owns.
 *
 * `ctx.call` keeps it in one transaction, so a cart line and the audit entry
 * describing it cannot half-commit.
 */
export const addGalleryItemToCart = defineService({
  name: "galleries.addToCart",
  summary: "Add a print of one gallery photograph to a cart.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({
    sessionToken: z.string().min(20).max(200),
    itemId: id,
    variantId: id,
    cartId: id,
    cartToken: z.string().uuid().optional(),
    quantity: z.number().int().min(1).max(1_000).default(1),
  }),
  output: okResult,
  handler: async (input, ctx) => {
    const { session, gallery, guest } = await loadSession(ctx, input.sessionToken);
    const [found] = await ctx.tx
      .select({ item: galleryItems, asset: assets })
      .from(galleryItems)
      .innerJoin(assets, eq(assets.id, galleryItems.assetId))
      .where(and(eq(galleryItems.id, input.itemId), eq(galleryItems.galleryId, gallery.id)))
      .limit(1);
    if (!found || found.asset.status !== "ready") {
      throw new ServiceError("not_found", "That file is not in this gallery.");
    }
    // Buying follows the view ceiling. A frame this person cannot see is not
    // one they can order a print of.
    if (!itemAllowed(found.item, guest, "view")) {
      throw new ServiceError("permission", "That file is not in this gallery.");
    }
    // Only what the owner put on the sheet. Without this the variant id is
    // an open door onto the whole catalogue from a PIN-gated page.
    const [offered] = await ctx.tx
      .select({ id: galleryPriceSheetItems.id })
      .from(galleryPriceSheetItems)
      .where(
        and(
          eq(galleryPriceSheetItems.galleryId, gallery.id),
          eq(galleryPriceSheetItems.variantId, input.variantId),
        ),
      )
      .limit(1);
    if (!offered) {
      throw new ServiceError("permission", "That is not for sale from this gallery.");
    }

    await ctx.call(getService("catalog.addCartItem"), {
      cartId: input.cartId,
      cartToken: input.cartToken,
      variantId: input.variantId,
      quantity: input.quantity,
      galleryId: gallery.id,
      assetId: found.asset.id,
    });

    ctx.setSubject("gallery", gallery.id);
    if (session.contactId) {
      await ctx.emitTimeline({
        contactId: session.contactId,
        eventType: "gallery.ordered",
        subjectType: "gallery",
        subjectId: gallery.id,
        payload: { assetId: found.asset.id, variantId: input.variantId },
      });
    }
    ctx.queueEvent("gallery.ordered", {
      id: gallery.id,
      assetId: found.asset.id,
      variantId: input.variantId,
    });
    return { ok: true as const };
  },
});

export const galleryBySlug = defineService({
  name: "galleries.publicBySlug",
  summary: "The lock screen facts for a gallery, never its files.",
  kind: "query",
  permission: "public",
  input: z.object({ slug }),
  output: row({
    title: z.string(),
    slug: z.string(),
    access: z.enum(GALLERY_ACCESS_MODES),
    expired: z.boolean(),
  }).nullable(),
  handler: async (input, ctx) => {
    const [gallery] = await ctx.tx
      .select({
        title: galleries.title,
        slug: galleries.slug,
        access: galleries.access,
        expiresAt: galleries.expiresAt,
        kind: galleries.kind,
      })
      .from(galleries)
      .where(and(eq(galleries.slug, input.slug), eq(galleries.kind, "client_delivery")))
      .limit(1);
    if (!gallery) return null;
    return {
      title: gallery.title,
      slug: gallery.slug,
      access: gallery.access,
      expired: isExpired(gallery.expiresAt),
    };
  },
});

export const expireGallerySessions = defineService({
  name: "galleries.expireSessions",
  summary: "Delete gallery sessions that have expired.",
  kind: "mutation",
  permission: "system",
  writeClass: "write",
  input: z.object({}),
  output: row({ deleted: z.number().int() }),
  handler: async (_input, ctx) => {
    const deleted = await ctx.tx
      .delete(gallerySessions)
      .where(lt(gallerySessions.expiresAt, sql`now()`))
      .returning({ id: gallerySessions.id });
    return { deleted: deleted.length };
  },
});

registerContactReference({
  table: "galleries",
  repoint: (tx, duplicateId, survivingId) =>
    tx
      .update(galleries)
      .set({ contactId: survivingId })
      .where(eq(galleries.contactId, duplicateId)),
  captureForUndo: async (tx, duplicateId, survivingId) => ({
    state: await tx
      .select({ id: galleries.id, contactId: galleries.contactId })
      .from(galleries)
      .where(inArray(galleries.contactId, [duplicateId, survivingId])),
    undoable: true,
  }),
  restoreAfterUndo: async (tx, beforeState, _afterState, duplicateId) => {
    const moved = z
      .array(z.object({ id: z.string().uuid(), contactId: z.string().uuid() }))
      .parse(beforeState)
      .filter((gallery) => gallery.contactId === duplicateId);
    if (moved.length) {
      await tx
        .update(galleries)
        .set({ contactId: duplicateId })
        .where(
          inArray(
            galleries.id,
            moved.map((gallery) => gallery.id),
          ),
        );
    }
  },
});

registerContactReference({
  table: "gallery_guests",
  columns: ["contact_id", "invited_by_contact_id"],
  // A guest row is unique per gallery+person. If the survivor is already a
  // guest on the same gallery, the duplicate's row is dropped rather than
  // violating the unique index — two invitations to the same person are one.
  repoint: async (tx, duplicateId, survivingId) => {
    const duplicateGuests = await tx
      .select()
      .from(galleryGuests)
      .where(eq(galleryGuests.contactId, duplicateId));
    for (const guest of duplicateGuests) {
      const [survivor] = await tx
        .select({ id: galleryGuests.id })
        .from(galleryGuests)
        .where(
          and(
            eq(galleryGuests.galleryId, guest.galleryId),
            eq(galleryGuests.contactId, survivingId),
          ),
        )
        .limit(1);
      if (survivor) {
        await tx.delete(gallerySessions).where(eq(gallerySessions.guestId, guest.id));
        await tx.delete(galleryGuests).where(eq(galleryGuests.id, guest.id));
      } else {
        await tx
          .update(galleryGuests)
          .set({ contactId: survivingId })
          .where(eq(galleryGuests.id, guest.id));
      }
    }
    await tx
      .update(galleryGuests)
      .set({ invitedByContactId: survivingId })
      .where(eq(galleryGuests.invitedByContactId, duplicateId));
  },
  captureForUndo: async (tx, duplicateId, survivingId) => ({
    state: await tx
      .select({
        id: galleryGuests.id,
        contactId: galleryGuests.contactId,
        invitedByContactId: galleryGuests.invitedByContactId,
      })
      .from(galleryGuests)
      .where(
        or(
          inArray(galleryGuests.contactId, [duplicateId, survivingId]),
          inArray(galleryGuests.invitedByContactId, [duplicateId, survivingId]),
        ),
      ),
    undoable: true,
  }),
  restoreAfterUndo: async (tx, beforeState, _afterState, duplicateId) => {
    const rows = z
      .array(
        z.object({
          id: z.string().uuid(),
          contactId: z.string().uuid(),
          invitedByContactId: z.string().uuid().nullable(),
        }),
      )
      .parse(beforeState);
    const moved = rows.filter((guest) => guest.contactId === duplicateId);
    if (moved.length) {
      await tx
        .update(galleryGuests)
        .set({ contactId: duplicateId })
        .where(
          inArray(
            galleryGuests.id,
            moved.map((guest) => guest.id),
          ),
        );
    }
    const invited = rows.filter((guest) => guest.invitedByContactId === duplicateId);
    if (invited.length) {
      await tx
        .update(galleryGuests)
        .set({ invitedByContactId: duplicateId })
        .where(
          inArray(
            galleryGuests.id,
            invited.map((guest) => guest.id),
          ),
        );
    }
  },
});

registerContactReference({
  table: "gallery_access_logs",
  repoint: (tx, duplicateId, survivingId) =>
    tx
      .update(galleryAccessLogs)
      .set({ contactId: survivingId })
      .where(eq(galleryAccessLogs.contactId, duplicateId)),
  captureForUndo: async (tx, duplicateId, survivingId) => ({
    state: await tx
      .select({ id: galleryAccessLogs.id, contactId: galleryAccessLogs.contactId })
      .from(galleryAccessLogs)
      .where(inArray(galleryAccessLogs.contactId, [duplicateId, survivingId])),
    undoable: true,
  }),
  restoreAfterUndo: async (tx, beforeState, _afterState, duplicateId) => {
    const moved = z
      .array(z.object({ id: z.string().uuid(), contactId: z.string().uuid().nullable() }))
      .parse(beforeState)
      .filter((entry) => entry.contactId === duplicateId);
    if (moved.length) {
      await tx
        .update(galleryAccessLogs)
        .set({ contactId: duplicateId })
        .where(
          inArray(
            galleryAccessLogs.id,
            moved.map((entry) => entry.id),
          ),
        );
    }
  },
});

registerContactReference({
  table: "gallery_selections",
  // One opinion per person per photograph is a unique index, and merging two
  // people who both marked the same frame would violate it. The survivor's
  // own mark wins: it is the more recent statement of the same person's
  // view, and inventing a merge of "favorite" and "reject" would be putting
  // words in their mouth.
  repoint: async (tx, duplicateId, survivingId) => {
    const duplicates = await tx
      .select()
      .from(gallerySelections)
      .where(eq(gallerySelections.contactId, duplicateId));
    for (const selection of duplicates) {
      const [survivor] = await tx
        .select({ id: gallerySelections.id })
        .from(gallerySelections)
        .where(
          and(
            eq(gallerySelections.galleryId, selection.galleryId),
            eq(gallerySelections.contactId, survivingId),
            eq(gallerySelections.assetId, selection.assetId),
          ),
        )
        .limit(1);
      if (survivor) {
        await tx.delete(gallerySelections).where(eq(gallerySelections.id, selection.id));
      } else {
        await tx
          .update(gallerySelections)
          .set({ contactId: survivingId })
          .where(eq(gallerySelections.id, selection.id));
      }
    }
  },
  captureForUndo: async (tx, duplicateId, survivingId) => ({
    state: await tx
      .select({
        id: gallerySelections.id,
        galleryId: gallerySelections.galleryId,
        contactId: gallerySelections.contactId,
        assetId: gallerySelections.assetId,
        kind: gallerySelections.kind,
        comment: gallerySelections.comment,
      })
      .from(gallerySelections)
      .where(inArray(gallerySelections.contactId, [duplicateId, survivingId])),
    undoable: true,
  }),
  restoreAfterUndo: async (tx, beforeState, _afterState, duplicateId) => {
    const rows = z
      .array(
        z.object({
          id: z.string().uuid(),
          galleryId: z.string().uuid(),
          contactId: z.string().uuid(),
          assetId: z.string().uuid(),
          kind: z.enum(GALLERY_SELECTION_KINDS),
          comment: z.string().nullable(),
        }),
      )
      .parse(beforeState)
      .filter((selection) => selection.contactId === duplicateId);
    for (const selection of rows) {
      // Re-inserted rather than repointed: a colliding row was deleted by the
      // merge, so there may be nothing left to move back.
      await tx.insert(gallerySelections).values(selection).onConflictDoNothing();
    }
  },
});

registerContactReference({
  table: "gallery_rounds",
  columns: ["submitted_by_contact_id"],
  // Who submitted a round is a plain attribution with no uniqueness to
  // violate, so this repoints rather than reconciling. The snapshot alongside
  // it holds no contact id precisely so there is nothing here that a merge
  // could silently miss.
  repoint: (tx, duplicateId, survivingId) =>
    tx
      .update(galleryRounds)
      .set({ submittedByContactId: survivingId })
      .where(eq(galleryRounds.submittedByContactId, duplicateId)),
  captureForUndo: async (tx, duplicateId, survivingId) => ({
    state: await tx
      .select({
        id: galleryRounds.id,
        submittedByContactId: galleryRounds.submittedByContactId,
      })
      .from(galleryRounds)
      .where(inArray(galleryRounds.submittedByContactId, [duplicateId, survivingId])),
    undoable: true,
  }),
  restoreAfterUndo: async (tx, beforeState, _afterState, duplicateId) => {
    const moved = z
      .array(
        z.object({
          id: z.string().uuid(),
          submittedByContactId: z.string().uuid(),
        }),
      )
      .parse(beforeState)
      .filter((round) => round.submittedByContactId === duplicateId);
    if (moved.length) {
      await tx
        .update(galleryRounds)
        .set({ submittedByContactId: duplicateId })
        .where(
          inArray(
            galleryRounds.id,
            moved.map((round) => round.id),
          ),
        );
    }
  },
});

registerContactReference({
  table: "gallery_sessions",
  // A bearer for the duplicate identity must not silently become a credential
  // for the survivor. Invalidate it by deletion, same as customer magic links.
  repoint: (tx, duplicateId) =>
    tx.delete(gallerySessions).where(eq(gallerySessions.contactId, duplicateId)),
  captureForUndo: async (tx, duplicateId) => {
    const rows = await tx
      .select({ id: gallerySessions.id })
      .from(gallerySessions)
      .where(eq(gallerySessions.contactId, duplicateId));
    return {
      state: rows,
      undoable: rows.length === 0,
      blocker:
        rows.length > 0
          ? "A gallery session was invalidated for security and cannot be restored."
          : undefined,
    };
  },
  restoreAfterUndo: async () => undefined,
});

registerContactPrivacySource({
  scope: "contact.galleries",
  tables: [
    "galleries",
    "gallery_guests",
    "gallery_access_logs",
    "gallery_sessions",
    "gallery_selections",
    "gallery_rounds",
  ],
  exportData: async (tx, contactId) => {
    const owned = await tx.select().from(galleries).where(eq(galleries.contactId, contactId));
    const guests = await tx
      .select()
      .from(galleryGuests)
      .where(eq(galleryGuests.contactId, contactId));
    const invited = await tx
      .select()
      .from(galleryGuests)
      .where(eq(galleryGuests.invitedByContactId, contactId));
    const logs = await tx
      .select()
      .from(galleryAccessLogs)
      .where(eq(galleryAccessLogs.contactId, contactId));
    const selections = await tx
      .select()
      .from(gallerySelections)
      .where(eq(gallerySelections.contactId, contactId));
    const rounds = await tx
      .select()
      .from(galleryRounds)
      .where(eq(galleryRounds.submittedByContactId, contactId));
    return { galleries: owned, guests, invited, logs, selections, rounds };
  },
  erase: async (tx, contactId) => {
    // The gallery is the business's delivery record. The person goes; the
    // work stays. What is stripped is the link and every credential issued
    // to them.
    const owned = await tx
      .update(galleries)
      .set({ contactId: null })
      .where(eq(galleries.contactId, contactId))
      .returning({ id: galleries.id });
    await tx.delete(gallerySessions).where(eq(gallerySessions.contactId, contactId));
    await tx.delete(galleryGuests).where(eq(galleryGuests.contactId, contactId));
    await tx
      .update(galleryGuests)
      .set({ invitedByContactId: null })
      .where(eq(galleryGuests.invitedByContactId, contactId));
    await tx
      .update(galleryAccessLogs)
      .set({ contactId: null })
      .where(eq(galleryAccessLogs.contactId, contactId));
    // The choice stays, the chooser goes: the owner still knows which frames
    // were selected for delivery, and no longer knows whose taste that was.
    await tx
      .update(gallerySelections)
      .set({ contactId: null })
      .where(eq(gallerySelections.contactId, contactId));
    // The round stays and its snapshot with it: what was agreed is the
    // owner's record of the job. Only the name on the submission goes.
    await tx
      .update(galleryRounds)
      .set({ submittedByContactId: null })
      .where(eq(galleryRounds.submittedByContactId, contactId));
    return { affected: owned.length };
  },
});

registerSearchSource({
  kind: "gallery",
  readService: "galleries.list",
  module: "galleries",
  tables: ["galleries"],
  search: async ({ tx, pattern, limit }) => {
    const rows = await tx
      .select({
        id: galleries.id,
        title: galleries.title,
        slug: galleries.slug,
        contactId: galleries.contactId,
      })
      .from(galleries)
      .where(or(matchesIlike(galleries.title, pattern), matchesIlike(galleries.slug, pattern)))
      .orderBy(desc(galleries.updatedAt))
      .limit(limit);
    return rows.map((row) => ({
      kind: "gallery",
      id: row.id,
      title: row.title,
      href: `/admin/galleries/${row.id}`,
      snippet: clipSnippet(row.slug),
      contactId: row.contactId,
      module: "galleries",
    }));
  },
});

export default [
  ...demoServices,
  createGallery,
  updateGallery,
  listGalleries,
  getGallery,
  addGalleryItem,
  updateGalleryItem,
  removeGalleryItem,
  inviteGalleryGuest,
  inviteGalleryPartner,
  revokeGalleryGuest,
  revokeGalleryPartner,
  listGalleryGuests,
  listGalleryAccess,
  unlockGallery,
  redeemGalleryGuest,
  openGalleryWithLogin,
  myGalleries,
  viewGallerySession,
  viewGalleryItem,
  setGallerySelection,
  clearGallerySelection,
  listGallerySelections,
  submitGalleryRound,
  approveGalleryRound,
  reopenGalleryRound,
  listGalleryRounds,
  requestGalleryArchive,
  buildGalleryArchive,
  buildArchiveSource,
  claimArchiveObject,
  buildArchiveFail,
  buildArchiveApply,
  galleryArchiveState,
  downloadGalleryArchive,
  addGalleryPriceSheetItem,
  removeGalleryPriceSheetItem,
  listGalleryPriceSheet,
  addGalleryItemToCart,
  downloadGalleryItem,
  galleryBySlug,
  expireGallerySessions,
];

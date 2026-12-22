// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { contacts } from "@/core/contacts/schema";
import { assets } from "@/core/media/schema";
import {
  isRasterImage,
  pickRendition,
  publicRenditions,
  watermarkedRenditions,
  type VariantSet,
} from "@/core/media/variants";
import { ServiceError, type ServiceContext, type Tx } from "@/core/service";
import type {
  GALLERY_DOWNLOAD_POLICIES,
  GALLERY_GUEST_ROLES,
  galleries} from "../schema";
import {
  galleryAccessLogs,
  galleryGuests,
  galleryItems,
  galleryRounds,
  gallerySelections,
  gallerySessions,
} from "../schema";
import { hashGalleryToken, newGalleryToken } from "../tokens";
import { consentBlockedAssetIds } from "@/modules/projects/consent-gate";
import {
  assertLive,
  isExpired,
  loadGallery,
  publicGallery,
  sessionExpiry,
  snapshotEntry,
} from "./schemas";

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
export function deliverableFor(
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
export async function archiveContents(ctx: ServiceContext, gallery: typeof galleries.$inferSelect) {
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
export async function hasDownloadAllowance(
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

export function itemAllowed(
  item: { canView: boolean; canDownload: boolean },
  guest: { canView: boolean; canDownload: boolean } | null,
  kind: "view" | "download",
): boolean {
  const itemOk = kind === "view" ? item.canView : item.canDownload;
  if (!itemOk) return false;
  if (!guest) return true;
  return kind === "view" ? guest.canView : guest.canDownload;
}

export async function liveItems(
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
export async function currentRound(ctx: ServiceContext, galleryId: string) {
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
export function shapeRound<T extends { snapshot: unknown }>(round: T) {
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
export async function openRound(ctx: ServiceContext, galleryId: string) {
  const existing = await currentRound(ctx, galleryId);
  if (existing) return existing;
  const [created] = await ctx.tx
    .insert(galleryRounds)
    .values({ galleryId, sequence: 1, state: "open" })
    .returning();
  return created!;
}

export async function issueSession(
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

export async function loadSession(ctx: ServiceContext, token: string, lockGallery = false) {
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
export function isClientSpeaker(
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

export async function openedSessionPayload(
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

export async function contactForUser(tx: Tx, userId: string): Promise<string | null> {
  const [contact] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(eq(contacts.userId, userId))
    .limit(1);
  return contact?.id ?? null;
}

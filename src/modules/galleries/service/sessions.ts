// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { listed, row, uuid } from "@/core/contract";
import { verifyPassword } from "@/core/auth/passwords";
import { assets } from "@/core/media/schema";
import { defineService, ServiceError, type ServiceContext } from "@/core/service";
import { galleries, galleryGuests, galleryItems, gallerySessions } from "../schema";
import { hashGalleryToken } from "../tokens";
import { consentBlockedAssetIds } from "@/modules/projects/consent-gate";
import {
  galleryRow,
  guestRow,
  id,
  isExpired,
  liveItemRow,
  loadGallery,
  logAccess,
  roundRow,
  selectionRow,
  slug,
} from "./schemas";
import {
  contactForUser,
  deliverableFor,
  hasDownloadAllowance,
  issueSession,
  itemAllowed,
  loadSession,
  openedSessionPayload,
} from "./delivery-helpers";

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

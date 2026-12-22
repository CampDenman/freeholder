// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { and, desc, eq, exists, gt, isNull, lt, or, sql } from "drizzle-orm";
import { contactForActor } from "@/core/portal/service";
import { registerPortalSection } from "@/core/portal/sections";
import { listed, okResult, row, timestamp, uuid } from "@/core/contract";
import { contacts } from "@/core/contacts/schema";
import { assets } from "@/core/media/schema";
import { isUniqueViolation } from "@/core/db";
import { defineService, ServiceError } from "@/core/service";
import {
  GALLERY_ACCESS_MODES,
  GALLERY_DOWNLOAD_POLICIES,
  galleries,
  galleryGuests,
  galleryItems,
  gallerySessions,
} from "../schema";
import {
  actingUserId,
  galleryRow,
  hashSecret,
  id,
  isExpired,
  itemRow,
  loadGallery,
  publicGallery,
  requirePerson,
  slug,
  slugify,
} from "./schemas";
import { liveItems } from "./delivery-helpers";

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

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { and, desc, eq, isNull } from "drizzle-orm";
import { listed, okResult } from "@/core/contract";
import { contacts } from "@/core/contacts/schema";
import { resolveContact } from "@/core/contacts/service";
import { businessProfile } from "@/core/settings/schema";
import { defineService, ServiceError } from "@/core/service";
import { GALLERY_GUEST_ROLES, galleryAccessLogs, galleryGuests, gallerySessions } from "../schema";
import { hashGalleryToken, newGalleryToken } from "../tokens";
import {
  actingUserId,
  guestLink,
  guestRow,
  id,
  loadGallery,
  logRow,
  now,
  requirePerson,
  sendGuestInvite,
} from "./schemas";
import { isClientSpeaker, loadSession } from "./delivery-helpers";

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

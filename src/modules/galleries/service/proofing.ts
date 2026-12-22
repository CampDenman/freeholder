// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { and, asc, desc, eq } from "drizzle-orm";
import { listed, okResult } from "@/core/contract";
import { contacts } from "@/core/contacts/schema";
import { assets } from "@/core/media/schema";
import { defineService, ServiceError } from "@/core/service";
import { GALLERY_SELECTION_KINDS, galleryItems, galleryRounds, gallerySelections } from "../schema";
import { getService } from "@/core/service";
import { id, loadGallery, requirePerson, roundRow, selectionRow } from "./schemas";
import { currentRound, itemAllowed, loadSession, openRound, shapeRound } from "./delivery-helpers";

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

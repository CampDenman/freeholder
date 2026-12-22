// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { registerContactReference } from "@/core/contacts/service";
import { registerContactPrivacySource } from "@/core/privacy/service";
import { clipSnippet, matchesIlike, registerSearchSource } from "@/core/search/registry";
import {
  GALLERY_SELECTION_KINDS,
  galleries,
  galleryAccessLogs,
  galleryGuests,
  galleryRounds,
  gallerySelections,
  gallerySessions,
} from "../schema";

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

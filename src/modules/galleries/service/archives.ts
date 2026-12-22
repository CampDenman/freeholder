// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { row, uuid } from "@/core/contract";
import { mediaObjects } from "@/core/media/schema";
import { putWithReceipt } from "@/core/media/writes/write-ledger";
import { reservePendingMediaObject, registerPendingObjectOwner } from "@/core/media/object-ledger";
import { lockContactIdentityForRead } from "@/core/contacts/identity-lock";
import { requireManagedOriginalObject } from "@/core/media/managed-object-proof";
import { db } from "@/core/db";
import {
  defineOrchestratedService,
  defineService,
  ServiceError,
  type ServiceContext,
} from "@/core/service";
import { galleryArchives, gallerySessions } from "../schema";
import { buildZip, uniqueNames, zipCeilingExceeded } from "../archive";
import { storage } from "@/adapters/storage";
import { getService } from "@/core/service";
import { archiveRow, id, loadGallery, logAccess, publicArchive, slug } from "./schemas";
import { archiveContents, hasDownloadAllowance, loadSession } from "./delivery-helpers";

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

export const buildArchiveSource = defineService({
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

export const claimArchiveObject = defineService({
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

export const buildArchiveFail = defineService({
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

export const buildArchiveApply = defineService({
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

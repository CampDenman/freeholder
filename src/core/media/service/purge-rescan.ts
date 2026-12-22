// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { and, eq, inArray, lt } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { pendingObjectIsOwned } from "../object-ledger";
import { discardUnwrittenObjectReservation } from "../writes/write-ledger";
import { deleteWithReceipt } from "../delete-with-receipt";
import { okResult, timestamp, uuid } from "@/core/contract";
import { db } from "@/core/db";
import { assets, mediaObjects, mediaUploads } from "@/core/media/schema";
import { defineOrchestratedService, ServiceError } from "@/core/service";
import { storage } from "@/adapters/storage";
import { defineMediaService as defineService } from "../guarded-service";
import { allowMediaReceiptWrites } from "../writes/write-ledger";
import { retireKnownMultipart } from "../multipart/multipart-operations";
import { underLegalHold } from "@/core/media/abuse-evidence";
import { NOT_RASTER_IMAGE_REASON, sniffRasterImage } from "@/core/media/validation";
import {
  buildRenditions,
  readImageFacts,
  toVariantSet,
  type VariantSet,
} from "@/core/media/variants";
import { claimPurge } from "./metadata-trash";
import {
  UPLOAD_TTL_MS,
  assetRow,
  attachObjects,
  putTrackedObjects,
  scanFields,
  scanStored,
} from "./shared";
import { sourceIdentity } from "./alt-text";

async function deleteStoredKeys(keys: string[]): Promise<void> {
  for (const key of keys) {
    try {
      await deleteWithReceipt(key);
    } catch {
      // The row is already gone. A failed delete stays as a pending object
      // the orphan sweep can finish; throwing here would look like the
      // library file survived when it did not.
    }
  }
}

const purgeClaimOutput = z.object({
  assetId: uuid,
  keys: z.array(z.string().min(1)),
});

export const purgeClaim = defineService({
  name: "media.purgeClaim",
  summary: "Hide a trashed file from the library before its bytes are deleted.",
  kind: "mutation",
  permission: "scoped",
  external: false,
  writeClass: "write",
  input: z.object({ id: z.string().uuid(), confirmation: z.string().max(255) }),
  output: purgeClaimOutput,
  handler: async (input, ctx) => {
    if (ctx.actor.kind !== "system" && (ctx.actor.kind !== "user" || ctx.actor.role !== "owner")) {
      throw new ServiceError("permission", "Only the owner can permanently purge media.");
    }
    const [asset] = await ctx.tx
      .select()
      .from(assets)
      .where(eq(assets.id, input.id))
      .limit(1)
      .for("update");
    if (!asset || asset.status !== "trashed") {
      throw new ServiceError("not_found", "That trashed file is not here.");
    }
    if (input.confirmation !== asset.filename) {
      throw new ServiceError(
        "validation",
        "Type the exact filename to confirm permanent deletion.",
      );
    }
    const result = await claimPurge(ctx.tx, asset);
    ctx.setSubject("asset", result.assetId);
    ctx.queueEvent("media.purged", {
      assetId: result.assetId,
      objects: result.keys.length,
    });
    return result;
  },
});

export const purgeExpiredClaim = defineService({
  name: "media.purgeExpiredClaim",
  summary: "Hide expired trash from the library before its bytes are deleted.",
  kind: "mutation",
  permission: "system",
  writeClass: "write",
  input: z.object({
    id: z.string().uuid(),
    asOf: z.string().datetime().optional(),
  }),
  output: purgeClaimOutput,
  handler: async (input, ctx) => {
    if (ctx.actor.kind !== "system") {
      throw new ServiceError("permission", "Only lifecycle maintenance can run this operation.");
    }
    const [asset] = await ctx.tx
      .select()
      .from(assets)
      .where(eq(assets.id, input.id))
      .limit(1)
      .for("update");
    if (
      !asset ||
      asset.status !== "trashed" ||
      !asset.purgeAfter ||
      asset.purgeAfter > (input.asOf ? new Date(input.asOf) : new Date())
    ) {
      throw new ServiceError("conflict", "That asset is not due for purge.");
    }
    const result = await claimPurge(ctx.tx, asset);
    ctx.setSubject("asset", result.assetId);
    ctx.queueEvent("media.purged", {
      assetId: result.assetId,
      objects: result.keys.length,
    });
    return result;
  },
});

export const purgeApply = defineService({
  name: "media.purgeApply",
  summary: "Drop pending object rows after purge has deleted provider bytes.",
  kind: "mutation",
  permission: "scoped",
  external: false,
  writeClass: "write",
  input: z.object({ keys: z.array(z.string().min(1)).max(256) }),
  output: okResult,
  handler: async (input, ctx) => {
    if (input.keys.length === 0) return { ok: true as const };
    const outstanding = await ctx.tx
      .select({ key: mediaObjects.key })
      .from(mediaObjects)
      .where(and(inArray(mediaObjects.key, input.keys), eq(mediaObjects.state, "pending")))
      .limit(1);
    if (outstanding.length)
      throw new ServiceError(
        "conflict",
        "The file is hidden, but its original storage cleanup still needs recovery.",
      );
    return { ok: true as const };
  },
});

export const purgeAsset = defineOrchestratedService({
  name: "media.purge",
  summary: "Permanently purge one trashed file after typed owner confirmation.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  writeClass: "write",
  input: z.object({ id: z.string().uuid(), confirmation: z.string().max(255) }),
  output: z.object({
    ok: z.literal(true),
    assetId: uuid,
    objects: z.number().int(),
  }),
  handler: async (input, actor) => {
    const claimed = await purgeClaim.call(input, actor);
    await deleteStoredKeys(claimed.keys);
    await purgeApply.call({ keys: claimed.keys }, actor);
    return { ok: true as const, assetId: claimed.assetId, objects: claimed.keys.length };
  },
});

/** Scheduler-only purge lane; still goes through audit and event invariants. */
export const purgeExpiredAsset = defineOrchestratedService({
  name: "media.purgeExpired",
  summary: "Purge one asset after its recoverable trash window expires.",
  kind: "mutation",
  permission: "system",
  writeClass: "write",
  input: z.object({
    id: z.string().uuid(),
    asOf: z.string().datetime().optional(),
  }),
  output: z.object({
    assetId: uuid,
    objects: z.number().int(),
  }),
  handler: async (input, actor) => {
    const claimed = await purgeExpiredClaim.call(input, actor);
    await deleteStoredKeys(claimed.keys);
    await purgeApply.call({ keys: claimed.keys }, actor);
    return { assetId: claimed.assetId, objects: claimed.keys.length };
  },
});

const rescanSource = z.object({
  id: uuid,
  storageKey: z.string(),
  filename: z.string(),
  mime: z.string(),
  bytes: z.number(),
  kind: z.enum(["image", "video", "doc", "audio"]),
  status: z.enum(["processing", "ready", "quarantined", "failed", "trashed"]),
  /** C12.30: what the scan found and which scan held it, so evidence is never rescanned. */
  scanStatus: z.enum(["pending", "clean", "not_configured", "infected", "error"]),
  scanEngine: z.string().nullable(),
  variants: z.unknown(),
  checksumSha256: z.string().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
});

export const rescanSourceService = defineService({
  name: "media.rescanSource",
  summary: "Authorize and snapshot a file before scanning it again.",
  kind: "query",
  permission: "scoped",
  external: false,
  input: z.object({ id: z.string().uuid() }),
  output: rescanSource,
  handler: async (input, ctx) => {
    const [asset] = await ctx.tx.select().from(assets).where(eq(assets.id, input.id)).limit(1);
    if (!asset || asset.status === "trashed") {
      throw new ServiceError("not_found", "That file is not here.");
    }
    return asset;
  },
});

export const applyRescan = defineService({
  name: "media.applyRescan",
  summary: "Revalidate a file and atomically store a completed rescan.",
  kind: "mutation",
  permission: "scoped",
  external: false,
  writeClass: "write",
  input: z.object({
    id: z.string().uuid(),
    sourceChecksum: z.string().min(1),
    storageKey: z.string().min(1),
    bytes: z.number(),
    mime: z.string().min(1),
    scanStatus: z.enum(["pending", "clean", "not_configured", "infected", "error"]),
    scanEngine: z.string().nullable(),
    scanMessage: z.string().nullable(),
    scannedAt: timestamp.nullable(),
    status: z.enum(["processing", "ready", "quarantined", "failed", "trashed"]),
    variantKeys: z.array(z.string().min(1)).max(64),
    variants: z.unknown(),
    width: z.number().int().nullable(),
    height: z.number().int().nullable(),
  }),
  output: assetRow,
  handler: async (input, ctx) => {
    // Scanner and storage work ran outside this transaction. Re-lock and
    // compare the source snapshot so a concurrent edit always wins, and so
    // newly written renditions stay sweepable pending objects instead of
    // attaching to a file that is no longer the one we scanned.
    const [current] = await ctx.tx
      .select()
      .from(assets)
      .where(eq(assets.id, input.id))
      .limit(1)
      .for("update");
    if (!current || current.status === "trashed") {
      throw new ServiceError("not_found", "That file is not here.");
    }
    if (
      sourceIdentity(current) !== input.sourceChecksum ||
      current.storageKey !== input.storageKey ||
      current.bytes !== input.bytes ||
      current.mime !== input.mime
    ) {
      throw new ServiceError(
        "conflict",
        "The file changed while it was being scanned. Nothing was overwritten; try again from the current file.",
      );
    }
    const currentVariants = current.variants as VariantSet;
    const attachKeys =
      input.variantKeys.length > 0 && Object.keys(currentVariants).length === 0
        ? input.variantKeys
        : [];
    if (attachKeys.length > 0) {
      await attachObjects(ctx.tx, attachKeys, current.id);
    }
    const [updated] = await ctx.tx
      .update(assets)
      .set({
        scanStatus: input.scanStatus,
        scanEngine: input.scanEngine,
        scanMessage: input.scanMessage,
        scannedAt: input.scannedAt,
        status: input.status,
        variants: attachKeys.length > 0 ? input.variants : current.variants,
        width: attachKeys.length > 0 ? input.width : current.width,
        height: attachKeys.length > 0 ? input.height : current.height,
        updatedAt: new Date(),
      })
      .where(eq(assets.id, current.id))
      .returning();
    ctx.setSubject("asset", current.id);
    ctx.queueEvent("media.scanned", {
      assetId: current.id,
      scanStatus: updated!.scanStatus,
    });
    return updated!;
  },
});

export const rescanAsset = defineOrchestratedService({
  name: "media.rescan",
  summary: "Run the configured malware scanner against an original again.",
  kind: "mutation",
  permission: "scoped",
  writeClass: "write",
  input: z.object({ id: z.string().uuid() }),
  output: assetRow.extend({
    /** Why no resized copies were made, when the stored bytes are not raster. */
    renditionsSkipped: z.string().nullable(),
  }),
  handler: async (input, actor) => {
    const asset = await rescanSourceService.call(input, actor);
    // C12.30: evidence of abuse imagery is never released by a later scan.
    if (underLegalHold(asset)) {
      throw new ServiceError(
        "conflict",
        "This file is held as evidence for a legal report and cannot be rescanned.",
      );
    }
    let scan;
    try {
      scan = await scanStored(asset.storageKey, asset.filename, asset.mime, asset.bytes);
    } catch {
      throw new ServiceError("conflict", "The original file is missing or could not be scanned.");
    }
    const fields = scanFields(scan);
    const status =
      scan.status === "not_configured" && asset.status === "quarantined"
        ? ("quarantined" as const)
        : fields.status;
    let variants = asset.variants;
    let width = asset.width;
    let height = asset.height;
    const variantKeys: string[] = [];
    let renditionsSkipped: string | null = null;
    const needsRenditions =
      status === "ready" &&
      asset.kind === "image" &&
      Object.keys(asset.variants as VariantSet).length === 0;
    const body = needsRenditions ? await storage().get(asset.storageKey) : undefined;
    if (body && !sniffRasterImage(body)) {
      // An "image" whose bytes are SVG or anything else outside the upload
      // allow-list — typically stored before SVG uploads were refused (#70).
      // Its kind and mime are labels, so the bytes decide: it is never given
      // to sharp, it keeps its scan result, and it is neither altered nor
      // deleted. The owner gets the reason instead of a failed rescan.
      renditionsSkipped = NOT_RASTER_IMAGE_REASON;
    } else if (needsRenditions) {
      const facts = body ? await readImageFacts(body) : undefined;
      if (!body || !facts) {
        throw new ServiceError(
          "validation",
          "The original image is missing or damaged and cannot be released.",
        );
      }
      const renditionVersion = randomUUID();
      const built = await buildRenditions(
        body,
        facts,
        (format, size) => `${asset.storageKey}.r-${renditionVersion}.${size}.${format}`,
      );
      await putTrackedObjects(
        built.map((rendition) => ({
          key: rendition.key,
          body: rendition.body,
          contentType: rendition.contentType,
          role: "variant" as const,
        })),
        actor,
        asset.id,
      );
      variantKeys.push(...built.map((rendition) => rendition.key));
      variants = toVariantSet(built);
      width = facts.width;
      height = facts.height;
    }
    const updated = await applyRescan.call(
      {
        id: asset.id,
        sourceChecksum: sourceIdentity(asset),
        storageKey: asset.storageKey,
        bytes: asset.bytes,
        mime: asset.mime,
        ...fields,
        status,
        variantKeys,
        variants,
        width,
        height,
      },
      actor,
    );
    return { ...updated, renditionsSkipped };
  },
});

/** Scheduled lifecycle work. These return evidence for the job history. */
export async function purgeExpiredMedia(now = new Date()): Promise<number> {
  const due = await db()
    .select()
    .from(assets)
    .where(and(eq(assets.status, "trashed"), lt(assets.purgeAfter, now)))
    .limit(100);
  for (const asset of due) {
    await purgeExpiredAsset.call({ id: asset.id, asOf: now.toISOString() }, { kind: "system" });
  }
  return due.length;
}

export async function cleanupOrphanedMedia(now = new Date()): Promise<{
  expiredUploads: number;
  orphanedObjects: number;
  prunedSessions: number;
}> {
  await (await import("../erasure-cohorts")).reconcileMediaErasureCohorts();
  const expired = await db()
    .select()
    .from(mediaUploads)
    .where(
      and(
        lt(mediaUploads.expiresAt, now),
        inArray(mediaUploads.state, ["created", "uploading", "uploaded", "processing"]),
      ),
    )
    .limit(100);
  let expiredUploads = 0;
  for (const upload of expired) {
    if (upload.strategy === "direct_multipart") {
      if (!(await retireKnownMultipart(upload.id))) continue;
      const remaining = await db()
        .select({ key: mediaObjects.key })
        .from(mediaObjects)
        .where(eq(mediaObjects.key, upload.storageKey))
        .limit(1);
      if (remaining.length && !(await deleteWithReceipt(upload.storageKey))) continue;
    } else if (
      !(await discardUnwrittenObjectReservation(upload.storageKey)) &&
      !(await deleteWithReceipt(upload.storageKey))
    ) {
      continue;
    }
    await db().transaction(async (tx) => {
      await allowMediaReceiptWrites(tx);
      await tx
        .update(mediaUploads)
        .set({ state: "expired", completedAt: now, updatedAt: now })
        .where(eq(mediaUploads.id, upload.id));
    });
    expiredUploads += 1;
  }

  const cutoff = new Date(now.getTime() - UPLOAD_TTL_MS);
  const orphans = await db()
    .select()
    .from(mediaObjects)
    .where(and(eq(mediaObjects.state, "pending"), lt(mediaObjects.createdAt, cutoff)))
    .limit(500);
  let orphanedObjects = 0;
  for (const object of orphans) {
    if (await pendingObjectIsOwned(object.key, now)) continue;
    if (await deleteWithReceipt(object.key)) orphanedObjects += 1;
  }
  // Thirty-day session pruning now removes only redundant metadata after
  // real custody/retirement proof; its durable UUID record remains. Unknown
  // legacy locators are retained as explicit recovery debt, never TTL absence.
  const prunedSessions = await db().transaction(async (tx) =>
    (await import("../originals/original-upload-retention")).reduceTerminalUploadMetadata(tx, now),
  );
  return {
    expiredUploads,
    orphanedObjects,
    prunedSessions,
  };
}

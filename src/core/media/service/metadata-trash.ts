// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { and, eq, inArray, sql } from "drizzle-orm";
import { objectKeyDigest } from "../writes/write-ledger";
import { mediaObjectWrites } from "../writes/write-schema";
import { dataRequests } from "@/core/privacy/schema";
import { uuid } from "@/core/contract";
import { assets, mediaObjects } from "@/core/media/schema";
import { actorString, ServiceError, type Tx } from "@/core/service";
import { defineMediaService as defineService } from "../guarded-service";
import { underLegalHold } from "@/core/media/abuse-evidence";
import { allRenditionKeys, type VariantSet } from "@/core/media/variants";
import { TRASH_RETENTION_MS, assetRow, mediaMetadataSchema, provenanceSchema } from "./shared";

export const setFocalPoint = defineService({
  name: "media.setFocalPoint",
  summary: "Set the image crop anchor in basis points.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    x: z.number().int().min(0).max(10_000),
    y: z.number().int().min(0).max(10_000),
  }),
  output: assetRow,
  handler: async (input, ctx) => {
    const [asset] = await ctx.tx
      .update(assets)
      .set({ focalX: input.x, focalY: input.y, updatedAt: new Date() })
      .where(and(eq(assets.id, input.id), eq(assets.kind, "image")))
      .returning();
    if (!asset) throw new ServiceError("not_found", "That image is not here.");
    ctx.setSubject("asset", asset.id);
    return asset;
  },
});

export const updateAssetDetails = defineService({
  name: "media.updateDetails",
  summary: "Update safe media metadata and provenance notes.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    metadata: mediaMetadataSchema.optional(),
    provenance: provenanceSchema.optional(),
  }),
  output: assetRow,
  handler: async (input, ctx) => {
    const [existing] = await ctx.tx.select().from(assets).where(eq(assets.id, input.id)).limit(1);
    if (!existing) throw new ServiceError("not_found", "That file is not here.");
    const metadata = {
      ...(existing.metadata as Record<string, unknown>),
      ...(input.metadata ?? {}),
    };
    const provenance = {
      ...(existing.provenance as Record<string, unknown>),
      ...(input.provenance ?? {}),
      lastEditedBy: actorString(ctx.actor),
      lastEditedAt: new Date().toISOString(),
    };
    const [asset] = await ctx.tx
      .update(assets)
      .set({
        metadata,
        provenance,
        width: input.metadata?.width ?? existing.width,
        height: input.metadata?.height ?? existing.height,
        durationSeconds: input.metadata?.durationSeconds ?? existing.durationSeconds,
        updatedAt: new Date(),
      })
      .where(eq(assets.id, existing.id))
      .returning();
    ctx.setSubject("asset", existing.id);
    return asset!;
  },
});

/**
 * Where an asset is still being used.
 *
 * Deleting a file that a page still points at leaves a gap on that page. The
 * block handles it — `resolveImage` answers null and the block renders
 * nothing, so a live site never breaks — but an owner deserves to know before
 * rather than discover after.
 *
 * The jsonpath `$.**` walks the whole block tree, so an image nested inside a
 * columns block is found as readily as one at the top level.
 *
 * cms owns those tables, which is why this reaches them through a raw query
 * rather than importing their schema: core must not depend on a module (§11).
 * The cost is that this string knows two table names — a narrow, deliberate
 * exception, and the alternative is core importing downward.
 */
export const assetUsage = defineService({
  name: "media.usage",
  summary: "How many pages and sections still reference a file.",
  kind: "query",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: z.object({
    pages: z.number(),
    sections: z.number(),
  }),
  handler: async (input, ctx) => {
    // The id travels as a jsonpath *variable* rather than being concatenated
    // into the expression: the path stays a constant, and a value that is not
    // a uuid can only ever fail to match rather than change the query.
    const vars = sql`jsonb_build_object('id', ${input.id}::text)`;
    const path = sql`'$.** ? (@.assetId == $id)'::jsonpath`;
    const counts = await ctx.tx.execute<{ pages: number; sections: number }>(sql`
      select
        (select count(*) from pages
          where jsonb_path_exists(blocks, ${path}, ${vars})) as pages,
        (select count(*) from sections
          where jsonb_path_exists(blocks, ${path}, ${vars})) as sections
    `);
    const row = counts[0];
    return {
      pages: Number(row?.pages ?? 0),
      sections: Number(row?.sections ?? 0),
    };
  },
});

/** Hide immediately while retaining every byte for one-action recovery. */
export const trashAsset = defineService({
  name: "media.trash",
  summary: "Move a file to recoverable trash for thirty days.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: assetRow,
  handler: async (input, ctx) => {
    const [asset] = await ctx.tx.select().from(assets).where(eq(assets.id, input.id)).limit(1);
    if (!asset) throw new ServiceError("not_found", "That file is not here.");
    // C12.30: a file held as evidence of abuse imagery stays until it has been reported and released by law.
    if (underLegalHold(asset)) {
      throw new ServiceError(
        "conflict",
        "This file is held as evidence for a legal report and cannot be deleted.",
      );
    }

    if (asset.status === "trashed") return asset;
    const now = new Date();
    const [trashed] = await ctx.tx
      .update(assets)
      .set({
        status: "trashed",
        deletedAt: now,
        purgeAfter: new Date(now.getTime() + TRASH_RETENTION_MS),
        updatedAt: now,
      })
      .where(eq(assets.id, asset.id))
      .returning();
    ctx.setSubject("asset", asset.id);
    ctx.queueEvent("media.trashed", {
      assetId: asset.id,
      purgeAfter: trashed!.purgeAfter!.toISOString(),
    });
    return trashed!;
  },
});

/** Compatibility for existing server-action imports; deletion is now trash. */
export const deleteAsset = trashAsset;

export const restoreAsset = defineService({
  name: "media.restore",
  summary: "Restore a file from recoverable trash.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: assetRow,
  handler: async (input, ctx) => {
    const [existing] = await ctx.tx.select().from(assets).where(eq(assets.id, input.id)).limit(1);
    if (!existing || existing.status !== "trashed") {
      throw new ServiceError("not_found", "That trashed file is not here.");
    }
    const status =
      existing.scanStatus === "infected" || existing.scanStatus === "error"
        ? ("quarantined" as const)
        : ("ready" as const);
    const [restored] = await ctx.tx
      .update(assets)
      .set({
        status,
        deletedAt: null,
        purgeAfter: null,
        updatedAt: new Date(),
      })
      .where(eq(assets.id, existing.id))
      .returning();
    ctx.setSubject("asset", existing.id);
    ctx.queueEvent("media.restored", { assetId: existing.id });
    return restored!;
  },
});

function contentTypeForPurgeKey(key: string, asset: typeof assets.$inferSelect): string {
  if (key === asset.storageKey) return asset.mime;
  if (key.endsWith(".webp")) return "image/webp";
  if (key.endsWith(".avif")) return "image/avif";
  return asset.mime;
}

function collectPurgeKeys(asset: typeof assets.$inferSelect, inventoryKeys: string[]): string[] {
  const keys = new Set(inventoryKeys);
  keys.add(asset.storageKey);
  for (const key of allRenditionKeys(asset.variants as VariantSet)) keys.add(key);
  return [...keys];
}

/**
 * Make the library row disappear first. Bytes stay as pending objects so a
 * crash after this commit is sweepable litter, never a visible file with
 * missing originals.
 */
export async function claimPurge(
  tx: Tx,
  asset: typeof assets.$inferSelect,
): Promise<{ assetId: string; keys: string[] }> {
  const inventory = await tx
    .select({ key: mediaObjects.key })
    .from(mediaObjects)
    .where(eq(mediaObjects.assetId, asset.id));
  const keys = collectPurgeKeys(
    asset,
    inventory.map((row) => row.key),
  );
  if (inventory.length > 0) {
    await tx
      .update(mediaObjects)
      .set({ assetId: null, state: "pending", updatedAt: new Date() })
      .where(eq(mediaObjects.assetId, asset.id));
  }
  const tracked = new Set(inventory.map((row) => row.key));
  const untracked = keys.filter((key) => !tracked.has(key));
  if (untracked.length > 0) {
    await tx
      .insert(mediaObjects)
      .values(
        untracked.map((key) => ({
          key,
          contentType: contentTypeForPurgeKey(key, asset),
          role: key === asset.storageKey ? ("original" as const) : ("variant" as const),
          state: "pending" as const,
        })),
      )
      .onConflictDoNothing();
    for (const key of untracked) {
      const history = await tx
        .select({ id: mediaObjectWrites.id })
        .from(mediaObjectWrites)
        .where(eq(mediaObjectWrites.keyDigest, objectKeyDigest(key)))
        .limit(1);
      if (!history.length)
        await tx
          .insert(mediaObjectWrites)
          .values({
            operation: "put",
            key,
            keyDigest: objectKeyDigest(key),
            contentType: contentTypeForPurgeKey(key, asset),
            actor: "legacy-unverified",
            state: "unverified",
          });
    }
  }
  await tx.delete(assets).where(eq(assets.id, asset.id));
  return { assetId: asset.id, keys };
}

export const retireOwnedAssetsForErasure = defineService({
  name: "media.retireOwnedAssetsForErasure",
  summary:
    "Retire exactly an original subject's attached library assets before queued physical erasure.",
  kind: "mutation",
  permission: "system",
  external: false,
  auditInputFields: ["contactId", "requestId"],
  input: z.object({ contactId: uuid, requestId: uuid }),
  output: z.object({ assetIds: z.array(uuid) }),
  handler: async (input, ctx) => {
    const [request] = await ctx.tx
      .select()
      .from(dataRequests)
      .where(
        and(
          eq(dataRequests.id, input.requestId),
          eq(dataRequests.contactId, input.contactId),
          eq(dataRequests.kind, "erasure"),
        ),
      )
      .limit(1);
    if (!request || !["verified", "in_progress"].includes(request.status))
      throw new ServiceError(
        "conflict",
        "Attached media retirement requires its verified original erasure request.",
      );
    const owned = await ctx.tx
      .select({ id: mediaObjects.assetId })
      .from(mediaObjects)
      .where(
        and(
          eq(mediaObjects.ownerContactId, input.contactId),
          sql`${mediaObjects.assetId} is not null`,
        ),
      );
    const assetIds = [...new Set(owned.flatMap((row) => (row.id ? [row.id] : [])))];
    for (const id of assetIds) {
      const [asset] = await ctx.tx
        .select()
        .from(assets)
        .where(eq(assets.id, id))
        .limit(1)
        .for("update");
      if (!asset) continue;
      const inventory = await ctx.tx
        .select({ owner: mediaObjects.ownerContactId })
        .from(mediaObjects)
        .where(eq(mediaObjects.assetId, id));
      if (inventory.some((row) => row.owner && row.owner !== input.contactId))
        throw new ServiceError(
          "conflict",
          "Another original owner shares this asset's physical inventory; preserve it for independent review.",
        );
      const retired = await claimPurge(ctx.tx, asset);
      await ctx.tx
        .update(mediaObjects)
        .set({ ownerContactId: input.contactId })
        .where(
          and(inArray(mediaObjects.key, retired.keys), sql`${mediaObjects.ownerContactId} is null`),
        );
      ctx.queueEvent("media.purged", { assetId: id, objects: retired.keys.length });
    }
    ctx.setSubject("dataRequest", input.requestId);
    return { assetIds };
  },
});

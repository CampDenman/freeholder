// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { and, count, desc, eq, ne, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { listed, row, uuid } from "@/core/contract";
import { assets, mediaObjects } from "@/core/media/schema";
import { defineOrchestratedService, ServiceError } from "@/core/service";
import { storage } from "@/adapters/storage";
import { defineMediaService as defineService } from "../guarded-service";
import {
  isRasterImage,
  publicRenditions,
  readImageFacts,
  withWatermarked,
  type VariantFormat,
  type VariantSet,
} from "@/core/media/variants";
import { buildWatermarked } from "@/core/media/watermark";
import { assetRow, attachObjects, loadWatermarkMark, putTrackedObjects } from "./shared";

export const listAssets = defineService({
  name: "media.list",
  summary: "The asset library, newest first.",
  kind: "query",
  permission: "scoped",
  input: z.object({
    kind: z.enum(["image", "video", "doc", "audio"]).optional(),
    status: z.enum(["processing", "ready", "quarantined", "failed", "trashed"]).optional(),
    includeUnavailable: z.boolean().default(false),
    includeTrashed: z.boolean().default(false),
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).default(0),
  }),
  output: z.object({
    rows: listed(assetRow),
    total: z.number(),
  }),
  handler: async (input, ctx) => {
    const visibility = input.status
      ? eq(assets.status, input.status)
      : input.includeTrashed
        ? undefined
        : input.includeUnavailable
          ? ne(assets.status, "trashed")
          : eq(assets.status, "ready");
    const where = input.kind ? and(eq(assets.kind, input.kind), visibility) : visibility;
    const rows = await ctx.tx
      .select()
      .from(assets)
      .where(where)
      .orderBy(desc(assets.createdAt))
      .limit(input.limit)
      .offset(input.offset);
    const [totals] = await ctx.tx.select({ n: count() }).from(assets).where(where);
    return { rows, total: totals?.n ?? 0 };
  },
});

export const getAsset = defineService({
  name: "media.get",
  summary: "One asset by id.",
  kind: "query",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: assetRow,
  handler: async (input, ctx) => {
    const [asset] = await ctx.tx.select().from(assets).where(eq(assets.id, input.id)).limit(1);
    if (!asset) throw new ServiceError("not_found", "That file is not here.");
    return asset;
  },
});

export interface ResolvedSource {
  format: VariantFormat;
  /** A `srcset` value: "url 400w, url 800w". */
  srcset: string;
  type: string;
}

export interface ResolvedImage {
  src: string;
  sources: ResolvedSource[];
  width: number | null;
  height: number | null;
  altText: string | null;
  /** The subject's position, basis points 0..10000 (§4.5 crop anchor). */
  focalX: number;
  focalY: number;
}

/**
 * Everything a public page needs to render an asset (§5, §36).
 *
 * Public, because it is what draws an image on a page a visitor is reading —
 * and it returns URLs rather than bytes, so a public bucket is served straight
 * from the CDN and a private one through a signed link, without the caller
 * knowing which it is.
 */
export const resolveImage = defineService({
  name: "media.resolveImage",
  summary: "URLs and dimensions for rendering one image.",
  kind: "query",
  permission: "public",
  input: z.object({ id: z.string().uuid() }),
  output: z
    .object({
      src: z.string(),
      sources: listed(
        z.object({
          format: z.string(),
          srcset: z.string(),
          type: z.string(),
        }),
      ),
      width: z.number().int().nullable(),
      height: z.number().int().nullable(),
      altText: z.string().nullable(),
      focalX: z.number().int(),
      focalY: z.number().int(),
    })
    .nullable(),
  handler: async (input, ctx): Promise<ResolvedImage | null> => {
    const [asset] = await ctx.tx.select().from(assets).where(eq(assets.id, input.id)).limit(1);
    // Null rather than an error: a block pointing at a deleted asset should
    // leave a gap in a page, never take the page down.
    if (!asset || asset.kind !== "image" || asset.status !== "ready") return null;
    if (asset.isPrivate) {
      try {
        await ctx.call(privateAssetDownloadAccess, {});
      } catch (error) {
        if (error instanceof ServiceError && error.code === "permission") return null;
        throw error;
      }
    }
    return renderableImage(asset);
  },
});

/**
 * The URLs and dimensions of an image row the caller has already read and
 * already decided may be shown — `resolveImage` after its visibility checks,
 * or a batched public query (`catalog.productCardImages`) whose own WHERE
 * clause keeps to ready, non-private images. No database access.
 */
export async function renderableImage(
  asset: Pick<
    typeof assets.$inferSelect,
    "storageKey" | "mime" | "variants" | "width" | "height" | "altText" | "focalX" | "focalY"
  >,
): Promise<ResolvedImage> {
  const store = storage();
  const variants = asset.variants as VariantSet;
  const sources: ResolvedSource[] = [];
  // publicRenditions, not Object.entries: a watermarked rendition is stored
  // on the same row and must never become a source on a public page.
  for (const [format, renditions] of publicRenditions(variants)) {
    const entries = await Promise.all(
      renditions.map(async (r) => `${await store.url(r.key)} ${r.width}w`),
    );
    sources.push({
      format,
      srcset: entries.join(", "),
      type: `image/${format}`,
    });
  }

  return {
    src: await store.url(asset.storageKey, { contentType: asset.mime }),
    sources,
    width: asset.width,
    height: asset.height,
    altText: asset.altText,
    focalX: asset.focalX,
    focalY: asset.focalY,
  };
}

export interface ResolvedAsset {
  id: string;
  kind: "video" | "doc" | "audio";
  src: string;
  mime: string;
  filename: string;
  bytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}

/** Ready non-image media for a public block or an owner preview. */
export const resolveAsset = defineService({
  name: "media.resolveAsset",
  summary: "Resolve a ready video, audio file, or document.",
  kind: "query",
  permission: "public",
  input: z.object({ id: z.string().uuid() }),
  output: z
    .object({
      id: uuid,
      kind: z.enum(["video", "doc", "audio"]),
      src: z.string(),
      mime: z.string(),
      filename: z.string(),
      bytes: z.number(),
      width: z.number().int().nullable(),
      height: z.number().int().nullable(),
      durationSeconds: z.number().int().nullable(),
    })
    .nullable(),
  handler: async (input, ctx): Promise<ResolvedAsset | null> => {
    const [asset] = await ctx.tx.select().from(assets).where(eq(assets.id, input.id)).limit(1);
    if (!asset || asset.kind === "image" || asset.status !== "ready") return null;
    if (asset.isPrivate) {
      try {
        await ctx.call(privateAssetDownloadAccess, {});
      } catch (error) {
        if (error instanceof ServiceError && error.code === "permission") return null;
        throw error;
      }
    }
    return {
      id: asset.id,
      kind: asset.kind,
      src:
        asset.kind === "doc"
          ? `/media/download/${asset.id}`
          : await storage().url(asset.storageKey, { contentType: asset.mime }),
      mime: asset.mime,
      filename: asset.filename,
      bytes: asset.bytes,
      width: asset.width,
      height: asset.height,
      durationSeconds: asset.durationSeconds,
    };
  },
});

export const privateAssetDownloadAccess = defineService({
  name: "media.privateAssetDownloadAccess",
  summary: "Require library access before downloading a private client asset.",
  kind: "query",
  permission: "scoped",
  external: false,
  input: z.object({}),
  output: z.object({ allowed: z.literal(true) }),
  handler: async () => ({ allowed: true as const }),
});

export const authorizeAssetDownload = defineService({
  name: "media.authorizeAssetDownload",
  summary: "Authorize a public file or a staff download of a private client document.",
  kind: "query",
  permission: "public",
  input: z.object({ id: z.string().uuid() }),
  output: row({
    storageKey: z.string(),
    filename: z.string(),
    mime: z.string(),
    bytes: z.number(),
  }).nullable(),
  handler: async (input, ctx) => {
    const [asset] = await ctx.tx
      .select({
        isPrivate: assets.isPrivate,
        storageKey: assets.storageKey,
        filename: assets.filename,
        mime: assets.mime,
        bytes: assets.bytes,
      })
      .from(assets)
      .where(and(eq(assets.id, input.id), eq(assets.kind, "doc"), eq(assets.status, "ready")))
      .limit(1);
    if (asset?.isPrivate) await ctx.call(privateAssetDownloadAccess, {});
    if (!asset) return null;
    const { isPrivate: _private, ...safe } = asset;
    return safe;
  },
});

/**
 * The app-served storage route asks this before returning any bytes. A known
 * URL therefore stops working as soon as an asset is trashed or quarantined.
 */
export const authorizeObjectDelivery = defineService({
  name: "media.authorizeObjectDelivery",
  summary: "Authorize delivery of one ready asset object.",
  kind: "query",
  permission: "public",
  input: z.object({
    key: z
      .string()
      .min(1)
      .max(1_024)
      .refine((key) => !key.includes("..") && !key.startsWith("/")),
  }),
  output: row({
    contentType: z.string(),
    filename: z.string(),
    kind: z.enum(["image", "video", "doc", "audio"]),
  }).nullable(),
  handler: async (input, ctx) => {
    const [object] = await ctx.tx
      .select({
        contentType: mediaObjects.contentType,
        filename: assets.filename,
        kind: assets.kind,
      })
      .from(mediaObjects)
      .innerJoin(assets, eq(mediaObjects.assetId, assets.id))
      .where(
        and(
          eq(mediaObjects.key, input.key),
          eq(mediaObjects.state, "attached"),
          eq(assets.status, "ready"),
          eq(assets.isPrivate, false),
        ),
      )
      .limit(1);
    return object ?? null;
  },
});

const watermarkBackfillSource = row({
  id: uuid,
  storageKey: z.string(),
  mime: z.string(),
  variants: z.unknown(),
});

const watermarkedRendition = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  bytes: z.number(),
  key: z.string().min(1),
});

function alreadyWatermarked(variants: unknown): boolean {
  return Boolean(variants && typeof variants === "object" && "watermarked" in variants);
}

export const listWatermarkBackfill = defineService({
  name: "media.listWatermarkBackfill",
  summary: "Snapshot unmarked ready images for one backfill batch.",
  kind: "query",
  permission: "system",
  input: z.object({ limit: z.number().int().min(1).max(100) }),
  output: listed(watermarkBackfillSource),
  handler: async (input, ctx) => {
    return ctx.tx
      .select({
        id: assets.id,
        storageKey: assets.storageKey,
        mime: assets.mime,
        variants: assets.variants,
      })
      .from(assets)
      .where(
        and(
          eq(assets.kind, "image"),
          eq(assets.status, "ready"),
          sql`not (${assets.variants} ? 'watermarked')`,
        ),
      )
      .limit(input.limit);
  },
});

export const applyWatermarkBackfill = defineService({
  name: "media.applyWatermarkBackfill",
  summary: "Attach one asset's watermarked renditions after storage work.",
  kind: "mutation",
  permission: "system",
  writeClass: "write",
  input: z.object({
    id: uuid,
    storageKey: z.string().min(1),
    mime: z.string().min(1),
    variantKeys: z.array(z.string().min(1)).max(64),
    watermarked: z.object({
      avif: z.array(watermarkedRendition).optional(),
      webp: z.array(watermarkedRendition).optional(),
    }),
  }),
  output: z.object({ attached: z.boolean() }),
  handler: async (input, ctx) => {
    const [current] = await ctx.tx
      .select()
      .from(assets)
      .where(eq(assets.id, input.id))
      .limit(1)
      .for("update");
    if (
      !current ||
      current.status !== "ready" ||
      current.kind !== "image" ||
      current.storageKey !== input.storageKey ||
      current.mime !== input.mime ||
      alreadyWatermarked(current.variants)
    ) {
      // Storage may already have written pending objects. Leave them
      // sweepable rather than attaching marks to a file that moved on.
      return { attached: false };
    }
    const currentSet = current.variants as VariantSet;
    if (input.variantKeys.length > 0) {
      await attachObjects(ctx.tx, input.variantKeys, current.id);
    }
    await ctx.tx
      .update(assets)
      .set({
        variants: { ...currentSet, watermarked: input.watermarked },
        updatedAt: new Date(),
      })
      .where(eq(assets.id, current.id));
    ctx.setSubject("asset", current.id);
    return { attached: input.variantKeys.length > 0 };
  },
});

/**
 * Add the marks that did not exist when a photograph was uploaded (C8.04).
 *
 * Watermarked renditions are built on upload, which leaves every image
 * already in the library unmarked — and a gallery that refuses to serve an
 * unmarked file would render an empty grid the first time an owner ticks
 * "watermark" on work they delivered last year. This walks that backlog a
 * batch at a time, one durable asset at a time: storage I/O is outside the
 * short list/apply transactions, and a losing apply leaves only sweepable
 * pending objects.
 *
 * An image that cannot be marked records an empty `watermarked` set rather
 * than nothing, so the next batch moves past it instead of retrying the
 * same unmarkable file forever.
 */
export const backfillWatermarks = defineOrchestratedService({
  name: "media.backfillWatermarks",
  summary: "Add missing watermarked renditions to images already in the library.",
  kind: "mutation",
  permission: "system",
  writeClass: "write",
  input: z.object({ limit: z.number().int().min(1).max(100).default(20) }),
  output: row({ marked: z.number().int(), skipped: z.number().int() }),
  handler: async (input, actor) => {
    const mark = await loadWatermarkMark();
    if (!mark) return { marked: 0, skipped: 0 };
    const candidates = await listWatermarkBackfill.call({ limit: input.limit }, actor);

    let marked = 0;
    let skipped = 0;
    for (const asset of candidates) {
      const renditionVersion = randomUUID();
      const body = isRasterImage(asset.mime) ? await storage().get(asset.storageKey) : undefined;
      const facts = body ? await readImageFacts(body) : undefined;
      const built =
        body && facts
          ? await buildWatermarked(
              body,
              facts,
              mark,
              (format, width) => `${asset.storageKey}.r-${renditionVersion}.wm.${width}.${format}`,
            )
          : [];
      if (built.length > 0) {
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
      }
      const result = await applyWatermarkBackfill.call(
        {
          id: asset.id,
          storageKey: asset.storageKey,
          mime: asset.mime,
          variantKeys: built.map((rendition) => rendition.key),
          watermarked: withWatermarked({}, built).watermarked ?? {},
        },
        actor,
      );
      if (result.attached) marked += 1;
      else skipped += 1;
    }
    return { marked, skipped };
  },
});

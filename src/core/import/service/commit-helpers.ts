// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { uuid } from "@/core/contract";
import {
  defineService,
  getService,
  ServiceError,
  type Actor,
  type ServiceContext,
} from "@/core/service";
import { importRuns, importSourceGraphs, importSourceMedia } from "@/core/plugins/schema";
import { getPinnedBytes, PinnedDownloadError } from "@/core/http/pinned-download";
import { uploadAsset } from "@/core/media/service";
import { importedMediaFilename } from "@/core/media/validation";
import { assertPublicHttpUrl, DEFAULT_IMPORTER_LIMITS, robotsDisallow } from "../contract";
import { assertNoPendingSourceUpload } from "../source-lifecycle";
import { archivePlanSchema, archivePreviewDigest, staticArchivePlan } from "../archive-plan";
import { archiveGraphHeaderSchema } from "../source-index-contract";
import { graphMediaPlanSchema } from "../graph-catalog";
import { genericPreview, genericPlanSchema } from "../generic-plan";
import { approvedMediaOrigins, allowedMediaOrigins } from "../media-origins";
import {
  retainedImportSourceSchema,
  retainedSourceFromRun,
  sameRetainedOriginal,
} from "../retained-source";
import { bindImportMediaBytes } from "../media-receipts";
import {
  assertImportBatchAccess,
  callImportService,
  currentImportBatch,
  importBatchSharedMedia,
  importBatchSourceOwner,
  lockImportBatchParent,
  recordImportBatchMedia,
} from "../batch-context";
import { WORDPRESS_MEDIA_LIMITS, type WordpressComment } from "../wordpress";
import {
  type CmsPageRef,
  type PreviewPage,
  type ResolvedMenu,
  checkpointOf,
  mediaRecordsFrom,
  runRow,
  wordpressPreview,
} from "./shared";

/* ------------------------------------------------------------------ commit */

const mediaToFetch = z.object({
  key: z.string(),
  sourceUrl: z.string(),
  filename: z.string(),
  altText: z.string().optional(),
  wpId: z.string().optional(),
});

const archiveCommitSourceSchema = z.object({
  source: retainedImportSourceSchema,
  plan: archivePlanSchema,
  previewDigest: z.string().regex(/^[a-f0-9]{64}$/),
  completedKeys: z.array(z.string()),
  graph: z
    .object({ header: archiveGraphHeaderSchema, media: graphMediaPlanSchema.array().max(1) })
    .optional(),
});

export function genericCommitPlan(run: {
  origin: string | null;
  preview: unknown;
  checkpoint: unknown;
}) {
  const generic = genericPreview(run.preview);
  if (!generic) return null;
  if (!run.origin || new URL(run.origin).origin !== new URL(generic.site.url).origin)
    throw new ServiceError("conflict", "The generic preview no longer matches its source origin.");
  const allowed = allowedMediaOrigins(run.origin, approvedMediaOrigins(run.checkpoint));
  const declared = new Set(generic.mediaOrigins ?? [new URL(generic.site.url).origin]);
  if (
    allowed.size !== declared.size ||
    [...declared].some((origin) => !allowed.has(origin)) ||
    generic.media.some((item) => !allowed.has(assertPublicHttpUrl(item.sourceUrl).origin))
  )
    throw new ServiceError(
      "conflict",
      "The generic preview no longer matches its approved media origins.",
    );
  return generic;
}

export async function archiveCommitSource(
  run: typeof importRuns.$inferSelect,
  ctx: ServiceContext,
) {
  const plan = staticArchivePlan(run.preview);
  if (!plan) return undefined;
  const binding = z
    .object({ source: retainedImportSourceSchema, previewDigest: z.string() })
    .safeParse(checkpointOf(run.checkpoint).archiveSource);
  const batch = currentImportBatch(run.id);
  const parent = await importBatchSourceOwner(ctx, run);
  const active = parent && retainedSourceFromRun(parent);
  if (
    !binding.success ||
    !active ||
    active.runId !== (batch?.rootId ?? run.id) ||
    !(batch
      ? sameRetainedOriginal(active, binding.data.source)
      : archivePreviewDigest(active) === archivePreviewDigest(binding.data.source)) ||
    binding.data.previewDigest !== archivePreviewDigest(run.preview)
  )
    throw new ServiceError(
      "conflict",
      "The archive preview no longer matches its retained private source.",
    );
  const completedKeys = [
    ...mediaRecordsFrom(run.checkpoint),
    ...(await importBatchSharedMedia(ctx)),
  ]
    .filter((record) => record.assetId)
    .map((record) => record.key);
  if (batch?.kind === "media") {
    if (plan.media.length !== 1)
      throw new ServiceError(
        "conflict",
        "Restore one original archive file in its bounded graph phase.",
      );
    const [graph] = await ctx.tx
      .select()
      .from(importSourceGraphs)
      .where(
        and(eq(importSourceGraphs.id, batch.graphId), eq(importSourceGraphs.runId, batch.rootId)),
      )
      .limit(1);
    const rows = await ctx.tx
      .select({ planned: importSourceMedia.planned })
      .from(importSourceMedia)
      .where(
        and(
          eq(importSourceMedia.graphId, batch.graphId),
          eq(importSourceMedia.key, plan.media[0]!.key),
        ),
      );
    if (!graph || rows.length !== 1)
      throw new ServiceError(
        "conflict",
        "The original archive media phase lost its reviewed graph.",
      );
    return {
      source: active,
      plan,
      previewDigest: binding.data.previewDigest,
      completedKeys,
      graph: {
        header: archiveGraphHeaderSchema.parse(graph.headerMetadata),
        media: rows.map((row) => graphMediaPlanSchema.parse(row.planned)),
      },
    };
  }
  return { source: active, plan, previewDigest: binding.data.previewDigest, completedKeys };
}

/** The read half of a commit: what still has to be fetched. */
export const commitSource = defineService({
  name: "imports.commitSource",
  orchestratedBy: "imports.commit",
  summary: "List the media a previewed import still has to fetch.",
  kind: "query",
  permission: "scoped",
  external: false,
  input: z.object({ id: z.string().uuid() }),
  output: z.object({
    media: z.array(mediaToFetch),
    delayMs: z.number().int().nonnegative(),
    previewDigest: z.string(),
    archive: archiveCommitSourceSchema.optional(),
    generic: genericPlanSchema.optional(),
    sourceGraph: z.boolean().default(false),
    httpSourceGraph: z.boolean().default(false),
    completed: runRow.optional(),
  }),
  handler: async (input, ctx) => {
    await lockImportBatchParent(ctx, input.id);
    const [run] = await ctx.tx
      .select()
      .from(importRuns)
      .where(eq(importRuns.id, input.id))
      .limit(1);
    if (!run) throw new ServiceError("not_found", "No such import run.");
    assertImportBatchAccess(run);
    const previewDigest = archivePreviewDigest(run.preview);
    if (["committed", "reconciled", "published"].includes(run.status))
      return { media: [], delayMs: 0, previewDigest, completed: run };
    if (checkpointOf(run.checkpoint).sourceGraph)
      return {
        media: [],
        delayMs: 0,
        previewDigest,
        sourceGraph: true,
        httpSourceGraph: Boolean(checkpointOf(run.checkpoint).sourceCrawl),
      };
    assertNoPendingSourceUpload(run);
    if (run.status !== "previewed") {
      throw new ServiceError("conflict", "Preview the import before committing it.");
    }
    const wordpress = wordpressPreview(run.preview);
    const generic = genericCommitPlan(run);
    if (generic?.report.sourceWarnings.some((warning) => warning.code === "discovery-only"))
      throw new ServiceError(
        "validation",
        "This sitemap contains addresses without their page content. Read its public source URL before committing these pages.",
      );
    const archive = await archiveCommitSource(run, ctx);
    if (run.kind === "archive" && !archive)
      throw new ServiceError(
        "conflict",
        "Upload and preview a ZIP before committing this archive import.",
      );
    const done = new Set(
      [...mediaRecordsFrom(run.checkpoint), ...(await importBatchSharedMedia(ctx))]
        .filter((record) => record.assetId)
        .map((record) => record.key),
    );
    return {
      previewDigest,
      archive,
      generic: generic ?? undefined,
      media: (generic?.media ?? wordpress?.media ?? [])
        .filter((media) => !done.has(media.key))
        .map((media) => ({
          key: media.key,
          sourceUrl: media.sourceUrl,
          filename: media.filename,
          altText: media.altText,
          ...("wpId" in media && typeof media.wpId === "string" ? { wpId: media.wpId } : {}),
        })),
      delayMs: Math.ceil(1000 / DEFAULT_IMPORTER_LIMITS.requestsPerSecond),
    };
  },
});

/** One fetched (or refused) file, recorded so a retried commit resumes. */
export const recordImportMedia = defineService({
  name: "imports.recordMedia",
  orchestratedBy: "imports.commit",
  summary: "Record one media file fetched for an import run.",
  kind: "mutation",
  permission: "scoped",
  external: false,
  input: z.object({
    id: z.string().uuid(),
    key: z.string().min(1),
    assetId: z.string().uuid().optional(),
    error: z.string().max(500).optional(),
    previewDigest: z.string().regex(/^[a-f0-9]{64}$/),
    claimToken: z.uuid(),
  }),
  output: z.object({ ok: z.literal(true) }),
  handler: async (input, ctx) => {
    await lockImportBatchParent(ctx, input.id);
    const [run] = await ctx.tx
      .select()
      .from(importRuns)
      .where(eq(importRuns.id, input.id))
      .limit(1)
      .for("update");
    if (!run) throw new ServiceError("not_found", "No such import run.");
    if (run.status !== "previewed") {
      throw new ServiceError("conflict", "This import is no longer waiting to be committed.");
    }
    if (archivePreviewDigest(run.preview) !== input.previewDigest)
      throw new ServiceError(
        "conflict",
        "The source preview changed while this file was being fetched.",
      );
    const planned = (
      staticArchivePlan(run.preview)?.media ??
      genericPreview(run.preview)?.media ??
      wordpressPreview(run.preview)?.media
    )?.find((media) => media.key === input.key);
    if (!planned) throw new ServiceError("validation", "That file is not part of this import.");
    const allRecords = mediaRecordsFrom(run.checkpoint);
    if (allRecords.some((record) => record.key === input.key && record.assetId))
      return { ok: true as const };
    const mediaClaims = z
      .array(z.object({ key: z.string(), token: z.uuid() }).passthrough())
      .parse(checkpointOf(run.checkpoint).mediaClaims ?? []);
    if (!mediaClaims.some((claim) => claim.key === input.key && claim.token === input.claimToken))
      throw new ServiceError("conflict", "This import file claim was replaced.");
    const records = allRecords.filter((record) => record.key !== input.key);
    await recordImportBatchMedia(ctx, input.key, { assetId: input.assetId, error: input.error });
    records.push({
      key: input.key,
      sourceUrl: planned.sourceUrl,
      ...(input.assetId
        ? { assetId: input.assetId }
        : { error: input.error ?? "The file could not be fetched." }),
    });
    await ctx.tx
      .update(importRuns)
      .set({
        checkpoint: {
          ...checkpointOf(run.checkpoint),
          media: records,
          mediaClaims: mediaClaims.filter((claim) => claim.key !== input.key),
        },
      })
      .where(eq(importRuns.id, run.id));
    ctx.setSubject("import_run", run.id);
    return { ok: true as const };
  },
});

export function fetchFailure(error: unknown): string {
  if (error instanceof PinnedDownloadError) {
    return error.code === "too_large"
      ? `The file is larger than ${WORDPRESS_MEDIA_LIMITS.maxBytesPerFile / 1024 / 1024} MB.`
      : error.code === "timeout"
        ? "The download timed out."
        : "The file could not be reached.";
  }
  if (error instanceof ServiceError) return error.message.slice(0, 500);
  if (
    error instanceof Error &&
    /prohibited network address|not resolve|returned no addresses|not allowed|public/i.test(
      error.message,
    )
  ) {
    return "The file is not on a public address.";
  }
  return "The file could not be fetched.";
}

/**
 * Download one file through the address-pinned transport and hand it to the
 * ordinary media upload, which validates type and size by content, scans it
 * and builds the AVIF/WebP renditions.
 */
export async function fetchImportMedia(
  item: z.infer<typeof mediaToFetch>,
  actor: Actor,
  claim: { id: string; previewDigest: string; token: string },
  generic?: Map<string, string>,
): Promise<{ assetId: string } | { error: string }> {
  let uploadStarted = false;
  try {
    const target = assertPublicHttpUrl(item.sourceUrl);
    if (
      generic &&
      (!generic.has(target.origin) ||
        robotsDisallow(generic.get(target.origin)!, `${target.pathname}${target.search}`))
    )
      return { error: "The approved media origin or its current robots policy blocks this file." };
    const downloaded = await getPinnedBytes(item.sourceUrl, {
      maxBytes: WORDPRESS_MEDIA_LIMITS.maxBytesPerFile,
      timeoutMs: WORDPRESS_MEDIA_LIMITS.timeoutMs,
      allowLocal: false,
      headers: {
        accept: "image/avif,image/webp,image/*,video/*,audio/*,application/pdf;q=0.8,*/*;q=0.1",
        ...(generic
          ? { "User-Agent": "Freeholder-Importer/1.0", "Accept-Encoding": "identity" }
          : {}),
      },
    });
    if (downloaded.status < 200 || downloaded.status >= 300) {
      return { error: `The old site answered HTTP ${downloaded.status}.` };
    }
    if (downloaded.bytes.byteLength === 0) return { error: "The old site sent an empty file." };
    const receipt = await bindImportMediaBytes.call(
      {
        runId: claim.id,
        key: item.key,
        token: claim.token,
        previewDigest: claim.previewDigest,
        digest: createHash("sha256").update(downloaded.bytes).digest("hex"),
        bytes: downloaded.bytes.byteLength,
      },
      actor,
    );
    uploadStarted = true;
    const asset = await uploadAsset.call(
      {
        filename: generic ? importedMediaFilename(item.filename, downloaded.bytes) : item.filename,
        // The bytes decide the type; a server's Content-Type is not trusted.
        contentType: "application/octet-stream",
        bytes: downloaded.bytes,
        importReceipt: receipt,
        altText: item.altText,
        source: "import",
        provenance: {
          ...(item.sourceUrl.length <= 2_048 ? { sourceUrl: item.sourceUrl } : {}),
          note: item.wpId
            ? `WordPress attachment ${item.wpId}`
            : generic
              ? "Generic site import"
              : "WordPress import",
        },
        metadata: {},
      },
      actor,
    );
    return { assetId: asset.id };
  } catch (error) {
    if (
      uploadStarted &&
      !(
        error instanceof ServiceError &&
        ["validation", "permission", "not_found", "conflict"].includes(error.code)
      )
    )
      throw error;
    return { error: fetchFailure(error) };
  }
}

export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type Placement = {
  page: PreviewPage;
  slug: string;
  action: "create" | "replace" | "keep";
  current?: CmsPageRef;
};

export function chooseMenu(menus: ResolvedMenu[]): ResolvedMenu | undefined {
  const usable = menus.filter((menu) => menu.links.length > 0);
  return (
    usable.find((menu) => /primary|main|header|top|nav/i.test(`${menu.slug} ${menu.name}`)) ??
    [...usable].sort((a, b) => b.links.length - a.links.length)[0]
  );
}

/** The write half of a commit: one transaction for pages, redirects and report. */
export const pendingBlogPost = z.object({
  pageId: uuid,
  key: z.string(),
  meta: z.record(z.string(), z.unknown()),
  comments: z.array(
    z.object({
      id: z.string(),
      parentId: z.string().optional(),
      name: z.string(),
      email: z.string().nullable(),
      contactId: uuid.optional(),
      body: z.string(),
      status: z.enum(["pending", "approved", "spam", "trash"]),
      createdAt: z.string().optional(),
    }),
  ),
});

export async function importPostComments(
  ctx: ServiceContext,
  runId: string,
  pageId: string,
  key: string,
  entries: WordpressComment[],
): Promise<number> {
  const remaining = [...entries],
    ids = new Map<string, string>();
  for (let pass = 0; remaining.length && pass <= entries.length; pass += 1) {
    for (let index = remaining.length - 1; index >= 0; index -= 1) {
      const comment = remaining[index]!;
      if (comment.parentId && remaining.some((parent) => parent.id === comment.parentId)) continue;
      const saved = z.object({ id: uuid }).parse(
        await callImportService(ctx, getService("cms.importReaderComment"), {
          runId,
          externalId: `${key}:${comment.id}`,
          pageId,
          parentId: comment.parentId ? (ids.get(comment.parentId) ?? null) : null,
          name: comment.name,
          email: comment.email,
          body: comment.body,
          status: comment.status,
          ...(comment.contactId ? { sourceContactId: comment.contactId } : {}),
          ...(comment.createdAt ? { createdAt: comment.createdAt } : {}),
        }),
      );
      ids.set(comment.id, saved.id);
      remaining.splice(index, 1);
    }
  }
  if (remaining.length)
    throw new ServiceError("validation", "The imported comment thread contains a cycle.");
  return entries.length;
}

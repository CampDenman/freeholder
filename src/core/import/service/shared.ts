// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { row, timestamp, uuid } from "@/core/contract";
import { getService, ServiceError, type ServiceContext } from "@/core/service";
import { navigationLinkSchema } from "@/modules/cms/navigation-schema";
import type { BlockNode } from "@/modules/cms/blocks/types";
import { callImportService } from "../batch-context";
import { toCmsSlug, type WordpressComment, type WordpressSeo } from "../wordpress";

const HTML_MARKUP_MAX = 20_000;

export const REPORT_LIST_MAX = 100;

export type PreviewPage = {
  url: string;
  slug: string;
  title: string;
  body: string;
  kind: "page" | "post";
  /** Unpublished or scheduled source content stays a draft at publish. */
  status?: "publish" | "draft";
  publishedAt?: string;
  modifiedAt?: string;
  redirectFrom?: string;
  seo?: WordpressSeo;
  author?: string;
  categories?: string[];
  tags?: string[];
  categorySlugs?: string[];
  tagSlugs?: string[];
  featuredMedia?: string;
  wpId?: string;
  comments?: number;
  readerComments?: WordpressComment[];
};

type ConflictDecision = {
  slug: string;
  resolution: "keep-existing" | "replace" | "rename";
  renamedSlug?: string;
};

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : undefined;
}

export function previewPages(preview: unknown): PreviewPage[] {
  if (!preview || typeof preview !== "object") return [];
  const pages = (preview as { pages?: unknown }).pages;
  if (!Array.isArray(pages)) return [];
  const out: PreviewPage[] = [];
  for (const page of pages) {
    if (!page || typeof page !== "object") continue;
    const row = page as Record<string, unknown>;
    if (typeof row.slug !== "string" || typeof row.title !== "string") continue;
    const seo =
      row.seo && typeof row.seo === "object" ? (row.seo as Record<string, unknown>) : undefined;
    out.push({
      url: typeof row.url === "string" ? row.url : "",
      slug: row.slug,
      title: row.title,
      body: typeof row.body === "string" ? row.body : "",
      kind: row.kind === "post" ? "post" : "page",
      status: row.status === "draft" ? "draft" : row.status === "publish" ? "publish" : undefined,
      publishedAt: optionalString(row.publishedAt),
      modifiedAt: optionalString(row.modifiedAt),
      redirectFrom: optionalString(row.redirectFrom),
      seo: seo
        ? {
            title: optionalString(seo.title),
            description: optionalString(seo.description),
            preserveTitle: seo.preserveTitle === true,
            preserveDescription: seo.preserveDescription === true,
            noindex: seo.noindex === true,
            nofollow: seo.nofollow === true,
            canonical: optionalString(seo.canonical),
            ogTitle: optionalString(seo.ogTitle),
            ogDescription: optionalString(seo.ogDescription),
            ogImage: optionalString(seo.ogImage),
          }
        : undefined,
      author: optionalString(row.author),
      categories: stringList(row.categories),
      tags: stringList(row.tags),
      categorySlugs: stringList(row.categorySlugs),
      tagSlugs: stringList(row.tagSlugs),
      featuredMedia: optionalString(row.featuredMedia),
      wpId: optionalString(row.wpId),
      comments: typeof row.comments === "number" ? row.comments : undefined,
      readerComments: Array.isArray(row.readerComments)
        ? (row.readerComments as WordpressComment[])
        : undefined,
    });
  }
  return out;
}

const plannedMediaSchema = z.object({
  key: z.string(),
  sourceUrl: z.string(),
  filename: z.string(),
  altText: z.string().optional(),
  caption: z.string().optional(),
  wpId: z.string().optional(),
  aliases: z.array(z.string()),
  referenced: z.boolean(),
});

const wordpressPreviewSchema = z.object({
  site: z.object({
    title: z.string(),
    url: z.string(),
    hosts: z.array(z.string()),
    basePath: z.string(),
  }),
  media: z.array(plannedMediaSchema),
  menus: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      items: z.array(
        z.object({
          label: z.string(),
          depth: z.number(),
          targetWpId: z.string().optional(),
          href: z.string().optional(),
          note: z.string().optional(),
          fragment: z.string().optional(),
        }),
      ),
    }),
  ),
  authors: z.array(
    z.object({
      login: z.string(),
      displayName: z.string().optional(),
      email: z.string().optional(),
      posts: z.number(),
    }),
  ),
  taxonomy: z.object({
    categories: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        posts: z.number(),
        parentSlug: z.string().optional(),
        description: z.string().optional(),
      }),
    ),
    tags: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        posts: z.number(),
        description: z.string().optional(),
      }),
    ),
  }),
  attachments: z
    .array(
      z.object({
        wpId: z.string().optional(),
        parentWpId: z.string().optional(),
        path: z.string().optional(),
      }),
    )
    .default([]),
  report: z.record(z.string(), z.unknown()),
});

type WordpressPreview = z.infer<typeof wordpressPreviewSchema>;

export function wordpressPreview(preview: unknown): WordpressPreview | null {
  if (!preview || typeof preview !== "object") return null;
  const parsed = wordpressPreviewSchema.safeParse((preview as { wordpress?: unknown }).wordpress);
  return parsed.success ? parsed.data : null;
}

const cmsPageRef = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  title: z.string(),
  blocks: z.unknown(),
  seo: z.unknown(),
  status: z.enum(["draft", "published"]),
  publishedAt: z.coerce.date().nullable().optional(),
  workingTitle: z.string().nullable().optional(),
  workingBlocks: z.unknown().optional(),
  workingSeo: z.unknown().optional(),
});

export type CmsPageRef = z.infer<typeof cmsPageRef>;

export function listedCmsPages(value: unknown): CmsPageRef[] {
  const parsed = z.array(cmsPageRef).safeParse(value);
  if (!parsed.success) {
    throw new ServiceError("internal", "cms.listPages returned an unexpected shape.");
  }
  return parsed.data;
}

export function createdCmsPage(value: unknown): { id: string; slug: string } {
  const parsed = cmsPageRef.pick({ id: true, slug: true }).safeParse(value);
  if (!parsed.success) {
    throw new ServiceError("internal", "cms.createPage returned an unexpected shape.");
  }
  return parsed.data;
}

export function conflictDecisions(value: unknown): Map<string, ConflictDecision> {
  const map = new Map<string, ConflictDecision>();
  if (!Array.isArray(value)) return map;
  for (const row of value) {
    if (!row || typeof row !== "object") continue;
    const item = row as Record<string, unknown>;
    if (typeof item.slug !== "string") continue;
    if (
      item.resolution !== "keep-existing" &&
      item.resolution !== "replace" &&
      item.resolution !== "rename"
    ) {
      continue;
    }
    const decision: ConflictDecision = {
      slug: item.slug,
      resolution: item.resolution,
      renamedSlug: typeof item.renamedSlug === "string" ? item.renamedSlug : undefined,
    };
    map.set(item.slug, decision);
    map.set(cmsSlug(item.slug), decision);
  }
  return map;
}

export function stringIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

export function checkpointOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}

export function pageIdsFrom(checkpoint: unknown): string[] {
  return stringIds(checkpointOf(checkpoint).pageIds);
}

export function createdPageIdsFrom(checkpoint: unknown): string[] {
  const created = stringIds(checkpointOf(checkpoint).createdPageIds);
  if (created.length > 0) return created;
  const replaced = new Set(replacedPagesFrom(checkpoint).map((page) => page.id));
  return pageIdsFrom(checkpoint).filter((id) => !replaced.has(id));
}

export function replacedPagesFrom(checkpoint: unknown): CmsPageRef[] {
  const parsed = z.array(cmsPageRef).safeParse(checkpointOf(checkpoint).replacedPages);
  return parsed.success ? parsed.data : [];
}

const mediaRecordSchema = z.object({
  key: z.string(),
  sourceUrl: z.string(),
  assetId: z.string().uuid().optional(),
  error: z.string().optional(),
});

type MediaRecord = z.infer<typeof mediaRecordSchema>;

export function mediaRecordsFrom(checkpoint: unknown): MediaRecord[] {
  const parsed = z.array(mediaRecordSchema).safeParse(checkpointOf(checkpoint).media);
  return parsed.success ? parsed.data : [];
}

export const redirectSnapshot = z.object({
  fromPath: z.string(),
  toPath: z.string(),
  status: z.enum(["301", "302"]),
  locale: z.string(),
  source: z.string(),
});

export const navAppliedSchema = z.object({
  key: z.string(),
  locale: z.string(),
  menu: z.string(),
  blockId: z.string().optional(),
  links: z.array(navigationLinkSchema),
});

export const resolvedMenusSchema = z.array(
  z.object({
    slug: z.string(),
    name: z.string(),
    links: z.array(navigationLinkSchema),
    nested: z.number(),
    unresolved: z.number(),
  }),
);

export type ResolvedMenu = z.infer<typeof resolvedMenusSchema>[number];

export function withImportPages(
  checkpoint: unknown,
  createdPageIds: string[],
  replacedPages: CmsPageRef[],
): Record<string, unknown> {
  const previous = checkpointOf(checkpoint);
  previous.createdPageIds = createdPageIds;
  previous.replacedPages = replacedPages;
  previous.pageIds = [...createdPageIds, ...replacedPages.map((page) => page.id)];
  return previous;
}

/** Empty stays empty: that is the CMS home page, not `/page`. */
export function cmsSlug(value: string): string {
  return toCmsSlug(value);
}

export async function restoreReplacedPage(
  ctx: ServiceContext,
  snapshot: CmsPageRef,
): Promise<void> {
  let current: CmsPageRef;
  try {
    current = cmsPageRef.parse(
      await callImportService(ctx, getService("cms.getPage"), { id: snapshot.id }),
    );
  } catch (error) {
    if (error instanceof ServiceError && error.code === "not_found") return;
    throw error;
  }
  if (current.status === "published" && snapshot.status === "draft") {
    await callImportService(ctx, getService("cms.publishPage"), {
      id: snapshot.id,
      published: false,
    });
  }
  await callImportService(ctx, getService("cms.updatePage"), {
    id: snapshot.id,
    title: snapshot.title,
    blocks: snapshot.blocks,
    seo: snapshot.seo ?? {},
  });
  if (snapshot.status === "published") {
    await callImportService(ctx, getService("cms.publishPage"), {
      id: snapshot.id,
      published: true,
      ...(snapshot.publishedAt ? { publishedAt: snapshot.publishedAt.toISOString() } : {}),
    });
    if (
      snapshot.workingTitle != null ||
      snapshot.workingBlocks != null ||
      snapshot.workingSeo != null
    ) {
      await callImportService(ctx, getService("cms.updatePage"), {
        id: snapshot.id,
        title: snapshot.workingTitle ?? snapshot.title,
        blocks: snapshot.workingBlocks ?? snapshot.blocks,
        seo: snapshot.workingSeo ?? snapshot.seo ?? {},
      });
    }
  }
}

export function importedBlocks(slug: string, title: string, body: string) {
  const safe = slug.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "") || "page";
  const heading = {
    id: `import-${safe}-heading`,
    type: "heading",
    props: { text: title || slug || "Imported page", level: 1 as const, align: "start" as const },
  };
  const markup = body.trim().slice(0, HTML_MARKUP_MAX);
  if (!markup) return [heading];
  return [
    heading,
    {
      id: `import-${safe}-html`,
      type: "html",
      props: { markup },
    },
  ];
}

export function blogIndexBlock(id: string): BlockNode {
  return { id, type: "blogIndex", props: { prefix: "blog", limit: 12 } };
}

export const runRow = row({
  id: uuid,
  source: z.string(),
  status: z.enum([
    "discover",
    "mapped",
    "previewed",
    "committed",
    "reconciled",
    "published",
    "rolled_back",
    "failed",
  ]),
  checkpoint: z.unknown(),
  preview: z.unknown(),
  counts: z.unknown(),
  error: z.string().nullable(),
  createdBy: z.string(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

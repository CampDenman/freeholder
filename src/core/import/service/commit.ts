// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { uuid } from "@/core/contract";
import { defineOrchestratedService, defineService, getService, ServiceError } from "@/core/service";
import { importRuns } from "@/core/plugins/schema";
import { getPinnedBytes } from "@/core/http/pinned-download";
import { uploadAsset } from "@/core/media/service";
import type { NavigationLink } from "@/modules/cms/navigation-tree";
import { assertPublicHttpUrl } from "../contract";
import { assertNoPendingSourceUpload } from "../source-lifecycle";
import { assertLegacyReaderSafety, publicImportRun, stripReaderCopies } from "../privacy";
import { archiveSourcePath, staticArchivePlan } from "../archive-plan";
import { archiveBodyToBlocks, type ArchiveMediaMatch } from "../archive-content";
import { archiveRangeSource } from "../archive-source";
import { restoreStaticArchive } from "../archive-commit";
import { restoreArchiveGraphMedia } from "../archive-graph-batches";
import type { ArchiveAsset } from "../archive";
import { safeImportHref } from "../content-links";
import { genericQuerylessCanonicals, genericSourceQuery } from "../generic-plan";
import { readRetainedSourceChunk, releaseImportSources } from "../retained-source";
import { bindImportMediaBytes, claimImportMedia } from "../media-receipts";
import {
  callImportService,
  currentImportBatch,
  importBatchTargets,
  importBatchSharedMedia,
  lockImportBatchParent,
  recordImportBatchTarget,
} from "../batch-context";
import { advanceGraphCommit } from "../graph-batches";
import { importGraphVersionSchema } from "../graph-version";
import {
  toCmsSlug,
  wordpressBodyToBlocks,
  wordpressPath,
  type ImageMatch,
  type WordpressSeo,
} from "../wordpress";
import {
  type CmsPageRef,
  REPORT_LIST_MAX,
  type ResolvedMenu,
  blogIndexBlock,
  checkpointOf,
  cmsSlug,
  conflictDecisions,
  createdCmsPage,
  importedBlocks,
  listedCmsPages,
  mediaRecordsFrom,
  previewPages,
  redirectSnapshot,
  runRow,
  withImportPages,
  wordpressPreview,
} from "./shared";
import type {
  pendingBlogPost} from "./commit-helpers";
import {
  type Placement,
  archiveCommitSource,
  commitSource,
  fetchFailure,
  fetchImportMedia,
  genericCommitPlan,
  importPostComments,
  pause,
  recordImportMedia,
} from "./commit-helpers";

export const commitApply = defineService({
  name: "imports.commitApply",
  orchestratedBy: "imports.commit",
  summary: "Write a previewed import into the CMS as drafts, with redirects and a report.",
  kind: "mutation",
  permission: "scoped",
  external: false,
  input: z.object({ id: z.string().uuid() }),
  output: runRow,
  handler: async (input, ctx) => {
    await lockImportBatchParent(ctx, input.id);
    const [before] = await ctx.tx
      .select()
      .from(importRuns)
      .where(eq(importRuns.id, input.id))
      .limit(1)
      .for("update");
    if (!before) throw new ServiceError("not_found", "No such import run.");
    assertNoPendingSourceUpload(before);
    if (before.status !== "previewed") {
      throw new ServiceError("conflict", "Preview the import before committing it.");
    }
    await assertLegacyReaderSafety(ctx.tx, before);
    const staged = previewPages(before.preview);
    const wordpress = wordpressPreview(before.preview);
    const archive = staticArchivePlan(before.preview);
    const generic = genericCommitPlan(before);
    const nonWordpress = archive ?? generic;
    if (archive) await archiveCommitSource(before, ctx);
    const typedContent = Boolean(wordpress || nonWordpress);
    const decisions = conflictDecisions(before.conflicts);
    const candidateSlugs = [
      ...new Set([
        ...staged.map((page) => cmsSlug(page.slug)),
        ...(currentImportBatch(before.id)
          ? staged.flatMap((page) =>
              page.redirectFrom && page.redirectFrom.length <= 2_048 ? [page.redirectFrom] : [],
            )
          : []),
        ...[...decisions.values()].flatMap((decision) =>
          decision.renamedSlug ? [cmsSlug(decision.renamedSlug)] : [],
        ),
        "blog",
        "",
      ]),
    ];
    const existing = listedCmsPages(
      await callImportService(
        ctx,
        getService("cms.listPages"),
        currentImportBatch(before.id) ? { slugs: candidateSlugs } : {},
      ),
    );
    const bySlug = new Map(existing.map((page) => [page.slug, page]));
    const used = new Set(bySlug.keys());

    // Where each staged item lands, after the owner's conflict decisions.
    const placements: Placement[] = [];
    for (const page of staged) {
      let slug = cmsSlug(page.slug);
      const decision = decisions.get(slug) ?? decisions.get(page.slug);
      if (bySlug.has(slug) && decision?.resolution === "keep-existing") {
        placements.push({ page, slug, action: "keep" });
        continue;
      }
      if (bySlug.has(slug) && decision?.resolution === "rename") {
        slug = cmsSlug(decision.renamedSlug?.trim() || `${page.slug}-imported`);
      }
      if (bySlug.has(slug) && decision?.resolution === "replace") {
        if (
          (wordpress || generic) &&
          page.status === "draft" &&
          bySlug.get(slug)!.status === "published"
        )
          throw new ServiceError(
            "conflict",
            wordpress
              ? "A WordPress draft cannot replace a live page. Rename the imported draft or keep the live page."
              : "An unpublished source item cannot replace a live page. Rename the imported draft or keep the live page.",
          );
        placements.push({ page, slug, action: "replace", current: bySlug.get(slug)! });
        continue;
      }
      if (used.has(slug)) {
        throw new ServiceError(
          "conflict",
          slug === ""
            ? "There is already a home page. Review conflicts before committing."
            : `Another page already lives at /${slug}. Review conflicts before committing.`,
        );
      }
      used.add(slug);
      placements.push({ page, slug, action: "create" });
    }
    const written = placements.filter((placement) => placement.action !== "keep");
    // Real blog records, shared by owner screens, the API and the public archives.
    const blogSource = `import:${before.id}`;
    const authorIds = new Map<string, string>();
    const categoryIds = new Map<string, string>();
    const tagIds = new Map<string, string>();
    const categoryPaths = new Map<string, string>();
    const archiveAliases: Array<{ fromPath: string; toPath: string }> = [];
    const postSnapshots: unknown[] = [];
    const pendingBlogPosts: z.infer<typeof pendingBlogPost>[] = [];
    const directoryRows = z.array(
      z.object({ id: z.string(), slug: z.string(), email: z.string().nullable().optional() }),
    );
    if (wordpress) {
      const existingAuthors = directoryRows.element
        .extend({ path: z.string() })
        .array()
        .parse(await callImportService(ctx, getService("cms.listAuthors"), {}));
      for (const author of wordpress.authors) {
        const slug = toCmsSlug(author.login).replaceAll("/", "-") || "author";
        const existing = existingAuthors.find(
          (row) =>
            row.slug === slug ||
            (author.email && row.email?.toLowerCase() === author.email.toLowerCase()),
        );
        const saved =
          existing ??
          z.object({ id: z.string() }).parse(
            await callImportService(ctx, getService("cms.saveAuthor"), {
              name: author.displayName || author.login,
              slug,
              email: author.email ?? null,
              path: `author/${slug}`,
              source: blogSource,
            }),
          );
        authorIds.set(author.login, saved.id);
        if (existing && existing.path !== `author/${slug}`)
          archiveAliases.push({ fromPath: `author/${slug}`, toPath: existing.path });
      }
      const existingTerms = z
        .array(
          z.object({ id: z.string(), slug: z.string(), taxonomy: z.string(), path: z.string() }),
        )
        .parse(await callImportService(ctx, getService("cms.listTerms"), {}));
      for (const taxonomy of ["category", "tag"] as const) {
        const items =
          taxonomy === "category" ? wordpress.taxonomy.categories : wordpress.taxonomy.tags;
        const ids = taxonomy === "category" ? categoryIds : tagIds;
        const remaining = [...items];
        for (let pass = 0; remaining.length && pass <= items.length; pass += 1) {
          for (let index = remaining.length - 1; index >= 0; index -= 1) {
            const term = remaining[index]!;
            const parentSlug =
              taxonomy === "category" ? (term as { parentSlug?: string }).parentSlug : undefined;
            if (parentSlug && items.some((row) => row.slug === parentSlug) && !ids.has(parentSlug))
              continue;
            const slug = toCmsSlug(term.slug).replaceAll("/", "-");
            const path =
              parentSlug && categoryPaths.has(parentSlug)
                ? `${categoryPaths.get(parentSlug)}/${slug}`
                : `${taxonomy}/${slug}`;
            const existing = existingTerms.find(
              (row) => row.taxonomy === taxonomy && row.slug === slug,
            );
            const saved =
              existing ??
              z.object({ id: z.string() }).parse(
                await callImportService(ctx, getService("cms.saveTerm"), {
                  taxonomy,
                  name: term.name || slug,
                  slug,
                  description: term.description ?? null,
                  parentId: parentSlug ? (ids.get(parentSlug) ?? null) : null,
                  // WordPress archive addresses are kept, independent of Freeholder's defaults.
                  path,
                  source: blogSource,
                }),
              );
            ids.set(term.slug, saved.id);
            if (taxonomy === "category") categoryPaths.set(term.slug, path);
            if (existing && existing.path !== path)
              archiveAliases.push({ fromPath: path, toPath: existing.path });
            remaining.splice(index, 1);
          }
        }
        if (remaining.length)
          throw new ServiceError(
            "validation",
            "The imported category hierarchy contains a cycle. Correct the export before committing.",
          );
      }
    }

    // Typed bodies share media/link conversion, without inventing WordPress
    // author, taxonomy, feed, query-ID or comment records for a static export.
    const ownedRecords = mediaRecordsFrom(before.checkpoint);
    const sharedRecords = (await importBatchSharedMedia(ctx)).filter((record) =>
      (nonWordpress?.media ?? wordpress?.media)?.some((media) => media.key === record.key),
    );
    for (const record of sharedRecords) {
      if (!record.assetId)
        throw new ServiceError(
          "conflict",
          "Finish restoring the shared source media before creating page drafts.",
        );
      const asset = z
        .object({ status: z.string() })
        .parse(await callImportService(ctx, getService("media.get"), { id: record.assetId }));
      if (asset.status !== "ready")
        throw new ServiceError("conflict", "A shared source file is no longer ready.");
    }
    const records = [...ownedRecords, ...sharedRecords];
    const assetByKey = new Map(
      records.filter((record) => record.assetId).map((record) => [record.key, record.assetId!]),
    );
    const archiveAssets = new Map<string, ArchiveMediaMatch>();
    if (nonWordpress) {
      for (const media of nonWordpress.media) {
        const assetId = assetByKey.get(media.key);
        if (!assetId)
          throw new ServiceError(
            "conflict",
            "A source file has not been imported. Retry the commit before publishing pages.",
          );
        const asset = z
          .object({
            id: uuid,
            kind: z.enum(["image", "video", "audio", "doc"]),
            filename: z.string(),
            status: z.string(),
          })
          .parse(await callImportService(ctx, getService("media.get"), { id: assetId }));
        if (asset.status !== "ready")
          throw new ServiceError(
            "conflict",
            "A source file is not ready. Resolve its media warning before committing the pages.",
          );
        archiveAssets.set(asset.id, {
          assetId: asset.id,
          kind: asset.kind,
          filename: asset.filename,
        });
      }
    }
    const plannedMedia = nonWordpress?.media ?? wordpress?.media ?? [];
    const keyByAlias = new Map<string, string>();
    const keyByWpId = new Map<string, string>();
    for (const media of plannedMedia) {
      for (const alias of media.aliases)
        if (!keyByAlias.has(alias)) keyByAlias.set(alias, media.key);
      if ("wpId" in media && typeof media.wpId === "string") keyByWpId.set(media.wpId, media.key);
    }
    const altByKey = new Map(plannedMedia.map((media) => [media.key, media.altText]));
    const hosts = nonWordpress?.site.hosts ?? wordpress?.site.hosts ?? [];
    const basePath = nonWordpress?.site.basePath ?? wordpress?.site.basePath ?? "";
    const resolveMediaKey = (src: string, wpId?: string): string | undefined => {
      if (wpId && keyByWpId.has(wpId)) return keyByWpId.get(wpId);
      let key: string | undefined;
      try {
        const parsed = new URL(src, `https://${hosts[0] ?? "invalid.invalid"}/`);
        if (nonWordpress && (parsed.username || parsed.password)) return undefined;
        if (generic) {
          parsed.hash = "";
          return keyByAlias.get(parsed.href);
        }
        if (archive && parsed.origin !== new URL(archive.site.url).origin) return undefined;
        const base = `${parsed.host.toLowerCase()}${parsed.pathname}`;
        if (archive) return keyByAlias.get(base);
        const sized = base.replace(/-\d+x\d+(\.[a-z0-9]+)$/i, "$1");
        for (const alias of [
          base,
          sized,
          sized.replace(/-(?:scaled|rotated)(\.[a-z0-9]+)$/i, "$1"),
        ]) {
          key ??= keyByAlias.get(alias);
        }
      } catch {
        return undefined;
      }
      return key;
    };
    const resolveImage = (src: string, wpId?: string): ImageMatch | null => {
      const key = resolveMediaKey(src, wpId);
      const assetId = key ? assetByKey.get(key) : undefined;
      if (nonWordpress && assetId && archiveAssets.get(assetId)?.kind !== "image") return null;
      return assetId ? { assetId, alt: key ? altByKey.get(key) : undefined } : null;
    };
    const globalTargets = await importBatchTargets(ctx);
    const linkMap = new Map<string, string>([
      ...globalTargets.flatMap((target) =>
        target.sourcePath !== undefined ? [[target.sourcePath, target.targetSlug] as const] : [],
      ),
      ...archiveAliases.map((alias) => [alias.fromPath, alias.toPath] as const),
    ]);
    const querylessCanonicals = generic ? genericQuerylessCanonicals(staged) : new Set<string>();
    const linksByQueryAddress = new Map<string, { slug: string; preserveQuery: boolean }>();
    for (const { page, slug } of placements) {
      const path = nonWordpress
        ? archiveSourcePath(page.url, nonWordpress.site)
        : wordpressPath(page.url, hosts, basePath);
      if (generic && path !== null) {
        const source = new URL(page.url, generic.site.url);
        const query = genericSourceQuery(source);
        if (query) {
          const preserveQuery = querylessCanonicals.has(page.url);
          linksByQueryAddress.set(path + query, { slug, preserveQuery });
          if (!preserveQuery) continue;
        }
      }
      if (page.redirectFrom) linkMap.set(page.redirectFrom, slug);
      if (path !== null) linkMap.set(path, slug);
    }
    const rewriteHref = (href: string): string => {
      if (!typedContent) return href;
      if (
        !safeImportHref(
          href,
          nonWordpress?.site.url ?? wordpress?.site.url ?? "https://invalid.invalid/",
        )
      )
        return "";
      if (nonWordpress) {
        const mediaKey = resolveMediaKey(href);
        const assetId = mediaKey ? assetByKey.get(mediaKey) : undefined;
        if (assetId) return `/media/download/${assetId}`;
      }
      const path = nonWordpress
        ? archiveSourcePath(href, nonWordpress.site)
        : wordpressPath(href, hosts, basePath);
      if (path === null) return href;
      let hash = "";
      let search = "";
      try {
        const url = new URL(
          href,
          nonWordpress?.site.url ?? `https://${hosts[0] ?? "invalid.invalid"}/`,
        );
        hash = url.hash;
        if (generic) {
          const query = genericSourceQuery(url);
          if (query) {
            const target = linksByQueryAddress.get(path + query);
            return target === undefined
              ? href
              : `/${target.slug}${target.preserveQuery ? query : ""}${hash}`;
          }
        }
        if (nonWordpress) search = url.search;
      } catch {
        /* keep no fragment */
      }
      const mapped = linkMap.get(path);
      if (nonWordpress && mapped === undefined) return href;
      return `/${mapped ?? path}${search}${hash}`;
    };
    const hasPosts = written.some((placement) => placement.page.kind === "post");

    const createdPageIds: string[] = [];
    const replacedPages: CmsPageRef[] = [];
    const draftPageIds: string[] = [];
    const publishedAt: Record<string, string> = {};
    const skippedPages: Array<{ url: string; slug: string; reason: string }> = [];
    const unresolvedImages: string[] = [];
    const slugByWpId = new Map<string, string>(
      globalTargets.flatMap((target) =>
        target.wpId ? [[target.wpId, target.targetSlug] as const] : [],
      ),
    );
    let droppedEmbeds = 0;
    let flattenedHtml = 0;
    let posts = 0;
    let commentsImported = 0;
    const landed: Placement[] = [];

    for (const placement of placements) {
      const { page, slug } = placement;
      if (placement.action === "keep") {
        if (page.wpId) slugByWpId.set(page.wpId, slug);
        const current = bySlug.get(slug);
        if (current) await recordImportBatchTarget(ctx, slug, current.id);
        continue;
      }
      let blocks: unknown[];
      let seo: WordpressSeo = {};
      if (typedContent) {
        const featuredKey = page.featuredMedia;
        const featuredAsset = featuredKey ? assetByKey.get(featuredKey) : undefined;
        const context = {
          slug,
          title: page.title,
          featured: featuredAsset
            ? { assetId: featuredAsset, alt: altByKey.get(featuredKey!) }
            : undefined,
          resolveImage,
          rewriteHref,
        };
        const converted = nonWordpress
          ? archiveBodyToBlocks(page.body, {
              ...context,
              resolveMedia(src) {
                const key = resolveMediaKey(src),
                  assetId = key ? assetByKey.get(key) : undefined;
                return assetId ? (archiveAssets.get(assetId) ?? null) : null;
              },
            })
          : wordpressBodyToBlocks(page.body, context);
        if (converted.overBudget) {
          if (nonWordpress) throw new ServiceError("validation", converted.overBudget);
          skippedPages.push({ url: page.url, slug, reason: converted.overBudget });
          continue;
        }
        blocks = converted.blocks;
        if (
          slug === "blog" &&
          hasPosts &&
          !converted.blocks.some((block) => block.type === "blogIndex")
        ) {
          blocks = [...converted.blocks, blogIndexBlock("import-blog-index")];
        }
        unresolvedImages.push(...converted.unresolvedImages);
        droppedEmbeds += converted.droppedEmbeds;
        flattenedHtml += converted.flattenedHtml;
        seo = Object.fromEntries(
          Object.entries(page.seo ?? {}).filter(
            ([, value]) => (typeof value === "string" && value !== "") || value === true,
          ),
        );
        if (seo.canonical) seo.canonical = rewriteHref(seo.canonical);
        page.seo = seo;
      } else {
        blocks = importedBlocks(slug, page.title, page.body);
      }
      let id: string;
      if (placement.action === "replace") {
        await callImportService(ctx, getService("cms.updatePage"), {
          id: placement.current!.id,
          title: page.title,
          blocks,
          ...(typedContent ? { seo } : {}),
        });
        replacedPages.push(placement.current!);
        id = placement.current!.id;
      } else {
        const created = createdCmsPage(
          await callImportService(ctx, getService("cms.createPage"), {
            slug,
            title: page.title || slug || "Imported page",
            blocks,
            seo,
          }),
        );
        createdPageIds.push(created.id);
        id = created.id;
      }
      if (page.status === "draft") draftPageIds.push(id);
      await recordImportBatchTarget(ctx, slug, id);
      if ((wordpress || generic) && placement.action === "replace") {
        postSnapshots.push(
          await callImportService(ctx, getService("cms.getPostMeta"), { pageId: id }),
        );
        if (page.kind !== "post") {
          const meta = { pageId: id, isPost: false };
          if (placement.current?.status === "published")
            pendingBlogPosts.push({ pageId: id, key: page.wpId ?? slug, meta, comments: [] });
          else await callImportService(ctx, getService("cms.setPostMeta"), meta);
        }
      }
      if ((wordpress || generic) && page.kind === "post") {
        const meta = {
          pageId: id,
          isPost: true,
          authorId: page.author ? (authorIds.get(page.author) ?? null) : null,
          categoryIds: (page.categorySlugs ?? []).flatMap((slug) =>
            categoryIds.has(slug) ? [categoryIds.get(slug)!] : [],
          ),
          tagIds: (page.tagSlugs ?? []).flatMap((slug) =>
            tagIds.has(slug) ? [tagIds.get(slug)!] : [],
          ),
          source: blogSource,
          sourceModifiedAt: page.modifiedAt,
        };
        if (placement.action === "replace" && placement.current?.status === "published") {
          pendingBlogPosts.push({
            pageId: id,
            key: page.wpId ?? slug,
            meta,
            comments: page.readerComments ?? [],
          });
        } else {
          await callImportService(ctx, getService("cms.setPostMeta"), meta);
          commentsImported += await importPostComments(
            ctx,
            before.id,
            id,
            page.wpId ?? slug,
            page.readerComments ?? [],
          );
        }
      }
      if (page.publishedAt) publishedAt[id] = page.publishedAt;
      if (page.kind === "post") posts += 1;
      if (page.wpId) slugByWpId.set(page.wpId, slug);
      landed.push(placement);
    }

    // The listing the posts belong to. Without it they exist but nothing lists them.
    let blogIndexPageId: string | undefined;
    if ((wordpress || generic) && posts > 0 && !used.has("blog") && !bySlug.has("blog")) {
      const created = createdCmsPage(
        await callImportService(ctx, getService("cms.createPage"), {
          slug: "blog",
          title: "Blog",
          blocks: [
            {
              id: "import-blog-heading",
              type: "heading",
              props: { text: "Blog", level: 1, align: "start" },
            },
            blogIndexBlock("import-blog-index"),
          ],
          seo: {},
        }),
      );
      createdPageIds.push(created.id);
      blogIndexPageId = created.id;
    }

    // Old permalinks that moved get a Redirect row; nothing existing is overwritten.
    const redirectIds: string[] = [];
    const displacedRedirects: Array<z.infer<typeof redirectSnapshot>> = [];
    const skippedRedirects: Array<{ fromPath: string; reason: string }> = [];
    if (typedContent) {
      const redirectLocale =
        z
          .object({ defaultLocale: z.string() })
          .nullable()
          .parse(await callImportService(ctx, getService("settings.getBusiness"), {}))
          ?.defaultLocale ?? "en";
      const existingRedirects = z
        .array(redirectSnapshot.extend({ id: z.string() }))
        .parse(await callImportService(ctx, getService("seo.listRedirects"), {}));
      const byFrom = new Map(
        existingRedirects.map((redirect) => [`${redirect.locale}:${redirect.fromPath}`, redirect]),
      );
      const livePaths = new Set([...bySlug.keys(), ...landed.map((placement) => placement.slug)]);
      for (const { page, slug } of landed) {
        // Older previews may include a path-only alias for a query address.
        // That alias cannot represent the page's source URL.
        if (
          generic &&
          !querylessCanonicals.has(page.url) &&
          genericSourceQuery(new URL(page.url, generic.site.url))
        )
          continue;
        const fromPath = page.redirectFrom?.replace(/^\/+|\/+$/g, "");
        if (!fromPath || fromPath === slug) continue;
        if (livePaths.has(fromPath)) {
          skippedRedirects.push({ fromPath, reason: "a page already lives there" });
          continue;
        }
        if (byFrom.has(`${redirectLocale}:${fromPath}`)) {
          skippedRedirects.push({ fromPath, reason: "an existing redirect was kept" });
          continue;
        }
        // seo.recordRedirect removes a redirect *from* the new page's path,
        // because the page now answers there. Keep it so rollback can restore it.
        const displaced = byFrom.get(`${redirectLocale}:${slug}`);
        if (displaced) {
          displacedRedirects.push(redirectSnapshot.parse(displaced));
          byFrom.delete(`${redirectLocale}:${slug}`);
        }
        const recorded = z.object({ id: z.string() }).parse(
          await callImportService(ctx, getService("seo.recordRedirect"), {
            fromPath,
            toPath: slug,
            locale: redirectLocale,
            source: "import",
          }),
        );
        redirectIds.push(recorded.id);
        byFrom.set(`${redirectLocale}:${fromPath}`, {
          id: recorded.id,
          fromPath,
          toPath: slug,
          status: "301",
          locale: redirectLocale,
          source: "import",
        });
      }
    }

    // Resolve and retain the source hierarchy. An unresolved ancestor never
    // accidentally attaches its child to the preceding owner's/root item.
    const menuIssues: Array<{ menu: string; label: string; reason: "target" | "private" }> = [];
    const menus: ResolvedMenu[] = (wordpress?.menus ?? []).map((menu) => {
      const links: NavigationLink[] = [];
      const ancestors: Array<NavigationLink | null> = [];
      let nested = 0,
        unresolved = 0;
      for (const [index, item] of menu.items.entries()) {
        if (item.depth > 0) nested += 1;
        const depth = Math.max(0, Math.min(4, Math.trunc(item.depth)));
        ancestors.length = Math.min(ancestors.length, depth);
        let href = item.targetWpId
          ? slugByWpId.has(item.targetWpId)
            ? `/${slugByWpId.get(item.targetWpId)}${item.fragment ?? ""}`
            : undefined
          : item.href;
        if (href && !item.targetWpId && !href.startsWith("#")) {
          const path = wordpressPath(href, hosts, basePath);
          if (path !== null) {
            const url = new URL(href, `https://${hosts[0] ?? "invalid.invalid"}/`);
            href = `/${linkMap.get(path) ?? path}${url.search}${url.hash}`;
          }
        }
        if (!href || !item.label.trim()) {
          unresolved += 1;
          ancestors[depth] = null;
          menuIssues.push({
            menu: menu.name,
            label: item.label.trim().slice(0, 80),
            reason: "target",
          });
          continue;
        }
        const actualDepth = ancestors.filter(Boolean).length;
        const id = `import-${before.id}-${createHash("sha256").update(`${menu.slug}:${index}`).digest("hex").slice(0, 16)}`;
        const link: NavigationLink = {
          id,
          label: item.label.trim().slice(0, 80),
          href,
          ...(actualDepth ? { depth: actualDepth } : {}),
        };
        links.push(link);
        ancestors[depth] = link;
      }
      return { slug: menu.slug, name: menu.name, links, nested, unresolved };
    });

    // Authors have no CMS field; match them to accounts for the record only.
    let accounts: Array<{ id: string; email: string }> = [];
    if (wordpress && wordpress.authors.some((author) => author.email)) {
      try {
        accounts = z
          .array(z.object({ id: z.string(), email: z.string() }))
          .parse(await callImportService(ctx, getService("roles.users"), {}));
      } catch (error) {
        if (!(error instanceof ServiceError) || error.code !== "permission") throw error;
      }
    }
    const authors = (wordpress?.authors ?? []).map((author) => ({
      login: author.login,
      displayName: author.displayName,
      posts: author.posts,
      userId: author.email
        ? accounts.find((account) => account.email.toLowerCase() === author.email!.toLowerCase())
            ?.id
        : undefined,
    }));

    const commentsStaged = pendingBlogPosts.reduce(
      (total, post) => total + post.comments.length,
      0,
    );
    const mediaImported = ownedRecords.filter((record) => record.assetId).length;
    const mediaFailures = records.filter((record) => !record.assetId);
    const report = wordpress
      ? {
          ...wordpress.report,
          skippedPages,
          skippedRedirects,
          unresolvedImages: [...new Set(unresolvedImages)].slice(0, REPORT_LIST_MAX),
          mediaFailures: mediaFailures
            .slice(0, REPORT_LIST_MAX)
            .map(({ sourceUrl, error }) => ({ sourceUrl, error })),
          droppedEmbeds,
          flattenedHtml,
          authors,
          taxonomy: wordpress.taxonomy,
          menus: menus.map(({ slug, name, links, nested, unresolved }) => ({
            slug,
            name,
            links: links.length,
            nested,
            unresolved,
          })),
          menuIssues: menuIssues.slice(0, REPORT_LIST_MAX),
          // Said out loud so nobody reads a silent zero as "done".
          notRecreated: [
            ...(Number((wordpress.report.comments as { total?: number } | undefined)?.total ?? 0) >
            commentsImported + commentsStaged
              ? [
                  "Unsupported comment types, comments on ordinary pages or skipped posts remain in the source export; counts.commentsSkipped reports the difference.",
                ]
              : []),
            ...(wordpress.attachments.some(
              (attachment) => !attachment.parentWpId || !slugByWpId.has(attachment.parentWpId),
            )
              ? ["Orphan attachment pages need an owner-selected destination."]
              : []),
            "WordPress /feed is already Freeholder’s member feed; root ?feed=rss2/atom/rss aliases use /feeds/blog.xml. Review this reserved-path collision before DNS cutover.",
            "WXR does not carry rendered hreflang or all plugin-generated metadata. Compare the source crawl with the destination before DNS cutover.",
          ],
          commentsImported,
          commentsStaged,
        }
      : archive
        ? {
            ...archive.report,
            sourceFormat: "static-archive",
            skippedPages,
            skippedRedirects,
            unresolvedImages: [
              ...new Set([...archive.report.unresolvedImages, ...unresolvedImages]),
            ].slice(0, REPORT_LIST_MAX),
            mediaFailures: mediaFailures
              .slice(0, REPORT_LIST_MAX)
              .map(({ sourceUrl, error }) => ({ sourceUrl, error })),
            droppedEmbeds,
            flattenedHtml,
          }
        : generic
          ? {
              ...generic.report,
              sourceFormat: "generic-site",
              skippedPages,
              skippedRedirects,
              unresolvedImages: [
                ...new Set([...generic.report.unresolvedMedia, ...unresolvedImages]),
              ].slice(0, REPORT_LIST_MAX),
              mediaFailures: mediaFailures
                .slice(0, REPORT_LIST_MAX)
                .map(({ sourceUrl, error }) => ({ sourceUrl, error })),
              droppedEmbeds,
              flattenedHtml,
            }
          : undefined;
    const counts = wordpress
      ? {
          pages: createdPageIds.length + replacedPages.length,
          posts,
          media: mediaImported,
          mediaFailed: mediaFailures.length,
          redirects: redirectIds.length,
          menus: menus.filter((menu) => menu.links.length > 0).length,
          menuWarnings:
            menuIssues.length +
            Object.entries(checkpointOf(wordpress.report.skipped))
              .filter(
                ([key, value]) =>
                  key.startsWith("menu ") && typeof value === "number" && Number.isFinite(value),
              )
              .reduce((total, [, value]) => total + Number(value), 0),
          categories: wordpress.taxonomy.categories.length,
          tags: wordpress.taxonomy.tags.length,
          authors: authors.length,
          commentsImported,
          commentsStaged,
          commentsSkipped: Math.max(
            0,
            Number((wordpress.report.comments as { total?: number } | undefined)?.total ?? 0) -
              commentsImported -
              commentsStaged,
          ),
          skippedPages: skippedPages.length,
        }
      : archive
        ? {
            pages: createdPageIds.length + replacedPages.length,
            media: mediaImported,
            mediaFailed: mediaFailures.length,
            redirects: redirectIds.length,
            skippedPages: skippedPages.length,
            filesNotImported: archive.report.ignored.length,
            mediaWarnings: new Set([...archive.report.unresolvedImages, ...unresolvedImages]).size,
            elementsNotImported: droppedEmbeds,
          }
        : generic
          ? {
              pages: createdPageIds.length + replacedPages.length,
              posts,
              media: mediaImported,
              mediaFailed: mediaFailures.length,
              redirects: redirectIds.length,
              skippedPages: skippedPages.length,
              mediaWarnings: new Set([...generic.report.unresolvedMedia, ...unresolvedImages]).size,
              sourceWarnings: generic.report.sourceWarnings.length,
              elementsNotImported: droppedEmbeds,
            }
          : { pages: createdPageIds.length + replacedPages.length, media: 0, redirects: 0 };

    const checkpoint = withImportPages(before.checkpoint, createdPageIds, replacedPages);
    Object.assign(checkpoint, {
      draftPageIds,
      publishedAt,
      redirectIds,
      displacedRedirects,
      postSnapshots,
      pendingBlogPosts,
      ...(checkpointOf(before.preview).readerPrivacyVersion === 1
        ? { readerPrivacyVersion: 1 }
        : {}),
      ...(typeof checkpointOf(before.preview).readerSourceSite === "string"
        ? { readerSourceSite: checkpointOf(before.preview).readerSourceSite }
        : {}),
      landedPaths: landed.map(({ page, slug }) => ({
        sourceUrl: page.url,
        path: slug,
        status: page.status ?? "publish",
        seo: page.seo ?? {},
      })),
      legacyAliases: [
        ...archiveAliases,
        ...(wordpress?.attachments ?? []).flatMap((attachment) => {
          const target = attachment.parentWpId ? slugByWpId.get(attachment.parentWpId) : undefined;
          if (target === undefined) return [];
          return [
            ...(attachment.path ? [{ fromPath: attachment.path, toPath: target }] : []),
            ...(attachment.wpId
              ? ["", "index.php"].map((root) => ({
                  fromPath: `${root}?attachment_id=${attachment.wpId}`,
                  toPath: target,
                }))
              : []),
          ];
        }),
        ...(wordpress
          ? ["rss2", "atom", "rss"].map((feed) => ({
              fromPath: `?feed=${feed}`,
              toPath: "feeds/blog.xml",
            }))
          : []),
        ...landed.flatMap(({ page, slug }) =>
          page.wpId
            ? ["p", "page_id"].flatMap((key) =>
                ["", "index.php"].map((root) => ({
                  fromPath: `${root}?${key}=${page.wpId}`,
                  toPath: slug,
                })),
              )
            : [],
        ),
      ],
      menus,
      menuPagePaths: [
        ...new Set([
          ...placements.map((placement) => placement.slug),
          ...(currentImportBatch(before.id)?.kind === "navigation"
            ? globalTargets.map((target) => target.targetSlug)
            : []),
        ]),
      ],
      ...(blogIndexPageId ? { blogIndexPageId } : {}),
      ...(report ? { report } : {}),
    });
    await releaseImportSources(ctx, before, checkpoint);
    const [row] = await ctx.tx
      .update(importRuns)
      .set({
        status: "committed",
        checkpoint,
        counts,
        preview: currentImportBatch(before.id)
          ? { sourceFormat: "durable-source-batch", version: 1 }
          : stripReaderCopies(before.preview),
      })
      .where(eq(importRuns.id, input.id))
      .returning();
    ctx.setSubject("import_run", row!.id);
    if (!currentImportBatch(before.id)) ctx.queueEvent("import.committed", { id: row!.id });
    return publicImportRun(row!);
  },
});

export const commitImport = defineOrchestratedService({
  name: "imports.commit",
  summary:
    "Write previewed import pages into the CMS as drafts, fetching source media first. Publish stays a later step.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ id: z.string().uuid(), graph: importGraphVersionSchema.optional() }),
  output: runRow,
  handler: async (input, actor) => {
    const source = await commitSource.call({ id: input.id }, actor);
    if (source.completed) return publicImportRun(source.completed);
    if (source.sourceGraph) {
      if (!input.graph)
        throw new ServiceError(
          "conflict",
          "This import uses resumable source phases. Review it in a current client before committing.",
        );
      if (source.httpSourceGraph) {
        const { advanceCrawlGraphCommit } = await import("../crawl-graph-batches");
        return advanceCrawlGraphCommit(input.id, input.graph, actor);
      }
      return advanceGraphCommit(input.id, input.graph, actor);
    }
    if (input.graph)
      throw new ServiceError(
        "conflict",
        "This import no longer matches the requested source graph.",
      );
    let genericPolicy: Map<string, string> | undefined;
    if (source.generic && source.media.length) {
      genericPolicy = new Map();
      const allowed = new Set(
        source.generic.mediaOrigins ?? [assertPublicHttpUrl(source.generic.site.url).origin],
      );
      for (const origin of new Set(
        source.media.map((item) => assertPublicHttpUrl(item.sourceUrl).origin),
      )) {
        if (!allowed.has(origin))
          throw new ServiceError(
            "conflict",
            "This source file is outside the approved media origins.",
          );
        if (genericPolicy.size) await pause(source.delayMs);
        const robots = await getPinnedBytes(new URL("/robots.txt", origin).href, {
          maxBytes: 512 * 1024,
          timeoutMs: 30_000,
          allowLocal: false,
          headers: {
            "User-Agent": "Freeholder-Importer/1.0",
            "Accept-Encoding": "identity",
            accept: "text/plain",
          },
        });
        if (
          robots.status !== 404 &&
          (robots.status !== 200 ||
            (robots.contentType ?? "").split(";", 1)[0]!.trim().toLowerCase() !== "text/plain")
        )
          throw new ServiceError(
            "conflict",
            "The media origin's robots policy could not be verified before fetching media.",
          );
        genericPolicy.set(
          origin,
          robots.status === 404
            ? ""
            : new TextDecoder("utf-8", { fatal: true }).decode(robots.bytes),
        );
      }
    }
    if (source.archive) {
      const archive = source.archive,
        completed = new Set(archive.completedKeys);
      const apply = async (item: ArchiveAsset, bytes: Uint8Array<ArrayBuffer>) => {
        const claim = await claimImportMedia.call(
          { id: input.id, key: item.key, previewDigest: archive.previewDigest },
          actor,
        );
        if (claim.assetId) return;
        const receipt = await bindImportMediaBytes.call(
          {
            runId: input.id,
            key: item.key,
            token: claim.token,
            previewDigest: archive.previewDigest,
            digest: item.digest,
            bytes: bytes.byteLength,
          },
          actor,
        );
        try {
          await uploadAsset.call(
            {
              filename: item.filename,
              contentType: "application/octet-stream",
              bytes,
              altText: item.altText,
              source: "import",
              importReceipt: receipt,
              provenance: {
                ...(item.sourceUrl.length <= 2_048 ? { sourceUrl: item.sourceUrl } : {}),
                note: claim.note,
              },
              metadata: {},
            },
            actor,
          );
        } catch (error) {
          if (
            error instanceof ServiceError &&
            ["validation", "permission", "not_found", "conflict"].includes(error.code)
          )
            await recordImportMedia.call(
              {
                id: input.id,
                key: item.key,
                previewDigest: archive.previewDigest,
                claimToken: claim.token,
                error: fetchFailure(error),
              },
              actor,
            );
          throw error;
        }
      };
      if (archive.plan.media.some((item) => !completed.has(item.key))) {
        const ranges = archiveRangeSource(archive.source, (index) =>
          readRetainedSourceChunk(archive.source, index),
        );
        if (archive.graph)
          await restoreArchiveGraphMedia(
            ranges,
            archive.graph.header,
            archive.graph.media,
            completed,
            apply,
          );
        else
          await restoreStaticArchive(
            ranges,
            archive.plan.site.url,
            { plan: archive.plan, previewDigest: archive.previewDigest },
            completed,
            apply,
          );
      }
    }
    for (const [index, item] of source.media.entries()) {
      if (index > 0 || genericPolicy) await pause(source.delayMs);
      const claim = await claimImportMedia.call(
        { id: input.id, key: item.key, previewDigest: source.previewDigest },
        actor,
      );
      if (claim.assetId) continue;
      const outcome = await fetchImportMedia(
        item,
        actor,
        { id: input.id, previewDigest: source.previewDigest, token: claim.token },
        genericPolicy,
      );
      if ("error" in outcome)
        await recordImportMedia.call(
          {
            id: input.id,
            key: item.key,
            previewDigest: source.previewDigest,
            claimToken: claim.token,
            ...outcome,
          },
          actor,
        );
    }
    return commitApply.call({ id: input.id }, actor);
  },
});

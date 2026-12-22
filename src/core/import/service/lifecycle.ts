// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { listed } from "@/core/contract";
import { defineService, getService, ServiceError } from "@/core/service";
import { importRuns, importSourceBatches } from "@/core/plugins/schema";
import { mergeNavMenu, NAV_SECTION_KEYS } from "@/modules/cms/chrome-nav";
import { removeNavigation, type NavigationLink } from "@/modules/cms/navigation-tree";
import type { BlockNode } from "@/modules/cms/blocks/types";
import { assertSourceStageable } from "../source-lifecycle";
import { assertLegacyReaderSafety, publicImportRun, stripReaderCopies } from "../privacy";
import { releaseImportSources } from "../retained-source";
import {
  isPrivateImportBatch,
  callImportService,
  currentImportBatch,
  lockImportBatchParent,
} from "../batch-context";
import { advanceGraphLifecycle } from "../graph-lifecycle";
import { importGraphVersionSchema } from "../graph-version";
import { reviewGraphConflicts } from "../graph-review";
import {
  REPORT_LIST_MAX,
  checkpointOf,
  createdPageIdsFrom,
  mediaRecordsFrom,
  navAppliedSchema,
  pageIdsFrom,
  redirectSnapshot,
  replacedPagesFrom,
  resolvedMenusSchema,
  restoreReplacedPage,
  runRow,
  stringIds,
  withImportPages,
} from "./shared";
import { chooseMenu, importPostComments, pendingBlogPost } from "./commit-helpers";

/* ---------------------------------------------------------------- rollback */

function withoutNavLinks(nodes: BlockNode[], links: NavigationLink[], blockId?: string): boolean {
  let changed = false;
  for (const node of nodes) {
    if (node.type === "nav" && (!blockId || node.id === blockId)) {
      const current = (node.props.links ?? []) as NavigationLink[];
      const kept = removeNavigation(current, links);
      if (JSON.stringify(kept) !== JSON.stringify(current)) {
        node.props.links = kept;
        changed = true;
      }
    }
    if (node.children && withoutNavLinks(node.children, links, blockId)) changed = true;
  }
  return changed;
}

function isMissing(error: unknown): boolean {
  return error instanceof ServiceError && (error.code === "not_found" || error.code === "conflict");
}

export const rollbackImport = defineService({
  name: "imports.rollback",
  summary: "Reverse a committed import batch.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ id: z.string().uuid(), graph: importGraphVersionSchema.optional() }),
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
    if (before.status === "rolled_back") return publicImportRun(before);
    const checkpoint = checkpointOf(before.checkpoint);
    if (checkpoint.sourceGraph)
      return advanceGraphLifecycle(ctx, before, "imports.rollback", input.graph);

    // Menu links the import added, and only those, come off the nav.
    const nav = navAppliedSchema.safeParse(checkpoint.navApplied);
    if (nav.success && nav.data.links.length > 0) {
      const section = z
        .object({ blocks: z.unknown() })
        .nullable()
        .parse(
          await callImportService(ctx, getService("cms.getSection"), {
            key: nav.data.key,
            locale: nav.data.locale,
            fallback: false,
          }),
        );
      if (section) {
        const blocks = structuredClone(section.blocks) as BlockNode[];
        if (Array.isArray(blocks) && withoutNavLinks(blocks, nav.data.links, nav.data.blockId)) {
          await callImportService(ctx, getService("cms.updateSection"), {
            key: nav.data.key,
            locale: nav.data.locale,
            blocks,
          });
        }
      }
    }

    for (const snapshot of replacedPagesFrom(before.checkpoint)) {
      await restoreReplacedPage(ctx, snapshot);
    }
    const keptPages: string[] = [];
    for (const id of createdPageIdsFrom(before.checkpoint)) {
      try {
        await callImportService(ctx, getService("cms.publishPage"), { id, published: false });
      } catch (error) {
        if (!(error instanceof ServiceError) || error.code !== "not_found") throw error;
      }
      try {
        await callImportService(ctx, getService("cms.deleteDraftPage"), { id });
      } catch (error) {
        if (
          !(error instanceof ServiceError) ||
          (error.code !== "not_found" && error.code !== "conflict")
        ) {
          throw error;
        }
        if (error.code === "conflict") keptPages.push(id);
      }
    }
    for (const snapshot of Array.isArray(checkpoint.postSnapshots)
      ? checkpoint.postSnapshots
      : []) {
      await callImportService(ctx, getService("cms.setPostMeta"), snapshot);
    }
    await callImportService(ctx, getService("cms.rollbackImportedBlogProfiles"), {
      runId: before.id,
    });
    await callImportService(ctx, getService("cms.rollbackImportedReaderComments"), {
      runId: before.id,
    });

    for (const id of stringIds(checkpoint.redirectIds)) {
      try {
        await callImportService(ctx, getService("seo.deleteRedirect"), { id });
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
    const displaced = z.array(redirectSnapshot).safeParse(checkpoint.displacedRedirects);
    for (const redirect of displaced.success ? displaced.data : []) {
      await callImportService(ctx, getService("seo.recordRedirect"), redirect);
    }

    // Imported files go to the recoverable trash unless something now uses them.
    const keptMedia: string[] = [];
    for (const record of mediaRecordsFrom(before.checkpoint)) {
      if (!record.assetId) continue;
      const usage = z
        .object({ pages: z.number(), sections: z.number() })
        .parse(await callImportService(ctx, getService("media.usage"), { id: record.assetId }));
      if (usage.pages + usage.sections > 0) {
        keptMedia.push(record.assetId);
        continue;
      }
      try {
        await callImportService(ctx, getService("media.trash"), { id: record.assetId });
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }

    const next = withImportPages(before.checkpoint, [], []);
    Object.assign(next, {
      redirectIds: [],
      displacedRedirects: [],
      navApplied: undefined,
      media: [],
      pendingBlogPosts: [],
      mediaClaims: [],
      rolledBack: { keptMedia, keptPages, fromStatus: before.status },
    });
    await releaseImportSources(ctx, before, next);
    const [row] = await ctx.tx
      .update(importRuns)
      .set({
        status: "rolled_back",
        checkpoint: next,
        preview: currentImportBatch(before.id)
          ? { sourceFormat: "durable-source-batch", version: 1 }
          : stripReaderCopies(before.preview),
      })
      .where(eq(importRuns.id, input.id))
      .returning();
    ctx.setSubject("import_run", row!.id);
    if (!currentImportBatch(before.id)) ctx.queueEvent("import.rolledBack", { id: row!.id });
    return publicImportRun(row!);
  },
});

export const listImports = defineService({
  name: "imports.list",
  summary: "Recent import runs.",
  kind: "query",
  permission: "scoped",
  input: z.object({}),
  output: listed(runRow),
  handler: async (input, ctx) =>
    (
      await ctx.tx
        .select()
        .from(importRuns)
        .where(
          sql`not exists (select 1 from ${importSourceBatches} where ${importSourceBatches.childRunId} = ${importRuns.id})`,
        )
        .orderBy(desc(importRuns.createdAt))
    )
      .filter((run) => !isPrivateImportBatch(run))
      .map(publicImportRun),
});

export const mapImport = defineService({
  name: "imports.map",
  summary: "Record URL-to-slug mapping after discovery.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    mapping: z.array(
      z.object({
        url: z.string(),
        slug: z.string(),
        title: z.string(),
        kind: z.enum(["page", "post"]),
      }),
    ),
  }),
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
    assertSourceStageable(before);
    const [row] = await ctx.tx
      .update(importRuns)
      .set({ status: "mapped", mapping: { pages: input.mapping } })
      .where(eq(importRuns.id, input.id))
      .returning();
    if (!row) throw new ServiceError("not_found", "No such import run.");
    ctx.setSubject("import_run", row.id);
    return publicImportRun(row);
  },
});

export const reviewImportConflicts = defineService({
  name: "imports.reviewConflicts",
  summary: "Record conflict decisions before commit.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    graph: importGraphVersionSchema.optional(),
    conflicts: z
      .array(
        z.object({
          slug: z.string(),
          resolution: z.enum(["keep-existing", "replace", "rename"]),
          renamedSlug: z.string().optional(),
        }),
      )
      .max(500),
  }),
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
    if (isPrivateImportBatch(before)) throw new ServiceError("not_found", "No such import run.");
    if (checkpointOf(before.checkpoint).sourceGraph)
      return reviewGraphConflicts(ctx, before, input.graph, input.conflicts);
    const [row] = await ctx.tx
      .update(importRuns)
      .set({ conflicts: input.conflicts })
      .where(eq(importRuns.id, input.id))
      .returning();
    if (!row) throw new ServiceError("not_found", "No such import run.");
    ctx.setSubject("import_run", row.id);
    return publicImportRun(row);
  },
});

const reconcileCounts = z.object({
  pages: z.number().int().nonnegative(),
  media: z.number().int().nonnegative(),
  redirects: z.number().int().nonnegative(),
});

export const reconcileImport = defineService({
  name: "imports.reconcile",
  summary:
    "Recount what a commit wrote (pages, media, redirects) and record it. Counts may be supplied; the recount is always recorded beside them.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    counts: reconcileCounts.optional(),
    graph: importGraphVersionSchema.optional(),
  }),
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
    if (checkpointOf(before.checkpoint).sourceGraph)
      return advanceGraphLifecycle(ctx, before, "imports.reconcile", input.graph);
    if (before.status !== "committed") {
      throw new ServiceError("conflict", "Commit the import before reconciling it.");
    }
    const checkpoint = checkpointOf(before.checkpoint);
    let pagesFound = 0;
    for (const id of pageIdsFrom(checkpoint)) {
      try {
        await callImportService(ctx, getService("cms.getPage"), { id });
        pagesFound += 1;
      } catch (error) {
        if (!(error instanceof ServiceError) || error.code !== "not_found") throw error;
      }
    }
    let mediaFound = 0;
    for (const record of mediaRecordsFrom(checkpoint)) {
      if (!record.assetId) continue;
      try {
        const asset = z
          .object({ status: z.string() })
          .parse(await callImportService(ctx, getService("media.get"), { id: record.assetId }));
        if (asset.status !== "trashed") mediaFound += 1;
      } catch (error) {
        if (!(error instanceof ServiceError) || error.code !== "not_found") throw error;
      }
    }
    const redirectIds = new Set(stringIds(checkpoint.redirectIds));
    const redirectsFound =
      redirectIds.size === 0
        ? 0
        : z
            .array(z.object({ id: z.string() }))
            .parse(await callImportService(ctx, getService("seo.listRedirects"), {}))
            .filter((redirect) => redirectIds.has(redirect.id)).length;
    const found = { pages: pagesFound, media: mediaFound, redirects: redirectsFound };
    const committed = reconcileCounts.partial().safeParse(before.counts);
    const expected = {
      pages: committed.success ? (committed.data.pages ?? 0) : 0,
      media: committed.success ? (committed.data.media ?? 0) : 0,
      redirects: committed.success ? (committed.data.redirects ?? 0) : 0,
    };
    const previous =
      before.counts && typeof before.counts === "object"
        ? (before.counts as Record<string, unknown>)
        : {};
    const [row] = await ctx.tx
      .update(importRuns)
      .set({
        status: "reconciled",
        counts: { ...previous, ...(input.counts ?? found) },
        checkpoint: {
          ...checkpoint,
          reconciliation: {
            expected,
            found,
            matches:
              expected.pages === found.pages &&
              expected.media === found.media &&
              expected.redirects === found.redirects,
          },
        },
      })
      .where(eq(importRuns.id, input.id))
      .returning();
    ctx.setSubject("import_run", row!.id);
    return publicImportRun(row!);
  },
});

export const publishImport = defineService({
  name: "imports.publish",
  summary:
    "Approve cutover after reconciliation: publish imported pages (WordPress drafts stay drafts, original dates kept) and add the imported menu to the site navigation.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ id: z.string().uuid(), graph: importGraphVersionSchema.optional() }),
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
    if (checkpointOf(before.checkpoint).sourceGraph)
      return advanceGraphLifecycle(ctx, before, "imports.publish", input.graph);
    if (before.status === "published") return publicImportRun(before);
    if (before.status !== "reconciled") {
      throw new ServiceError("conflict", "Reconcile the import before publishing it.");
    }
    await assertLegacyReaderSafety(ctx.tx, before);
    const checkpoint = checkpointOf(before.checkpoint);
    const profile = z
      .object({ defaultLocale: z.string() })
      .nullable()
      .parse(await callImportService(ctx, getService("settings.getBusiness"), {}));
    const sourceLocale = profile?.defaultLocale ?? "en";
    const drafts = new Set(stringIds(checkpoint.draftPageIds));
    const dates =
      checkpoint.publishedAt && typeof checkpoint.publishedAt === "object"
        ? (checkpoint.publishedAt as Record<string, unknown>)
        : {};
    const now = Date.now();
    for (const id of pageIdsFrom(checkpoint)) {
      if (drafts.has(id)) continue;
      const raw = dates[id];
      const date = typeof raw === "string" ? raw : undefined;
      const usable =
        date && !Number.isNaN(Date.parse(date)) && Date.parse(date) <= now ? date : undefined;
      await callImportService(ctx, getService("cms.publishPage"), {
        id,
        published: true,
        ...(usable ? { publishedAt: usable } : {}),
      });
    }

    const pending = pendingBlogPost.array().parse(checkpoint.pendingBlogPosts ?? []);
    let stagedCommentsImported = 0;
    for (const post of pending) {
      await callImportService(ctx, getService("cms.setPostMeta"), post.meta);
      stagedCommentsImported += await importPostComments(
        ctx,
        before.id,
        post.pageId,
        post.key,
        post.comments,
      );
    }

    // Query-ID aliases are activated at cutover, never while imported content
    // remains a private draft. Existing redirects are preserved and reported.
    const aliasSchema = z.array(z.object({ fromPath: z.string(), toPath: z.string() }));
    const aliases = aliasSchema.safeParse(checkpoint.legacyAliases);
    const redirectIds = stringIds(checkpoint.redirectIds);
    const skippedAliases: Array<{ fromPath: string; reason: string }> = [];
    if (aliases.success) {
      const landings = z
        .array(z.object({ path: z.string(), status: z.string() }))
        .safeParse(checkpoint.landedPaths);
      const draftPaths = new Set(
        landings.success
          ? landings.data.filter((page) => page.status === "draft").map((page) => page.path)
          : [],
      );
      const existing = z
        .array(z.object({ fromPath: z.string() }))
        .parse(await callImportService(ctx, getService("seo.listRedirects"), {}));
      const occupied = new Set(existing.map((row) => row.fromPath));
      const publicTargets = new Map<string, boolean>();
      for (const alias of aliases.data) {
        if (draftPaths.has(alias.toPath)) continue;
        if (alias.toPath !== "feeds/blog.xml") {
          if (!publicTargets.has(alias.toPath)) {
            const page = await callImportService(ctx, getService("cms.resolvePage"), {
              slug: alias.toPath,
              locale: sourceLocale,
            });
            const archive = page
              ? null
              : await callImportService(ctx, getService("cms.resolveBlogArchive"), {
                  path: alias.toPath,
                });
            publicTargets.set(alias.toPath, Boolean(page || archive));
          }
          if (!publicTargets.get(alias.toPath)) {
            skippedAliases.push({ fromPath: alias.fromPath, reason: "destination is not public" });
            continue;
          }
        }
        if (occupied.has(alias.fromPath)) {
          skippedAliases.push({ fromPath: alias.fromPath, reason: "existing redirect preserved" });
          continue;
        }
        const created = z.object({ id: z.string() }).parse(
          await callImportService(ctx, getService("seo.recordRedirect"), {
            ...alias,
            source: "import",
          }),
        );
        redirectIds.push(created.id);
        occupied.add(alias.fromPath);
      }
    }

    // One imported menu joins the site's nav section; the rest stay on record.
    let navApplied: z.infer<typeof navAppliedSchema> | undefined;
    const menus = resolvedMenusSchema.safeParse(checkpoint.menus);
    const menu = menus.success ? chooseMenu(menus.data) : undefined;
    const skippedMenuLinks: Array<{ href: string; label?: string; reason: string }> = [];
    if (menu) {
      const landings = z.array(z.object({ path: z.string() })).safeParse(checkpoint.landedPaths);
      const sourcePaths = new Set([
        ...stringIds(checkpoint.menuPagePaths),
        ...(landings.success ? landings.data.map((page) => page.path) : []),
      ]);
      const checked = new Map<string, boolean>();
      const hidden: NavigationLink[] = [];
      for (const link of menu.links) {
        if (!link.href.startsWith("/") || link.href.startsWith("//")) continue;
        const path = new URL(link.href, "https://freeholder.invalid").pathname.replace(
          /^\/+|\/+$/g,
          "",
        );
        if (!sourcePaths.has(path)) continue;
        if (!checked.has(path))
          checked.set(
            path,
            Boolean(
              await callImportService(ctx, getService("cms.resolvePage"), {
                slug: path,
                locale: sourceLocale,
              }),
            ),
          );
        if (!checked.get(path)) {
          hidden.push(link);
          skippedMenuLinks.push({
            href: link.href,
            label: link.label,
            reason: "imported destination is not public",
          });
        }
      }
      menu.links = removeNavigation(menu.links, hidden);

      for (const key of NAV_SECTION_KEYS) {
        const section = z
          .object({ blocks: z.unknown(), locale: z.string() })
          .nullable()
          .parse(
            await callImportService(ctx, getService("cms.getSection"), {
              key,
              locale: sourceLocale,
              fallback: true,
            }),
          );
        if (!section || !Array.isArray(section.blocks)) continue;
        const blocks = structuredClone(section.blocks) as BlockNode[];
        const merged = mergeNavMenu(blocks, menu.links);
        if (!merged) continue;
        const { added, blockId } = merged;
        if (added.length > 0) {
          await callImportService(ctx, getService("cms.updateSection"), {
            key,
            locale: section.locale,
            blocks,
          });
        }
        navApplied = { key, locale: section.locale, menu: menu.slug, blockId, links: added };
        break;
      }
    }
    const [row] = await ctx.tx
      .update(importRuns)
      .set({
        status: "published",
        counts: {
          ...checkpointOf(before.counts),
          menuWarnings:
            Number(checkpointOf(before.counts).menuWarnings ?? 0) + skippedMenuLinks.length,
          commentsImported:
            Number(checkpointOf(before.counts).commentsImported ?? 0) + stagedCommentsImported,
          commentsStaged: 0,
        },
        checkpoint: {
          ...checkpoint,
          pendingBlogPosts: [],
          redirectIds,
          skippedAliases,
          skippedMenuLinks,
          report: {
            ...checkpointOf(checkpoint.report),
            menuIssues: [
              ...(Array.isArray(checkpointOf(checkpoint.report).menuIssues)
                ? (checkpointOf(checkpoint.report).menuIssues as unknown[])
                : []),
              ...skippedMenuLinks.map((link) => ({
                menu: menu?.name ?? "",
                label: link.label ?? link.href,
                reason: "private",
              })),
            ].slice(0, REPORT_LIST_MAX),
          },
          ...(navApplied ? { navApplied } : {}),
        },
      })
      .where(eq(importRuns.id, input.id))
      .returning();
    ctx.setSubject("import_run", row!.id);
    if (!currentImportBatch(before.id)) ctx.queueEvent("import.published", { id: row!.id });
    return publicImportRun(row!);
  },
});

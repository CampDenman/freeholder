// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { eq } from "drizzle-orm";
import { z } from "zod";
import { uuid } from "@/core/contract";
import {
  actorString,
  defineOrchestratedService,
  defineService,
  ServiceError,
} from "@/core/service";
import { importRuns } from "@/core/plugins/schema";
import { assertPublicHttpUrl, DEFAULT_IMPORTER_LIMITS } from "../contract";
import { assertSourceStageable } from "../source-lifecycle";
import { bindReaderSources, publicImportRun } from "../privacy";
import { parseGenericHtml, stageGenericPages } from "../generic-plan";
import { approvedMediaOrigins, approvedMediaOriginsSchema } from "../media-origins";
import { parseGenericFeed } from "../generic-feed";
import { isPrivateImportBatch, lockImportBatchParent } from "../batch-context";
import { graphVerificationWindow, verificationWindowIdentitySchema } from "../graph-verification";
import { discoverFromPublicOrigin, parseSitemap, type ParsedPage } from "../parsers";
import {
  parseWordpressExport,
  planWordpressImport,
  wordpressExportFromRest,
  wordpressPath,
  type WordpressExport,
} from "../wordpress";
import { checkpointOf, runRow, stringIds } from "./shared";

export const startImport = defineService({
  name: "imports.start",
  summary: "Open a resumable import run against a public origin.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    origin: z.string().url(),
    kind: z.enum(["wordpress-rest", "wordpress-wxr", "sitemap", "rss", "atom", "html", "archive"]),
    approvedMediaOrigins: approvedMediaOriginsSchema.default([]),
  }),
  output: runRow,
  handler: async (input, ctx) => {
    let url: URL;
    try {
      url = assertPublicHttpUrl(input.origin);
    } catch (error) {
      throw new ServiceError(
        "validation",
        error instanceof Error ? error.message : "That origin is not allowed.",
      );
    }
    if (input.kind === "archive" && (url.search || url.hash))
      throw new ServiceError(
        "validation",
        "An archive source URL cannot contain a query or fragment.",
      );
    if (
      input.approvedMediaOrigins.length &&
      !["html", "rss", "atom", "sitemap"].includes(input.kind)
    )
      throw new ServiceError(
        "validation",
        "Additional media origins apply to generic public sources.",
      );
    // Separate WordPress instances can share a host. Keep the selected REST
    // instance path; query/fragment fields are not part of its site identity.
    // Existing saved runs remain unchanged and are never guessed from links.
    const restSiteUrl = new URL(url.href);
    restSiteUrl.search = "";
    restSiteUrl.hash = "";
    const origin =
      input.kind === "wordpress-rest" && url.pathname !== "/"
        ? restSiteUrl.href
        : input.kind === "archive" ||
            (["html", "rss", "atom", "sitemap"].includes(input.kind) &&
              (url.pathname !== "/" || url.search))
          ? url.href
          : url.origin;
    const [row] = await ctx.tx
      .insert(importRuns)
      .values({
        source: `${input.kind}:${url.origin}`,
        origin,
        kind: input.kind,
        status: "discover",
        checkpoint: {
          origin,
          kind: input.kind,
          limits: DEFAULT_IMPORTER_LIMITS,
          ...(input.approvedMediaOrigins.length
            ? { approvedMediaOrigins: [...new Set(input.approvedMediaOrigins)] }
            : {}),
        },
        createdBy: actorString(ctx.actor),
      })
      .returning();
    ctx.setSubject("import_run", row!.id);
    ctx.queueEvent("import.started", { id: row!.id, source: row!.source });
    return publicImportRun(row!);
  },
});

export const previewImport = defineService({
  name: "imports.preview",
  auditInputFields: ["id"],
  summary: "Record a staged preview for an import run.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    pages: z.array(
      z.object({
        url: z.string(),
        slug: z.string(),
        title: z.string(),
        body: z.string().optional(),
        kind: z.enum(["page", "post"]).optional(),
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
      .set({
        status: "previewed",
        preview: { pages: input.pages },
        counts: { pages: input.pages.length },
      })
      .where(eq(importRuns.id, input.id))
      .returning();
    if (!row) throw new ServiceError("not_found", "No such import run.");
    ctx.setSubject("import_run", row.id);
    return publicImportRun(row);
  },
});

/* ----------------------------------------------------------------- preview */

type StagedPreview = { preview: Record<string, unknown>; counts: Record<string, number> };

/** A parsed WordPress export as a staged preview: plan, media list and report. */
export function stageWordpressExport(exported: WordpressExport, origin: string): StagedPreview {
  const plan = planWordpressImport(exported, origin);
  // Only public addresses are ever fetched; anything else is reported now.
  const media = plan.media.filter((item) => {
    try {
      assertPublicHttpUrl(item.sourceUrl);
      return true;
    } catch {
      plan.report.skipped["media on a non-public address"] =
        (plan.report.skipped["media on a non-public address"] ?? 0) + 1;
      return false;
    }
  });
  const posts = plan.pages.filter((page) => page.kind === "post").length;
  return {
    preview: {
      readerPrivacyVersion: 1,
      pages: plan.pages,
      wordpress: {
        site: plan.site,
        media,
        menus: plan.menus,
        authors: plan.authors,
        taxonomy: plan.taxonomy,
        attachments: exported.attachments.map((attachment) => ({
          wpId: attachment.wpId,
          parentWpId: attachment.parentWpId,
          path: attachment.url
            ? (wordpressPath(attachment.url, plan.site.hosts, plan.site.basePath) ?? undefined)
            : undefined,
        })),
        report: plan.report,
      },
    },
    counts: {
      pages: plan.pages.length,
      posts,
      media: media.length,
      redirects: plan.pages.filter((page) => page.redirectFrom).length,
      menus: plan.menus.length,
      categories: plan.taxonomy.categories.length,
      tags: plan.taxonomy.tags.length,
      authors: plan.authors.length,
      commentsSkipped: plan.report.comments.total,
    },
  };
}

/** Any supported source text as a staged preview. Throws when it cannot be read. */
export function stageImportSource(
  kind: string,
  payload: string,
  origin: string,
  robotsTxt = "",
  mediaOrigins: string[] = [],
): StagedPreview {
  if (kind === "archive")
    throw new ServiceError("validation", "A static archive needs a ZIP source upload.");
  if (kind === "wordpress-wxr") return stageWordpressExport(parseWordpressExport(payload), origin);
  if (kind === "wordpress-rest") {
    return stageWordpressExport(
      wordpressExportFromRest(JSON.parse(payload) as unknown, origin),
      origin,
    );
  }
  let parsed: ParsedPage[] = [];
  if (kind === "sitemap") {
    parsed = parseSitemap(payload).map((page) => ({
      url: page.url,
      slug: page.title ?? "page",
      title: page.title ?? page.url,
      kind: "page",
      body: "",
      provenance: { url: page.url, source: "sitemap" },
    }));
  } else if (kind === "rss" || kind === "atom") {
    parsed = parseGenericFeed(payload, origin);
  } else {
    parsed = [parseGenericHtml(payload, origin)];
  }
  const discovered = discoverFromPublicOrigin(origin, parsed, robotsTxt);
  const allowed = new Set(discovered.pages.map((page) => page.url));
  return stageGenericPages(
    parsed.filter((page) => allowed.has(page.url)),
    origin,
    robotsTxt,
    mediaOrigins,
  );
}

export const previewFromSource = defineService({
  name: "imports.previewFromSource",
  auditInputFields: ["id"],
  summary: "Parse a WordPress or generic-site payload into a staged preview.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    payload: z.string().min(1),
    robotsTxt: z.string().optional(),
  }),
  output: runRow,
  handler: async (input, ctx) => {
    const [before] = await ctx.tx
      .select()
      .from(importRuns)
      .where(eq(importRuns.id, input.id))
      .limit(1)
      .for("update");
    if (!before) throw new ServiceError("not_found", "No such import run.");
    assertSourceStageable(before);
    const origin = before.origin ?? "https://example.com";
    const kind = before.kind ?? "html";
    let preview: Record<string, unknown>;
    let counts: Record<string, number>;
    try {
      ({ preview, counts } = stageImportSource(
        kind,
        input.payload,
        origin,
        input.robotsTxt ?? "",
        approvedMediaOrigins(before.checkpoint),
      ));
    } catch (error) {
      const [failed] = await ctx.tx
        .update(importRuns)
        .set({
          status: "failed",
          error: error instanceof Error ? error.message : "That source could not be parsed.",
        })
        .where(eq(importRuns.id, input.id))
        .returning();
      return publicImportRun(failed!);
    }
    const [row] = await ctx.tx
      .update(importRuns)
      .set({
        status: "previewed",
        preview: await bindReaderSources(ctx.tx, preview, before, ctx.actor),
        counts,
        error: null,
      })
      .where(eq(importRuns.id, input.id))
      .returning();
    ctx.setSubject("import_run", row!.id);
    return publicImportRun(row!);
  },
});

export const previewFromUrl = defineOrchestratedService({
  name: "imports.previewFromUrl",
  summary:
    "Start saving a public WordPress API, sitemap, feed or HTML source. Continue through imports.advanceCrawl before reviewing. Nothing is published.",
  kind: "mutation",
  permission: "scoped",
  rateLimit: {
    limit: 10,
    windowSeconds: 3600,
    subject: (input) => input.id,
    message: "This import has read its source repeatedly. Wait before trying again.",
  },
  input: z.object({ id: uuid, url: z.string().url().max(2048) }),
  output: runRow,
  handler: async (input, actor) => {
    // Actual source admission commits before any original HTTP phase begins.
    // Continue through imports.advanceCrawl; each call rechecks current grants.
    const { initializeCrawl } = await import("../crawl-capture");
    return initializeCrawl.call(input, actor);
  },
});

export const wordpressVerificationPlan = defineService({
  name: "imports.wordpressVerificationPlan",
  summary:
    "A read-only URL and metadata acceptance manifest for a committed WordPress migration; unresolved source features remain explicit.",
  kind: "query",
  permission: "scoped",
  input: z.object({
    id: uuid,
    afterOrdinal: z.number().int().min(-1).max(9_999).default(-1),
    limit: z.number().int().min(1).max(50).default(50),
  }),
  output: z.object({
    sourceOrigin: z.string(),
    status: z.string(),
    checks: z.array(
      z.object({
        sourceUrl: z.string(),
        requestPath: z.string(),
        destinationPath: z.string(),
        redirect: z.boolean(),
        expected: z.record(z.string(), z.unknown()),
      }),
    ),
    warnings: z.array(z.string()),
    window: verificationWindowIdentitySchema.optional(),
    nextOrdinal: z.number().int().nonnegative().nullable().optional(),
  }),
  handler: async (input, ctx) => {
    const [run] = await ctx.tx
      .select()
      .from(importRuns)
      .where(eq(importRuns.id, input.id))
      .limit(1);
    if (!run) throw new ServiceError("not_found", "No such import run.");
    if (!run.kind?.startsWith("wordpress-"))
      throw new ServiceError("validation", "URL acceptance manifests apply to WordPress imports.");
    if (isPrivateImportBatch(run)) throw new ServiceError("not_found", "No such import run.");
    const checkpoint = checkpointOf(run.checkpoint);
    if (checkpoint.sourceGraph)
      return graphVerificationWindow(ctx, run, input.afterOrdinal, input.limit);
    const landed = z
      .array(
        z.object({
          sourceUrl: z.string(),
          path: z.string(),
          status: z.string(),
          seo: z.record(z.string(), z.unknown()),
        }),
      )
      .safeParse(checkpoint.landedPaths);
    if (!landed.success)
      throw new ServiceError(
        "conflict",
        "Commit a WordPress import with URL acceptance records before requesting verification.",
      );
    const published = landed.data.filter((page) => page.status !== "draft");
    const drafts = new Set(
      landed.data.filter((page) => page.status === "draft").map((page) => page.path),
    );
    const sourceOrigin = run.origin ?? "";
    const checks = published.map((page) => ({
      sourceUrl: page.sourceUrl,
      requestPath: `/${page.path}`,
      destinationPath: `/${page.path}`,
      redirect: false,
      expected: page.seo,
    }));
    for (const page of published) {
      const original = new URL(page.sourceUrl);
      if (original.pathname !== `/${page.path}`)
        checks.push({
          sourceUrl: page.sourceUrl,
          requestPath: `${original.pathname}${original.search}`,
          destinationPath: `/${page.path}`,
          redirect: true,
          expected: {},
        });
    }
    const aliases = z
      .array(z.object({ fromPath: z.string(), toPath: z.string() }))
      .safeParse(checkpoint.legacyAliases);
    const skipped = z
      .array(z.object({ fromPath: z.string(), reason: z.string() }))
      .safeParse(checkpoint.skippedAliases);
    const excluded = new Set(skipped.success ? skipped.data.map((alias) => alias.fromPath) : []);
    if (aliases.success)
      for (const alias of aliases.data) {
        if (drafts.has(alias.toPath) || excluded.has(alias.fromPath)) continue;
        checks.push({
          sourceUrl: new URL(`/${alias.fromPath}`, sourceOrigin).href,
          requestPath: `/${alias.fromPath}`,
          destinationPath: `/${alias.toPath}`,
          redirect: true,
          expected: {},
        });
      }
    const report = checkpointOf(checkpoint.report);
    const warnings = stringIds(report.notRecreated);
    if (skipped.success)
      warnings.push(...skipped.data.map((alias) => `${alias.fromPath}: ${alias.reason}`));
    if (run.status !== "published")
      warnings.push(
        "The import has not been published; draft privacy is expected and cutover acceptance cannot pass yet.",
      );
    return { sourceOrigin, status: run.status, checks, warnings };
  },
});

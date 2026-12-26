// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { listBlogPosts } from "./blog";
import blogServices from "./blog-service";
import { blogPosts } from "./blog-schema";
import blogCommentServices from "./blog-comments";
// CMS services (MASTER.md §11, §32).
//
// The module's only entry points. The public route, the admin, the REST API
// and MCP all arrive here, which is what makes "structure is a database write"
// safe: an agent rearranging a page goes through the same validation,
// permission check, audit row and revision history a human does.
import { z } from "zod";
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { listed, row, timestamp, uuid } from "@/core/contract";
import { actorString, defineService, permits, ServiceError } from "@/core/service";
import { makeTrashServices } from "@/core/trash";
import { withoutHoldCascade } from "@/core/retention/holds";
import { lockContactIdentityForRead } from "@/core/contacts/identity-lock";
import { markReaderOwnershipWriter } from "@/core/import/reader-ownership-key";
import { blogReaderComments } from "./blog-comments-schema";
import { entityTranslations } from "@/core/i18n/schema";
import { clipSnippet, matchesIlike, registerSearchSource } from "@/core/search/registry";
import { isUniqueViolation } from "@/core/db";
import { businessLocations } from "@/core/locations/schema";
import { businessProfile } from "@/core/settings/schema";
import { getTranslation, translatedIds } from "@/core/i18n/service";
import { recordRedirect } from "@/core/seo/service";
import { queueIndexNow } from "@/core/seo/indexnow";
import { kindFromSlug, priorityFromSlug, PUBLIC_ENTITY_KINDS } from "@/core/seo/classify";
import { blockingVetoes } from "@/core/privacy/publish-veto";
import { resolveAuthors, writeRevision } from "./history";
import {
  contentLayouts,
  contentRevisions,
  contentPreviewLinks,
  contentPresence,
  contentComments,
  pages,
  sections,
} from "./schema";
import {
  applyDueSchedules,
  compareRevisions,
  createPreviewLink,
  decideApproval,
  describeConflict,
  listPreviewLinks,
  nameRevision,
  releaseEditLease,
  reloadWorkingDraft,
  requestApproval,
  resolvePreviewLink,
  revokePreviewLink,
  schedulePage,
  snapshotRevision,
  touchEditLease,
} from "./lifecycle";
import {
  addComment,
  decideReview,
  expireStalePresence,
  heartbeatPresence,
  leavePresence,
  listComments,
  listPresence,
  reopenThread,
  requestReview,
  resolveThread,
} from "./collaboration";
import { submitQuoteRequest, submitSiteChat, submitTipIntent } from "./inbound";
export {
  createSection,
  deleteSection,
  detachSection,
  listSectionUsages,
  saveAsSection,
} from "./section-service";
import {
  createSection,
  deleteSection,
  detachSection,
  listSectionUsages,
  saveAsSection,
} from "./section-service";
export {
  createFromTemplate,
  ensureTemplates,
  getTemplate,
  listTemplates,
  previewTemplate,
  resetTemplate,
  updateTemplate,
} from "./template-service";
import {
  createFromTemplate,
  ensureTemplates,
  getTemplate,
  listTemplates,
  previewTemplate,
  resetTemplate,
  updateTemplate,
} from "./template-service";
export { attachLayout, detachLayout, getLayout, rejoinLayout } from "./layout-service";
import { attachLayout, detachLayout, getLayout, rejoinLayout } from "./layout-service";
export { draftPageTranslation, pageTranslationReport } from "./translation-workflow";
import {
  draftPageTranslation,
  draftPageTranslationPhases,
  pageTranslationReport,
} from "./translation-workflow";
export { previewEmail, testSendEmail } from "./email-service";
import { previewEmail, testSendEmail } from "./email-service";
export { previewSms, sendSmsTemplate, testSendSms } from "./sms-template-service";
// The help centre (C8.12). Sibling file, one module: an article is a page,
// so these services sit beside the page services rather than in a module of
// their own (§4.6).
export {
  deleteHelpCategory,
  fileHelpArticle,
  helpArticleFeedback,
  helpArticles,
  helpCategoryList,
  rateHelpArticle,
  saveHelpCategory,
  helpArticleAt,
  searchHelp,
} from "./help-service";
import { previewSms, sendSmsTemplate, testSendSms } from "./sms-template-service";
import {
  deleteHelpCategory,
  fileHelpArticle,
  helpArticleAt,
  helpArticleFeedback,
  helpArticles,
  helpCategoryList,
  rateHelpArticle,
  saveHelpCategory,
  searchHelp,
} from "./help-service";
import { analyzeAccessibility, publishA11yMessage } from "./a11y-hints";
import { budgetMessage } from "./budgets";
import { BlockValidationError, blockTreeSchema, parseBlockTree } from "./blocks/registry";
import type { BlockNode } from "./blocks/types";
import {
  defaultAnnouncement,
  defaultFooter,
  defaultHeader,
  defaultHome,
  defaultNav,
  ANNOUNCEMENT_KEY,
  FOOTER_KEY,
  HEADER_KEY,
  NAV_KEY,
} from "./defaults";
import { extractNavBlocks, mergeNavLinks, navHasLinks } from "./chrome-nav";
import {
  demoHandlerInputSchema,
  demoLoadResultSchema,
  demoPurgeResultSchema,
  demoVerifyResultSchema,
} from "@/core/onboarding/contract";
import { requireDemoHandlerRun } from "@/core/demo/handler";

/** No leading or trailing slash; the home page is the empty string. */
const slug = z
  .string()
  .trim()
  .transform((value) => value.replace(/^\/+|\/+$/g, ""))
  .refine((value) => !value.includes("//"), "a path cannot contain //")
  .refine(
    (value) => value === "" || /^[a-z0-9]+(?:[-/][a-z0-9]+)*$/.test(value),
    "use lowercase words separated by hyphens or slashes",
  );

/**
 * The read side takes any string.
 *
 * `slug` above is the *write* rule, and it is right to be strict there. Using
 * it for lookups was wrong: a visitor's URL is untrusted input, so a request
 * for `/favicon.ico` or `/wp-admin.php` failed validation and answered 500
 * where the honest answer is "no such page". Any string is a legitimate
 * question; the answer is simply null.
 */
const lookupSlug = z.string().transform((value) => value.replace(/^\/+|\/+$/g, ""));

const seo = z
  .object({
    title: z.string().max(1000).optional(),
    description: z.string().max(1000).optional(),
    preserveTitle: z.boolean().optional(),
    preserveDescription: z.boolean().optional(),
    noindex: z.boolean().optional(),
    nofollow: z.boolean().optional(),
    canonical: z
      .string()
      .max(2000)
      .refine(
        (value) => /^\/(?!\/)/.test(value) || /^https?:\/\//.test(value),
        "use a site path or HTTP URL",
      )
      .optional(),
    ogTitle: z.string().max(1000).optional(),
    ogDescription: z.string().max(1000).optional(),
    ogImage: z.string().url().optional(),
  })
  .default({});

const pageRow = row({
  id: uuid,
  trashedAt: timestamp.nullable(),
  slug: z.string(),
  locale: z.string(),
  title: z.string(),
  blocks: z.unknown(),
  status: z.enum(["draft", "published"]),
  publishedAt: timestamp.nullable(),
  seo: z.unknown(),
  workingTitle: z.string().nullable(),
  workingBlocks: z.unknown().nullable(),
  workingSeo: z.unknown().nullable(),
  version: z.number().int(),
  scheduledPublishAt: timestamp.nullable(),
  scheduledUnpublishAt: timestamp.nullable(),
  approvalState: z.enum(["none", "pending", "approved", "rejected"]),
  approvalNote: z.string().nullable(),
  approvedBy: z.string().nullable(),
  approvedAt: timestamp.nullable(),
  editLeaseActor: z.string().nullable(),
  editLeaseUntil: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
// An allowlist, not a database row: new editorial columns must stay private.
const publishedPageRow = z.object({
  id: uuid,
  slug: z.string(),
  locale: z.string(),
  title: z.string(),
  blocks: z.unknown(),
  status: z.literal("published"),
  publishedAt: timestamp.nullable(),
  seo: z.unknown(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
const sectionRow = row({
  id: uuid,
  key: z.string(),
  locale: z.string(),
  name: z.string(),
  kind: z.enum(["chrome", "reusable"]),
  blocks: z.unknown(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
const revisionRow = row({
  id: uuid,
  subjectType: z.enum(["page", "section"]),
  subjectId: uuid,
  title: z.string().nullable(),
  blocks: z.unknown(),
  seo: z.unknown(),
  name: z.string().nullable(),
  kind: z.enum([
    "create",
    "autosave",
    "named",
    "publish",
    "unpublish",
    "restore",
    "schedule",
    "approval",
  ]),
  actor: z.string(),
  authorKind: z.enum(["user", "agent", "system", "anonymous"]),
  authorId: z.string().nullable(),
  authorLabel: z.string(),
  createdAt: timestamp,
});
const authorCredit = row({
  at: timestamp,
  actor: z.string(),
  authorKind: z.enum(["user", "agent", "system", "anonymous"]),
  authorId: z.string().nullable(),
  authorLabel: z.string(),
  kind: z.string(),
});
const publishedPath = row({
  slug: z.string(),
  title: z.string(),
  description: z.string().optional(),
  imageUrl: z.string().nullable(),
  kind: z.enum(PUBLIC_ENTITY_KINDS),
  priority: z.number(),
  updatedAt: timestamp,
});
const a11yHint = row({
  code: z.enum([
    "missingH1",
    "multipleH1",
    "headingOrder",
    "imageMissing",
    "imageAltUnset",
    "vagueLink",
    "emptyHref",
    "htmlImage",
    "htmlLandmarks",
    "videoMissing",
  ]),
  severity: z.enum(["error", "warning"]),
  blockId: z.string().optional(),
});
const restoreResult = z.discriminatedUnion("subjectType", [
  z.object({
    subjectType: z.literal("page"),
    id: uuid,
    version: z.number().int(),
  }),
  z.object({
    subjectType: z.literal("section"),
    id: uuid,
  }),
]);

/* ------------------------------------------------------------------ pages */

/**
 * The page behind a path, for the public surface.
 *
 * Public, and *only* published rows — a draft must not be readable by URL,
 * because "unlisted" is not a permission model. The admin preview path reads
 * through `cms.getPage`, which is staff-only and can see drafts.
 */
// Location pages snapshot addresses in SEO. Enforce visibility at read time,
// before the asynchronous location listener has unpublished the stored page.
const visibleLocationPage = sql`not exists (
  select 1 from ${contentLayouts}
  where ${contentLayouts.pageId} = ${pages.id}
    and ${contentLayouts.entityType} = 'location'
    and not exists (
      select 1 from ${businessLocations}
      where ${businessLocations.id} = ${contentLayouts.entityId}
        and ${businessLocations.status} = 'visible'
    )
)`;

export const resolvePageForRender = defineService({
  name: "cms.resolvePageForRender",
  summary: "A published snapshot for the trusted server renderer, which applies viewer gates.",
  kind: "query",
  permission: "system",
  external: false,
  input: z.object({ slug: lookupSlug, locale: z.string().default("en") }),
  output: publishedPageRow.nullable(),
  handler: async (input, ctx) => {
    // Pages are stored in the site's own language and *translated*, not
    // duplicated (§4.9). So the lookup is by slug in the source language, and
    // the requested locale decides which words come back — which is what makes
    // /fr/services the same page as /services rather than a parallel one
    // somebody has to remember to keep in step.
    const [source] = await ctx.tx
      .select({
        page: pages,
        defaultLocale: businessProfile.defaultLocale,
      })
      .from(pages)
      .leftJoin(businessProfile, sql`true`)
      .where(
        and(
          eq(pages.slug, input.slug),
          eq(pages.status, "published"),
          isNull(pages.trashedAt),
          visibleLocationPage,
        ),
      )
      .limit(1);

    const page = source?.page;
    if (!page) return null;

    // A published flag is a cache of "this may render". Registered vetoes
    // re-derive the answer from the ledger that owns it (C8.16: a withdrawn
    // consent unpublishes the case-study page even if the flag was put back
    // by hand), so the public route never serves what the ledger forbids.
    if ((await blockingVetoes(ctx.tx, { id: page.id, slug: page.slug })).length > 0) {
      return null;
    }

    const sourceLocale = source?.defaultLocale ?? page.locale;
    if (input.locale === sourceLocale) return publishedPageRow.parse(page);

    const translation = await ctx.callAsSystem(getTranslation, {
      entityType: "page",
      entityId: page.id,
      locale: input.locale,
    });
    if (!translation) {
      // No reviewed translation: the page is served in the site's own
      // language rather than not at all. A visitor who followed a French link
      // to an untranslated page should read the English one, not a 404 — and
      // hreflang only ever advertises the locales that do have one.
      return publishedPageRow.parse(page);
    }

    const fields = translation.fields as {
      title?: string;
      blocks?: unknown;
      seo?: unknown;
    };
    return publishedPageRow.parse({
      ...page,
      title: fields.title ?? page.title,
      blocks: fields.blocks ?? page.blocks,
      seo: fields.seo ?? page.seo,
    });
  },
});

function publicBlockTree(value: unknown): unknown {
  if (!Array.isArray(value)) return [];
  return (value as BlockNode[]).map((node) => ({
    ...node,
    ...(node.children !== undefined
      ? { children: node.type === "paywall" ? [] : publicBlockTree(node.children) }
      : {}),
  }));
}

export const resolvePage = defineService({
  name: "cms.resolvePage",
  summary: "Published public content at a path; editorial fields and gated bodies are excluded.",
  kind: "query",
  permission: "public",
  input: z.object({ slug: lookupSlug, locale: z.string().default("en") }),
  output: publishedPageRow.nullable(),
  handler: async (input, ctx) => {
    const page = await ctx.callAsSystem(resolvePageForRender, input);
    // Gate evaluation, metering and entitlement-aware delivery belong to the
    // server renderer. A raw public JSON lookup cannot reveal the hidden tree.
    return page ? { ...page, blocks: publicBlockTree(page.blocks) } : null;
  },
});

export const getPage = defineService({
  name: "cms.getPage",
  summary: "One page by id, including drafts.",
  kind: "query",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: pageRow,
  handler: async (input, ctx) => {
    const [page] = await ctx.tx
      .select()
      .from(pages)
      .where(and(eq(pages.id, input.id), isNull(pages.trashedAt)))
      .limit(1);
    if (!page) throw new ServiceError("not_found", `no page with id ${input.id}`);
    return page;
  },
});

export const listPages = defineService({
  name: "cms.listPages",
  summary: "Every page, newest first.",
  kind: "query",
  permission: "scoped",
  input: z.object({
    /** The recovery view: trashed pages only (C11.14). */
    trashedOnly: z.boolean().default(false),
    /** Bounded recovery callers need only the candidate paths they own. */
    slugs: z.array(z.string().max(2_048)).max(1_002).optional(),
  }),
  output: listed(pageRow),
  handler: (input, ctx) =>
    ctx.tx
      .select()
      .from(pages)
      .where(
        and(
          input.trashedOnly ? isNotNull(pages.trashedAt) : isNull(pages.trashedAt),
          input.slugs ? inArray(pages.slug, input.slugs) : undefined,
        ),
      )
      .orderBy(desc(pages.updatedAt)),
});

/**
 * Published pages as paths — the sitemap source this module contributes (§5).
 *
 * Public because a sitemap is public. It returns only what is already readable
 * at a URL, so it cannot leak a draft.
 */
export const publishedPaths = defineService({
  name: "cms.publishedPaths",
  summary: "Every published page's path, for sitemaps and navigation.",
  kind: "query",
  permission: "public",
  input: z.object({ locale: z.string().default("en") }),
  output: listed(publishedPath),
  handler: async (input, ctx) => {
    const candidates = await ctx.tx
      .select({
        id: pages.id,
        slug: pages.slug,
        title: pages.title,
        seo: pages.seo,
        updatedAt: pages.updatedAt,
      })
      .from(pages)
      .where(and(eq(pages.status, "published"), isNull(pages.trashedAt), visibleLocationPage))
      .orderBy(pages.slug);

    const markedPosts = new Set(
      (await ctx.tx.select({ pageId: blogPosts.pageId }).from(blogPosts)).map(
        (post) => post.pageId,
      ),
    );

    // A sitemap advertises what may render. Registered vetoes re-derive that
    // from the owning ledger (C8.16), so a case study whose consent was
    // withdrawn leaves the sitemap with the page — even if the status flag
    // was put back by hand.
    const published: typeof candidates = [];
    for (const page of candidates) {
      if ((page.seo as { noindex?: boolean } | null)?.noindex) continue;
      if ((await blockingVetoes(ctx.tx, { id: page.id, slug: page.slug })).length > 0) {
        continue;
      }
      published.push(page);
    }

    const [business] = await ctx.tx
      .select({ defaultLocale: businessProfile.defaultLocale })
      .from(businessProfile)
      .limit(1);

    const toEntry = (slug: string, page: (typeof published)[number]) => {
      const fields = (page.seo ?? {}) as {
        title?: string;
        description?: string;
        ogImage?: string;
      };
      return {
        slug,
        title: fields.title ?? page.title,
        description: fields.description,
        imageUrl: fields.ogImage ?? null,
        kind: markedPosts.has(page.id) ? ("article" as const) : kindFromSlug(page.slug),
        priority: priorityFromSlug(page.slug),
        updatedAt: page.updatedAt,
      };
    };

    if (!business || input.locale === business.defaultLocale) {
      return published.map((page) => toEntry(page.slug, page));
    }

    // A locale's sitemap lists what that locale actually has (§5). A page with
    // no reviewed translation is served in the site's own language, and
    // listing it under /fr/ would advertise a French page that is in English.
    const translated = new Set(
      await ctx.callAsSystem(translatedIds, {
        entityType: "page",
        locale: input.locale,
        ids: published.map((page) => page.id),
      }),
    );

    return published
      .filter((page) => translated.has(page.id))
      .map((page) =>
        toEntry(
          // The prefix belongs in the sitemap because it is the address a
          // crawler should fetch.
          page.slug === "" ? input.locale : `${input.locale}/${page.slug}`,
          page,
        ),
      );
  },
});

/**
 * Which of these addresses a visitor can open right now (C9.39).
 *
 * The question a block asks when it links to other pages on the site and
 * would rather drop a link than send somebody to a 404 — a link-in-bio entry
 * for a product that was unpublished last night. `publishedPaths` answers it
 * too, but by walking every page and its vetoes, which is a sitemap's cost and
 * not a page render's. This reads only the slugs it was given, through the
 * same three rules: published, not in the trash, no veto from the ledger
 * that owns it.
 *
 * Public because the answer is: a published page is already readable at its
 * address, and an unpublished one answers 404 to anybody who asks there.
 */
export const livePaths = defineService({
  name: "cms.livePaths",
  summary: "Which of the given page addresses are published and may render now.",
  kind: "query",
  permission: "public",
  input: z.object({ slugs: z.array(lookupSlug).max(200) }),
  output: z.object({ slugs: listed(z.string()) }),
  handler: async (input, ctx) => {
    const asked = [...new Set(input.slugs)];
    if (asked.length === 0) return { slugs: [] };
    const found = await ctx.tx
      .select({ id: pages.id, slug: pages.slug })
      .from(pages)
      .where(
        and(
          inArray(pages.slug, asked),
          eq(pages.status, "published"),
          isNull(pages.trashedAt),
          visibleLocationPage,
        ),
      );
    const live: string[] = [];
    for (const page of found) {
      if ((await blockingVetoes(ctx.tx, { id: page.id, slug: page.slug })).length > 0) continue;
      live.push(page.slug);
    }
    return { slugs: [...new Set(live)].sort() };
  },
});

/**
 * Published pages whose title or summary match a visitor's search (C1.38).
 *
 * The public /search page searched only products, so a wedding photographer's
 * site answered "wedding" with nothing. This is the pages half: title, SEO
 * title and SEO description only — never the body — so a search can never
 * surface text from behind a paywall or a members-only block, and the same
 * vetoes that keep a page out of the sitemap keep it out of results.
 * Product pages are left to the product results beside these.
 */
export const searchPublishedPages = defineService({
  name: "cms.searchPublishedPages",
  summary: "Published pages matching a search term, by title and summary.",
  kind: "query",
  permission: "public",
  input: z.object({
    term: z.string().trim().min(1).max(120),
    limit: z.number().int().min(1).max(50).default(10),
  }),
  output: listed(
    row({
      slug: z.string(),
      title: z.string(),
      description: z.string().nullable(),
      kind: z.string(),
    }),
  ),
  handler: async (input, ctx) => {
    const [business] = await ctx.tx
      .select({ defaultLocale: businessProfile.defaultLocale })
      .from(businessProfile)
      .limit(1);
    const pattern = `%${input.term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const candidates = await ctx.tx
      .select({ id: pages.id, slug: pages.slug, title: pages.title, seo: pages.seo })
      .from(pages)
      .where(
        and(
          eq(pages.status, "published"),
          isNull(pages.trashedAt),
          eq(pages.locale, business?.defaultLocale ?? "en"),
          visibleLocationPage,
          // The product results beside these already cover the shop.
          sql`${pages.slug} <> 'products' and ${pages.slug} not like 'products/%'`,
          or(
            sql`${pages.title} ilike ${pattern}`,
            sql`${pages.seo}->>'title' ilike ${pattern}`,
            sql`${pages.seo}->>'description' ilike ${pattern}`,
          ),
        ),
      )
      .orderBy(asc(pages.slug))
      .limit(input.limit * 2);
    const found = [];
    for (const page of candidates) {
      if (found.length >= input.limit) break;
      if ((await blockingVetoes(ctx.tx, { id: page.id, slug: page.slug })).length > 0) continue;
      const seo = (page.seo ?? {}) as { title?: string; description?: string };
      found.push({
        slug: page.slug,
        title: seo.title ?? page.title,
        description: seo.description ?? null,
        kind: kindFromSlug(page.slug),
      });
    }
    return found;
  },
});

const duplicateSlug = (slugValue: string) =>
  new ServiceError(
    "conflict",
    slugValue === ""
      ? "There is already a home page for this language."
      : `Another page already lives at /${slugValue}.`,
  );

export const createPage = defineService({
  name: "cms.createPage",
  writeClass: "blocks",
  summary: "Add a page.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    slug,
    locale: z.string().default("en"),
    title: z.string().min(1),
    blocks: blockTreeSchema("page").default([]),
    seo,
  }),
  output: pageRow,
  handler: async (input, ctx) => {
    const over = budgetMessage(input.blocks);
    if (over) throw new ServiceError("validation", over);
    const [page] = await ctx.tx
      .insert(pages)
      .values(input)
      .returning()
      .catch((error: unknown) => {
        if (isUniqueViolation(error, "pages_slug_locale_idx")) {
          throw duplicateSlug(input.slug);
        }
        throw error;
      });
    await writeRevision(ctx.tx, {
      subjectType: "page",
      subjectId: page!.id,
      title: page!.title,
      blocks: page!.blocks,
      seo: page!.seo,
      kind: "create",
      actor: actorString(ctx.actor),
    });
    ctx.setSubject("page", page!.id);
    ctx.queueEvent("cms.pageCreated", { pageId: page!.id, slug: page!.slug });
    return page!;
  },
});

/**
 * Remove one draft page.
 *
 * Kept deliberately narrower than a generic delete: published content must be
 * taken offline in a separate, auditable action first. The builder uses this
 * only to make rolling back a proposal-created page restore the true prior
 * state (non-existence), not leave an invisible draft behind.
 */
export const deleteDraftPage = defineService({
  name: "cms.deleteDraftPage",
  writeClass: "destructive",
  summary: "Permanently remove one draft page.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: row({ id: uuid, slug: z.string() }),
  handler: async (input, ctx) => {
    await lockContactIdentityForRead(ctx.tx);
    await markReaderOwnershipWriter(ctx.tx);
    const [page] = await ctx.tx.select().from(pages).where(eq(pages.id, input.id)).limit(1);
    if (!page) throw new ServiceError("not_found", `no page with id ${input.id}`);
    if (page.status !== "draft") {
      throw new ServiceError(
        "conflict",
        "A published page must be taken offline before it can be removed.",
      );
    }
    const [unheld] = await ctx.tx
      .select({ id: pages.id })
      .from(pages)
      .where(
        and(
          eq(pages.id, page.id),
          withoutHoldCascade(
            blogReaderComments,
            blogReaderComments.pageId,
            sql`${pages.id}`,
            blogReaderComments.contactId,
            "cms.readerComments",
          ),
        ),
      )
      .limit(1);
    if (!unheld)
      throw new ServiceError(
        "conflict",
        "This page contains reader evidence under a retention hold. Take it offline and retain it privately.",
      );
    await ctx.tx
      .delete(contentRevisions)
      .where(
        and(eq(contentRevisions.subjectType, "page"), eq(contentRevisions.subjectId, page.id)),
      );
    const [removed] = await ctx.tx
      .delete(pages)
      .where(
        and(
          eq(pages.id, page.id),
          withoutHoldCascade(
            blogReaderComments,
            blogReaderComments.pageId,
            sql`${pages.id}`,
            blogReaderComments.contactId,
            "cms.readerComments",
          ),
        ),
      )
      .returning({ id: pages.id });
    if (!removed)
      throw new ServiceError(
        "conflict",
        "This page contains reader evidence under a retention hold. Take it offline and retain it privately.",
      );
    ctx.setSubject("page", page.id);
    ctx.queueEvent("cms.pageDeleted", { pageId: page.id, slug: page.slug });
    return { id: page.id, slug: page.slug };
  },
});

/**
 * Reversible removal for pages, drafts and published alike (C11.14).
 *
 * Trashing a page is instant takedown: the public lookup, the sitemap, the
 * search source and every scheduled job filter `trashed_at`, so a trashed
 * page is gone from every surface even though its row — slug, revisions,
 * working copy, schedule and all — stays exactly where it was. Restore puts
 * the same row back; because trash never released the slug, another page
 * could not have taken it, and the restore check below refuses the
 * (normally unreachable) case where one somehow has.
 *
 * Reader comments can carry contact-scoped retention holds. A hold prevents
 * cascading deletion of the page and every row that exists only for it:
 * revisions, layouts,
 * preview links, presence, comments and translations.
 */
const trash = makeTrashServices<typeof pages.$inferSelect>({
  family: "cms",
  names: {
    remove: "cms.removePage",
    restore: "cms.restorePage",
    purge: "cms.purgePage",
    purgeExpired: "cms.purgeExpiredPages",
  },
  events: {
    trashed: "cms.pageTrashed",
    restored: "cms.pageRestored",
    purged: "cms.pagePurged",
  },
  table: pages,
  rowSchema: pageRow,
  subjectKind: "page",
  gone: "That page is not here.",
  beforePurge: async (tx) => {
    await lockContactIdentityForRead(tx);
    await markReaderOwnershipWriter(tx);
  },
  holdGuard: withoutHoldCascade(
    blogReaderComments,
    blogReaderComments.pageId,
    sql`${pages.id}`,
    blogReaderComments.contactId,
    "cms.readerComments",
  ),
  purgeChildren: async (tx, ids) => {
    await tx
      .delete(contentRevisions)
      .where(
        and(eq(contentRevisions.subjectType, "page"), inArray(contentRevisions.subjectId, ids)),
      );
    await tx.delete(contentLayouts).where(inArray(contentLayouts.pageId, ids));
    await tx.delete(contentPreviewLinks).where(inArray(contentPreviewLinks.pageId, ids));
    await tx.delete(contentPresence).where(inArray(contentPresence.pageId, ids));
    await tx.delete(contentComments).where(inArray(contentComments.pageId, ids));
    await tx
      .delete(entityTranslations)
      .where(
        and(eq(entityTranslations.entityType, "page"), inArray(entityTranslations.entityId, ids)),
      );
  },
  restoreCheck: async (tx, restored) => {
    const [clash] = await tx
      .select({ id: pages.id })
      .from(pages)
      .where(
        and(
          eq(pages.slug, restored.slug),
          eq(pages.locale, restored.locale),
          sql`${pages.id} <> ${restored.id}`,
        ),
      )
      .limit(1);
    // Trash keeps the original row, so its slug stays reserved and this
    // cannot fire through the services. It guards the one remaining path —
    // a hand-repaired database where another row was given the slug — and
    // refuses rather than silently renaming the page onto a broken address.
    if (clash) {
      throw new ServiceError(
        "conflict",
        restored.slug === ""
          ? "Another home page now exists for this language. Remove or rename it before restoring."
          : `Another page now lives at /${restored.slug}. Remove or rename it before restoring.`,
      );
    }
  },
});
export const {
  remove: removePage,
  restore: restorePage,
  purge: purgePage,
  purgeExpired: purgeExpiredPages,
} = trash;

const DEMO_PAGE = {
  en: {
    title: "[Demo] A clear first project",
    body: "This isolated example page is safe to edit, reload, reset or purge from Demo scenarios.",
  },
  fr: {
    title: "[Demo] Un premier projet clair",
    body: "Cette page exemple isolee peut etre modifiee, rechargee, reinitialisee ou purgee.",
  },
  es: {
    title: "[Demo] Un primer proyecto claro",
    body: "Esta pagina de ejemplo aislada se puede editar, recargar, reiniciar o purgar.",
  },
} as const;

function cmsDemoContribution(scenarioKey: string) {
  return scenarioKey === "seed.current-modules"
    ? { key: "cms.current-modules", version: 1 }
    : { key: "cms.demo-page", version: 1 };
}

function cmsDemoOutcome(scenarioKey: string) {
  return scenarioKey === "seed.current-modules"
    ? "cms.current-modules.visible"
    : "cms.demo-page.visible";
}

export const loadDemoCms = defineService({
  name: "cms.loadDemoFixture",
  summary: "Load the CMS contribution for a tracked demo run.",
  kind: "mutation",
  permission: "scoped",
  input: demoHandlerInputSchema,
  output: demoLoadResultSchema,
  handler: async (input, ctx) => {
    await requireDemoHandlerRun(ctx.tx, input, cmsDemoContribution(input.scenarioKey), "load");
    const copy = DEMO_PAGE[input.locale as keyof typeof DEMO_PAGE];
    if (!copy) throw new ServiceError("validation", "Unsupported demo locale.");
    const page = await ctx.callAsSystem(createPage, {
      slug: "freeholder-demo-project",
      locale: input.locale,
      title: copy.title,
      blocks: [
        {
          id: "demo-project-heading",
          type: "heading",
          props: { text: copy.title, level: 1, align: "start" },
        },
        {
          id: "demo-project-intro",
          type: "text",
          props: { body: copy.body, align: "start", measure: true },
        },
      ],
      seo: {},
    });
    return demoLoadResultSchema.parse({
      records: [
        {
          fixtureKey: "project-page",
          subjectType: "page",
          subjectId: page.id,
          label: page.title,
        },
      ],
    });
  },
});

export const purgeDemoCms = defineService({
  name: "cms.purgeDemoFixture",
  summary: "Purge only pages proven to belong to a tracked demo run.",
  kind: "mutation",
  permission: "scoped",
  input: demoHandlerInputSchema,
  output: demoPurgeResultSchema,
  handler: async (input, ctx) => {
    await requireDemoHandlerRun(ctx.tx, input, cmsDemoContribution(input.scenarioKey), "purge");
    const purged: Array<{ subjectType: string; subjectId: string }> = [];
    for (const record of input.records) {
      if (record.fixtureKey !== "project-page" || record.subjectType !== "page") {
        throw new ServiceError("validation", "Unexpected CMS demo provenance.");
      }
      const [page] = await ctx.tx
        .select({ id: pages.id, status: pages.status })
        .from(pages)
        .where(eq(pages.id, record.subjectId))
        .limit(1);
      if (page?.status === "published") {
        await ctx.callAsSystem(publishPage, { id: page.id, published: false });
      }
      if (page) await ctx.callAsSystem(deleteDraftPage, { id: page.id });
      purged.push({ subjectType: record.subjectType, subjectId: record.subjectId });
    }
    return demoPurgeResultSchema.parse({ purged });
  },
});

export const verifyDemoCms = defineService({
  name: "cms.verifyDemoFixture",
  summary: "Verify the visible CMS outcome for a tracked demo run.",
  kind: "query",
  permission: "scoped",
  input: demoHandlerInputSchema,
  output: demoVerifyResultSchema,
  handler: async (input, ctx) => {
    await requireDemoHandlerRun(ctx.tx, input, cmsDemoContribution(input.scenarioKey), "verify");
    const ids = input.records
      .filter((record) => record.subjectType === "page")
      .map((record) => record.subjectId);
    const [page] = ids.length
      ? await ctx.tx
          .select({ id: pages.id, slug: pages.slug, title: pages.title })
          .from(pages)
          .where(eq(pages.id, ids[0]!))
          .limit(1)
      : [];
    return demoVerifyResultSchema.parse({
      outcomes: [
        {
          key: cmsDemoOutcome(input.scenarioKey),
          achieved: page?.slug === "freeholder-demo-project" && page.title.startsWith("[Demo]"),
          detail: page?.title,
        },
      ],
    });
  },
});

/**
 * Save a page, keeping the previous version.
 *
 * The revision is written *before* the update, inside the same transaction, so
 * "restore" always has somewhere to go back to and a failed save cannot leave a
 * revision describing a state that never existed (§2 principle 12).
 */
export const updatePage = defineService({
  name: "cms.updatePage",
  writeClass: "blocks",
  summary: "Change a page's content or settings.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    expectedVersion: z.number().int().positive().optional(),
    slug: slug.optional(),
    title: z.string().min(1).optional(),
    blocks: blockTreeSchema("page").optional(),
    seo: seo.optional(),
  }),
  output: pageRow,
  handler: async (input, ctx) => {
    const { id, expectedVersion, ...changes } = input;
    if (Object.keys(changes).length === 0) {
      throw new ServiceError("validation", "cms.updatePage: nothing to change");
    }

    const [before] = await ctx.tx
      .select()
      .from(pages)
      .where(and(eq(pages.id, id), isNull(pages.trashedAt)))
      .limit(1)
      .for("update");
    if (!before) throw new ServiceError("not_found", `no page with id ${id}`);
    if (expectedVersion !== undefined && before.version !== expectedVersion) {
      throw new ServiceError(
        "conflict",
        "This page changed after you opened it. Reload before saving again.",
      );
    }
    if (
      before.status === "published" &&
      changes.slug !== undefined &&
      changes.slug !== before.slug &&
      !permits(ctx.actor, "scoped", "cms.publishPage", "mutation")
    ) {
      throw new ServiceError(
        "permission",
        "Renaming a published page's address requires permission to publish pages.",
      );
    }

    await writeRevision(ctx.tx, {
      subjectType: "page",
      subjectId: before.id,
      title: before.workingTitle ?? before.title,
      blocks: before.workingBlocks ?? before.blocks,
      seo: before.workingSeo ?? before.seo,
      kind: "autosave",
      actor: actorString(ctx.actor),
    });

    const nextWorkingTitle = changes.title ?? before.workingTitle ?? before.title;
    const nextWorkingBlocks = changes.blocks ?? before.workingBlocks ?? before.blocks;
    const nextWorkingSeo = changes.seo ?? before.workingSeo ?? before.seo;
    if (changes.blocks !== undefined) {
      const over = budgetMessage(nextWorkingBlocks as BlockNode[]);
      if (over) throw new ServiceError("validation", over);
    }
    const publishedContentEdit =
      before.status === "published" &&
      (changes.title !== undefined || changes.blocks !== undefined || changes.seo !== undefined);

    const [page] = await ctx.tx
      .update(pages)
      .set({
        ...(changes.slug !== undefined ? { slug: changes.slug } : {}),
        ...(publishedContentEdit
          ? {}
          : {
              ...(changes.title !== undefined ? { title: changes.title } : {}),
              ...(changes.blocks !== undefined ? { blocks: changes.blocks } : {}),
              ...(changes.seo !== undefined ? { seo: changes.seo } : {}),
            }),
        workingTitle: nextWorkingTitle,
        workingBlocks: nextWorkingBlocks,
        workingSeo: nextWorkingSeo,
        version: before.version + 1,
      })
      .where(and(eq(pages.id, id), isNull(pages.trashedAt)))
      .returning()
      .catch((error: unknown) => {
        if (changes.slug !== undefined && isUniqueViolation(error, "pages_slug_locale_idx")) {
          throw duplicateSlug(changes.slug);
        }
        throw error;
      });

    // §5: "automatic redirect creation on slug change — slugs never silently
    // break". Renaming a page is a normal editorial act; every link anyone
    // ever shared to the old address breaking is not, and the platform is the
    // only party that can see the rename happen.
    //
    // Elevated because an owner renaming a page has not asked for a redirect
    // and should not have to; it rides the same transaction, so a page that
    // moved and a redirect that records it commit together or not at all.
    if (changes.slug !== undefined && changes.slug !== before.slug) {
      await ctx.callAsSystem(recordRedirect, {
        fromPath: before.slug,
        toPath: page!.slug,
        locale: before.locale,
        source: "slug-change",
      });
      if (page!.status === "published") {
        await queueIndexNow(
          ctx,
          [before.slug, page!.slug],
          `indexnow:${page!.id}:rename:${before.slug}:${page!.slug}`,
        );
      }
    }

    if (changes.blocks !== undefined) {
      await ctx.call(detachLayout, { pageId: page!.id }).catch((error: unknown) => {
        if (error instanceof ServiceError && error.code === "not_found") return;
        throw error;
      });
    }

    ctx.setSubject("page", page!.id);
    ctx.queueEvent("cms.pageUpdated", { pageId: page!.id, slug: page!.slug });
    return page!;
  },
});

/**
 * Apply a reviewed merge of a stale edit (C2.03).
 *
 * The editor has already seen `cms.describeConflict`. This write is the same
 * working-copy update as `cms.updatePage`, but only after the caller names the
 * current server version — "keep mine" is explicit, not a silent overwrite.
 */
export const mergePage = defineService({
  name: "cms.mergePage",
  summary: "Write a reviewed merge onto the working draft at the current version.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    expectedVersion: z.number().int().positive(),
    title: z.string().min(1).optional(),
    blocks: blockTreeSchema("page").optional(),
    seo: seo.optional(),
  }),
  output: pageRow,
  handler: async (input, ctx) => ctx.call(updatePage, input),
});

export const pageAccessibilityReport = defineService({
  name: "cms.pageAccessibilityReport",
  summary: "Heading, alt, link and landmark hints for one page.",
  kind: "query",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: z.object({ hints: listed(a11yHint) }),
  handler: async (input, ctx) => {
    const page = await ctx.call(getPage, { id: input.id });
    const blocks = page.workingBlocks ?? page.blocks;
    return {
      hints: analyzeAccessibility(Array.isArray(blocks) ? (blocks as BlockNode[]) : [], {
        context: "page",
      }),
    };
  },
});

export const publishPage = defineService({
  name: "cms.publishPage",
  summary: "Make a page live, or take it back to draft.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    published: z.boolean(),
    expectedVersion: z.number().int().positive().optional(),
    /**
     * The date the page was first published, when it was first published
     * somewhere else (C3.22: an imported post keeps its WordPress date, so
     * the blog listing orders and dates it truthfully). Never in the future.
     */
    publishedAt: z.iso.datetime({ offset: true }).optional(),
  }),
  output: pageRow,
  handler: async (input, ctx) => {
    if (
      input.publishedAt &&
      (!input.published || new Date(input.publishedAt).getTime() > Date.now())
    ) {
      throw new ServiceError(
        "validation",
        "An original publication date applies only when publishing, and cannot be in the future.",
      );
    }
    const [before] = await ctx.tx
      .select()
      .from(pages)
      .where(and(eq(pages.id, input.id), isNull(pages.trashedAt)))
      .limit(1)
      .for("update");
    if (!before) throw new ServiceError("not_found", `no page with id ${input.id}`);
    if (input.expectedVersion !== undefined && before.version !== input.expectedVersion) {
      throw new ServiceError(
        "conflict",
        "This page changed after you reviewed it. Reload before publishing again.",
      );
    }
    if (input.published && before.approvalState === "pending") {
      throw new ServiceError(
        "conflict",
        "This page is waiting for approval. Approve it before publishing.",
      );
    }
    const title = before.workingTitle ?? before.title;
    const blocks = before.workingBlocks ?? before.blocks;
    const seo = before.workingSeo ?? before.seo;
    if (input.published) {
      const tree = Array.isArray(blocks) ? (blocks as BlockNode[]) : [];
      const blocked = publishA11yMessage(analyzeAccessibility(tree, { context: "page" }));
      if (blocked) throw new ServiceError("validation", blocked);
      const over = budgetMessage(tree);
      if (over) throw new ServiceError("validation", over);
    }
    await writeRevision(ctx.tx, {
      subjectType: "page",
      subjectId: before.id,
      title,
      blocks,
      seo,
      kind: input.published ? "publish" : "unpublish",
      name: input.published ? "Published" : "Unpublished",
      actor: actorString(ctx.actor),
    });
    const [page] = await ctx.tx
      .update(pages)
      .set({
        status: input.published ? "published" : "draft",
        publishedAt: input.published
          ? input.publishedAt
            ? new Date(input.publishedAt)
            : (before.publishedAt ?? sql`now()`)
          : null,
        ...(input.published
          ? {
              title,
              blocks,
              seo,
              workingTitle: title,
              workingBlocks: blocks,
              workingSeo: seo,
              scheduledPublishAt: null,
              approvalState: "none",
              approvalNote: null,
              approvedBy: null,
              approvedAt: null,
            }
          : { scheduledUnpublishAt: null }),
        version: before.version + 1,
      })
      .where(eq(pages.id, input.id))
      .returning();
    if (!page) throw new ServiceError("not_found", `no page with id ${input.id}`);
    if (input.published && before.status === "published" && !input.publishedAt) {
      await ctx.tx
        .update(blogPosts)
        .set({ sourceModifiedAt: sql`now()` })
        .where(eq(blogPosts.pageId, page.id));
    }
    ctx.setSubject("page", page.id);
    ctx.queueEvent(input.published ? "cms.pagePublished" : "cms.pageUnpublished", {
      pageId: page.id,
      slug: page.slug,
    });
    await queueIndexNow(
      ctx,
      [page.slug],
      `indexnow:${page.id}:${input.published ? "published" : "unpublished"}`,
    );
    return page;
  },
});

/* --------------------------------------------------------------- sections */

/**
 * A chrome section by key, for the layout. Public: the header and footer are
 * on every page a visitor can already see.
 */
export const getSection = defineService({
  name: "cms.getSection",
  summary: "One section by key — the header, the footer, a saved arrangement.",
  kind: "query",
  permission: "public",
  input: z.object({
    key: z.string().min(1),
    locale: z.string().default("en"),
    fallback: z.boolean().default(true),
  }),
  output: sectionRow.nullable(),
  handler: async (input, ctx) => {
    const [section] = await ctx.tx
      .select()
      .from(sections)
      .where(and(eq(sections.key, input.key), eq(sections.locale, input.locale)))
      .limit(1);
    if (section || !input.fallback) return section ?? null;

    // Missing translated chrome falls back as one coherent header/footer,
    // just as an untranslated page falls back to its source content. It must
    // not disappear around an otherwise usable translated page.
    const [business] = await ctx.tx
      .select({ defaultLocale: businessProfile.defaultLocale })
      .from(businessProfile)
      .limit(1);
    const [source] = business
      ? await ctx.tx
          .select()
          .from(sections)
          .where(and(eq(sections.key, input.key), eq(sections.locale, business.defaultLocale)))
          .limit(1)
      : [];
    if (source) return source;

    // A business may change its default after the original seed. Until the
    // owner creates that new variant, keep the last complete chrome row rather
    // than turning the whole shell blank.
    const [existing] = await ctx.tx
      .select()
      .from(sections)
      .where(eq(sections.key, input.key))
      .orderBy(asc(sections.locale))
      .limit(1);
    return existing ?? null;
  },
});

export const listSections = defineService({
  name: "cms.listSections",
  summary: "Every section, chrome first.",
  kind: "query",
  permission: "scoped",
  input: z.object({}),
  output: listed(sectionRow),
  handler: (_input, ctx) => ctx.tx.select().from(sections).orderBy(sections.kind, sections.name),
});

export const updateSection = defineService({
  name: "cms.updateSection",
  writeClass: "blocks",
  summary: "Change a section's content.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    key: z.string().min(1),
    locale: z.string().default("en"),
    name: z.string().min(1).optional(),
    blocks: z.unknown(),
  }),
  output: sectionRow,
  handler: async (input, ctx) => {
    const [before] = await ctx.tx
      .select()
      .from(sections)
      .where(and(eq(sections.key, input.key), eq(sections.locale, input.locale)))
      .limit(1);
    if (!before) {
      throw new ServiceError("not_found", `no section named "${input.key}"`);
    }
    const context = before.kind === "chrome" ? "chrome" : "page";
    let blocks: BlockNode[];
    try {
      blocks = parseBlockTree(input.blocks, context);
    } catch (error) {
      if (error instanceof BlockValidationError) {
        throw new ServiceError("validation", error.message);
      }
      throw error;
    }

    await writeRevision(ctx.tx, {
      subjectType: "section",
      subjectId: before.id,
      title: before.name,
      blocks: before.blocks,
      kind: "autosave",
      actor: actorString(ctx.actor),
    });

    const [section] = await ctx.tx
      .update(sections)
      .set({ blocks, ...(input.name ? { name: input.name } : {}) })
      .where(eq(sections.id, before.id))
      .returning();

    ctx.setSubject("section", section!.id);
    ctx.queueEvent("cms.sectionUpdated", { key: section!.key });
    return section!;
  },
});

/**
 * Start one translated chrome row from the source section. The copy is data,
 * visible in the ordinary section editor and removable/editable by the owner;
 * there is no hidden hardcoded multilingual header in the layout.
 */
export const createSectionLocale = defineService({
  name: "cms.createSectionLocale",
  summary: "Create an editable locale variant of one site-chrome section.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    key: z.string().min(1),
    locale: z.string().min(2).max(35),
  }),
  output: sectionRow,
  handler: async (input, ctx) => {
    const [business] = await ctx.tx
      .select({
        defaultLocale: businessProfile.defaultLocale,
        enabledLocales: businessProfile.enabledLocales,
      })
      .from(businessProfile)
      .limit(1);
    if (!business?.enabledLocales.includes(input.locale)) {
      throw new ServiceError("validation", "Choose a locale this site publishes.");
    }
    const [existing] = await ctx.tx
      .select({ id: sections.id })
      .from(sections)
      .where(and(eq(sections.key, input.key), eq(sections.locale, input.locale)))
      .limit(1);
    if (existing) {
      throw new ServiceError("conflict", "That locale variant already exists.");
    }
    const [defaultSource] = await ctx.tx
      .select()
      .from(sections)
      .where(and(eq(sections.key, input.key), eq(sections.locale, business.defaultLocale)))
      .limit(1);
    const [anySource] = defaultSource
      ? []
      : await ctx.tx
          .select()
          .from(sections)
          .where(eq(sections.key, input.key))
          .orderBy(asc(sections.locale))
          .limit(1);
    const source = defaultSource ?? anySource;
    if (!source) throw new ServiceError("not_found", `no section named "${input.key}"`);
    try {
      const [created] = await ctx.tx
        .insert(sections)
        .values({
          key: source.key,
          locale: input.locale,
          name: source.name,
          kind: source.kind,
          blocks: parseBlockTree(source.blocks, "chrome"),
        })
        .returning();
      await writeRevision(ctx.tx, {
        subjectType: "section",
        subjectId: created!.id,
        title: created!.name,
        blocks: created!.blocks,
        kind: "create",
        actor: actorString(ctx.actor),
      });
      ctx.setSubject("section", created!.id);
      ctx.queueEvent("cms.sectionLocalized", {
        key: source.key,
        locale: input.locale,
      });
      return created!;
    } catch (error) {
      if (isUniqueViolation(error, "sections_key_locale_idx")) {
        throw new ServiceError("conflict", "That locale variant already exists.");
      }
      throw error;
    }
  },
});

/* -------------------------------------------------------------- revisions */

export const listRevisions = defineService({
  name: "cms.listRevisions",
  summary: "Attributed earlier versions of a page or section.",
  kind: "query",
  permission: "scoped",
  input: z.object({
    subjectType: z.enum(["page", "section"]),
    subjectId: z.string().uuid(),
    actor: z.string().min(1).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  }),
  output: listed(revisionRow),
  handler: async (input, ctx) => {
    const rows = await ctx.tx
      .select()
      .from(contentRevisions)
      .where(
        and(
          eq(contentRevisions.subjectType, input.subjectType),
          eq(contentRevisions.subjectId, input.subjectId),
          ...(input.actor ? [eq(contentRevisions.actor, input.actor)] : []),
        ),
      )
      .orderBy(desc(contentRevisions.createdAt))
      .limit(input.limit);
    const authors = await resolveAuthors(
      ctx.tx,
      rows.map((row) => row.actor),
    );
    return rows.map((row) => {
      const author = authors.get(row.actor) ?? {
        actor: row.actor,
        kind: "anonymous" as const,
        id: null,
        label: row.actor,
      };
      return {
        ...row,
        authorKind: author.kind,
        authorId: author.id,
        authorLabel: author.label,
      };
    });
  },
});

/**
 * Who created, last edited and last published a page, plus every distinct
 * author on the trail. Derived from revisions so there is one record of
 * authorship, not a second set of columns that can drift (C2.02).
 */
export const pageAuthorSummary = defineService({
  name: "cms.pageAuthorSummary",
  summary: "The people who have authored a page, and the latest of each role.",
  kind: "query",
  permission: "scoped",
  input: z.object({ pageId: z.string().uuid() }),
  output: z.object({
    created: authorCredit.nullable(),
    lastEdited: authorCredit.nullable(),
    lastPublished: authorCredit.nullable(),
    authors: listed(
      row({
        actor: z.string(),
        kind: z.string(),
        id: z.string().nullable(),
        label: z.string(),
      }),
    ),
  }),
  handler: async (input, ctx) => {
    const events = await ctx.call(listRevisions, {
      subjectType: "page",
      subjectId: input.pageId,
      limit: 100,
    });
    const oldest = events.at(-1);
    const newest = events[0];
    const published = events.find((event) => event.kind === "publish");
    const authors = new Map<
      string,
      { actor: string; kind: string; id: string | null; label: string }
    >();
    for (const event of [...events].reverse()) {
      authors.set(event.actor, {
        actor: event.actor,
        kind: event.authorKind,
        id: event.authorId,
        label: event.authorLabel,
      });
    }
    const credit = (event: (typeof events)[number] | undefined) =>
      event
        ? {
            at: event.createdAt,
            actor: event.actor,
            authorKind: event.authorKind,
            authorId: event.authorId,
            authorLabel: event.authorLabel,
            kind: event.kind,
          }
        : null;
    return {
      created: credit(oldest),
      lastEdited: credit(newest),
      lastPublished: credit(published),
      authors: [...authors.values()],
    };
  },
});

/**
 * Put a page or section back to an earlier version.
 *
 * Restoring is itself a change, so it writes a revision of the *current* state
 * first — §37 requires every change to be "reversible within one action", and
 * an undo you cannot undo only half satisfies that.
 */
export const restoreRevision = defineService({
  name: "cms.restoreRevision",
  summary: "Put a page or section back to an earlier version.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ revisionId: z.string().uuid() }),
  output: restoreResult,
  handler: async (input, ctx) => {
    const [revision] = await ctx.tx
      .select()
      .from(contentRevisions)
      .where(eq(contentRevisions.id, input.revisionId))
      .limit(1);
    if (!revision) {
      throw new ServiceError("not_found", "that version no longer exists");
    }

    const actor = actorString(ctx.actor);

    if (revision.subjectType === "page") {
      const [before] = await ctx.tx
        .select()
        .from(pages)
        .where(and(eq(pages.id, revision.subjectId), isNull(pages.trashedAt)))
        .limit(1)
        .for("update");
      if (!before) throw new ServiceError("not_found", "that page is gone");

      await writeRevision(ctx.tx, {
        subjectType: "page",
        subjectId: before.id,
        title: before.workingTitle ?? before.title,
        blocks: before.workingBlocks ?? before.blocks,
        seo: before.workingSeo ?? before.seo,
        kind: "restore",
        name: "Before restore",
        actor,
      });
      const restoredTitle = revision.title ?? before.title;
      const restoredBlocks = parseBlockTree(revision.blocks, "page");
      const restoredSeo = revision.seo ?? before.seo;
      // Restore always writes the working copy. A published page's live row
      // stays put until someone publishes again (C2.01, C2.02 restore-as-draft).
      const published = before.status === "published";
      const [page] = await ctx.tx
        .update(pages)
        .set({
          workingTitle: restoredTitle,
          workingBlocks: restoredBlocks,
          workingSeo: restoredSeo,
          ...(published ? {} : { title: restoredTitle, blocks: restoredBlocks, seo: restoredSeo }),
          version: before.version + 1,
        })
        .where(eq(pages.id, before.id))
        .returning();
      ctx.setSubject("page", page!.id);
      return { subjectType: "page" as const, id: page!.id, version: page!.version };
    }

    const [before] = await ctx.tx
      .select()
      .from(sections)
      .where(eq(sections.id, revision.subjectId))
      .limit(1);
    if (!before) throw new ServiceError("not_found", "that section is gone");

    await writeRevision(ctx.tx, {
      subjectType: "section",
      subjectId: before.id,
      title: before.name,
      blocks: before.blocks,
      kind: "restore",
      name: "Before restore",
      actor,
    });
    const [section] = await ctx.tx
      .update(sections)
      .set({ blocks: parseBlockTree(revision.blocks, "chrome") })
      .where(eq(sections.id, before.id))
      .returning();
    ctx.setSubject("section", section!.id);
    return { subjectType: "section" as const, id: section!.id };
  },
});

/* ---------------------------------------------------------------- defaults */

/**
 * Give a fresh instance a site (§32: "day one still looks designed").
 *
 * Idempotent by construction — every insert is `onConflictDoNothing` against
 * the natural key — so it is safe to call on every setup completion, on a
 * re-run, and from an admin button that repairs a site somebody emptied.
 *
 * Owner-permission, because creating a site's chrome is not a routine staff
 * edit. The setup-completion listener is not a user and has nobody to act as,
 * so it calls as `system` — which `permits()` allows past every check. That is
 * the one elevation in this module, it is named `onSetupCompleted`, and it is
 * greppable, which is the whole reason elevation is spelled out rather than
 * implied (§11).
 */
/**
 * Parse a chrome tree, naming the section when it will not parse.
 *
 * `ensureDefaults` re-parses the stored header, nav and footer, so an
 * upgrade that removes a block type — or a plugin being switched off — made
 * this throw a BlockValidationError, which is not a ServiceError and so
 * surfaced as a 500 with no indication of which section was stale. Header
 * and footer maintenance then failed for reasons the owner could not read.
 * Reported by a third party after an upgrade.
 *
 * The refusal itself is right and stays: silently dropping an unknown block
 * is how an owner loses a section permanently, because the next save writes
 * the tree back without it. What changes is that the refusal now says which
 * section, and arrives as a validation error rather than a crash.
 */
function parseChrome(blocks: unknown, sectionKey: string): BlockNode[] {
  try {
    return parseBlockTree(blocks, "chrome");
  } catch (error) {
    if (error instanceof BlockValidationError) {
      throw new ServiceError(
        "validation",
        `The "${sectionKey}" section cannot be read: ${error.message}`,
      );
    }
    throw error;
  }
}
export const ensureDefaults = defineService({
  name: "cms.ensureDefaults",
  summary: "Create the starting chrome sections and home page if absent.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({ locale: z.string().default("en") }),
  output: z.object({ created: listed(z.string()) }),
  handler: async (input, ctx) => {
    const [business] = await ctx.tx
      .select({ name: businessProfile.name, tagline: businessProfile.tagline })
      .from(businessProfile)
      .limit(1);
    const name = business?.name ?? "Freeholder";

    const created: string[] = [];

    const chrome: Array<{ key: string; name: string; blocks: BlockNode[] }> = [
      { key: ANNOUNCEMENT_KEY, name: "Announcement", blocks: defaultAnnouncement() },
      { key: HEADER_KEY, name: "Header", blocks: defaultHeader() },
      { key: NAV_KEY, name: "Navigation", blocks: defaultNav() },
      { key: FOOTER_KEY, name: "Footer", blocks: defaultFooter(name) },
    ];
    for (const piece of chrome) {
      const inserted = await ctx.tx
        .insert(sections)
        .values({
          key: piece.key,
          locale: input.locale,
          name: piece.name,
          kind: "chrome",
          blocks: parseChrome(piece.blocks, piece.key),
        })
        .onConflictDoNothing({ target: [sections.key, sections.locale] })
        .returning({ key: sections.key });
      if (inserted.length > 0) created.push(`section:${piece.key}`);
    }

    const [headerRow] = await ctx.tx
      .select()
      .from(sections)
      .where(and(eq(sections.key, HEADER_KEY), eq(sections.locale, input.locale)))
      .limit(1);
    const [navRow] = await ctx.tx
      .select()
      .from(sections)
      .where(and(eq(sections.key, NAV_KEY), eq(sections.locale, input.locale)))
      .limit(1);
    if (headerRow && navRow) {
      const pulled = extractNavBlocks(headerRow.blocks as BlockNode[]);
      if (pulled.nav.length > 0) {
        await ctx.tx
          .update(sections)
          .set({ blocks: parseChrome(pulled.rest, HEADER_KEY) })
          .where(eq(sections.id, headerRow.id));
        if (!navHasLinks(navRow.blocks as BlockNode[])) {
          await ctx.tx
            .update(sections)
            .set({ blocks: parseChrome(pulled.nav, NAV_KEY) })
            .where(eq(sections.id, navRow.id));
        } else {
          // The nav section already has links (the platform appends
          // /locations when a first location is created). The header's menu
          // is still a menu somebody chose: merge it in rather than drop it,
          // keeping an owner-arranged order (chrome-nav.ts).
          const merged = structuredClone(navRow.blocks) as BlockNode[];
          if (mergeNavLinks(merged, pulled.nav)) {
            await ctx.tx
              .update(sections)
              .set({ blocks: parseChrome(merged, NAV_KEY) })
              .where(eq(sections.id, navRow.id));
          }
        }
        created.push("section:nav-migrated");
      }
    }

    const home = defaultHome({ name, tagline: business?.tagline ?? null });
    const insertedHome = await ctx.tx
      .insert(pages)
      .values({
        slug: "",
        locale: input.locale,
        title: home.title,
        blocks: parseBlockTree(home.blocks, "page"),
        status: "published",
        publishedAt: sql`now()`,
      })
      .onConflictDoNothing({ target: [pages.slug, pages.locale] })
      .returning({ id: pages.id });
    if (insertedHome.length > 0) created.push("page:home");

    const blog = await ctx.tx
      .insert(pages)
      .values({
        slug: "blog",
        locale: input.locale,
        title: "Blog",
        blocks: parseBlockTree(
          [
            { id: "blog-title", type: "heading", props: { text: "Blog", level: 1 } },
            { id: "blog-index", type: "blogIndex", props: {} },
          ],
          "page",
        ),
        status: "published",
        publishedAt: sql`now()`,
      })
      .onConflictDoNothing({ target: [pages.slug, pages.locale] })
      .returning({ id: pages.id });
    if (blog.length) created.push("page:blog");
    const archive = await ctx.tx
      .insert(pages)
      .values({
        slug: "newsletters",
        locale: input.locale,
        title: "Newsletters",
        blocks: parseBlockTree(
          [
            { id: "newsletters-title", type: "heading", props: { text: "Newsletters", level: 1 } },
            { id: "newsletters-archive", type: "newsletterArchive", props: {} },
            { id: "newsletters-subscribe", type: "newsletterSubscribe", props: {} },
          ],
          "page",
        ),
        status: "published",
        publishedAt: sql`now()`,
      })
      .onConflictDoNothing({ target: [pages.slug, pages.locale] })
      .returning({ id: pages.id });
    if (archive.length) created.push("page:newsletters");
    const templates = await ctx.call(ensureTemplates, { locale: input.locale });
    created.push(...templates.created);

    ctx.setSubject("module", "cms");
    return { created };
  },
});

/**
 * Seed the site the moment setup finishes.
 *
 * The first module event listener in the codebase, and the reason the bus
 * exists: core's settings module announces that a business now exists, and cms
 * responds without either module importing the other (§11 — "modules
 * communicate only via the event bus and core services").
 */
export { onLocationCreated, onLocationDeleted, onLocationUpdated } from "./locations";

export async function onSetupCompleted(): Promise<void> {
  await ensureDefaults.call({}, { kind: "system" });
}

registerSearchSource({
  kind: "page",
  readService: "cms.listPages",
  module: "cms",
  tables: ["pages"],
  search: async ({ tx, pattern, limit }) => {
    const rows = await tx
      .select({
        id: pages.id,
        title: pages.title,
        slug: pages.slug,
        workingTitle: pages.workingTitle,
      })
      .from(pages)
      .where(
        and(
          isNull(pages.trashedAt),
          or(
            matchesIlike(pages.title, pattern),
            matchesIlike(pages.slug, pattern),
            matchesIlike(pages.workingTitle, pattern),
          ),
        ),
      )
      .orderBy(desc(pages.updatedAt))
      .limit(limit);
    return rows.map((row) => ({
      kind: "page",
      id: row.id,
      title: row.workingTitle?.trim() || row.title,
      href: `/admin/pages/${row.id}`,
      snippet: clipSnippet(row.slug || row.title),
      contactId: null,
      module: "cms",
    }));
  },
});

export default [
  listBlogPosts,
  ...blogServices,
  ...blogCommentServices,
  resolvePage,
  resolvePageForRender,
  getPage,
  listPages,
  publishedPaths,
  livePaths,
  searchPublishedPages,
  createPage,
  deleteDraftPage,
  removePage,
  restorePage,
  purgePage,
  purgeExpiredPages,
  loadDemoCms,
  purgeDemoCms,
  verifyDemoCms,
  updatePage,
  pageAccessibilityReport,
  publishPage,
  getSection,
  listSections,
  updateSection,
  createSection,
  createSectionLocale,
  saveAsSection,
  detachSection,
  listSectionUsages,
  deleteSection,
  listTemplates,
  getTemplate,
  updateTemplate,
  resetTemplate,
  createFromTemplate,
  previewTemplate,
  ensureTemplates,
  getLayout,
  attachLayout,
  detachLayout,
  rejoinLayout,
  draftPageTranslation,
  ...draftPageTranslationPhases,
  pageTranslationReport,
  previewEmail,
  testSendEmail,
  previewSms,
  sendSmsTemplate,
  testSendSms,
  deleteHelpCategory,
  fileHelpArticle,
  helpArticleAt,
  helpArticleFeedback,
  helpArticles,
  helpCategoryList,
  rateHelpArticle,
  saveHelpCategory,
  searchHelp,
  listRevisions,
  pageAuthorSummary,
  restoreRevision,
  createPreviewLink,
  listPreviewLinks,
  revokePreviewLink,
  resolvePreviewLink,
  schedulePage,
  applyDueSchedules,
  requestApproval,
  decideApproval,
  snapshotRevision,
  nameRevision,
  compareRevisions,
  describeConflict,
  reloadWorkingDraft,
  mergePage,
  touchEditLease,
  releaseEditLease,
  heartbeatPresence,
  listPresence,
  leavePresence,
  expireStalePresence,
  addComment,
  listComments,
  resolveThread,
  reopenThread,
  requestReview,
  decideReview,
  submitQuoteRequest,
  submitSiteChat,
  submitTipIntent,
  ensureDefaults,
];

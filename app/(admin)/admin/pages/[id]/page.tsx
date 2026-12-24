// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Editing one page (MASTER.md §32).
//
// The server resolves the palette, the derived fields and their labels; the
// client component holds the tree and saves it. Nothing here knows what a
// heading is — see editorLabels.ts.
import { notFound } from "next/navigation";
import { ArrowSquareOut, ClockCounterClockwise } from "@phosphor-icons/react/dist/ssr";
import { formatDateTime } from "@/core/i18n";
import { ServiceError } from "@/core/service";
import {
  getLayout,
  getPage,
  helpArticleFeedback,
  helpCategoryList,
  listRevisions,
  listSections,
  pageAuthorSummary,
} from "@/modules/cms/service";
import {
  compareRevisions,
  listPreviewLinks,
  touchEditLease,
} from "@/modules/cms/lifecycle";
import { listComments } from "@/modules/cms/collaboration";
import { listAssets } from "@/core/media/service";
import { listRoleUsers } from "@/core/roles/service";
import { listCollections, listProducts } from "@/modules/catalog/service";
import { actorString } from "@/core/service";
import type { BlockNode } from "@/modules/cms/blocks/types";
import { Button, Card, CardBody, CardHeader, Field, Select } from "@/ui/primitives";
import { getT } from "../../../../i18n";
import { requireStaffActor } from "../../guard";
import { editorBlockTypes, editorLabels, sectionPaletteEntries } from "../../editorLabels";
import { PageEditor } from "./PageEditor";
import { RevisionList } from "./RevisionList";
import { PublishToggle } from "./PublishToggle";
import { PageLifecycle } from "./PageLifecycle";
import { PagePresence } from "./PagePresence";
import { PageComments } from "./PageComments";
import { currentBusiness } from "@/core/settings/read";
import { detachLayoutAction, fileHelpArticleAction, rejoinLayoutAction } from "../../../cms-actions";
import { BlogPostSettings } from "../../blog/PostSettings";

export const dynamic = "force-dynamic";


export default async function EditPagePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ compare?: string; saved?: string }>;
}) {
  const actor = await requireStaffActor("cms", "manage");
  const { id } = await params;
  const query = await searchParams;

  const page = await getPage.call({ id }, actor).catch((error: unknown) => {
    if (error instanceof ServiceError) notFound();
    throw error;
  });

  const [business, revisions, authors, library, t, links, lease, diff, comments, staff, sectionRows, layout, categories, filed, collectionRows, productRows] =
    await Promise.all([
      currentBusiness(),
      listRevisions.call({ subjectType: "page", subjectId: page.id }, actor),
      pageAuthorSummary.call({ pageId: page.id }, actor),
      listAssets.call({}, actor),
      getT(),
      listPreviewLinks.call({ pageId: page.id }, actor),
      touchEditLease.call({ id: page.id }, actor),
      query.compare
        ? compareRevisions.call(
            { pageId: page.id, fromRevisionId: query.compare },
            actor,
          )
        : Promise.resolve(null),
      listComments.call({ pageId: page.id, includeResolved: true }, actor),
      listRoleUsers.call({}, actor).catch(() => [] as { id: string; email: string }[]),
      listSections.call({}, actor),
      getLayout.call({ pageId: page.id }, actor),
      helpCategoryList.call({ locale: page.locale }, actor).catch(() => []),
      helpArticleFeedback.call({ locale: page.locale }, actor).catch(() => []),
      // The commerce blocks' pickers: published collections and active
      // products, exactly what the storefront itself may render.
      listCollections.call({}, actor).catch(() => []),
      listProducts.call({ status: "active", limit: 500 }, actor).catch(() => []),
    ]);
  const currentCategory = filed.find((article) => article.id === page.id)?.categoryId ?? "";

  const timezone = business?.timezone ?? "UTC";
  const locale = business?.defaultLocale ?? "en";
  const published = page.status === "published";

  return (
    <div className="grid gap-6">
      <div>
        <a href="/admin/pages" className="text-sm text-ink-muted">
          {t("cms.pages.back")}
        </a>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight">
            {page.workingTitle ?? page.title}
          </h1>
          <span className="font-mono text-xs text-ink-muted">/{page.slug}</span>
          {published ? (
            <a
              href={page.slug === "" ? "/" : `/${page.slug}`}
              className="inline-flex items-center gap-1.5 text-xs text-ink-muted underline decoration-rule underline-offset-2"
            >
              {t("cms.pages.view")}
              <ArrowSquareOut size={12} weight="bold" />
            </a>
          ) : null}
          <div className="ms-auto">
            <PublishToggle
              id={page.id}
              published={published}
              label={published ? t("cms.pages.unpublish") : t("cms.pages.publish")}
            />
          </div>
        </div>
        {layout ? (
          <form
            action={layout.detached ? rejoinLayoutAction : detachLayoutAction}
            className="mt-3 flex flex-wrap items-center gap-3 text-sm"
          >
            <input type="hidden" name="pageId" value={page.id} />
            <input type="hidden" name="title" value={page.workingTitle ?? page.title} />
            <span className="text-ink-muted">
              {layout.detached
                ? t("cms.layout.detached", { template: layout.templateKey })
                : t("cms.layout.following", { template: layout.templateKey })}
            </span>
            <button type="submit" className="rounded-md border border-rule px-3 py-1.5 text-ink">
              {layout.detached ? t("cms.layout.rejoin") : t("cms.layout.detach")}
            </button>
          </form>
        ) : null}
        <div className="mt-2">
          <PagePresence
            pageId={page.id}
            self={actorString(actor)}
            names={Object.fromEntries(
              staff.map((person) => [`user:${person.id}`, person.email]),
            )}
            labels={{
              alone: t("cms.presence.alone"),
              others: t("cms.presence.others"),
              editing: t("cms.presence.editing"),
              teammate: t("cms.comments.teammate"),
            }}
          />
        </div>
      </div>

      <PageEditor
        id={page.id}
        initialVersion={page.version}
        initialBlocks={(page.workingBlocks ?? page.blocks) as BlockNode[]}
        initialPublished={published}
        blockTypes={[
          ...editorBlockTypes(
            t,
            "page",
            library.rows.map((a) => ({
              id: a.id,
              filename: a.filename,
              kind: a.kind,
            })),
            {
              collections: collectionRows
                .filter((collection) => collection.published)
                .map((collection) => ({ slug: collection.slug, title: collection.title })),
              products: productRows.map((product) => ({ slug: product.slug, name: product.name })),
            },
          ),
          ...sectionPaletteEntries(
            t,
            sectionRows
              .filter((section) => section.kind === "reusable")
              .map((section) => ({ key: section.key, name: section.name })),
          ),
        ]}
        labels={editorLabels(t)}
      />

      <BlogPostSettings pageId={page.id} actor={actor} />

      {query.saved === "help" ? (
        <p className="rounded-md border border-success bg-success-soft px-3 py-2 text-sm text-success">
          {t("help.admin.saved")}
        </p>
      ) : null}

      <details className="rounded-xl border border-rule bg-surface">
        <summary className="cursor-pointer p-4 font-semibold">{t("help.admin.file")}</summary>
      <Card>
        <CardHeader title={t("help.admin.file")} />
        <CardBody>
          <p className="max-w-prose text-sm text-ink-muted">{t("help.admin.fileHint")}</p>
          <form action={fileHelpArticleAction} className="mt-3 flex flex-wrap items-end gap-3">
            <input type="hidden" name="pageId" value={page.id} />
            <Field label={t("help.admin.categories")} htmlFor="help-category">
              <Select id="help-category" name="categoryId" defaultValue={currentCategory}>
                <option value="">{t("help.admin.uncategorise")}</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" variant="quiet">{t("help.admin.file")}</Button>
          </form>
        </CardBody>
      </Card>
      </details>

      <details className="rounded-xl border border-rule bg-surface">
        <summary className="cursor-pointer p-4 font-semibold">{t("cms.pages.schedule")}</summary>
      <PageLifecycle
        page={{
          id: page.id,
          approvalState: page.approvalState,
          approvalNote: page.approvalNote,
          scheduledPublishAt: page.scheduledPublishAt,
          scheduledUnpublishAt: page.scheduledUnpublishAt,
          editLeaseHeldBy: lease.held ? lease.by : undefined,
        }}
        links={links.map((link) => ({
          id: link.id,
          expiresAt: formatDateTime(link.expiresAt, timezone, locale),
          revoked: Boolean(link.revokedAt),
        }))}
        labels={{
          schedule: t("cms.pages.schedule"),
          publishAt: t("cms.pages.scheduledPublish"),
          unpublishAt: t("cms.pages.scheduledUnpublish"),
          saveSchedule: t("cms.pages.scheduleSave"),
          approval: t("cms.pages.approval"),
          requestApproval: t("cms.pages.requestApproval"),
          approve: t("cms.pages.approve"),
          reject: t("cms.pages.reject"),
          note: t("cms.pages.approvalNote"),
          previewLinks: t("cms.pages.previewLinks"),
          createLink: t("cms.pages.createPreviewLink"),
          copied: t("cms.pages.linkCopied"),
          revoke: t("cms.pages.revokeLink"),
          expires: t("cms.pages.previewExpires"),
          revoked: t("cms.pages.previewRevoked"),
          approvalNone: t("cms.pages.approvalNone"),
          approvalPending: t("cms.pages.approvalPending"),
          approvalApproved: t("cms.pages.approved"),
          approvalRejected: t("cms.pages.approvalRejected"),
          leaseHeld: t("cms.pages.editLeaseHeld"),
        }}
      />
      </details>

      <details className="rounded-xl border border-rule bg-surface">
        <summary className="cursor-pointer p-4 font-semibold">{t("cms.comments.title")}</summary>
      <PageComments
        pageId={page.id}
        comments={comments}
        staff={staff.map((person) => ({ id: person.id, email: person.email }))}
        labels={{
          title: t("cms.comments.title"),
          empty: t("cms.comments.empty"),
          placeholder: t("cms.comments.placeholder"),
          submit: t("cms.comments.submit"),
          reply: t("cms.comments.reply"),
          resolve: t("cms.comments.resolve"),
          reopen: t("cms.comments.reopen"),
          resolved: t("cms.comments.resolved"),
          block: t("cms.comments.block"),
          reviewRequest: t("cms.comments.reviewRequest"),
          reviewer: t("cms.comments.reviewer"),
          approve: t("cms.comments.approve"),
          requestChanges: t("cms.comments.requestChanges"),
          mentionsHint: t("cms.comments.mentionsHint"),
          notify: t("cms.comments.notify"),
          teammate: t("cms.comments.teammate"),
        }}
      />
      </details>

      <details className="rounded-xl border border-rule bg-surface" open={Boolean(diff)}>
        <summary className="cursor-pointer p-4 font-semibold">{t("cms.revisions.title")}</summary>
      <Card>
        <CardHeader
          icon={<ClockCounterClockwise size={17} weight="bold" />}
          title={t("cms.revisions.title")}
        />
        <CardBody>
          {diff ? (
            <div className="mb-4 grid gap-1 text-sm text-ink">
              <p>
                {t("cms.revisions.compareResult", {
                  earlier: diff.earlier.label,
                  later: diff.later.label,
                })}
              </p>
              <p className="text-ink-muted">
                {diff.titleChanged ? t("cms.revisions.titleChanged") : t("cms.revisions.titleSame")}
                {" · "}
                +{diff.blocks.added.length} / −{diff.blocks.removed.length} / ~{diff.blocks.changed.length}
              </p>
            </div>
          ) : null}
          {revisions.length === 0 ? (
            <p className="text-sm text-ink-muted">{t("cms.revisions.empty")}</p>
          ) : (
            <RevisionList
              pageId={page.id}
              authors={authors.authors.map((person) =>
                person.kind === "system"
                  ? t("cms.revisions.authorSystem")
                  : person.kind === "anonymous"
                    ? t("cms.revisions.authorAnonymous")
                    : person.kind === "agent"
                      ? t("cms.revisions.authorAgent", { name: person.label })
                      : person.label,
              )}
              revisions={revisions.map((revision) => ({
                id: revision.id,
                when: formatDateTime(revision.createdAt, timezone, locale),
                author:
                  revision.authorKind === "system"
                    ? t("cms.revisions.authorSystem")
                    : revision.authorKind === "anonymous"
                      ? t("cms.revisions.authorAnonymous")
                      : revision.authorKind === "agent"
                        ? t("cms.revisions.authorAgent", { name: revision.authorLabel })
                        : revision.authorLabel,
                name: revision.name,
                kind: revision.kind,
                kindLabel: t(`cms.revisions.kind.${revision.kind}`),
              }))}
              labels={{
                restore: t("cms.revisions.restoreDraft"),
                compare: t("cms.revisions.compare"),
                name: t("cms.revisions.name"),
                namePlaceholder: t("cms.revisions.namePlaceholder"),
                saveNamed: t("cms.revisions.saveNamed"),
                unnamed: t("cms.revisions.unnamed"),
                authors: t("cms.revisions.authors"),
              }}
            />
          )}
        </CardBody>
      </Card>
      </details>


    </div>
  );
}

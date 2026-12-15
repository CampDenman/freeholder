// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The overview. Real numbers from the spine and the real audit trail — a
// dashboard of invented figures teaches an owner to distrust the screen.
import {
  ArrowSquareOut,
  GearSix,
  MagicWand,
  Plus,
  ShoppingBag,
  Storefront,
  Users,
  WarningCircle,
} from "@phosphor-icons/react/dist/ssr";
import { listOrders, listProducts } from "@/modules/catalog/service";
import { contactStats } from "@/core/contacts/service";
import { recentActivity } from "@/core/events/service";
import { formatDateTime } from "@/core/i18n";
import { collapseOwnerFeed, describeAction, ownerActivityLine } from "./describeAction";
import { actorLabel } from "./actorLabel";
import { chooseFirstWin } from "@/core/guidance/first-win";
import { Callout, Card, CardBody, CardHeader, Pill } from "@/ui/primitives";
import { getT } from "../../i18n";
import { requireStaffActor } from "./guard";
import { currentBusiness } from "@/core/settings/read";
import {
  backgroundJobsBriefingContribution,
  getJobSummary,
} from "@/core/jobs/service";
import { hasModuleAccess } from "@/core/service";
import { listGuidance } from "@/core/guidance/service";
import { GuidancePanel } from "@/ui/GuidancePanel";
import { adminGuidanceAction } from "../guidance-actions";

export const dynamic = "force-dynamic";

/** How many rows the owner feed reads before folding runs and keeping 12. */
const OWNER_FEED_READ = 100;



export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ activity?: string }>;
}) {
  // Its own guard, not the layout's: layouts and pages render in parallel, so
  // this must not assume anybody has vetted the caller yet.
  const actor = await requireStaffActor("admin");
  // The owner's feed is what people did; the platform's own housekeeping is
  // one click away for anyone diagnosing it, never the default.
  const includeSystem = (await searchParams).activity === "all";
  const canViewPlatform = hasModuleAccess(actor, "platform", "view");
  const canViewContacts = hasModuleAccess(actor, "contacts", "view");
  const canViewEvents = hasModuleAccess(actor, "events", "view");
  const canViewCatalog = hasModuleAccess(actor, "catalog", "view");
  const canManageCatalog = hasModuleAccess(actor, "catalog", "manage");
  const canViewSettings = hasModuleAccess(actor, "settings", "view");
  const [business, stats, rawActivity, t, jobSummary, guidance, activeProducts, orders] = await Promise.all([
    currentBusiness(),
    canViewContacts ? contactStats.call({}, actor) : Promise.resolve(null),
    canViewEvents ? recentActivity.call({ limit: includeSystem ? 12 : OWNER_FEED_READ, include: includeSystem ? "all" : "people" }, actor) : Promise.resolve(null),
    getT(),
    canViewPlatform ? getJobSummary.call({}, actor) : Promise.resolve(null),
    listGuidance.call({}, actor),
    canViewCatalog ? listProducts.call({ status: "active", limit: 500 }, actor) : Promise.resolve(null),
    canViewCatalog ? listOrders.call({}, actor) : Promise.resolve(null),
  ]);
  const openOrdersCount = orders
    ? orders.filter((order) =>
        order.status === "pending_payment" ||
        order.status === "partially_paid" ||
        order.status === "paid" ||
        order.status === "fulfilling",
      ).length
    : 0;
  const fulfilledOrdersCount = orders
    ? orders.filter((order) => order.status === "fulfilled").length
    : 0;
  const jobsBriefing = jobSummary
    ? await backgroundJobsBriefingContribution(jobSummary)
    : null;

  // The owner's feed says each row as business news or leaves it to the full
  // log, and folds a run of the same line by the same actor into one row with
  // a count; the full log keeps every row and its service summary.
  // Invented sample history (the busy demo's) says so in both views.
  const lineOf = (entry: NonNullable<typeof rawActivity>[number]): string | null => {
    const line = includeSystem ? describeAction(entry.action) : ownerActivityLine(entry, t);
    return line !== null && entry.sample ? t("admin.activity.sample", { line }) : line;
  };
  const lines = rawActivity ? rawActivity.map((entry) => ({ ...entry, line: lineOf(entry) })) : null;
  const activity = lines
    ? (includeSystem
        ? lines.filter((entry): entry is typeof entry & { line: string } => entry.line !== null)
        : collapseOwnerFeed(lines, t, { truncated: lines.length >= OWNER_FEED_READ })
      ).slice(0, 12)
    : null;
  const timezone = business?.timezone ?? "UTC";
  const locale = business?.defaultLocale ?? "en";
  const preferredGuidance = chooseFirstWin(guidance);

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">
          {t("admin.overview.title")}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {t("admin.overview.intro")}
        </p>
      </div>

      <nav
        aria-label={t("admin.overview.quickActions")}
        className="flex flex-wrap gap-2"
      >
        {canManageCatalog ? (
          <a
            href="/admin/products/new"
            className="inline-flex items-center gap-1.5 rounded-md border border-accent bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent shadow-press hover:opacity-95"
          >
            <Plus size={15} weight="bold" aria-hidden="true" />
            {t("admin.overview.quickNewProduct")}
          </a>
        ) : null}
        {canViewCatalog ? (
          <a
            href="/admin/orders"
            className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            <ShoppingBag size={15} weight="bold" aria-hidden="true" />
            {t("admin.overview.quickOrders")}
          </a>
        ) : null}
        {actor.kind === "user" && actor.role === "owner" ? (
          <a
            href="/admin/builder"
            className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            <MagicWand size={15} weight="bold" aria-hidden="true" />
            {t("admin.overview.quickBuilder")}
          </a>
        ) : null}
        {canViewSettings ? (
          <a
            href="/admin/settings"
            className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            <GearSix size={15} weight="bold" aria-hidden="true" />
            {t("admin.overview.quickSettings")}
          </a>
        ) : null}
        <a
          href="/"
          className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          <ArrowSquareOut size={15} weight="bold" aria-hidden="true" />
          {t("admin.overview.quickViewSite")}
        </a>
      </nav>

      {preferredGuidance ? (
        <GuidancePanel
          flows={[preferredGuidance]}
          action={adminGuidanceAction}
          returnTo="/admin#guidance"
          t={t}
        />
      ) : null}

      {jobsBriefing ? (
        <Callout
          tone={jobsBriefing.severity}
          icon={<WarningCircle size={17} weight="fill" />}
        >
          <div className="grid gap-1">
            <strong>{t("jobs.briefing.title")}</strong>
            <span>
              {t("jobs.attention", {
                count: jobsBriefing.items.reduce((total, item) => total + item.count, 0),
              })}
            </span>
            <a href={jobsBriefing.href} className="font-semibold">{t("jobs.briefing.link")}</a>
          </div>
        </Callout>
      ) : null}

      {activeProducts && orders ? (
        <Card>
          <CardHeader
            icon={<Storefront size={17} weight="bold" />}
            title={t("admin.overview.store")}
            status={
              <Pill tone={openOrdersCount > 0 ? "warning" : "neutral"}>
                {t("admin.overview.storeOrdersTotal", { count: orders.length })}
              </Pill>
            }
          />
          <CardBody>
            {activeProducts.length === 0 && orders.length === 0 ? (
              <p className="text-sm text-ink-muted">
                {t("admin.overview.storeEmpty")}
              </p>
            ) : (
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="grid gap-1">
                  <dt className="font-mono text-xs text-ink-muted">
                    {t("admin.overview.storeActiveProducts")}
                  </dt>
                  <dd className="text-2xl font-bold tabular-nums">
                    <a href="/admin/products" className="text-ink hover:text-accent">
                      {activeProducts.length}
                    </a>
                  </dd>
                </div>
                <div className="grid gap-1">
                  <dt className="font-mono text-xs text-ink-muted">
                    {t("admin.overview.storeOpenOrders")}
                  </dt>
                  <dd className="text-2xl font-bold tabular-nums">
                    <a href="/admin/orders" className="text-ink hover:text-accent">
                      {openOrdersCount}
                    </a>
                  </dd>
                </div>
                <div className="grid gap-1">
                  <dt className="font-mono text-xs text-ink-muted">
                    {t("admin.overview.storeFulfilledOrders")}
                  </dt>
                  <dd className="text-2xl font-bold tabular-nums">
                    <a href="/admin/orders" className="text-ink hover:text-accent">
                      {fulfilledOrdersCount}
                    </a>
                  </dd>
                </div>
              </dl>
            )}
          </CardBody>
        </Card>
      ) : null}

      {stats ? <Card>
        <CardHeader
          icon={<Users size={17} weight="bold" />}
          title={t("admin.overview.contacts")}
          status={
            <Pill tone="neutral">
              {t("admin.overview.contactsTotal", { count: stats.total })}
            </Pill>
          }
        />
        <CardBody>
          {stats.total === 0 ? (
            <p className="text-sm text-ink-muted">
              {t("admin.overview.contactsEmpty")}
            </p>
          ) : (
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {Object.entries(stats.byStage).map(([stage, n]) => (
                <div key={stage} className="grid gap-1">
                  <dt className="font-mono text-xs text-ink-muted">
                    {t(`contacts.stagePlural.${stage}`)}
                  </dt>
                  <dd className="text-2xl font-bold tabular-nums">{n}</dd>
                </div>
              ))}
            </dl>
          )}
        </CardBody>
      </Card> : null}

      {activity ? <Card>
        <CardHeader
          title={t("admin.overview.activity")}
          status={
            <a
              href={includeSystem ? "/admin" : "/admin?activity=all"}
              className="text-xs font-medium text-accent underline"
            >
              {includeSystem
                ? t("admin.overview.activityPeople")
                : t("admin.overview.activityAll")}
            </a>
          }
        />
        <CardBody>
          {activity.length === 0 ? (
            <p className="text-sm text-ink-muted">
              {t("admin.overview.activityEmpty")}
            </p>
          ) : (
            <ul className="grid list-none gap-0 p-0">
              {activity.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-rule py-2.5 last:border-b-0"
                >
                  <span className="text-sm font-medium">
                    {entry.line}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {actorLabel(entry.actor, t)}
                  </span>
                  <time
                    dateTime={entry.at.toISOString()}
                    className="ms-auto font-mono text-xs text-ink-muted tabular-nums"
                  >
                    {formatDateTime(entry.at, timezone, locale)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card> : null}
    </div>
  );
}

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The public shell (MASTER.md §32).
//
// Read what this file does *not* contain: no header markup, no nav, no footer,
// no site structure of any kind. §32 requires exactly that — "the header,
// footer, nav and announcement bar are synced Sections … `app/(public)/
// layout.tsx` is a thin shell that renders the chrome Sections; it contains no
// hardcoded site structure. Menus are rows, not JSX."
//
// So this fetches two rows and renders their block trees. Changing the site's
// header is an UPDATE, live on the next request, with a revision kept — and
// nobody has to touch this file to do it.
import { maybePassportProbe } from "../passport-probe";
import type { ReactNode } from "react";
import { available as showcaseAvailable } from "@/modules/showcase/service";
import { myProfile } from "@/core/portal/service";
import { portalSignOutAction } from "../portal/actions";
import { demoCustomerSignInAction } from "../playground/actions";
import { cookies, headers } from "next/headers";
import { PATH_HEADER, REQUEST_TARGET_HEADER } from "@/core/http/headers";
import {
  CSP_NONCE_HEADER,
  THIRD_PARTY_CREATIVE_CONSENT_COOKIE,
  parseThirdPartyCreativeConsent,
} from "@/core/http/csp";
import { renderBlocks } from "@/modules/cms/render";
import {
  ANNOUNCEMENT_KEY,
  FOOTER_KEY,
  HEADER_KEY,
  NAV_KEY,
} from "@/modules/cms/defaults";
import type { BlockNode } from "@/modules/cms/blocks/types";
import { getLocale, getT } from "../i18n";
import { currentBusiness } from "@/core/settings/read";
import { publishedSection } from "@/modules/cms/read";
import { localizeCustomerHref } from "@/core/i18n/customer";
import { currentAnalyticsSettings } from "@/modules/analytics/read";
import {
  ANALYTICS_CONSENT_COOKIE,
  ANON_COOKIE,
  SESSION_COOKIE_NAME,
  parseAnalyticsConsentState,
} from "@/modules/analytics/visitor";
import { AnalyticsRuntime } from "./AnalyticsRuntime";
import { IncomingCall } from "./call/IncomingCall";
import { myMembership } from "@/modules/members/service";
import { AnalyticsConsentControl } from "./AnalyticsConsentControl";
import { measurement as measurementProvider, measurementScriptsFor } from "@/adapters/measurement";
import { env } from "@/core/env";
import { SkipLink } from "@/ui/SkipLink";
import { actorFromToken } from "@/core/http/actor";
import { SESSION_COOKIE } from "@/core/auth/sessions";
import { assignmentsFor } from "@/modules/cms/experiments";
import { ANON_HEADER, SESSION_HEADER } from "@/modules/analytics/visitor";
import { recordExperimentImpressions } from "@/modules/analytics/service";
import { PopupMount } from "@/modules/popups/mount";
import { POPUP_TALLY_COOKIE } from "@/modules/popups/tally";
import { MagicWand } from "@phosphor-icons/react/dist/ssr";
import { loadShopperCartSnapshot } from "./shopper-cart";
import { AddedNotice } from "./buy/AddedNotice";

export const dynamic = "force-dynamic";


export default async function PublicLayout({
  children,
}: {
  children: ReactNode;
}) {
  await maybePassportProbe();
  const [locale, t, business, requestHeaders, cookieJar, analytics] = await Promise.all([
    getLocale(),
    getT(),
    currentBusiness(),
    headers(),
    cookies(),
    currentAnalyticsSettings(),
  ]);
  const consent = parseAnalyticsConsentState(
    cookieJar.get(ANALYTICS_CONSENT_COOKIE)?.value,
  );
  // C3.32: the owner's optional measurement provider, for explicit consent only.
  const measurement = measurementProvider();
  // Never on member, account or portal pages (see `measurementPathAllowed`).
  const measurementScripts = measurementScriptsFor({
    environment: env(),
    policy: analytics.consentPolicy,
    state: consent,
    path: requestHeaders.get(PATH_HEADER) ?? "/",
    scriptSources: () => measurement?.scriptSources() ?? [],
  });
  // Resolve the signed-in user once from the authentication session cookie
  // (never the analytics visitor session cookie) for owner controls, popups,
  // and §44.7 incoming member calls.
  const publicActor = await actorFromToken(cookieJar.get(SESSION_COOKIE)?.value);
  const directory = await showcaseAvailable.call({}, publicActor);
  const customer = publicActor.kind==="user" ? await myProfile.call({},publicActor).catch(()=>null) : null;
  const accountHref = (path:string) => business ? localizeCustomerHref(path,locale,business) : path;
  const showBuilder = publicActor.kind === "user" && publicActor.role === "owner";
  const member = publicActor.kind === "user" ? await myMembership.call({}, publicActor).catch(() => null) : null;

  const [announcement, header, navigation, footer] = await Promise.all([
    publishedSection(ANNOUNCEMENT_KEY, locale),
    publishedSection(HEADER_KEY, locale),
    publishedSection(NAV_KEY, locale),
    publishedSection(FOOTER_KEY, locale),
  ]);

  // `path` lets a nav block mark the current entry. A layout cannot know which
  // page is rendering inside it, so middleware.ts puts the pathname on a
  // request header and the chrome reads it here — which keeps the nav a server
  // component instead of a client one that exists only to call usePathname().
  const visitorId = requestHeaders.get(ANON_HEADER);
  const experimentAssignments = assignmentsFor(
    [
      ...((announcement?.blocks as BlockNode[] | undefined) ?? []),
      ...((header?.blocks as BlockNode[] | undefined) ?? []),
      ...((navigation?.blocks as BlockNode[] | undefined) ?? []),
      ...((footer?.blocks as BlockNode[] | undefined) ?? []),
    ],
    visitorId,
  );
  if (visitorId && Object.keys(experimentAssignments).length > 0) {
    await recordExperimentImpressions.call(
      {
        anonId: visitorId,
        sessionId: requestHeaders.get(SESSION_HEADER) ?? visitorId,
        path: requestHeaders.get(PATH_HEADER) ?? "/",
        locale,
        assignments: experimentAssignments,
      },
      { kind: "anonymous" },
    ).catch(() => undefined);
  }
  const ctx = {
    locale,
    t,
    business: business
      ? {
          name: business.name,
          tagline: business.tagline,
          defaultLocale: business.defaultLocale,
          enabledLocales: business.enabledLocales,
        }
      : null,
    path: requestHeaders.get(PATH_HEADER) ?? "/",
    visitorId,
    experimentAssignments,
    thirdPartyConsent: parseThirdPartyCreativeConsent(
      cookieJar.get(THIRD_PARTY_CREATIVE_CONSENT_COOKIE)?.value,
    ),
    cspNonce: requestHeaders.get(CSP_NONCE_HEADER) ?? undefined,
    shopperCart: loadShopperCartSnapshot,
    localizeHref: business
      ? (href: string) => localizeCustomerHref(href, locale, business)
      : undefined,
  };

  const [announcementNodes, headerNodes, navNodes, footerNodes] = await Promise.all([
    announcement ? renderBlocks(
      (announcement.blocks as BlockNode[]).filter(block =>
        block.type !== "announcement" || (typeof block.props.text === "string" && block.props.text.trim() !== "")),
      ctx,
    ) : [],
    header ? renderBlocks(header.blocks as BlockNode[], ctx) : [],
    navigation ? renderBlocks(navigation.blocks as BlockNode[], ctx) : [],
    footer ? renderBlocks(footer.blocks as BlockNode[], ctx) : [],
  ]);

  return (
    <div className="flex min-h-svh flex-col bg-paper"
      data-coastal={(header?.blocks as BlockNode[] | undefined)?.[0]?.id === "seed-header" || undefined}>
      <SkipLink>{t("a11y.skipToContent")}</SkipLink>
      {announcementNodes.some(Boolean) ? (
        <div
          role="region"
          aria-label={t("cms.announcement.region")}
          className="bg-accent text-on-accent"
        >
          <div className="mx-auto px-[var(--fh-gutter,1.5rem)] py-2" style={{ maxWidth: "var(--fh-measure, 48rem)" }}>{announcementNodes}</div>
        </div>
      ) : null}
        <header className="border-b border-rule bg-surface">
          <div className="mx-auto flex w-full flex-col gap-3 px-[var(--fh-gutter,1.5rem)] py-4" style={{ maxWidth: "var(--fh-measure, 48rem)" }}>
            <div className="flex flex-wrap items-center justify-between gap-3">{headerNodes}
              <nav aria-label={t("portal.nav.label")} className="flex flex-wrap items-center gap-4 text-sm font-semibold">
                {publicActor.kind === "user" ? <>
                  <a href={accountHref("/portal")} className="inline-flex items-center gap-2"><span aria-hidden className="rounded-full bg-accent px-3 py-2 text-on-accent">{(customer?.name ?? t("studio.account")).split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase()}</span>{t("studio.account")}</a>
                  <form action={portalSignOutAction}><button>{t("portal.signOut")}</button></form>
                </> : <>
                  <a href={accountHref("/portal/login")}>{t("studio.login")}</a>
                  <a className="rounded-full border border-rule-strong px-4 py-2" href={accountHref("/portal/login?mode=signup")}>{t("studio.signup")}</a>
                  {env().FREEHOLDER_PLAYGROUND==="1" && <form action={demoCustomerSignInAction}><button className="text-accent underline">{t("studio.demo")}</button></form>}
                </>}
              </nav>
            </div>
            {navNodes}
          </div>
        </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full flex-1 px-[var(--fh-gutter,1.5rem)] py-12"
        style={{ maxWidth: "var(--fh-measure, 48rem)" }}
      >
        <AddedNotice
          target={requestHeaders.get(REQUEST_TARGET_HEADER) ?? "/"}
          cartHref={ctx.localizeHref?.("/cart") ?? "/cart"}
          labels={{
            added: t("store.buy.added"),
            viewCart: t("store.buy.viewCart"),
            failed: t("store.buy.addFailed"),
          }}
        />
        {children}
      </main>

      {footerNodes.length > 0 || directory ? (
        <footer className="border-t border-rule bg-surface">
          <div className="mx-auto px-[var(--fh-gutter,1.5rem)] py-6 text-sm text-ink-muted" style={{ maxWidth: "var(--fh-measure, 48rem)" }}>
            {footerNodes}
            {directory && (
              <a className="mt-4 inline-block font-semibold text-accent underline" href={accountHref("/showcase")}>
                {t("studio.directory")}
              </a>
            )}
          </div>
        </footer>
      ) : null}

      {/*
        The popup surface (C9.30). Last in the document because both of its
        non-modal shapes are fixed to the bottom of the viewport, so this is
        where the tab order should meet them; the modal shape goes to the
        browser's top layer and does not care where it was written.

        The visitor's cap tally is handed over as the raw cookie value. The
        service owns that encoding — the shell's job is to carry it, not to
        understand it.
      */}
      <PopupMount
        path={ctx.path}
        locale={locale}
        t={t}
        business={ctx.business}
        localizeHref={ctx.localizeHref}
        visitorKey={visitorId ?? cookieJar.get(ANON_COOKIE)?.value ?? null}
        tally={cookieJar.get(POPUP_TALLY_COOKIE)?.value ?? null}
        actor={publicActor}
      />
      <AnalyticsConsentControl
        policy={analytics.consentPolicy}
        state={consent}
        retentionDays={analytics.retentionDays}
        returnTo={requestHeaders.get(REQUEST_TARGET_HEADER) ?? "/"}
        t={t}
        measurement={measurement ? { provider: measurement.displayName } : null}
      />
      {measurementScripts.map((src) => (
        <script key={src} src={src} async nonce={requestHeaders.get(CSP_NONCE_HEADER) ?? undefined} />
      ))}
      {member?.status === "active" ? (
        <IncomingCall
          labels={{
            incomingVoice: t("members.calls.incomingVoice", { name: "{name}" }),
            incomingVideo: t("members.calls.incomingVideo", { name: "{name}" }),
            answer: t("members.calls.answer"),
            decline: t("members.calls.decline"),
          }}
        />
      ) : null}
      <AnalyticsRuntime
        policy={analytics.consentPolicy}
        state={consent}
        hasIdentity={Boolean(
          cookieJar.get(ANON_COOKIE)?.value &&
          cookieJar.get(SESSION_COOKIE_NAME)?.value
        )}
      />
      {showBuilder ? (
        <a
          href="/admin/builder"
          className="fixed bottom-5 end-5 z-40 inline-flex items-center gap-2 rounded-full border border-accent bg-accent px-4 py-2.5 text-sm font-bold text-on-accent shadow-float"
        >
          <MagicWand size={17} weight="fill" />
          {t("builder.publicAffordance")}
        </a>
      ) : null}
    </div>
  );
}

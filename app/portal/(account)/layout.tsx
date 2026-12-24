// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The customer portal shell (MASTER.md §4.1, C8.10).
//
// One home for the relationship, so a customer is never asked to keep a
// token-bearing email to find their own quote. The token pages still work —
// somebody who has not signed in can still open the link they were sent — and
// this shell is what a signed-in person gets instead of a scavenger hunt.
//
// `revalidatePath("/portal", "layout")` already existed in the locale action,
// written against a layout that did not. This is that layout.
import { maybePassportProbe } from "../../passport-probe";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/core/auth/sessions";
import { actorFromToken } from "@/core/http/actor";
import { available } from "@/modules/showcase/service";
import { headers } from "next/headers";
import { PATH_HEADER } from "@/core/http/headers";
import { portalAreas } from "@/core/settings/service";
import { portalNavLinks } from "@/core/portal/nav";
import { portalSection } from "@/core/portal/sections";
import { myRecords } from "@/core/portal/service";
import { getLocale, getT } from "../../i18n";
import { localizeCustomerHref } from "@/core/i18n/customer";
import { currentBusiness } from "@/core/settings/read";
import { SkipLink } from "@/ui/SkipLink";
import { portalSignOutAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const [business, t] = await Promise.all([currentBusiness(), getT()]);
  return {
    title: `${t("portal.title")} — ${business?.name ?? t("common.appName")}`,
    // A portal is a person's own records. It is never a search result.
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  await maybePassportProbe();
  const [business, locale, t, jar] = await Promise.all([currentBusiness(), getLocale(), getT(), cookies()]);
  const actor = await actorFromToken(jar.get(SESSION_COOKIE)?.value);
  // A customer holds no module grants; staff signed into the portal see the
  // same shell, and their admin is elsewhere.
  const signedIn = actor.kind === "user";
  const href = (path: string) => (business ? localizeCustomerHref(path, locale, business) : path);

  // The rooms come from the registry rather than a list here, so a module
  // arriving later is reachable without this file changing (C8.11). Only
  // rooms with something in them are shown: a navigation full of empty
  // rooms teaches somebody that the portal is empty.
  const rooms = signedIn ? await myRecords.call({ limit: 1 }, actor).catch(() => []) : [];

  // C3.39: the member network and shop pages only where the business uses them.
  const areas = await portalAreas
    .call({}, { kind: "anonymous" })
    .catch(() => ({ members: true, shop: true }));
  // A room the member can add to is listed even when it is empty — see
  // portalNavLinks. The registry is already populated, because the rooms above
  // were just loaded through it.
  const navRooms = rooms.map((room) => ({
    key: room.key,
    count: room.count,
    addable: Boolean(portalSection(room.key)?.add),
  }));
  const links = portalNavLinks(navRooms, areas).map((link) => ({ path: link.path, label: t(link.labelKey) }));

  const path = (await headers()).get(PATH_HEADER);
  if (signedIn && (await available.call({}, actor)))
    links.push({ path: "/portal/showcase", label: t("studio.mine") });
  return (
    <div className="min-h-screen bg-paper text-ink">
      <SkipLink>{t("a11y.skipToContent")}</SkipLink>
      <header className="bg-surface border-b border-rule">
        <div className="mx-auto flex max-w-[75rem] flex-wrap items-center justify-between gap-3 p-4">
          <p className="font-semibold">{business?.name ?? t("portal.title")}</p>
          <a className="text-sm underline" href={href("/")}>
            {t("studio.back")}
          </a>
          {signedIn ? (
            <div className="flex flex-wrap items-center gap-4">
              {/* A real <nav> with a name, because a screen reader user needs
                  to know which of several navigations this is. */}
              <nav aria-label={t("portal.nav.label")}>
                <ul className="flex list-none flex-wrap gap-2 p-0 text-sm">
                  {links.map((link) => (
                    <li key={link.path}>
                      <a
                        href={href(link.path)}
                        aria-current={path === link.path ? "page" : undefined}
                        className="inline-flex rounded-full bg-surface-muted px-3 py-2 hover:underline aria-[current=page]:bg-accent aria-[current=page]:text-on-accent"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
              <form action={portalSignOutAction}>
                <button type="submit" className="text-sm underline">
                  {t("portal.signOut")}
                </button>
              </form>
            </div>
          ) : (
            <a href={href("/portal/login")} className="text-sm underline">
              {t("portal.signIn")}
            </a>
          )}
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[75rem] p-4">
        {children}
      </main>
    </div>
  );
}

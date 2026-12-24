// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { formatMoney, formatDateTime } from "@/core/i18n";
import { available } from "@/modules/showcase/service";
import { myBadge } from "@/modules/loyalty/service";
import { safePassportConfig } from "@/core/passport/config";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/ui/primitives";
import { SESSION_COOKIE } from "@/core/auth/sessions";
import { actorFromToken } from "@/core/http/actor";
import { myProfile, myRecords } from "@/core/portal/service";
import { currentBusiness } from "@/core/settings/read";
import { localizeCustomerHref } from "@/core/i18n/customer";
import { getLocale, getT } from "../../i18n";
import { PortalLocaleChooser } from "../PortalLocaleChooser";

export const dynamic = "force-dynamic";

export default async function PortalHomePage() {
  const [business, locale, t, jar] = await Promise.all([currentBusiness(), getLocale(), getT(), cookies()]);
  const policy = {
    defaultLocale: business?.defaultLocale ?? "en",
    enabledLocales: business?.enabledLocales ?? ["en"],
  };
  const href = (path: string) => (business ? localizeCustomerHref(path, locale, business) : path);
  const actor = await actorFromToken(jar.get(SESSION_COOKIE)?.value);
  if (actor.kind !== "user") redirect(href("/portal/login"));

  const [profile, passport, club, directory] = await Promise.all([
    myProfile.call({}, actor).catch(() => null),
    safePassportConfig(),
    myBadge.call({}, actor),
    available.call({}, actor),
  ]);
  const rooms = profile ? await myRecords.call({ limit: 10 }, actor).catch(() => []) : [];
  const occupied = rooms.filter((room) => room.count > 0);

  const keyRooms = ["bookings", "orders", "invoices", "galleries"]
    .map((key) => rooms.find((r) => r.key === key))
    .filter((r) => r !== undefined)
    .filter((r) => !r.failed);
  return (
    <div className="grid gap-7 py-5 [overflow-wrap:anywhere]">
      <section className="rounded-2xl bg-accent p-7 text-on-accent md:p-12">
        <p className="text-xs font-bold uppercase tracking-widest">{t("studio.account")}</p>
        <h1 className="my-4 font-serif text-4xl md:text-5xl">
          {profile ? t("portal.greeting", { name: profile.name }) : t("portal.title")}
        </h1>
        <p>{profile?.email ?? t("portal.noCustomerRecord")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {club && (
            <span className="rounded-full bg-surface px-4 py-2 text-ink">
              {club.program} · {club.tier} · {club.points.toLocaleString(locale)} {club.label}
            </span>
          )}
          {passport.mode !== "off" && (
            <span className="rounded-full border px-4 py-2">
              {t("studio.network", { name: passport.networkName })}
            </span>
          )}
        </div>
      </section>
      <nav aria-label={t("studio.quick")} className="flex flex-wrap gap-4 font-semibold text-accent">
        <a href={href("/book")}>{t("studio.book")}</a>
        <a href={href("/products")}>{t("studio.shop")}</a>
        <a href={href("/portal/profile")}>{t("portal.profile.manage")}</a>
        <a href={href("/memberships")}>{t("memberships.title")}</a>
        <a href="#language">{t("portal.language")}</a>
      </nav>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {keyRooms.map((room) => (
          <a
            key={room.key}
            href={href("/portal/" + room.key)}
            className="rounded-xl border border-rule bg-surface p-5 hover:border-accent"
          >
            <span className="block text-4xl font-semibold tabular-nums text-accent">{room.count}</span>
            {t(`portal.room.${room.key}`)}
          </a>
        ))}
      </div>
      {directory && (
        <a
          href={href("/portal/showcase")}
          className="rounded-xl bg-accent-soft p-6 text-xl font-bold text-accent"
        >
          {t("studio.mine")} →
        </a>
      )}
      {occupied.length > 0 && <h2 className="text-2xl font-bold">{t("portal.rooms")}</h2>}
      <div className="grid gap-5 lg:grid-cols-2">
        {occupied.map((room) => (
          <section key={room.key} className="rounded-xl border border-rule bg-surface p-6">
            <h3 className="mb-4 font-semibold">
              <a className="underline" href={href("/portal/" + room.key)}>
                {t(`portal.room.${room.key}`)} ({room.count})
              </a>
            </h3>
            {room.records.slice(0, 3).map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 border-t border-rule py-4 text-sm"
              >
                <div>
                  <a href={href(item.href ?? "/portal/" + room.key)} className="font-medium hover:underline">
                    {item.title}
                  </a>
                  {item.at && (
                    <p className="text-ink-muted">
                      {formatDateTime(item.at, business?.timezone ?? "UTC", locale)}
                    </p>
                  )}
                </div>
                {item.currency && typeof item.amountMinor === "number" && (
                  <strong>{formatMoney(item.amountMinor, item.currency, locale)}</strong>
                )}
                {item.status && (
                  <span className="rounded-full bg-surface-muted px-3 py-1">
                    {item.statusKey ? t(item.statusKey) : item.status}
                  </span>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
      <div id="language">
        <Card>
          <CardHeader title={t("portal.language")} />
          <CardBody>
            <PortalLocaleChooser locale={locale} policy={policy} path="/portal" signedIn t={t} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

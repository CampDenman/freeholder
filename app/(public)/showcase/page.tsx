// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { siteOrigin } from "@/core/seo/origin";
import { notFound } from "next/navigation";
import { available, list } from "@/modules/showcase/service";
import { getT } from "../../i18n";
import { Cards, viewer } from "../../showcase-ui";
export async function generateMetadata() {
  const t = await getT();
  const canonical = siteOrigin() + "/showcase";
  const title = t("studio.directory");
  const description = t("studio.description");
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { title, description, url: canonical, images: [siteOrigin() + "/og"] },
  };
}
export default async function Directory({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>;
}) {
  const actor = await viewer();
  if (!(await available.call({}, actor))) notFound();
  const t = await getT();
  const q = await searchParams;
  const search = typeof q.q === "string" ? q.q.trim().slice(0, 120) : "";
  const sites = await list.call({ search: search || undefined }, actor);
  const categories = [...new Set(sites.map((s) => s.category))];
  const filtered = q.category ? sites.filter((s) => s.category === q.category) : sites;
  return (
    <section data-directory="" className="grid gap-8">
      <h1 className="text-5xl font-bold">{t("studio.directory")}</h1>
      <p>{t("studio.description")}</p>
      <div className="flex flex-wrap justify-between gap-4">
        <form className="flex flex-wrap gap-2">
          <input
            className="rounded-lg border border-rule-strong bg-surface p-3"
            type="search"
            name="q"
            maxLength={120}
            defaultValue={search}
            aria-label={t("studio.search")}
          />
          <button className="underline">{t("studio.search")}</button>
        </form>
        <a
          className="rounded-lg bg-accent px-5 py-3 text-on-accent"
          href={
            actor.kind === "user" ? "/portal/showcase" : "/portal/login?mode=signup&next=/portal/showcase"
          }
        >
          {t("studio.submit")}
        </a>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={t("studio.category")}>
        {["", ...categories].map((c) => (
          <a
            key={c}
            href={"?" + new URLSearchParams({ q: search, category: c }).toString()}
            aria-current={c === (q.category ?? "") ? "page" : undefined}
            className="rounded-full bg-surface-muted px-4 py-2 aria-[current=page]:bg-accent aria-[current=page]:text-on-accent"
          >
            {c || t("studio.all")}
          </a>
        ))}
      </nav>
      {filtered.length ? <Cards sites={filtered} /> : <p>{t("studio.empty")}</p>}
    </section>
  );
}

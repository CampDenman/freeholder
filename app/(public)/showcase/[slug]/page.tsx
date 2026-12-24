// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { CSP_NONCE_HEADER } from "@/core/http/csp";
import { serializeJsonLd } from "@/core/seo/jsonld";
import { siteOrigin } from "@/core/seo/origin";
import { getBySlug, list } from "@/modules/showcase/service";
import { resolveImage } from "@/core/media/service";
import { getT } from "../../../i18n";
import { Cards, Chips, Visit, Picture, viewer } from "../../../showcase-ui";
type Props = { params: Promise<{ slug: string }> };
const actor = { kind: "anonymous" } as const;
async function load({ params }: Props, allowViewer = false) {
  const { slug } = await params;
  if (slug.length > 120) notFound();
  const site = await getBySlug.call({ slug }, allowViewer ? await viewer() : actor);
  if (!site) notFound();
  return site;
}
export async function generateMetadata(props: Props) {
  const site = await load(props, true);
  const canonical = siteOrigin() + "/showcase/" + site.slug;
  const description = [
    site.title.slice(0, 60),
    new URL(site.url).hostname,
    site.summary || site.tagline || site.category,
  ].join(" · ").slice(0, 155);
  const image = site.thumbnailMediaId
    ? await resolveImage.call({ id: site.thumbnailMediaId }, actor).catch(() => null)
    : null;
  const ogSrc = image?.src ?? site.thumbnailUrl ?? "/og";
  return {
    title: site.title,
    description,
    alternates: { canonical },
    openGraph: {
      title: site.title,
      description,
      url: canonical,
      images: [ogSrc.startsWith("http") ? ogSrc : siteOrigin() + ogSrc],
    },
  };
}
export default async function Study(props: Props) {
  const site = await load(props, true);
  const t = await getT();
  const base = siteOrigin() + "/showcase";
  const more = (await list.call({}, actor)).filter((s) => s.id !== site.id).slice(0, 3);
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", name: site.title, url: site.url },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: t("studio.directory"), item: base },
          { "@type": "ListItem", position: 2, name: site.title, item: base + "/" + site.slug },
        ],
      },
    ],
  };
  return (
    <article data-directory="" className="grid gap-7 [overflow-wrap:anywhere]">
      <script
        type="application/ld+json"
        nonce={(await headers()).get(CSP_NONCE_HEADER) ?? undefined}
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
      />
      <a href="/showcase" className="underline">
        {t("studio.directory")}
      </a>
      <h1 className="text-5xl font-semibold">{site.title}</h1>
      <p>{site.tagline}</p>
      <Visit site={site} />
      <Picture site={site} />
      <dl className="flex flex-wrap gap-10 bg-surface-muted p-6">
        {site.metrics.map((m, i) => (
          <div key={i}>
            <dt>{m.label}</dt>
            <dd className="text-3xl font-semibold">{m.value}</dd>
          </div>
        ))}
      </dl>
      <Chips site={site} />
      <p>{site.summary}</p>
      {(["challenge", "solution", "results"] as const).map(
        (key) =>
          site[key] && (
            <section className="max-w-[680px]" key={key}>
              <h2 className="text-3xl">{t(`studio.${key}`)}</h2>
              <p className="mt-4 whitespace-pre-wrap">{site[key]}</p>
            </section>
          ),
      )}
      {more.length > 0 && (
        <>
          <h2 className="text-3xl">{t("studio.more")}</h2>
          <Cards sites={more} />
        </>
      )}
    </article>
  );
}

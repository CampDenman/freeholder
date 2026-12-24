// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/core/auth/sessions";
import { actorFromToken } from "@/core/http/actor";
import { resolveImage } from "@/core/media/service";
import { getT } from "./i18n";
import type { list } from "@/modules/showcase/service";
export type Site = Awaited<ReturnType<typeof list.call>>[number];
export async function viewer() {
  return actorFromToken((await cookies()).get(SESSION_COOKIE)?.value);
}
export async function Picture({ site }: { site: Site }) {
  const image = site.thumbnailMediaId
    ? await resolveImage.call({ id: site.thumbnailMediaId }, { kind: "anonymous" }).catch(() => null)
    : null;
  const src = image?.src ?? site.thumbnailUrl;
  return (
    <div className="grid aspect-[16/10] place-items-center overflow-hidden rounded-xl border border-rule bg-accent-soft text-accent">
      {src ? (
        <img className="size-full object-cover object-top" src={src} alt={site.title} />
      ) : (
        <span className="font-serif text-6xl">{site.title.slice(0, 2)}</span>
      )}
    </div>
  );
}
export async function Visit({ site }: { site: Site }) {
  const t = await getT();
  return (
    <a className="text-accent underline" href={site.url} target="_blank" rel="noopener noreferrer">
      {t("studio.visit")}
    </a>
  );
}
export function Chips({ site }: { site: Site }) {
  return (
    <ul className="flex flex-wrap gap-2 text-xs">
      {site.modulesUsed.map((m, i) => (
        <li key={i} className="rounded-full bg-surface-muted px-3 py-1">
          {m}
        </li>
      ))}
    </ul>
  );
}
export async function Cards({ sites }: { sites: Site[] }) {
  const t = await getT();
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {sites.map((site) => (
        <article
          key={site.id}
          className="grid min-w-0 content-start gap-4 rounded-2xl border border-rule bg-surface p-4 [overflow-wrap:anywhere]"
        >
          <Picture site={site} />
          <p className="text-xs font-bold uppercase tracking-widest text-accent">
            {site.featured ? t("studio.featured") + " · " : null}
            {site.category}
          </p>
          <h2 className="text-2xl font-semibold">{site.title}</h2>
          <p>{site.tagline}</p>
          <Chips site={site} />
          <div className="flex flex-wrap justify-between gap-3">
            <a href={"/showcase/" + site.slug} className="font-semibold underline">
              {t("studio.read")}
            </a>
            <Visit site={site} />
          </div>
        </article>
      ))}
    </div>
  );
}

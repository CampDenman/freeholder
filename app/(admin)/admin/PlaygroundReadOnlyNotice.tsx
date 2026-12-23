// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { playgroundScreenIsReadOnly } from "@/core/demo/playground-policy";

type Stop = { title: string; hint: string; links: [string, string][] };
type Labels = {
  title: string; hide: string; show: string; next: string; visited: string;
  overview: string; readOnly: string; stops: Stop[];
};

const storageKey = "freeholder.tour.v1";
const linkStyle = "font-semibold text-accent underline underline-offset-4";

export function PlaygroundReadOnlyNotice({ labels }: { labels: Labels }) {
  const path = usePathname();
  const { stops } = labels;
  const active = stops.findIndex(stop => stop.links.some(([href]) => path === href || path.startsWith(href + "/")));
  const [visited, setVisited] = useState<number[]>([]);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    // A tab owns its progress. Storage may be disabled in private browsing.
    try {
      const keys = stops.map((_, i) => storageKey + "." + i);
      if (active >= 0) sessionStorage.setItem(keys[active]!, "1");
      setVisited(keys.flatMap((key, i) => sessionStorage.getItem(key) ? [i] : []));
      setHidden(sessionStorage.getItem(storageKey) === "hidden");
    } catch {
      // Links and the safety notice still work without storage.
    }
  }, [active, stops]);

  function toggle() {
    setHidden(!hidden);
    try { sessionStorage.setItem(storageKey, hidden ? "open" : "hidden"); } catch { /* In memory only. */ }
  }

  if (path === "/admin") {
    return <section className="mb-6 rounded-xl border border-rule bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{labels.title}</h1>
        <button type="button" className={linkStyle} aria-expanded={!hidden} onClick={toggle}>
          {hidden ? labels.show : labels.hide}
        </button>
      </div>
      {!hidden && <>
        <p className="my-3 text-sm text-ink-muted">{labels.visited} {visited.length} / {stops.length}</p>
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {stops.map(({title, hint, links}, i) => <li key={title} className="flex flex-col gap-3 rounded-lg border border-rule bg-paper p-4">
            <h2 className="font-semibold">
              <span className="me-2 inline-block rounded-md bg-accent px-2 py-1 font-mono text-xs text-on-accent">
                {visited.includes(i) ? <span aria-label={labels.visited}>✓</span> : i + 1}
              </span>{title}
            </h2>
            <p className="grow text-sm text-ink-muted">{hint}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {links.map(([href, label]) => <a key={href} href={href} className={linkStyle}>{label}</a>)}
            </div>
          </li>)}
        </ol>
      </>}
    </section>;
  }

  const readOnly = playgroundScreenIsReadOnly(path);
  const current = hidden ? undefined : stops[active];
  if (!readOnly && !current) return null;
  const next = stops[(active + 1) % stops.length]!;
  return <aside className="mb-5 grid gap-2 rounded-lg border-s-4 border-accent bg-surface-muted p-4 text-sm">
    {readOnly && <p data-playground-read-only="">{labels.readOnly}</p>}
    {current && <p><strong>{active + 1} / {stops.length} · {current.title}</strong> {current.hint}</p>}
    <div className="flex flex-wrap gap-4">
      {current?.links.filter(([href]) => path !== href).map(([href,label]) =>
        <a key={href} className={linkStyle} href={href}>{label}</a>)}
      {!hidden && <a className={linkStyle} href={next.links[0]![0]}>{labels.next} · {next.title}</a>}
      {readOnly && !hidden && !next.links.some(([href]) => !playgroundScreenIsReadOnly(href)) &&
        <a className={linkStyle} href="/admin/contacts">{stops[3]!.title}</a>}
      <a className={linkStyle} href="/admin">{labels.overview}</a>
    </div>
  </aside>;
}

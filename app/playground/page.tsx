// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// C1.38: honest entry to the disposable shared playground.
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { env } from "@/core/env";
import { getT } from "../i18n";
import { enterPlaygroundAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("playground.title"), robots: { index: false, follow: false } };
}

export default async function PlaygroundPage() {
  if (env().FREEHOLDER_PLAYGROUND !== "1") notFound();
  const t = await getT();
  return <main className="mx-auto grid max-w-5xl gap-8 px-6 py-12 lg:py-20">
    <h1 className="text-balance font-serif text-5xl tracking-tight lg:text-7xl">{t("playground.title")}</h1>
    <p className="max-w-prose text-lg text-ink-muted">{t("playground.description")}</p>
    <div className="grid gap-5 md:grid-cols-2">
      <section className="flex flex-col items-start gap-6 rounded-2xl border border-rule bg-surface p-8">
        <span aria-hidden="true" className="font-mono text-sm text-accent">01 / 02</span>
        <h2 className="font-serif text-3xl">{t("playground.viewSite")}</h2>
        <p className="grow text-ink-muted">{t("playground.publicHint")}</p>
        <a href="/" className="rounded-full border border-rule-strong px-5 py-3 font-semibold text-accent hover:underline">{t("playground.studio")}</a>
      </section>
      <section className="flex flex-col items-start gap-6 rounded-2xl bg-accent p-8 text-on-accent">
        <span aria-hidden="true" className="font-mono text-sm">02 / 02</span>
        <h2 className="text-3xl font-semibold">{t("playground.admin")}</h2>
        <p className="grow">{t("playground.adminHint")}</p>
        <form action={enterPlaygroundAction}>
          <button className="rounded-full bg-surface px-5 py-3 font-semibold text-accent hover:underline" type="submit">{t("playground.enter")}</button>
        </form>
      </section>
    </div>
    <p className="border-s-2 border-accent ps-4 text-sm text-ink-muted">{t("playground.limits")}</p>
    <div className="flex flex-wrap gap-6 text-sm text-accent underline">
      <a href="https://freeholder.ai">{t("playground.platform")}</a>
      <a href="https://github.com/CampDenman/freeholder">{t("playground.source")}</a>
    </div>
  </main>;
}

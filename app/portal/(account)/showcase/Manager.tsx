// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { getT } from "../../../i18n";
import { type Site, Picture } from "../../../showcase-ui";
import { saveSite } from "./actions";
import { env } from "@/core/env";
export async function Manager({
  sites,
  admin = false,
  error,
}: {
  sites: Site[];
  admin?: boolean;
  error?: string;
}) {
  const t = await getT();
  const control = "block w-full rounded-lg border border-rule-strong bg-surface p-3";
  const button = "rounded-lg bg-accent px-4 py-2 text-on-accent";
  const form = (site?: Site) => (
    <form action={saveSite} className="mt-5 grid gap-4 md:grid-cols-2">
      <input type="hidden" name="id" value={site?.id ?? ""} />
      <input type="hidden" name="admin" value={Number(admin)} />
      {(["title", "tagline", "url", "category", "thumbnailUrl", "modulesUsed"] as const).map((key) => (
        <label key={key}>
          {t(`studio.${key}`)}
          <input
            className={control}
            name={key}
            type={key === "url" ? "url" : "text"}
            required={["title", "url", "category"].includes(key)}
            defaultValue={key === "modulesUsed" ? site?.modulesUsed.join(", ") : (site?.[key] ?? "")}
          />
        </label>
      ))}
      {env().FREEHOLDER_PLAYGROUND !== "1" && (
        <label>
          {t("studio.image")}
          <input
            type="file"
            name="image"
            className="block max-w-full"
            accept="image/jpeg,image/png,image/webp"
          />
        </label>
      )}
      {site?.thumbnailMediaId && (
        <label>
          <input type="checkbox" name="clear" /> {t("studio.clear")}
        </label>
      )}
      {(["summary", "challenge", "solution", "results", "metrics"] as const).map((key) => (
        <label key={key}>
          {t(`studio.${key}`)}
          <textarea
            className={control}
            rows={4}
            name={key}
            defaultValue={
              key === "metrics" ? site?.metrics.map((m) => m.label + ": " + m.value).join("\n") : site?.[key]
            }
          />
        </label>
      ))}
      <label>
        {t("studio.status")}
        <select className={control} name="status" defaultValue={site?.status ?? "draft"}>
          <option value="draft">{t("studio.draft")}</option>
          <option value="published">{t("studio.published")}</option>
        </select>
      </label>
      <button className={button}>{t("studio.save")}</button>
    </form>
  );
  return (
    <section className="grid gap-5">
      <h1 className="text-3xl font-semibold">{t(admin ? "studio.directory" : "studio.mine")}</h1>
      <a className="underline" href="/showcase">
        {t("studio.directory")}
      </a>
      {error && <p role="alert">{t("studio.error")}</p>}
      {!admin && (
        <details open={!sites.length} className="rounded-xl border border-rule bg-surface p-5">
          <summary className="cursor-pointer font-semibold">{t("studio.submit")}</summary>
          {form()}
        </details>
      )}
      {sites.map((site) => (
        <article key={site.id} className="grid gap-4 rounded-xl border border-rule bg-surface p-5">
          <div className="max-w-xs">
            <Picture site={site} />
          </div>
          <h2 className="text-xl font-semibold">
            {site.title} · {t(`studio.${site.status}`)}
          </h2>
          {site.status === "published" && (
            <a className="underline" href={"/showcase/" + site.slug}>
              {t("studio.read")}
            </a>
          )}
          {(admin || site.status !== "hidden") && (
            <details>
              <summary>{t("studio.edit")}</summary>
              {form(site)}
            </details>
          )}
          {admin && (
            <form action={saveSite} className="flex flex-wrap gap-4">
              <input type="hidden" name="admin" value="1" />
              <input type="hidden" name="id" value={site.id} />
              <select name="status" aria-label={t("studio.status")} defaultValue={site.status}>
                {["published", "draft", "hidden"].map((s) => (
                  <option key={s} value={s}>
                    {t(`studio.${s}`)}
                  </option>
                ))}
              </select>
              <label>
                <input type="checkbox" name="featured" defaultChecked={site.featured} />{" "}
                {t("studio.featured")}
              </label>
              <button className={button} name="intent" value="moderate">
                {t("studio.save")}
              </button>
            </form>
          )}
          {(admin || site.status !== "hidden") && (
            <form action={saveSite}>
              <input type="hidden" name="admin" value={Number(admin)} />
              <input type="hidden" name="id" value={site.id} />
              <label>
                <input type="checkbox" required /> {t("studio.confirm")}
              </label>{" "}
              <button className="underline" name="intent" value="delete">
                {t("studio.delete")}
              </button>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}

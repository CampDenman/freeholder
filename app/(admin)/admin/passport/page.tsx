// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { env } from "@/core/env";
import { getStatus, listLogoutEvents } from "@/core/passport/service";
import { getT } from "../../../i18n";
import { requireStaffActor, requireOwnerActor } from "../guard";
import { Form } from "./Form";

export default async function PassportPage() {
  const preview = env().FREEHOLDER_PLAYGROUND === "1";
  const actor = preview ? await requireStaffActor("settings") : await requireOwnerActor();
  const t = await getT();
  let invalid = false;
  const config = preview
    ? null
    : await getStatus.call({}, actor).catch(() => {
        invalid = true;
        return {
          managed: env().FREEHOLDER_PASSPORT_MODE !== undefined,
          mode: "off",
          probe: true,
          hubUrl: "",
          clientId: "",
          networkName: "Freeholder",
          spokes: [],
        };
      });
  const events = config?.mode === "hub" ? await listLogoutEvents.call({}, actor) : [];
  const labels = {
    saved: t("passport.saved"),
    verify: t("passport.verify"),
    failed: t("passport.failed"),
    connected: t("passport.connected"),
    once: t("passport.once"),
  };
  const field = (name: string, label: string, value = "", type = "text") => (
    <label className="block text-sm">
      {label}
      <input
        className="mt-1 block w-full rounded-lg border border-rule bg-surface p-2"
        name={name}
        type={type}
        defaultValue={value}
        required
        autoComplete="off"
      />
    </label>
  );
  const network = field("network", t("passport.network"), config?.networkName);
  const card = "rounded-xl border border-rule bg-surface p-5 space-y-4";
  const states: Record<string, string> = {
    active: t("passport.active"),
    paused: t("passport.paused"),
    revoked: t("passport.revoked"),
    failed: t("passport.deliveryFailed"),
    pending: t("passport.pending"),
    delivered: t("passport.delivered"),
    skipped: t("passport.skipped"),
  };
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t("passport.title")}</h1>
      <p>{t("passport.intro")}</p>
      {invalid && <p role="alert">{t("passport.configError")}</p>}
      {preview && (
        <p role="status" className={card}>
          {t("passport.preview")}
        </p>
      )}
      {config?.managed && <p className={card}>{t("passport.managed")}</p>}
      <div className="grid gap-4 xl:grid-cols-3">
        {(["off", "hub", "spoke"] as const).map((mode) => (
          <section
            key={mode}
            className={card + (!invalid && config?.mode === mode ? " ring-2 ring-accent" : "")}
          >
            <h2 className="text-lg font-bold">
              {t(`passport.${mode}`)}{" "}
              {!invalid && config?.mode === mode && (
                <span className="text-sm text-accent">{t("passport.current")}</span>
              )}
            </h2>
            <p>{t(`passport.${mode}Help`)}</p>
            {config && !config.managed && (
              <Form op={mode} labels={labels} button={t(`passport.${mode}Action`)}>
                {mode !== "off" && network}
                {mode === "spoke" && (
                  <>
                    {field("url", t("passport.hubUrl"), config.mode === "spoke" ? config.hubUrl : "", "url")}
                    {field("clientId", t("passport.client"), config.clientId)}
                    {field("secret", t("passport.secret"), "", "password")}
                    <label className="block">
                      <input
                        type="checkbox"
                        name="probe"
                        defaultChecked={config.mode !== "spoke" || config.probe}
                      />{" "}
                      {t("passport.probe")}
                    </label>
                  </>
                )}
              </Form>
            )}
          </section>
        ))}
      </div>
      {config?.mode === "spoke" && (
        <section className={card}>
          <h2>
            {config.networkName} · {config.hubUrl}
          </h2>
          <Form op="ping" labels={labels} button={t("passport.test")} />
        </section>
      )}
      {config?.mode === "hub" && (
        <>
          <section className={card}>
            <h2 className="font-bold">{config.networkName}</h2>
            <Form op="add" labels={labels} button={t("passport.add")}>
              {field("name", t("passport.name"))}
              {field("url", t("passport.origin"), "", "url")}
            </Form>
          </section>
          {config.spokes.map((s) => (
            <section key={s.clientId} className={card}>
              <h3 className="font-bold">
                {s.name} · {states[s.status]}
              </h3>
              <p>
                {s.origin} · <code>{s.clientId}</code>
              </p>
              {s.status !== "revoked" ? (
                <>
                  <Form op="status" id={s.clientId} labels={labels} button={t("passport.apply")}>
                    <label>
                      {t("passport.access")}{" "}
                      <select name="status" defaultValue={s.status}>
                        {["active", "paused", "revoked"].map((k) => (
                          <option key={k} value={k}>
                            {states[k]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </Form>
                  <Form op="rotate" id={s.clientId} labels={labels} button={t("passport.rotate")} />
                </>
              ) : (
                <Form op="remove" id={s.clientId} labels={labels} button={t("passport.remove")} />
              )}
            </section>
          ))}
          <section className={card}>
            <h2 className="font-bold">{t("passport.receipts")}</h2>
            {events.length === 0 && <p>{t("passport.empty")}</p>}
            {events.map((e, i) => (
              <div key={e.deliveryId ?? i}>
                <time>{e.createdAt.toISOString()}</time> · {e.name} {e.status && states[e.status]}{" "}
                {e.httpStatus} ({e.attempts})
                {e.deliveryId && e.status === "failed" && (
                  <Form op="retry" labels={labels} button={t("passport.retry")} id={e.deliveryId} />
                )}
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}

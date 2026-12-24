// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { env } from "@/core/env";
import { getT } from "../../../i18n";
import { requireStaffActor } from "../guard";
import { ConnectForm } from "./ConnectForm";
export const dynamic = "force-dynamic";
export default async function ConnectPage() {
  if (env().FREEHOLDER_PLAYGROUND === "1") {
    await requireStaffActor("admin");
    const t = await getT();
    return <div className="grid max-w-2xl gap-5">
      <h1 className="text-2xl font-bold">{t("connect.title")}</h1>
      <dl className="grid gap-4 rounded-xl border border-rule bg-surface p-6">
        <dt className="font-semibold">{t("connect.read")}</dt>
        <dd className="text-ink-muted">{t("connect.readHint")}</dd>
        <dt className="font-semibold">{t("connect.website")}</dt>
        <dd className="text-ink-muted">{t("connect.websiteHint")}</dd>
      </dl>
    </div>;
  }
  await requireStaffActor("apikeys", "manage");
  const t = await getT();
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">{t("connect.title")}</h1>
        <p className="mt-2 text-sm text-ink-muted">{t("connect.intro")}</p>
      </div>
      <ConnectForm
        endpoint={new URL("/api/mcp", env().APP_URL).href}
        labels={Object.fromEntries(
          [
            "replitName",
            "lovableName",
            "otherName",
            "defaultName",
            "client",
            "name",
            "permissions",
            "read",
            "readHint",
            "website",
            "websiteHint",
            "health",
            "healthHint",
            "expiry",
            "create",
            "created",
            "secretHint",
            "endpoint",
            "token",
            "instructions",
            "replitInstructions",
            "lovableInstructions",
            "otherInstructions",
            "test",
            "testing",
            "tested",
            "failed",
            "copy",
            "copied",
            "download",
            "advanced",
            "verify",
            "manage",
            "prompt",
            "promptText",
            "config",
            "days30",
            "days90",
            "days365",
          ].map((key) => [key, t(`connect.${key}`)]),
        )}
      />
    </div>
  );
}

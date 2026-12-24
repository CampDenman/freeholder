// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import type { Tx } from "@/core/service";
import { eq } from "drizzle-orm";
import { env } from "@/core/env";
import { db } from "@/core/db";
import { moduleSettings } from "@/core/settings/schema";
import { decryptSecret } from "@/core/connections/crypto";
import { normalizePassportOrigin } from "./probe";
export const protocol = "freeholder-passport-v1";
export const origin = (s: string) => normalizePassportOrigin(s, env().NODE_ENV !== "production");
export const localOrigin = () => origin(env().APP_URL);
export type Config = {
  mode: "off" | "hub" | "spoke";
  networkName: string;
  probe: boolean;
  managed: boolean;
  hubUrl: string;
  clientId: string;
  secret: string;
};
export async function passportConfig(tx?: Tx): Promise<Config> {
  const e = env();
  const managed = e.FREEHOLDER_PASSPORT_MODE !== undefined;
  const off: Config = {
    mode: "off",
    networkName: "Freeholder",
    probe: false,
    managed,
    hubUrl: "",
    clientId: "",
    secret: "",
  };
  if (
    (!managed && !e.DATABASE_URL) ||
    e.FREEHOLDER_PLAYGROUND === "1" ||
    e.FREEHOLDER_PASSPORT_MODE === "off"
  )
    return off;
  const row = managed
    ? undefined
    : (await (tx ?? db()).select().from(moduleSettings).where(eq(moduleSettings.module, "passport")))[0];
  const fields = row?.config as (Partial<Config> & { cipher?: string }) | undefined;
  const mode = e.FREEHOLDER_PASSPORT_MODE ?? fields?.mode;
  if (mode === undefined || mode === "off") return off;
  if (mode !== "hub" && mode !== "spoke") throw Error("Invalid Passport mode");
  if (
    !managed &&
    (typeof fields?.networkName !== "string" ||
      !fields.networkName.trim() ||
      (fields.probe !== undefined && typeof fields.probe !== "boolean"))
  )
    throw Error("Invalid Passport settings");
  const networkName = (managed ? e.FREEHOLDER_PASSPORT_NETWORK_NAME : fields?.networkName) || "Freeholder";
  if (mode === "hub") return { ...off, networkName, mode, hubUrl: localOrigin() };
  const hubUrl = origin((managed ? e.FREEHOLDER_PASSPORT_HUB_URL : fields?.hubUrl) ?? "");
  const clientId = (managed ? e.FREEHOLDER_PASSPORT_CLIENT_ID : fields?.clientId) ?? "";
  const secret = managed
    ? e.FREEHOLDER_PASSPORT_CLIENT_SECRET
    : decryptSecret(fields?.cipher ?? "", hubUrl + clientId);
  if (!/^fhp_[a-f0-9]{16}$/.test(clientId) || !secret || secret.length < 32 || hubUrl === localOrigin())
    throw new Error("Invalid Passport configuration");
  return {
    mode,
    networkName,
    managed,
    hubUrl,
    clientId,
    secret,
    probe: managed ? !["0", "false"].includes(e.FREEHOLDER_PASSPORT_PROBE ?? "") : fields?.probe !== false,
  };
}

export async function safePassportConfig(): Promise<Config> {
  try {
    return await passportConfig();
  } catch {
    console.warn("Passport configuration unavailable. Using local customer sign-in.");
    return {
      mode: "off",
      managed: false,
      networkName: "Freeholder",
      probe: false,
      hubUrl: "",
      clientId: "",
      secret: "",
    };
  }
}

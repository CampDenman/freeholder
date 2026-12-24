// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use server";
import { revalidatePath } from "next/cache";
import { ServiceError } from "@/core/service";
import * as api from "@/core/passport/service";
import { localOrigin } from "@/core/passport/config";
import { requireOwnerActor } from "../guard";

export type Result = { message?: "saved" | "failed" | "verify" | "connected"; snippet?: string };
export async function change(_: Result, data: FormData): Promise<Result> {
  const actor = await requireOwnerActor();
  const read = (name: string) => {
    const v = data.get(name);
    return typeof v === "string" ? v : "";
  };
  const clientId = read("clientId"),
    networkName = read("network");
  let snippet;
  try {
    switch (read("op")) {
      case "hub":
        await api.configureHub.call({ networkName }, actor);
        break;
      case "off":
        await api.disable.call({}, actor);
        break;
      case "spoke":
        await api.configureSpoke.call(
          {
            networkName,
            clientId,
            hubUrl: read("url"),
            clientSecret: read("secret"),
            probe: data.has("probe"),
          },
          actor,
        );
        break;
      case "retry":
        await api.retryLogoutDelivery.call({ deliveryId: clientId }, actor);
        break;
      case "ping":
        await api.testConnection.call({}, actor);
        return { message: "connected" };
      case "remove":
        await api.removeSpoke.call({ clientId }, actor);
        break;
      case "status":
        await api.setSpokeStatus.call({ clientId, status: read("status") }, actor);
        break;
      case "add":
      case "rotate": {
        const status = await api.getStatus.call({}, actor);
        const site =
          read("op") === "add"
            ? await api.registerSpoke.call({ name: read("name"), origin: read("url") }, actor)
            : await api.rotateSpokeSecret.call({ clientId }, actor);
        snippet = [
          "FREEHOLDER_PASSPORT_MODE=spoke",
          "FREEHOLDER_PASSPORT_NETWORK_NAME=" + JSON.stringify(status.networkName),
          "FREEHOLDER_PASSPORT_HUB_URL=" + localOrigin(),
          "FREEHOLDER_PASSPORT_CLIENT_ID=" + site.clientId,
          "FREEHOLDER_PASSPORT_CLIENT_SECRET=" + site.clientSecret,
          "FREEHOLDER_PASSPORT_PROBE=1",
        ].join("\n");
        break;
      }
      default:
        return { message: "failed" };
    }
    revalidatePath("/admin/passport");
    return { snippet, message: "saved" };
  } catch (e) {
    return { message: e instanceof ServiceError && e.code === "step_up_required" ? "verify" : "failed" };
  }
}

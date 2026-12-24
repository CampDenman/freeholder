// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { desc, eq, and, ne } from "drizzle-orm";
import { provisionSession, retryDelivery } from "./protocol";
import { defineOrchestratedService, defineService, ServiceError, type ServiceContext } from "@/core/service";
import { env } from "@/core/env";
import { moduleSettings } from "@/core/settings/schema";
import { encryptSecret } from "@/core/connections/crypto";
import { hashSpokeSecret, randomToken } from "./crypto";
import { passportConfig, localOrigin, origin, protocol } from "./config";
import { hub } from "./http";
import {
  passportSpokes as sites,
  passportLogoutEvents as events,
  passportLogoutDeliveries as receipts,
  passportAuthCodes,
} from "./schema";

const read = { permission: "scoped", kind: "query", external: false, agentCallable: false } as const;
const write = { ...read, kind: "mutation", writeClass: "write", stepUp: true } as const;
const empty = z.object({}).strict();
const ok = z.object({ ok: z.literal(true) });
const name = z.string().trim().min(1).max(120);
const target = z.object({ clientId: z.string().regex(/^fhp_[0-9a-f]{16}$/) });
const credential = target.extend({ clientSecret: z.string(), origin: z.string() });
const siteFields = {
  clientId: sites.clientId,
  name: sites.name,
  origin: sites.origin,
  status: sites.status,
  lastUsedAt: sites.lastUsedAt,
};
const siteSchema = z.object({
  clientId: z.string(),
  name: z.string(),
  origin: z.string(),
  status: z.string(),
  lastUsedAt: z.date().nullable(),
});
function owner(ctx: Pick<ServiceContext, "actor">) {
  if (
    ctx.actor.kind !== "user" ||
    ctx.actor.role !== "owner" ||
    ctx.actor.keyScopes ||
    env().FREEHOLDER_PLAYGROUND === "1"
  )
    throw new ServiceError("permission", "Owner session required.");
}
async function save(ctx: ServiceContext, config: Record<string, unknown>) {
  owner(ctx);
  if (env().FREEHOLDER_PASSPORT_MODE !== undefined)
    throw new ServiceError("conflict", "Environment managed.");
  await ctx.tx
    .insert(moduleSettings)
    .values({ module: "passport", config })
    .onConflictDoUpdate({ target: moduleSettings.module, set: { config, updatedAt: new Date() } });
  ctx.queueEvent("passport.configured", { mode: config.mode });
  return { ok: true as const };
}
async function manage(ctx: ServiceContext) {
  owner(ctx);
  if ((await passportConfig(ctx.tx)).mode !== "hub") throw new ServiceError("permission", "Hub required.");
}
export const getStatus = defineService({
  ...read,
  name: "passport.getStatus",
  summary: "Inspect Passport configuration.",
  input: empty,
  output: z.object({
    mode: z.string(),
    networkName: z.string(),
    managed: z.boolean(),
    hubUrl: z.string(),
    probe: z.boolean(),
    clientId: z.string(),
    spokes: z.array(siteSchema),
  }),
  handler: async (_, ctx) => {
    owner(ctx);
    const { mode, networkName, managed, hubUrl, probe, clientId } = await passportConfig(ctx.tx);
    return {
      mode,
      networkName,
      managed,
      hubUrl,
      probe,
      clientId,
      spokes: mode === "hub" ? await ctx.tx.select(siteFields).from(sites) : [],
    };
  },
});
export const configureHub = defineService({
  ...write,
  name: "passport.configureHub",
  summary: "Configure the Passport hub.",
  input: z.object({ networkName: name }),
  output: ok,
  handler: async (input, ctx) => {
    owner(ctx);
    localOrigin();
    return save(ctx, { mode: "hub", ...input });
  },
});
export const configureSpoke = defineService({
  ...write,
  name: "passport.configureSpoke",
  summary: "Connect a Passport site.",
  input: target.extend({
    hubUrl: z.string(),
    networkName: name,
    clientSecret: z.string().min(32).max(256),
    probe: z.boolean().default(true),
  }),
  output: ok,
  auditInputFields: ["clientId", "hubUrl"],
  handler: async ({ clientSecret, hubUrl, ...input }, ctx) => {
    owner(ctx);
    const url = origin(hubUrl);
    if (url === localOrigin()) throw new ServiceError("validation", "Separate origins required.");
    return save(ctx, {
      ...input,
      mode: "spoke",
      hubUrl: url,
      cipher: encryptSecret(clientSecret, url + input.clientId),
    });
  },
});
export const disable = defineService({
  ...write,
  name: "passport.disable",
  summary: "Disable Passport.",
  input: empty,
  output: ok,
  handler: (_, ctx) => save(ctx, { mode: "off" }),
});
function generate(clientId: string) {
  const clientSecret = randomToken();
  return {
    clientSecret,
    stored: {
      secretHash: hashSpokeSecret(clientSecret),
      signingCipher: encryptSecret(clientSecret, clientId),
    },
  };
}
export const registerSpoke = defineService({
  ...write,
  name: "passport.registerSpoke",
  summary: "Register a Passport site.",
  input: z.object({ name, origin: z.string() }),
  output: credential,
  handler: async (input, ctx) => {
    await manage(ctx);
    const url = origin(input.origin);
    if (url === localOrigin()) throw new ServiceError("validation", "Separate origins required.");
    const clientId = "fhp_" + randomBytes(8).toString("hex");
    const { clientSecret, stored } = generate(clientId);
    await ctx.tx.insert(sites).values({
      name: input.name,
      origin: url,
      clientId,
      ...stored,
      backchannelLogoutUrl: url + "/api/passport/backchannel-logout",
    });
    ctx.queueEvent("passport.spokeChanged", { clientId });
    return { clientId, clientSecret, origin: url };
  },
});
export const rotateSpokeSecret = defineService({
  ...write,
  name: "passport.rotateSpokeSecret",
  summary: "Rotate a Passport credential.",
  input: target,
  output: credential,
  handler: async ({ clientId }, ctx) => {
    await manage(ctx);
    const { clientSecret, stored } = generate(clientId);
    const [site] = await ctx.tx
      .update(sites)
      .set({ ...stored, updatedAt: new Date() })
      .where(and(eq(sites.clientId, clientId), ne(sites.status, "revoked")))
      .returning();
    if (!site) throw new ServiceError("not_found", "Unknown site.");
    await ctx.tx.delete(passportAuthCodes).where(eq(passportAuthCodes.spokeId, site.id));
    ctx.queueEvent("passport.spokeChanged", { clientId });
    return { clientId, clientSecret, origin: site.origin };
  },
});
export const setSpokeStatus = defineService({
  ...write,
  name: "passport.setSpokeStatus",
  summary: "Change Passport site access.",
  input: target.extend({ status: z.enum(["active", "paused", "revoked"]) }),
  output: ok,
  handler: async ({ clientId, status }, ctx) => {
    await manage(ctx);
    const [site] = await ctx.tx
      .update(sites)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(sites.clientId, clientId), ne(sites.status, "revoked")))
      .returning();
    if (!site) throw new ServiceError("not_found", "Unknown site.");
    await ctx.tx.delete(passportAuthCodes).where(eq(passportAuthCodes.spokeId, site.id));
    ctx.queueEvent("passport.spokeChanged", { clientId, status });
    return { ok: true as const };
  },
});
export const removeSpoke = defineService({
  ...write,
  name: "passport.removeSpoke",
  summary: "Remove a Passport site.",
  input: target,
  output: ok,
  handler: async ({ clientId }, ctx) => {
    await manage(ctx);
    await ctx.tx.delete(sites).where(eq(sites.clientId, clientId));
    ctx.queueEvent("passport.spokeChanged", { clientId });
    return { ok: true as const };
  },
});
export const retryLogoutDelivery = defineOrchestratedService({
  ...write,
  name: "passport.retryLogoutDelivery",
  summary: "Retry a failed Passport logout delivery.",
  input: z.object({ deliveryId: z.string().uuid() }),
  output: ok,
  handler: async ({ deliveryId }, actor) => {
    owner({ actor });
    if ((await passportConfig()).mode !== "hub" || !(await retryDelivery(deliveryId, actor)))
      throw new ServiceError("conflict", "Delivery unavailable.");
    return { ok: true as const };
  },
});
export const testConnection = defineOrchestratedService({
  ...write,
  name: "passport.testConnection",
  summary: "Check the Passport connection.",
  input: empty,
  output: ok,
  handler: async (_, actor) => {
    owner({ actor });
    const c = await passportConfig();
    if (c.mode !== "spoke") throw new ServiceError("validation", "Connected site required.");
    z.object({ ok: z.literal(true), protocol: z.literal(protocol), origin: z.literal(localOrigin()) }).parse(
      await hub(c, "ping", {}),
    );
    return { ok: true as const };
  },
});
export const listLogoutEvents = defineService({
  ...read,
  name: "passport.listLogoutEvents",
  summary: "Inspect recent Passport logout receipts.",
  input: empty,
  output: z.array(
    z.object({
      deliveryId: z.string().nullable(),
      attempts: z.number().nullable(),
      eventId: z.string(),
      createdAt: z.date(),
      name: z.string().nullable(),
      status: z.string().nullable(),
      httpStatus: z.number().nullable(),
    }),
  ),
  handler: async (_, ctx) => {
    owner(ctx);
    return ctx.tx
      .select({
        deliveryId: receipts.id,
        attempts: receipts.attempts,
        eventId: events.eventId,
        createdAt: events.createdAt,
        name: sites.name,
        status: receipts.status,
        httpStatus: receipts.httpStatus,
      })
      .from(events)
      .leftJoin(receipts, eq(receipts.logoutEventId, events.id))
      .leftJoin(sites, eq(sites.id, receipts.spokeId))
      .orderBy(desc(events.createdAt))
      .limit(50);
  },
});
export default [
  getStatus,
  configureHub,
  registerSpoke,
  rotateSpokeSecret,
  setSpokeStatus,
  removeSpoke,
  configureSpoke,
  disable,
  provisionSession,
  retryLogoutDelivery,
  testConnection,
  listLogoutEvents,
];

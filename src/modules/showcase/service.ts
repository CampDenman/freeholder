// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { and, desc, eq, ilike, or, inArray } from "drizzle-orm";
import { isIP } from "node:net";
import {
  defineService,
  actorString,
  hasModuleAccess,
  ServiceError,
  type ServiceContext,
  type Tx,
} from "@/core/service";
import { moduleSettings } from "@/core/settings/schema";
import { assets } from "@/core/media/schema";
import { contacts } from "@/core/contacts/schema";
import { registerContactPrivacySource } from "@/core/privacy/service";
import { showcaseSites as sites } from "./schema";

const id = z.string().uuid();
const status = z.enum(["published", "draft", "hidden"]);
const url = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => {
    try {
      const u = new URL(value);
      return (
        /^https:\/\//i.test(value) &&
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        !isIP(u.hostname) &&
        /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname) &&
        !/\.(localhost|internal|local|lan|home|arpa)$/i.test(u.hostname)
      );
    } catch {
      return false;
    }
  });
const thumbnailUrl = z
  .string()
  .max(400)
  .regex(/^\/(?:api\/media|showcase-thumbs)\/(?:[\w-]+\/)*[\w-]+(?:\.(?:jpe?g|png|webp|avif))?$/i);
const short = z.string().trim().min(1).max(120);
const fields = z.object({
  title: short,
  url,
  category: short,
  tagline: z.string().trim().max(200).default(""),
  thumbnailUrl: thumbnailUrl.nullable().default(null),
  thumbnailMediaId: id.nullable().default(null),
  modulesUsed: z.array(short).max(30).default([]),
  summary: z.string().trim().max(600).default(""),
  challenge: z.string().trim().max(5000).default(""),
  solution: z.string().trim().max(5000).default(""),
  results: z.string().trim().max(5000).default(""),
  metrics: z
    .array(z.object({ label: short, value: short }))
    .max(12)
    .default([]),
  status: z.enum(["published", "draft"]).default("published"),
});
const changes = z.object({
  title: short,
  url,
  category: short,
  tagline: z.string().trim().max(200),
  thumbnailUrl: thumbnailUrl.nullable(),
  thumbnailMediaId: id.nullable(),
  modulesUsed: z.array(short).max(30),
  summary: z.string().trim().max(600),
  challenge: z.string().trim().max(5000),
  solution: z.string().trim().max(5000),
  results: z.string().trim().max(5000),
  metrics: z.array(z.object({ label: short, value: short })).max(12),
  status: z.enum(["published", "draft"]),
});
const row = fields.extend({
  id,
  status,
  slug: z.string(),
  featured: z.boolean(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
const query = { kind: "query", permission: "public" } as const;
const mutation = { kind: "mutation", permission: "authenticated", writeClass: "write" } as const;
async function enabled(tx: Tx) {
  const [setting] = await tx.select().from(moduleSettings).where(eq(moduleSettings.module, "showcase"));
  return setting?.enabled !== false;
}
async function check(ctx: ServiceContext) {
  if (!(await enabled(ctx.tx))) throw new ServiceError("not_found", "Directory unavailable.");
}
function user(ctx: ServiceContext) {
  if (ctx.actor.kind !== "user") throw new ServiceError("permission", "Sign in required.");
  return ctx.actor.userId;
}
function staff(ctx: ServiceContext) {
  return (
    ctx.actor.kind === "user" && !ctx.actor.keyScopes && hasModuleAccess(ctx.actor, "showcase", "manage")
  );
}
async function owned(ctx: ServiceContext, key: string) {
  await check(ctx);
  const [site] = await ctx.tx.select().from(sites).where(eq(sites.id, key)).for("update");
  if (!site || (site.ownerUserId !== user(ctx) && !staff(ctx)))
    throw new ServiceError("permission", "Listing unavailable.");
  ctx.setSubject("showcase_site", key);
  return site;
}
async function verifyImage(ctx: ServiceContext, key?: string | null) {
  if (!key) return;
  const [asset] = await ctx.tx.select().from(assets).where(eq(assets.id, key));
  if (
    !asset ||
    asset.kind !== "image" ||
    asset.status !== "ready" ||
    asset.isPrivate ||
    asset.uploadedBy !== actorString(ctx.actor)
  )
    throw new ServiceError("permission", "Image unavailable.");
}
export const available = defineService({
  ...query,
  name: "showcase.available",
  summary: "Check directory availability.",
  input: z.object({}),
  output: z.boolean(),
  handler: (_, ctx) => enabled(ctx.tx),
});
export const list = defineService({
  ...query,
  name: "showcase.list",
  summary: "Browse published sites.",
  input: z.object({ category: short.optional(), search: short.optional() }),
  output: z.array(row),
  handler: async (input, ctx) => {
    if (!(await enabled(ctx.tx))) return [];
    const pattern = "%" + (input.search ?? "").replace(/[\\%_]/g, "\\$&") + "%";
    return ctx.tx
      .select()
      .from(sites)
      .where(
        and(
          eq(sites.status, "published"),
          input.category ? eq(sites.category, input.category) : undefined,
          input.search
            ? or(ilike(sites.title, pattern), ilike(sites.tagline, pattern), ilike(sites.summary, pattern))
            : undefined,
        ),
      )
      .orderBy(desc(sites.featured), desc(sites.createdAt));
  },
});
export const getBySlug = defineService({
  ...query,
  name: "showcase.getBySlug",
  summary: "Read a case study.",
  input: z.object({ slug: short }),
  output: row.nullable(),
  handler: async ({ slug }, ctx) => {
    if (!(await enabled(ctx.tx))) return null;
    const [site] = await ctx.tx.select().from(sites).where(eq(sites.slug, slug));
    return site &&
      (site.status === "published" ||
        staff(ctx) ||
        (ctx.actor.kind === "user" && site.ownerUserId === ctx.actor.userId))
      ? site
      : null;
  },
});
export const listMine = defineService({
  ...query,
  name: "showcase.listMine",
  permission: "authenticated",
  summary: "List my sites.",
  input: z.object({}),
  output: z.array(row),
  handler: async (_, ctx) => {
    await check(ctx);
    return ctx.tx
      .select()
      .from(sites)
      .where(eq(sites.ownerUserId, user(ctx)))
      .orderBy(desc(sites.updatedAt));
  },
});
export const create = defineService({
  ...mutation,
  name: "showcase.create",
  summary: "Add a site to the directory.",
  rateLimit: {
    limit: 30,
    windowSeconds: 3600,
    message: "Too many directory submissions. Please wait a little before trying again.",
    subject: (_i, actor) => (actor.kind === "user" ? actor.userId : undefined),
  },
  input: fields,
  output: row,
  handler: async (input, ctx) => {
    await check(ctx);
    const ownerUserId = user(ctx);
    await verifyImage(ctx, input.thumbnailMediaId);
    const slug =
      input.title
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 96)
        .replace(/^-|-$/g, "") || "site";
    const [created] = await ctx.tx
      .insert(sites)
      .values({ ...input, slug, ownerUserId })
      .onConflictDoNothing()
      .returning();
    const site =
      created ??
      (
        await ctx.tx
          .insert(sites)
          .values({ ...input, slug: slug + "-" + crypto.randomUUID().slice(0, 12), ownerUserId })
          .returning()
      )[0]!;
    ctx.setSubject("showcase_site", site.id);
    return site;
  },
});
export const update = defineService({
  ...mutation,
  name: "showcase.update",
  summary: "Edit a case study.",
  rateLimit: {
    limit: 60,
    windowSeconds: 3600,
    message: "Too many directory updates. Please wait a little before trying again.",
    subject: (_i, actor) => (actor.kind === "user" ? actor.userId : undefined),
  },
  input: changes.partial().extend({ id }),
  output: row,
  handler: async ({ id, ...patch }, ctx) => {
    const site = await owned(ctx, id);
    if (site.status === "hidden" && !staff(ctx)) throw new ServiceError("permission", "Moderation required.");
    if (patch.thumbnailMediaId !== site.thumbnailMediaId) await verifyImage(ctx, patch.thumbnailMediaId);
    return (
      await ctx.tx
        .update(sites)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(sites.id, id))
        .returning()
    )[0]!;
  },
});
export const remove = defineService({
  ...mutation,
  name: "showcase.remove",
  summary: "Remove a listing.",
  input: z.object({ id }),
  output: z.object({ id }),
  handler: async ({ id }, ctx) => {
    const site = await owned(ctx, id);
    if (site.status === "hidden" && !staff(ctx)) throw new ServiceError("permission", "Moderation required.");
    await ctx.tx.delete(sites).where(eq(sites.id, id));
    return { id };
  },
});
export const adminList = defineService({
  ...query,
  name: "showcase.adminList",
  permission: "scoped",
  summary: "Inspect all listings.",
  input: z.object({}),
  output: z.array(row),
  handler: async (_, ctx) => {
    await check(ctx);
    if (!staff(ctx)) throw new ServiceError("permission", "Manage access required.");
    return ctx.tx.select().from(sites).orderBy(desc(sites.updatedAt));
  },
});
export const adminModerate = defineService({
  ...mutation,
  name: "showcase.adminModerate",
  permission: "scoped",
  summary: "Feature or moderate a listing.",
  input: z.object({ id, status: status.optional(), featured: z.boolean().optional() }),
  output: row,
  handler: async ({ id, ...patch }, ctx) => {
    if (!staff(ctx)) throw new ServiceError("permission", "Manage access required.");
    await owned(ctx, id);
    return (
      await ctx.tx
        .update(sites)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(sites.id, id))
        .returning()
    )[0]!;
  },
});
export const publishedPaths = defineService({
  ...query,
  name: "showcase.publishedPaths",
  summary: "Published case study paths.",
  input: z.object({ locale: z.string().default("en") }),
  output: z.array(
    z.object({ slug: z.string(), title: z.string(), updatedAt: z.date(), kind: z.literal("article") }),
  ),
  handler: async (_, ctx) => {
    if (!(await enabled(ctx.tx))) return [];
    const rows = await ctx.tx
      .select()
      .from(sites)
      .where(eq(sites.status, "published"))
      .orderBy(desc(sites.updatedAt));
    if (rows.length === 0) return [];
    return [
      {
        slug: "showcase",
        title: "Freeholder",
        updatedAt: rows[0]!.updatedAt,
        kind: "article" as const,
      },
      ...rows.map((s) => ({
        slug: "showcase/" + s.slug,
        title: s.title,
        updatedAt: s.updatedAt,
        kind: "article" as const,
      })),
    ];
  },
});
const owner = (tx: Tx, contactId: string) =>
  inArray(
    sites.ownerUserId,
    tx.select({ id: contacts.userId }).from(contacts).where(eq(contacts.id, contactId)),
  );
registerContactPrivacySource({
  scope: "contact.showcase",
  tables: ["showcase_sites"],
  eraseOrder: 50,
  exportData: async (tx, id) => ({ sites: await tx.select().from(sites).where(owner(tx, id)) }),
  erase: async (tx, id) => ({
    affected: (await tx.delete(sites).where(owner(tx, id)).returning({ id: sites.id })).length,
  }),
});
export default [
  available,
  list,
  getBySlug,
  listMine,
  create,
  update,
  remove,
  adminList,
  adminModerate,
  publishedPaths,
];

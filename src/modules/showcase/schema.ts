// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { pgTable, uuid, text, jsonb, boolean, index, timestamp } from "drizzle-orm/pg-core";
import { users } from "@/core/auth/schema";
import { assets } from "@/core/media/schema";
export const showcaseSites = pgTable(
  "showcase_sites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    tagline: text("tagline").notNull().default(""),
    url: text("url").notNull(),
    category: text("category").notNull(),
    thumbnailUrl: text("thumbnail_url"),
    thumbnailMediaId: uuid("thumbnail_media_id").references(() => assets.id, { onDelete: "set null" }),
    modulesUsed: jsonb("modules_used").notNull().$type<string[]>().default([]),
    summary: text("summary").notNull().default(""),
    challenge: text("challenge").notNull().default(""),
    solution: text("solution").notNull().default(""),
    results: text("results").notNull().default(""),
    metrics: jsonb("metrics").notNull().$type<{ label: string; value: string }[]>().default([]),
    featured: boolean("featured").notNull().default(false),
    status: text("status").notNull().$type<"draft" | "published" | "hidden">().default("published"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("showcase_directory_idx").on(t.status, t.featured, t.createdAt),
    index("showcase_owner_idx").on(t.ownerUserId),
  ],
);

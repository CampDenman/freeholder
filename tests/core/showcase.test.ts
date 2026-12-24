// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { beforeEach, afterAll, it, describe, expect } from "vitest";
import { ANONYMOUS, CUSTOMER, OWNER, STAFF, truncateSpine, hasDatabase, closeDb } from "../helpers/spine";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { moduleSettings } from "@/core/settings/schema";
import { auditLog } from "@/core/events/schema";
import { enterPlayground } from "@/core/demo/playground";
import * as sites from "@/modules/showcase/service";
const sample = { title: "Island Studio", url: "https://studio.example.org", category: "Art" };
describe.runIf(hasDatabase)("Showcase", () => {
  beforeEach(async () => {
    await truncateSpine();
    await db().insert(users).values({ id: CUSTOMER.userId, email: "artist@example.org", role: "customer" });
  });
  afterAll(closeDb);
  it("limits drafts to their author and moderators and keeps hidden listings hidden", async () => {
    await expect(sites.create.call(sample, ANONYMOUS)).rejects.toThrow();
    const site = await sites.create.call({ ...sample, status: "draft" }, CUSTOMER);
    expect(await sites.list.call({}, ANONYMOUS)).toHaveLength(0);
    expect(await sites.getBySlug.call({ slug: site.slug }, ANONYMOUS)).toBeNull();
    expect(await sites.getBySlug.call({ slug: site.slug }, CUSTOMER)).toMatchObject({ id: site.id });
    const other = { ...CUSTOMER, userId: STAFF.userId };
    await expect(sites.update.call({ id: site.id, title: "Change" }, other)).rejects.toThrow();
    await expect(sites.remove.call({ id: site.id }, other)).rejects.toThrow();
    await expect(sites.adminList.call({}, CUSTOMER)).rejects.toThrow();
    await expect(sites.adminModerate.call({ id: site.id, featured: true }, CUSTOMER)).rejects.toThrow();
    await sites.update.call({ id: site.id, status: "published", solution: "Online bookings" }, CUSTOMER);
    const second = await sites.create.call(sample, CUSTOMER);
    expect(second.slug).not.toBe(site.slug);
    await sites.adminModerate.call({ id: site.id, featured: true }, OWNER);
    expect((await sites.list.call({ category: "Art", search: "ISLAND" }, ANONYMOUS))[0]).toMatchObject({
      id: site.id,
      featured: true,
      solution: "Online bookings",
    });
    expect(await sites.publishedPaths.call({}, ANONYMOUS)).toHaveLength(3);
    await sites.adminModerate.call({ id: site.id, status: "hidden" }, OWNER);
    await expect(sites.update.call({ id: site.id, status: "published" }, CUSTOMER)).rejects.toThrow();
    expect(await sites.listMine.call({}, CUSTOMER)).toHaveLength(2);
    await sites.remove.call({ id: site.id }, CUSTOMER);
    await sites.remove.call({ id: second.id }, OWNER);
    expect((await db().select().from(auditLog)).some((row) => row.action === "showcase.remove")).toBe(true);
  });
  it("rejects private addresses, unsafe thumbnails, disabled writes and production preview access", async () => {
    for (const url of [
      "http://example.com",
      "https://localhost",
      "https://127.1",
      "https://[::1]",
      "https://10.0.0.1",
      "https://user@example.org",
      "javascript:alert(1)",
    ])
      await expect(sites.create.call({ ...sample, url }, CUSTOMER)).rejects.toThrow();
    for (const thumbnailUrl of [
      "//evil.example",
      "https://cdn.example/a.jpg",
      "/api/media/../x",
      "javascript:alert(1)",
    ])
      await expect(sites.create.call({ ...sample, thumbnailUrl }, CUSTOMER)).rejects.toThrow();
    await expect(
      sites.create.call({ ...sample, thumbnailMediaId: crypto.randomUUID() }, CUSTOMER),
    ).rejects.toThrow();
    await db().insert(moduleSettings).values({ module: "showcase", enabled: false });
    expect(await sites.publishedPaths.call({}, ANONYMOUS)).toEqual([]);
    await expect(sites.create.call(sample, CUSTOMER)).rejects.toThrow();
    await expect(enterPlayground.call({ customer: true }, ANONYMOUS)).rejects.toThrow();
  });
});

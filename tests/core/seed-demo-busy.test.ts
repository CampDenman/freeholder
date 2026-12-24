// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The busy demo: Aurora Coast after six months on Freeholder (C1.38).
//
// The public playground is what evaluators see, and it used to be empty
// exactly where they looked: no products, no contacts, no bookings, a menu
// that said "Locations". These tests hold the opposite: the plain demo is a
// shop you can buy from, a calendar you can book and events you can attend,
// and the busy layer is a business whose books balance. The invariants are
// the ones the services enforce, checked on the bulk-inserted result —
// a sample business that breaks them would teach evaluators the wrong
// product, and would break the first screen that relies on them.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "@/core/env";
import { sql } from "drizzle-orm";
import { db } from "@/core/db";
import { installDemo } from "@/modules/seed/service";
import { installBusyDemo } from "@/modules/seed/busy";
import { demoStudioTime } from "@/modules/seed/business";
import { demoSeedBusy, demoSeedMode } from "@/modules/seed/boot";
import { getSection, searchPublishedPages } from "@/modules/cms/service";
import { HEADER_KEY, NAV_KEY } from "@/modules/cms/defaults";
import {
  addCartItem,
  browseProducts,
  getOrCreateCart,
  purchaseOptions,
  quoteShipping,
  shopperCheckout,
} from "@/modules/catalog/service";
import { bookableServices } from "@/modules/catalog/public-booking";
import { availableSlots } from "@/core/scheduling/resolver-service";
import { safeClickUrl } from "@/modules/ads/clicks";
import { listPublicEvents, publishEvent, updateEvent } from "@/modules/events/service";
import { targetFor } from "@/modules/share/service";
import { mergeContacts } from "@/core/contacts/service";
import { recordOfflinePayment } from "@/modules/invoicing/payment-provider-service";
import { CATALOG, EVENTS, LOCATION, NAV_LINKS, SERVICES, SHIPPING } from "../../seed/demo/content";
import { people, random, studioParts, studioTime, world } from "../../seed/demo/busy/world";
import { AREAS } from "../../seed/demo/busy";
import { PAST_EVENT_SLUGS } from "../../seed/demo/busy/calendar";
import { users } from "@/core/auth/schema";
import type { BlockNode } from "@/modules/cms/blocks/types";
import { ANONYMOUS, closeDb, hasDatabase, OWNER, STAFF, truncateSpine } from "../helpers/spine";
import { recentActivity } from "@/core/events/service";

const SYSTEM = { kind: "system" } as const;

/**
 * Budgets. The busy layer is bulk SQL and is held to the playground's reset
 * target outright. The plain demo's time is dominated by image renditions
 * and swings with host load (13–90 s measured on one shared machine), so it
 * gets a ceiling that catches a regression without flaking on a busy runner.
 */
const BUSY_BUDGET_MS = 30_000;
const PLAIN_BUDGET_MS = 180_000;

async function rows<T>(query: ReturnType<typeof sql>): Promise<T[]> {
  return (await db().execute(query)) as unknown as T[];
}

describe("the plain demo's event times", () => {
  it("lands on the zone's wall clock and its own date, summer and winter", () => {
    // Summer in Vancouver is UTC-7 under every tz data version.
    expect(
      demoStudioTime(new Date("2026-07-14T20:00:00Z"), 0, 9, "America/Vancouver").toISOString(),
    ).toBe("2026-07-14T16:00:00.000Z");
    // Winter in a zone whose rules did not change in 2026: UTC-8.
    expect(
      demoStudioTime(new Date("2026-12-01T20:00:00Z"), 9, 9, "America/Los_Angeles").toISOString(),
    ).toBe("2026-12-10T17:00:00.000Z");
    // A Los Angeles evening is already tomorrow in UTC; the date is the
    // zone's own, where the seed used to take the UTC one.
    expect(
      demoStudioTime(new Date("2026-12-02T05:30:00Z"), 0, 9, "America/Los_Angeles").toISOString(),
    ).toBe("2026-12-01T17:00:00.000Z");
  });
});

describe("the busy world, before anything installs it", () => {
  it("is deterministic for a given clock and fictional by construction", () => {
    const now = new Date("2026-10-22T19:00:00.000Z");
    const a = world(now);
    const b = world(now);
    expect(a.people).toEqual(b.people);
    expect(a.people.length).toBeGreaterThanOrEqual(150);
    expect(a.people.length).toBeLessThanOrEqual(300);

    const emails = a.people.map((person) => person.email);
    expect(new Set(emails).size).toBe(emails.length);
    for (const email of emails) {
      expect(email).toBe(email.toLowerCase());
      expect(email.endsWith("@example.com")).toBe(true);
    }
    for (const person of a.people) {
      if (person.phone) expect(person.phone).toMatch(/^\+1 250-555-01\d\d$/);
    }
    expect(a.people.some((person) => person.locale === "fr-CA")).toBe(true);
    // Relative to the clock: a later clock moves every date with it.
    const later = world(new Date(now.getTime() + 3_600_000));
    expect(later.daysAgo(10).getTime() - a.daysAgo(10).getTime()).toBe(3_600_000);
    expect(people(random(7))).toEqual(people(random(7)));
  });

  it("puts studio hours on the studio's clock, summer and winter", () => {
    // 9 am in Vancouver in July is 16:00 UTC under every tz data version:
    // British Columbia's 2026 rule kept the summer offset, UTC-7.
    expect(studioTime(new Date("2026-07-14T20:00:00Z"), 9).toISOString()).toBe(
      "2026-07-14T16:00:00.000Z",
    );
    // Its winter offset is what the 2026 rule changed (UTC-8 before tzdb
    // 2026b, UTC-7 after), so winter is checked on the studio's own clock;
    // the winter UTC arithmetic is pinned in a stable zone below.
    expect(studioParts(studioTime(new Date("2027-01-12T20:00:00Z"), 9))).toMatchObject({
      day: 12,
      hour: 9,
      minute: 0,
    });
    // A Pacific evening is already tomorrow in UTC; the studio's date is not.
    const evening = new Date("2026-07-15T04:30:00Z");
    expect(studioParts(evening)).toMatchObject({ day: 14, hour: 21 });
    expect(studioTime(evening, 9).toISOString()).toBe("2026-07-14T16:00:00.000Z");
    // History asked for "today at five" before five lands in the past.
    const morning = world(new Date("2026-07-14T17:00:00Z")); // 10 am Pacific
    expect(morning.daysAgo(0, 17).getTime()).toBeLessThan(morning.now.getTime());
  });

  it("is on for the playground and for an explicit request only", () => {
    expect(demoSeedBusy({ FREEHOLDER_SEED_DEMO: "1", FREEHOLDER_PLAYGROUND: "1" })).toBe(true);
    expect(demoSeedBusy({ FREEHOLDER_SEED_DEMO: "busy", FREEHOLDER_PLAYGROUND: undefined })).toBe(
      true,
    );
    expect(demoSeedBusy({ FREEHOLDER_SEED_DEMO: "1", FREEHOLDER_PLAYGROUND: undefined })).toBe(
      false,
    );
    expect(
      demoSeedBusy({ FREEHOLDER_SEED_DEMO: undefined, FREEHOLDER_PLAYGROUND: undefined }),
    ).toBe(false);
    expect(demoSeedBusy({ FREEHOLDER_SEED_DEMO: "0", FREEHOLDER_PLAYGROUND: "1" })).toBe(false);
    expect(demoSeedMode({ NODE_ENV: "production", FREEHOLDER_SEED_DEMO: "busy" })).toBe(
      "requested",
    );
  });
});

/**
 * The same seed under clocks that broke a fixed UTC−7 offset: a Pacific
 * evening (already tomorrow in UTC) and a winter evening after the PST
 * switch. Each runs every area in a transaction that is rolled back, against
 * the installed plain demo, and is judged against its own pinned clock.
 */
const PINNED_CLOCKS: Array<[string, () => Date]> = [
  ["a Pacific evening", () => studioTime(new Date(), 21, 30)],
  ["a winter evening", () => studioTime(new Date(Date.now() + 20 * 86_400_000), 21, 30)],
];

async function seedAtPinnedClock(
  pinned: Date,
): Promise<Array<{ source: string; n: number; detail?: string | null }>> {
  class Rollback extends Error {}
  let findings: Array<{ source: string; n: number; detail?: string | null }> = [];
  await db()
    .transaction(async (tx) => {
      const [staff] = await tx
        .insert(users)
        .values({ email: "pinned.clock@demo.freeholder.test", role: "staff" })
        .returning({ id: users.id });
      const w = {
        ...world(pinned),
        ownerUserId: null,
        staffUserId: staff!.id,
        liveReminders: false,
      };
      for (const [, seeder] of AREAS) await seeder(tx, w);
      const at = pinned.toISOString();
      // Only rows this transaction wrote: other test files share the
      // database and may commit their own (off-hours) bookings meanwhile.
      const mine = sql.raw("xmin::text::bigint = txid_current() % 4294967296");
      findings = (await tx.execute(sql`
        select 'timeline' as source, count(*)::int as n from timeline_events where ${mine} and occurred_at > ${at}::timestamptz
        union all select 'analytics', count(*)::int from analytics_events where ${mine} and at > ${at}::timestamptz
        union all select 'messages', count(*)::int from messages where ${mine} and created_at > ${at}::timestamptz
        union all select 'payments', count(*)::int from payments where ${mine} and created_at > ${at}::timestamptz
        union all select 'runs', count(*)::int from runs where ${mine} and started_at > ${at}::timestamptz
        union all select 'contacts', count(*)::int from contacts where ${mine} and created_at > ${at}::timestamptz
        union all select 'seeded-bookings', least(count(*), 1)::int - 1 from bookings where ${mine}`)) as unknown as Array<{
        source: string;
        n: number;
        detail?: string | null;
      }>;
      // Studio hours are judged on the application's clock (Node's time-zone
      // data, which the seed and every rendered page use), not Postgres's:
      // the two can ship different tzdata releases. CI's database once read a
      // December sitting an hour later than Node did (16:30 against 15:30),
      // because their releases disagreed about Vancouver's winter offset.
      const sittings = (await tx.execute(sql`
        select status, starts_at, ends_at from bookings where ${mine}`)) as unknown as Array<{
        status: string;
        starts_at: string | Date;
        ends_at: string | Date;
      }>;
      const open: Record<number, [number, number] | null> = {
        0: null,
        1: [9, 17],
        2: [9, 17],
        3: [9, 17],
        4: [9, 17],
        5: [9, 16],
        6: [10, 14],
      };
      const offHours = sittings.filter((sitting) => {
        const start = studioParts(new Date(sitting.starts_at));
        const end = studioParts(new Date(sitting.ends_at));
        const hours = open[start.weekday];
        return (
          !hours ||
          end.day !== start.day ||
          start.hour * 60 + start.minute < hours[0] * 60 ||
          end.hour * 60 + end.minute > hours[1] * 60
        );
      });
      findings.push({
        source: "off-hours",
        n: offHours.length,
        detail: `${pinned.toISOString()}: ${offHours
          .map(
            (sitting) =>
              `${sitting.status} ${new Date(sitting.starts_at).toISOString()} to ${new Date(sitting.ends_at).toISOString()}`,
          )
          .join("; ")}`,
      });
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
  return findings;
}

describe.runIf(hasDatabase)("the installed busy demo", { timeout: 240_000 }, () => {
  let now: Date;
  let elapsed = 0;
  let plainMs = 0;
  let busyMs = 0;
  let counts: Record<string, Record<string, number>> = {};
  const pinnedFindings = new Map<
    string,
    Array<{ source: string; n: number; detail?: string | null }>
  >();

  beforeAll(async () => {
    // The boot the process runs before seeding: module blocks (the
    // newsletter issue page's among them) are registered here.
    const { bootOnce } = await import("@/core/boot");
    const { default: manifests } = await import("@/modules");
    await bootOnce(manifests);
    await truncateSpine();
    const started = Date.now();
    await installDemo.call({ publish: true }, OWNER);
    const plain = Date.now() - started;
    for (const [label, clock] of PINNED_CLOCKS)
      pinnedFindings.set(label, await seedAtPinnedClock(clock()));
    now = new Date();
    const busyStarted = Date.now();
    // The busy layer installs only as the system, on a deploy that asked for it.
    vi.stubEnv("FREEHOLDER_SEED_DEMO", "busy");
    resetEnvForTests();
    try {
      counts = (await installBusyDemo.call({ now }, SYSTEM)).counts;
    } finally {
      vi.unstubAllEnvs();
      resetEnvForTests();
    }
    busyMs = Date.now() - busyStarted;
    plainMs = plain;
    elapsed = plain + busyMs;
    console.log(`[busy demo] plain demo ${plain} ms, total ${elapsed} ms`, JSON.stringify(counts));
  }, 600_000);

  afterAll(async () => {
    await truncateSpine();
    await closeDb();
  }, 120_000);

  it("fills every studio workspace and dates its history on the seed clock", async () => {
    const checks = [
      ["projects", 6, "created_at"],
      ["project_links", 6, "created_at"],
      ["project_outcomes", 6, "created_at"],
      ["project_testimonials", 6, "created_at"],
      ["project_collections", 1, "created_at"],
      ["project_collection_items", 6, "created_at"],
      ["time_rates", 6, "created_at"],
      ["time_entries", 36, "created_at"],
      ["rental_terms", 4, "created_at"],
      ["rental_agreements", 18, "created_at"],
      ["loyalty_programs", 1, "created_at"],
      ["loyalty_tiers", 3, "created_at"],
      ["earn_rules", 1, "created_at"],
      ["rewards", 2, "created_at"],
      ["loyalty_accounts", 45, "created_at"],
      ["points_ledger", 140, "at"],
      ["redemptions", 18, "at"],
      ["affiliate_programs", 1, "created_at"],
      ["affiliate_codes", 6, "created_at"],
      ["attribution_touches", 8, "at"],
      ["referral_invitations", 8, "created_at"],
      ["commission_events", 8, "created_at"],
      ["assessments", 1, "created_at"],
      ["assessment_bands", 3, "created_at"],
      ["assessment_responses", 45, "created_at"],
      ["documents", 4, "created_at"],
      ["document_versions", 4, "created_at"],
      ["document_shares", 4, "created_at"],
      ["document_access_logs", 4, "at"],
      ["social_profiles", 2, "created_at"],
      ["social_packages", 12, "created_at"],
      ["social_variants", 12, "created_at"],
      ["social_publications", 12, "created_at"],
      ["social_gbp_reviews", 10, "created_at"],
      ["ad_sizes", 1, "created_at"],
      ["ad_slots", 1, "created_at"],
      ["advertisers", 1, "created_at"],
      ["ad_campaigns", 1, "created_at"],
      ["ad_line_items", 1, "created_at"],
      ["ad_creatives", 1, "created_at"],
      ["ad_stats", 90, "created_at"],
      ["tracked_subscriptions", 12, "created_at"],
      ["renewal_alerts", 12, "created_at"],
      ["proof_notices", 3, "created_at"],
    ] as const;
    const stats = await rows<{ area: string; n: number; future: number }>(sql.join(
      checks.map(([name, , at]) => sql`select ${name}::text as area, count(*)::int as n,
        count(*) filter (where ${sql.identifier(at)} > ${now.toISOString()}::timestamptz)::int as future
        from ${sql.identifier(name)}`), sql` union all `,
    ));
    console.log("[studio]", JSON.stringify(Object.fromEntries(stats.map(r => [r.area, r.n]))));
    for (const [name, min] of checks) {
      const data = stats.find(r => r.area === name)!;
      expect(data.n, name).toBeGreaterThanOrEqual(min);
      expect(data.future, name).toBe(0);
    }
    expect(await rows(sql`select a.id from loyalty_accounts a left join points_ledger l on l.account_id = a.id
      group by a.id having a.points_balance_cached <> coalesce(sum(l.delta), 0)
        or a.lifetime_points <> coalesce(sum(l.delta) filter (where l.delta > 0), 0)`)).toEqual([]);
    expect(await rows(sql`select r.id from redemptions r left join points_ledger l on l.id = r.ledger_id
      where l.account_id is distinct from r.account_id or r.points_spent <> -l.delta`)).toEqual([]);
    expect(await rows(sql`select r.id from assessment_responses r join assessment_bands b on b.id = r.band_id
      where r.score not between b.min_score and b.max_score or b.assessment_id <> r.assessment_id`)).toEqual([]);
    expect(await rows(sql`select a.id from rental_agreements a join rental_agreements b
      on a.variant_id = b.variant_id and a.id < b.id and a.starts_at < b.ends_at and b.starts_at < a.ends_at`)).toEqual([]);
    expect(await rows(sql`select d.id from documents d left join document_versions v on v.id = d.current_version_id
      where v.document_id is distinct from d.id`)).toEqual([]);
    expect(await rows(sql`select id from ad_stats where clicks > viewable_impressions or viewable_impressions > impressions`)).toEqual([]);
    const journal = await rows<{ images: number; months: number }>(sql`
      select count(distinct p.id)::int as images, count(distinct floor(extract(epoch from
        (${now.toISOString()}::timestamptz - p.published_at)) / 2592000))::int as months
      from blog_posts b join pages p on p.id = b.page_id cross join lateral jsonb_array_elements(p.blocks) node
      join assets a on a.id::text = node->'props'->>'assetId'
      where p.status = 'published' and node->>'type' = 'image' and length(a.alt_text) > 20`);
    expect(journal[0]!.images).toBe(counts.content!.posts);
    expect(journal[0]!.images).toBeGreaterThanOrEqual(12);
    expect(journal[0]!.months).toBe(6);
  });

  it("spreads studio work across the six months before reset", async () => {
    const history = [
      ["orders", "created_at"], ["invoices", "created_at"], ["quotes", "created_at"],
      ["contract_documents", "created_at"], ["bookings", "starts_at"], ["event_sessions", "starts_at"],
      ["galleries", "created_at"], ["newsletter_issues", "published_at"], ["reviews", "created_at"],
      ["member_posts", "created_at"], ["form_submissions", "created_at"], ["popup_events", "occurred_at"],
      ["analytics_events", "at"],
    ];
    const at = sql`${now.toISOString()}::timestamptz`;
    const spans = await rows<{ area: string; months: number; n: number }>(sql.join(
      history.map(([table, column]) => {
        const time = sql.identifier(column!);
        return sql`select ${table}::text as area, count(*)::int as n,
          count(distinct floor(extract(epoch from (${at} - ${time})) / 2592000))::int as months
          from ${sql.identifier(table!)} where ${time} between ${at} - interval '180 days' and ${at}`;
      }), sql` union all `,
    ));
    console.log("[history]", JSON.stringify(spans));
    for (const span of spans) expect(span.months, span.area).toBeGreaterThanOrEqual(4);
    expect(await rows(sql`select gallery_id from gallery_items group by gallery_id
      having count(distinct asset_id) < 16`)).toEqual([]);
    expect(await rows(sql`select id from pages where slug like 'events/%' and
      slug in ('events/golden-hour-workshop','events/open-studio-print-sale','events/winter-portrait-day')
      and not blocks @> '[{"type":"image"}]'::jsonb`)).toEqual([]);
  });

  it("seeds within the reset budget and stays small", async () => {
    expect(busyMs).toBeLessThan(BUSY_BUDGET_MS);
    expect(plainMs).toBeLessThan(PLAIN_BUDGET_MS);
    expect(elapsed).toBe(plainMs + busyMs);
    const [size] = await rows<{ bytes: string }>(
      sql`select pg_database_size(current_database()) as bytes`,
    );
    console.log(`[busy demo] database size ${(Number(size!.bytes) / 1_048_576).toFixed(1)} MB`);
    expect(Number(size!.bytes)).toBeLessThan(150 * 1_048_576);
  });

  it("puts the site's menu in the navigation section, not just Locations", async () => {
    const navigation = await getSection.call({ key: NAV_KEY }, ANONYMOUS);
    const links = (
      (navigation!.blocks as BlockNode[])[0]!.props as { links: Array<{ href: string }> }
    ).links;
    const hrefs = links.map((link) => link.href);
    for (const link of NAV_LINKS) expect(hrefs).toContain(link.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    const header = await getSection.call({ key: HEADER_KEY }, ANONYMOUS);
    expect(JSON.stringify(header!.blocks)).not.toContain('"nav"');
  });

  it("sells every catalog product with a price, a picture and stock", async () => {
    const options = await purchaseOptions.call(
      { slugs: CATALOG.map((product) => product.slug) },
      ANONYMOUS,
    );
    expect(options.map((entry) => entry.slug).sort()).toEqual(
      CATALOG.map((product) => product.slug).sort(),
    );
    for (const entry of options) {
      expect(JSON.stringify(entry)).toMatch(/"amountMinor":\d+|"priceMinor":\d+/);
    }
    const found = await browseProducts.call(
      { term: "print", limit: 24, offset: 0, sort: "featured", filters: {} },
      ANONYMOUS,
    );
    expect(found.total).toBeGreaterThanOrEqual(3);
    const media = await rows<{ n: number }>(sql`
      select count(distinct p.id)::int as n from products p join product_media m on m.product_id = p.id
      where p.slug in (${sql.join(
        CATALOG.map((product) => sql`${product.slug}`),
        sql`, `,
      )})`);
    expect(media[0]!.n).toBe(CATALOG.length);
  });

  it("offers bookable services and upcoming events", async () => {
    const services = await bookableServices.call({}, ANONYMOUS);
    expect(services.services.map((service) => service.name).sort()).toEqual(
      SERVICES.map((service) => service.name).sort(),
    );
    // /book offers real times: the next fortnight has open slots.
    const portrait = services.services.find((service) => service.name === SERVICES[0]!.name)!;
    const day = (offset: number) =>
      new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const slots = await availableSlots.call(
      {
        productId: portrait.productId,
        serviceOfferingId: portrait.offeringId,
        from: day(2),
        to: day(14),
        seats: 1,
        limit: 20,
      },
      ANONYMOUS,
    );
    expect(slots.length).toBeGreaterThan(0);
    const events = await listPublicEvents.call({}, ANONYMOUS);
    for (const entry of EVENTS) expect(events.map((event) => event.slug)).toContain(entry.slug);
    // 2026-10-23 audit: the past events were listed but had no page. Every
    // listed event now has a published page, and the past ones are listed.
    for (const slug of PAST_EVENT_SLUGS) expect(events.map((event) => event.slug)).toContain(slug);
    const [{ missing } = { missing: -1 }] = await db().execute<{ missing: number }>(sql`
      select count(*)::int as missing from events e
      where e.status = 'published' and not exists (
        select 1 from pages p where p.slug = 'events/' || e.slug and p.status = 'published' and p.trashed_at is null
      )
    `);
    expect(Number(missing)).toBe(0);
  });

  it("finds pages and journal posts by title and summary, not the shop's pages", async () => {
    const hits = await searchPublishedPages.call({ term: "wedding", limit: 20 }, ANONYMOUS);
    expect(hits.length).toBeGreaterThanOrEqual(3);
    expect(hits.some((hit) => hit.slug.startsWith("blog/"))).toBe(true);
    expect(hits.every((hit) => hit.slug !== "products" && !hit.slug.startsWith("products/"))).toBe(
      true,
    );
  });

  it("keeps the share bar to content pages", async () => {
    expect((await targetFor.call({ path: "/contact", locale: "en" }, ANONYMOUS)).shareable).toBe(
      false,
    );
    expect(
      (await targetFor.call({ path: `/products/${CATALOG[0]!.slug}`, locale: "en" }, ANONYMOUS))
        .shareable,
    ).toBe(true);
    // Products and events keep a small share option, not all ten channels
    // (2026-10-23 pre-launch check).
    for (const path of [
      `/products/${CATALOG[0]!.slug}`,
      `/products/${SERVICES[0]!.slug}`,
      `/events/${EVENTS[0]!.slug}`,
    ]) {
      const target = await targetFor.call({ path, locale: "en" }, ANONYMOUS);
      expect(target.shareable, path).toBe(true);
      expect(target.channels, path).toEqual(["link", "native", "email"]);
    }
  });

  it("has one contact per email and the promised volume", async () => {
    const [stats] = await rows<{
      total: number;
      distinct_emails: number;
      sample: number;
      lower_ok: boolean;
    }>(sql`
      select count(*)::int as total,
             count(distinct email)::int as distinct_emails,
             count(*) filter (where email like '%@example.com')::int as sample,
             bool_and(email is null or email = lower(email)) as lower_ok
      from contacts`);
    expect(stats!.sample).toBeGreaterThanOrEqual(150);
    expect(stats!.sample).toBeLessThanOrEqual(300);
    expect(stats!.lower_ok).toBe(true);
    const [dupes] = await rows<{ n: number }>(sql`
      select count(*)::int as n from (select email from contacts where email is not null group by email having count(*) > 1) d`);
    expect(dupes!.n).toBe(0);
    expect((counts.crm?.contacts ?? 0) + (counts.crm?.lookAlikes ?? 0)).toBe(stats!.sample);
  });

  it("balances every invoice ledger", async () => {
    const unbalanced = await rows<{ id: string }>(sql`
      select i.id from invoices i
      left join (select invoice_id, sum(amount_minor) s from payments where status = 'succeeded' group by invoice_id) p
        on p.invoice_id = i.id
      where i.paid_minor <> coalesce(p.s, 0)`);
    expect(unbalanced).toEqual([]);
    const wrongStatus = await rows<{ id: string }>(sql`
      select id from invoices where (status = 'paid' and (paid_minor <> total_minor or paid_at is null))
         or (status = 'draft' and number is not null)`);
    expect(wrongStatus).toEqual([]);
    const totals = await rows<{ id: string }>(sql`
      select id from invoices where total_minor <> subtotal_minor - discount_minor + shipping_minor + tax_minor`);
    expect(totals).toEqual([]);
    const [numbers] = await rows<{ total: number; distinct_numbers: number }>(sql`
      select count(number)::int as total, count(distinct number)::int as distinct_numbers from invoices`);
    expect(numbers!.distinct_numbers).toBe(numbers!.total);
    const [statuses] = await rows<{ n: number }>(
      sql`select count(distinct status)::int as n from invoices`,
    );
    expect(statuses!.n).toBeGreaterThanOrEqual(4);
  });

  it("never double-books a calendar and keeps past and future apart", async () => {
    const overlaps = await rows<{ a: string }>(sql`
      select a.id as a from bookings a join bookings b
        on a.calendar_id = b.calendar_id and a.id < b.id
       and a.status not in ('cancelled') and b.status not in ('cancelled')
       and a.starts_at < b.ends_at and b.starts_at < a.ends_at`);
    expect(overlaps).toEqual([]);
    const confused = await rows<{ id: string }>(sql`
      select id from bookings
       where (ends_at < ${now.toISOString()}::timestamptz and status in ('requested', 'confirmed'))
          or (starts_at > ${now.toISOString()}::timestamptz and status in ('completed', 'no_show'))`);
    expect(confused).toEqual([]);
    const [{ n } = { n: 0 }] = await rows<{ n: number }>(
      sql`select count(*)::int as n from bookings`,
    );
    expect(n).toBeGreaterThanOrEqual(60);
  });

  it("holds event seats within capacity and ends past events in the past", async () => {
    const over = await rows<{ id: string }>(sql`
      select s.id from event_sessions s
      join event_registrations r on r.session_id = s.id and r.status in ('reserved', 'confirmed', 'checked_in')
      group by s.id, s.capacity having sum(r.quantity) > s.capacity`);
    expect(over).toEqual([]);
    const checkedInFuture = await rows<{ id: string }>(sql`
      select r.id from event_registrations r join event_sessions s on s.id = r.session_id
      where r.status = 'checked_in' and s.starts_at > ${now.toISOString()}::timestamptz`);
    expect(checkedInFuture).toEqual([]);
  });

  it("dates no history after the moment it was seeded", async () => {
    const future = await rows<{ source: string; n: number }>(sql`
      select 'timeline' as source, count(*)::int as n from timeline_events where occurred_at > ${now.toISOString()}::timestamptz
      union all select 'analytics', count(*)::int from analytics_events where at > ${now.toISOString()}::timestamptz
      union all select 'messages', count(*)::int from messages where created_at > ${now.toISOString()}::timestamptz
      union all select 'audit', count(*)::int from audit_log where at > ${now.toISOString()}::timestamptz and actor not like 'system%' and action not like 'demo.%'
      union all select 'payments', count(*)::int from payments where created_at > ${now.toISOString()}::timestamptz
      union all select 'runs', count(*)::int from runs where started_at > ${now.toISOString()}::timestamptz`);
    for (const row of future) expect(row).toEqual({ source: row.source, n: 0 });
  });

  it("counts every conversation's messages honestly", async () => {
    const wrong = await rows<{ id: string }>(sql`
      select c.id from conversations c
      left join (select conversation_id, count(*)::int n from messages group by conversation_id) m on m.conversation_id = c.id
      where c.message_count <> coalesce(m.n, 0)`);
    expect(wrong).toEqual([]);
  });

  it("sends newsletters only to people who had consented", async () => {
    const unconsented = await rows<{ id: string }>(sql`
      select r.id from broadcast_recipients r join broadcasts b on b.id = r.broadcast_id
      where not exists (
        select 1 from consent_records c
        where c.contact_id = r.contact_id and c.state = 'granted' and c.occurred_at <= r.sent_at)`);
    expect(unconsented).toEqual([]);
  });

  it.each(PINNED_CLOCKS.map(([label]) => label))(
    "keeps history in the past and sittings in studio hours on %s",
    (label) => {
      const findings = pinnedFindings.get(label);
      expect(findings).toBeDefined();
      for (const row of findings!) expect(row.n, `${row.source} ${row.detail ?? ""}`).toBe(0);
    },
  );

  // The seeded rows are only as good as what the real services make of them.
  it("keeps house ads clickable and covers intact through an event update", async () => {
    const [creative] = await rows<{ click_url: string }>(sql`select click_url from ad_creatives limit 1`);
    expect(safeClickUrl(creative!.click_url)).toMatch(/^https?:\/\/[^/]+\/products$/);
    const [event] = await rows<{ id: string; version: number }>(sql`
      select id, version from events where slug='golden-hour-workshop'`);
    const cover = () => rows(sql`select block from pages p, jsonb_array_elements(p.blocks) block
        where p.slug='events/golden-hour-workshop' and block->>'id'='event-image'`);
    const before = await cover();
    expect(before).toHaveLength(1);
    const draft = await updateEvent.call({
      id: event!.id, expectedVersion: event!.version, slug: "golden-hour-workshop", name: "Golden hour on the beach",
    }, OWNER);
    expect(await cover()).toEqual(before);
    await publishEvent.call({ id: draft.id, expectedVersion: draft.version }, OWNER);
    expect(await cover()).toEqual(before);
    expect(await rows(sql`select title from pages where slug='events/golden-hour-workshop'`))
      .toEqual([{ title: "Golden hour on the beach" }]);
  });

  it("merges a seeded look-alike pair through the real merge service", async () => {
    const [candidate] = await rows<{ id: string; a: string; b: string }>(sql`
      select id, contact_a_id as a, contact_b_id as b from merge_candidates where status = 'open' order by score desc limit 1`);
    expect(candidate).toBeDefined();
    await mergeContacts.call(
      { survivingId: candidate!.a, duplicateId: candidate!.b, candidateId: candidate!.id },
      OWNER,
    );
    const [left] = await rows<{ n: number }>(
      sql`select count(*)::int as n from contacts where id = ${candidate!.b}`,
    );
    expect(left!.n).toBe(0);
    const [state] = await rows<{ status: string }>(
      sql`select status from merge_candidates where id = ${candidate!.id}`,
    );
    expect(state!.status).toBe("merged");
  });

  it("takes the balance of a seeded overdue invoice through the real payment service", async () => {
    const [invoice] = await rows<{ id: string; due: number }>(sql`
      select id, (total_minor - paid_minor)::int as due from invoices
      where status = 'overdue' and total_minor > paid_minor order by due_at limit 1`);
    expect(invoice).toBeDefined();
    await recordOfflinePayment.call(
      {
        invoiceId: invoice!.id,
        method: "bank_transfer",
        amountMinor: invoice!.due,
        evidence: "Sample transfer recorded by the busy demo test.",
        idempotencyKey: `busy-demo-test-${invoice!.id}`,
      },
      OWNER,
    );
    const [after] = await rows<{ status: string; paid: number; total: number; ledger: number }>(sql`
      select i.status, i.paid_minor::int as paid, i.total_minor::int as total,
             coalesce((select sum(amount_minor) from payments p where p.invoice_id = i.id and p.status = 'succeeded'), 0)::int as ledger
      from invoices i where i.id = ${invoice!.id}`);
    expect(after).toMatchObject({ status: "paid", paid: after!.total, ledger: after!.total });
  });

  it("sells the calendar by post or pickup and the voucher with no address, to a made-up shopper", async () => {
    // The 2026-10-23 audit's blocker: the demo had no shipping zone, so the
    // calendar stopped at "No delivery method reaches that address", and the
    // voucher's variant asked for a country it would never be posted to.
    const options = await purchaseOptions.call(
      { slugs: ["coastal-calendar-2027", "portrait-session-voucher"] },
      ANONYMOUS,
    );
    const calendar = options.find((entry) => entry.slug === "coastal-calendar-2027")!.variants[0]!;
    const voucher = options.find((entry) => entry.slug === "portrait-session-voucher")!
      .variants[0]!;
    expect(calendar.requiresShipping).toBe(true);
    expect(voucher.requiresShipping).toBe(false);

    const quoted = await quoteShipping.call(
      {
        country: "CA",
        region: "BC",
        postal: "V9N1A1",
        currency: "CAD",
        items: [{ quantity: 1, weightG: 0, priceMinor: 2_800 }],
      },
      ANONYMOUS,
    );
    // Cheapest first: pickup, then the parcel rate.
    expect(quoted.quotes.map((quote) => quote.name)).toEqual([SHIPPING.pickup, SHIPPING.parcel]);
    // Pickup is at the studio's real address (2026-10-23 pre-launch check:
    // it said Comox while the studio's address is in Courtenay).
    expect(SHIPPING.pickup).toContain(LOCATION.city);
    const parcel = quoted.quotes.find((quote) => quote.name === SHIPPING.parcel)!;

    vi.stubEnv("FREEHOLDER_PLAYGROUND", "1");
    resetEnvForTests();
    try {
      const buy = async (variantId: string, key: string, address?: Record<string, string>) => {
        const basket = await getOrCreateCart.call({ currency: "CAD" }, ANONYMOUS);
        await addCartItem.call(
          { cartId: basket.cart.id, cartToken: basket.cart.token!, variantId },
          ANONYMOUS,
        );
        return shopperCheckout.call(
          {
            cartId: basket.cart.id,
            cartToken: basket.cart.token!,
            email: "ada@example.com",
            name: "Ada Example",
            acceptedTerms: true,
            idempotencyKey: key,
            ...(address
              ? {
                  shippingAddress: address as { country: string },
                  shippingMethodId: parcel.methodId,
                }
              : {}),
          },
          ANONYMOUS,
        );
      };
      const posted = await buy(calendar.variantId, "demo-calendar-1", {
        street1: "210 Example Street",
        city: "Courtenay",
        region: "BC",
        postalCode: "V9N 1A1",
        country: "CA",
      });
      expect(posted.status).toBe("placed");
      const voucherOrder = await buy(voucher.variantId, "demo-voucher-1");
      expect(voucherOrder.status).toBe("placed");
      const placed = await rows<{ shipping_minor: number; invoice_id: string | null }>(sql`
        select shipping_minor, invoice_id from orders where id in (${posted.orderId}, ${voucherOrder.orderId})
        order by shipping_minor desc`);
      expect(placed.map((row) => Number(row.shipping_minor))).toEqual([1_200, 0]);
      expect(placed.every((row) => row.invoice_id)).toBe(true);
    } finally {
      vi.unstubAllEnvs();
      resetEnvForTests();
    }
  });

  it("refuses to run twice", async () => {
    vi.stubEnv("FREEHOLDER_SEED_DEMO", "busy");
    resetEnvForTests();
    try {
      await expect(installBusyDemo.call({}, SYSTEM)).rejects.toMatchObject({ code: "conflict" });
    } finally {
      vi.unstubAllEnvs();
      resetEnvForTests();
    }
  });

  it("never lets a person or agent plant sample history, nor a real site (2026-10-23 review)", async () => {
    vi.stubEnv("FREEHOLDER_SEED_DEMO", "busy");
    resetEnvForTests();
    try {
      for (const caller of [
        OWNER,
        STAFF,
        { kind: "agent" as const, keyName: "agent:helper", scopes: ["demo.installBusy"] },
      ]) {
        await expect(installBusyDemo.call({}, caller)).rejects.toMatchObject({
          code: "permission",
        });
      }
    } finally {
      vi.unstubAllEnvs();
      resetEnvForTests();
    }
    // A deploy that did not ask for the busy demo refuses even the system.
    const notDemo: Array<Record<string, string>> = [
      { FREEHOLDER_SEED_DEMO: "1" },
      { FREEHOLDER_SEED_DEMO: "0", FREEHOLDER_PLAYGROUND: "1" },
      {},
    ];
    for (const environment of notDemo) {
      for (const [key, value] of Object.entries(environment)) vi.stubEnv(key, value);
      resetEnvForTests();
      try {
        await expect(installBusyDemo.call({}, SYSTEM)).rejects.toMatchObject({
          code: "permission",
        });
      } finally {
        vi.unstubAllEnvs();
        resetEnvForTests();
      }
    }
  });

  it("tags every synthetic audit row as sample history (2026-10-23 review)", async () => {
    // The 360 backdated rows the busy layer writes directly are all tagged,
    // and every backdated row carrying one of its actions is one of them.
    const [tagged] = await rows<{
      sample: number;
      sample_after: number;
      backdated_untagged: number;
    }>(sql`
      select count(*) filter (where (diff->'seeded' = 'true'::jsonb))::int as sample,
             count(*) filter (where (diff->'seeded' = 'true'::jsonb) and at >= ${now.toISOString()}::timestamptz)::int as sample_after,
             count(*) filter (where at < ${now.toISOString()}::timestamptz and action in ('forms.submit', 'catalog.shopperCheckout', 'catalog.bookService', 'events.register', 'newsletters.subscribe', 'reviews.submit', 'conversations.record', 'invoicing.settlePayment', 'conversations.reply', 'invoicing.issue', 'invoicing.send', 'bookings.reschedule', 'catalog.shipFulfillment', 'contacts.update') and coalesce((diff->'seeded' = 'true'::jsonb), false) = false)::int as backdated_untagged
      from audit_log`);
    expect(tagged).toEqual({ sample: 360, sample_after: 0, backdated_untagged: 0 });
    // The read side carries the tag, so the full log can say "(sample)".
    const all = await recentActivity.call({ limit: 100, include: "all" }, OWNER);
    expect(all.every((row) => typeof row.sample === "boolean")).toBe(true);
    expect(all.filter((row) => row.action === "demo.installBusy").every((row) => !row.sample)).toBe(
      true,
    );
  });
});

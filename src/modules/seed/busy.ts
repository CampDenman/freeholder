// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Filling the demo site with six months of believable business (C1.38).
//
// A separate service from `demo.install` because it is a separate promise:
// the plain demo is the site a contributor's `pnpm dev` boots into, and has
// to stay quick; the busy layer is what the public playground shows an
// evaluator, and is opt-in (FREEHOLDER_SEED_DEMO=busy, or implied by
// FREEHOLDER_PLAYGROUND=1). It runs once, after the plain demo, in one
// transaction — so a failure leaves the plain demo intact rather than half a
// business.
import { z } from "zod";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { defineService, ServiceError } from "@/core/service";
import { users } from "@/core/auth/schema";
import { db } from "@/core/db";
import { env } from "@/core/env";
import { playgroundBlocksExternalDelivery } from "@/core/demo/playground-policy";
import { businessProfile } from "@/core/settings/schema";
import { BUSINESS } from "../../../seed/demo/content";
import { seedBusyBusiness, world } from "../../../seed/demo/busy";
import { PAST_EVENT_SLUGS } from "../../../seed/demo/busy/calendar";
import { issueContract } from "@/modules/contracts/service";
import { events } from "@/modules/events/schema";
import { syncEventPublicPage } from "@/modules/events/public-pages";
import { demoSeedBusy } from "./boot";

/** The assistant every staff-side record is attributed to. Marked demo (C12.16). */
export const BUSY_STAFF_EMAIL = "sam.okafor@demo.freeholder.test";

/**
 * Whether the plain demo is installed and its busy layer is not: the state a
 * boot leaves behind when it stopped between the two transactions. Read-only,
 * and true only for the demo business itself.
 */
export async function busyDemoPending(): Promise<boolean> {
  const [business] = await db().select({ name: businessProfile.name }).from(businessProfile).limit(1);
  if (business?.name !== BUSINESS.name) return false;
  const [sentinel] = await db()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, BUSY_STAFF_EMAIL))
    .limit(1);
  return !sentinel;
}

export const installBusyDemo = defineService({
  name: "demo.installBusy",
  summary: "Add six months of sample customers, sales, bookings and traffic to the demo business.",
  kind: "mutation",
  // System only, and only on a deploy that asked for the busy demo: the layer
  // writes months of backdated sample history — audit rows among them — and
  // no person or agent may plant that in a real site's trail (2026-10-23
  // review). The one-time sentinel below only stops a second run.
  permission: "system",
  external: false,
  writeClass: "write",
  input: z.object({
    /** The clock the sample business is drawn relative to. Tests pin it. */
    now: z.coerce.date().optional(),
  }),
  output: z.object({
    counts: z.record(z.string(), z.record(z.string(), z.number().int())),
  }),
  handler: async (input, ctx) => {
    if (!demoSeedBusy(env())) {
      throw new ServiceError(
        "permission",
        "Sample business history installs only on a demo deploy (FREEHOLDER_SEED_DEMO=busy or the playground).",
      );
    }
    // Busy data only ever lands once: the sample assistant is the tell that
    // it already ran.
    const [{ n } = { n: 0 }] = await ctx.tx
      .select({ n: count() })
      .from(users)
      .where(eq(users.email, BUSY_STAFF_EMAIL));
    if (n > 0) throw new ServiceError("conflict", "The busy demo is already installed.");

    const [owner] = await ctx.tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, "owner"))
      .limit(1);
    const [staff] = await ctx.tx
      .insert(users)
      .values({ email: BUSY_STAFF_EMAIL, role: "staff" })
      .returning({ id: users.id });
    const base = world(input.now ?? new Date());
    const counts = await seedBusyBusiness(ctx.tx, {
      ...base,
      ownerUserId: owner?.id ?? null,
      staffUserId: staff!.id,
      liveReminders: playgroundBlocksExternalDelivery(env()),
    });
    // The past events are bulk-inserted, so they arrive without the public
    // page events.publish would have made. Without it the events list linked
    // to four 404s (2026-10-23 audit); the page is built the same way publish
    // builds it, so a finished event reads like any other.
    const past = await ctx.tx
      .select({ id: events.id })
      .from(events)
      .where(and(inArray(events.slug, [...PAST_EVENT_SLUGS]), eq(events.status, "published")));
    for (const event of past) await syncEventPublicPage(ctx, event.id);
    if (env().FREEHOLDER_PLAYGROUND === "1") {
      // Only bind the synthetic identity while seeding the disposable database.
      const [sample] = await ctx.tx.execute<{ id: string }>(sql`
            select c.id from contacts c where c.user_id is null and c.email like '%@example.com'
            order by (
              select count(distinct room) from (
                select 1 room from galleries where contact_id=c.id union all
                select 2 from orders where contact_id=c.id union all
                select 3 from bookings where contact_id=c.id union all
                select 4 from invoices where contact_id=c.id union all
                select 5 from contract_documents where contact_id=c.id union all
                select 6 from loyalty_accounts where contact_id=c.id union all
                select 7 from affiliate_codes where contact_id=c.id
              ) rooms
            ) desc,c.email limit 1`);
      if (sample) {
        const [customer] = await ctx.tx
          .insert(users)
          .values({ email: "preview@demo.freeholder.test", role: "customer" })
          .returning();
        await ctx.tx.execute(sql`update contacts set user_id=${customer!.id} where id=${sample.id}`);
        await ctx.callAsSystem(issueContract, {
          contactId: sample.id,
          subjectType: "portrait",
          title: "Family portrait print release",
          body: "You may print your portraits for personal use. Please contact the studio for commercial use.",
        });
      }
    }

    ctx.queueEvent("demo.busyInstalled", { contacts: counts.crm?.contacts ?? 0 });
    return { counts };
  },
});

export default [installBusyDemo];

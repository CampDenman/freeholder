// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { env } from "@/core/env";
import { proofNotices } from "@/modules/proof/schema";
import { timeRates, timeEntries } from "@/modules/projects/time-schema";
import {
  projects,
  projectLinks,
  projectOutcomes,
  projectTestimonials,
  projectCollections,
  projectCollectionItems,
} from "@/modules/projects/schema";
import {
  socialProfiles,
  socialPackages,
  socialVariants,
  socialPublications,
  socialGbpReviews,
} from "@/modules/social/schema";
import { documents, documentVersions, documentShares, documentAccessLogs } from "@/modules/documents/schema";
import { assessments, assessmentBands, assessmentResponses } from "@/modules/assessments/schema";
import { trackedSubscriptions, renewalAlerts } from "@/modules/renewal-alerts/schema";
import {
  loyaltyPrograms,
  loyaltyTiers,
  earnRules,
  rewards,
  loyaltyAccounts,
  pointsLedger,
  redemptions,
} from "@/modules/loyalty/schema";
import {
  affiliatePrograms,
  affiliateCodes,
  attributionTouches,
  referralInvitations,
  commissionEvents,
} from "@/modules/referrals/schema";
import { rentalTerms, rentalAgreements } from "@/modules/rentals/schema";
import {
  adSizes,
  adSlots,
  advertisers,
  adCampaigns,
  adLineItems,
  adCreatives,
  adStats,
} from "@/modules/ads/schema";
import { createHash } from "node:crypto";
import { asc, eq, inArray } from "drizzle-orm";
import { assets } from "@/core/media/schema";
import { calendars } from "@/core/scheduling/schema";
import { products, productVariants, orders } from "@/modules/catalog/schema";
import { invoices } from "@/modules/invoicing/schema";
import { reviews } from "@/modules/reviews/schema";
import { GUIDES, CATALOG, IMAGES, type ImageSlot } from "../content";
import { POSTS } from "./content";
import { STUDIO_TZ, type AreaSeeder } from "./world";

const series = <T>(n: number, fn: (i: number) => T) => Array.from({ length: n }, (_, i) => fn(i));
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const titles = [
  [
    "Arts District wedding album",
    "weddingArch",
    "Album spreads",
    "28",
    "We can hear the rain on the shed roof when we turn the first page.",
  ],
  [
    "Waterfront hotel lookbook",
    "studio",
    "Rooms photographed",
    "14",
    "Guests recognise their room from the morning light in the photographs.",
  ],
  [
    "Autumn gallery exhibition",
    "courtyard",
    "Prints framed",
    "32",
    "Every print arrived labelled and ready to hang.",
  ],
  [
    "Waterfront editorial",
    "waterfront",
    "Magazine pages",
    "8",
    "The opening spread caught the stillness before the first bus.",
  ],
  [
    "Farmers Market campaign",
    "mei",
    "Grower portraits",
    "12",
    "Picking began at dawn and nobody had to stop work for a portrait.",
  ],
  [
    "Winter portrait studio refresh",
    "studio",
    "Lighting setups",
    "4",
    "The linen backdrop keeps the whole team looking consistent.",
  ],
] as const;

export const seedStudioOps: AreaSeeder = async (tx, w) => {
  const ago = (days: number, hour?: number) => w.daysAgo(days, hour);
  const stamp = (days: number) => ({ createdAt: ago(days), updatedAt: ago(days) });
  const userId = w.ownerUserId ?? w.staffUserId;
  const clients = [...w.people].sort((a, b) => b.firstSeenDaysAgo - a.firstSeenDaysAgo);
  const client = (i: number) => w.contactIds.get(clients[i]!.key)!;
  const files = new Map(
    (await tx.select({ id: assets.id, filename: assets.filename }).from(assets)).map((a) => [
      a.filename,
      a.id,
    ]),
  );
  const image = (key: ImageSlot) => files.get(IMAGES[key].filename)!;
  const sales = await tx
    .select()
    .from(invoices)
    .where(eq(invoices.status, "paid"))
    .orderBy(asc(invoices.createdAt), asc(invoices.number));
  const jobs = await tx
    .insert(projects)
    .values(
      titles.map(([title, key, label, value], i) => ({
        title,
        slug: title.toLowerCase().replaceAll(" ", "-"),
        ownerUserId: userId,
        summary: [value, label.toLowerCase()].join(" "),
        contactId: sales[i]!.contactId,
        coverAssetId: image(key),
        status: "complete" as const,
        completedAt: ago(145 - i * 28),
        blocks: [{ id: "cover", type: "image", props: { assetId: image(key), width: "wide" } }],
        createdAt: ago(165 - i * 28),
        updatedAt: ago(145 - i * 28),
      })),
    )
    .returning();
  await tx.insert(projectLinks).values(
    jobs.map((j, i) => ({
      projectId: j.id,
      kind: "invoice" as const,
      targetId: sales[i]!.id,
      label: sales[i]!.number,
      ...stamp(145 - i * 28),
    })),
  );
  await tx.insert(projectOutcomes).values(
    jobs.map((j, i) => ({
      projectId: j.id,
      label: titles[i]![2],
      value: titles[i]![3],
      ...stamp(145 - i * 28),
    })),
  );
  await tx.insert(projectTestimonials).values(
    jobs.map((j, i) => ({
      projectId: j.id,
      contactId: j.contactId!,
      displayName: clients.find((p) => w.contactIds.get(p.key) === j.contactId)!.first,
      body: titles[i]![4],
      rating: 5,
      consentGivenAt: ago(144 - i * 28),
      consentMethod: "email" as const,
      status: "published" as const,
      displayLocations: ["project"],
      ...stamp(144 - i * 28),
    })),
  );
  const [collection] = await tx
    .insert(projectCollections)
    .values({
      name: "New Vibe City commissions",
      slug: "nvc-commissions",
      kind: "portfolio",
      coverAssetId: image("waterfront"),
      ...stamp(145),
    })
    .returning();
  await tx.insert(projectCollectionItems).values(
    jobs.map((j, i) => ({
      projectId: j.id,
      collectionId: collection!.id,
      position: i,
      ...stamp(145 - i * 28),
    })),
  );
  await tx.insert(timeRates).values(
    jobs.map((j, i) => ({
      scope: "project" as const,
      scopeId: j.id,
      currency: "CAD",
      rateMinor: i % 2 ? 12500 : 9500,
      ...stamp(165 - i * 28),
    })),
  );
  const hours = jobs.flatMap((j, i) =>
    [
      "Location scout",
      "Lighting test",
      "Principal shoot",
      "Contact sheet",
      "Colour grading",
      "Print and delivery",
    ].map((description, k) => {
      const days = 164 - i * 28 - k * 3;
      const minutes = 30 * w.r.int(2, 7);
      const startedAt = ago(days, 10);
      const endedAt = new Date(+startedAt + minutes * 60000);
      return {
        projectId: j.id,
        userId,
        contactId: j.contactId,
        description,
        minutes,
        startedAt,
        endedAt,
        currency: "CAD",
        rateMinor: i % 2 ? 12500 : 9500,
        billable: true,
        createdAt: startedAt,
        updatedAt: endedAt,
      };
    }),
  );
  await tx.insert(timeEntries).values(hours);

  const gear = await tx
    .select({ variantId: productVariants.id, slug: products.slug, name: products.name })
    .from(products)
    .innerJoin(productVariants, eq(products.id, productVariants.productId))
    .where(
      inArray(
        products.slug,
        CATALOG.filter((p) => p.kind === "rental").map((p) => p.slug),
      ),
    )
    .orderBy(products.slug);
  const resources = await tx
    .insert(calendars)
    .values(
      gear.map((g) => ({
        name: g.name,
        slug: g.slug,
        kind: "resource" as const,
        timezone: STUDIO_TZ,
        ...stamp(179),
      })),
    )
    .returning();
  const terms = await tx
    .insert(rentalTerms)
    .values(
      gear.map((g, i) => ({
        variantId: g.variantId,
        calendarId: resources[i]!.id,
        depositMinor: 15000,
        unit: "day" as const,
        conditionsBody:
          "Check the photo and video kit at our Arts District studio before your commission. Return dry equipment to the studio with all caps and cables.",
        ...stamp(179),
      })),
    )
    .returning();
  const rentals = terms.flatMap((t, i) =>
    series(5, (k) => {
      const days = k === 4 ? (i < 2 ? 1 : -7) : 154 - 42 * k - i * 3;
      const returned = k < 4;
      const price = Number(CATALOG.find((p) => p.slug === gear[i]!.slug)!.price) * 100;
      return {
        contactId: client(i * 5 + k),
        calendarId: t.calendarId,
        variantId: t.variantId,
        startsAt: ago(days),
        dueAt: ago(days - 2),
        units: 2,
        unit: t.unit,
        quotedMinor: price * 2,
        depositMinor: t.depositMinor,
        currency: "CAD",
        status: returned ? ("closed" as const) : days > 0 ? ("out" as const) : ("reserved" as const),
        pickedUpAt: days > 0 ? ago(days) : null,
        returnedAt: returned ? ago(days - 2) : null,
        returnCondition: returned ? ("fine" as const) : null,
        depositRefundMinor: returned ? t.depositMinor : 0,
        createdAt: ago(days + 12),
        updatedAt: ago(Math.max(1, days - 2)),
      };
    }),
  );
  await tx.insert(rentalAgreements).values(rentals);

  const [club] = await tx
    .insert(loyaltyPrograms)
    .values({
      name: "NVC Print Club",
      status: "active",
      earnCurrency: "CAD",
      ...stamp(179),
    })
    .returning();
  const programId = club!.id;
  const tiers = await tx
    .insert(loyaltyTiers)
    .values(
      ["Bronze", "Silver", "NVC Print Club"].map((name, i) => ({
        programId,
        name,
        threshold: i * 300,
        position: i,
        ...stamp(179),
      })),
    )
    .returning();
  const [rule] = await tx
    .insert(earnRules)
    .values({
      programId,
      name: "Studio purchases",
      eventType: "order.paid",
      formula: "per_currency_unit",
      points: 1,
      ...stamp(179),
    })
    .returning();
  const prizes = await tx
    .insert(rewards)
    .values(
      ["Oak framing credit", "Archival print credit"].map((name, i) => ({
        name,
        programId,
        kind: "discount" as const,
        costPoints: 100 + i * 50,
        value: { amountMinor: 1000 + i * 500, currency: "CAD" },
        status: "active" as const,
        ...stamp(179),
      })),
    )
    .returning();
  const members = await tx
    .insert(loyaltyAccounts)
    .values(
      series(48, (i) => {
        const lifetimePoints = 4 * (60 + 50 * (i % 3));
        const enrolledAt = ago(110 + (i % 10));
        return {
          programId,
          contactId: client(i),
          lifetimePoints,
          tierId: tiers[i % 3]!.id,
          enrolledAt,
          pointsBalanceCached: lifetimePoints - (i < 20 ? prizes[i % 2]!.costPoints : 0),
          lastActivityAt: ago(i < 20 ? 3 : 12),
          createdAt: enrolledAt,
          updatedAt: ago(i < 20 ? 3 : 12),
        };
      }),
    )
    .returning();
  const actor = "user:" + userId;
  await tx.insert(pointsLedger).values(
    members.flatMap((m, i) =>
      series(4, (k) => ({
        accountId: m.id,
        delta: m.lifetimePoints / 4,
        ruleId: rule!.id,
        reason: "earn" as const,
        actor,
        sourceType: "studio_sale",
        sourceId: digest("counter-" + i + "-" + k).slice(0, 32),
        at: ago(102 - 30 * k),
      })),
    ),
  );
  const spent = await tx
    .insert(pointsLedger)
    .values(
      members.slice(0, 20).map((m, i) => ({
        accountId: m.id,
        delta: -prizes[i % 2]!.costPoints,
        reason: "redeem" as const,
        actor,
        at: ago(3),
      })),
    )
    .returning();
  await tx.insert(redemptions).values(
    spent.map((s, i) => ({
      accountId: s.accountId,
      ledgerId: s.id,
      rewardId: prizes[i % 2]!.id,
      pointsSpent: -s.delta,
      status: "used" as const,
      at: s.at,
    })),
  );
  const [partners] = await tx
    .insert(affiliatePrograms)
    .values({
      name: "New Vibe City Partner & Client Referrals",
      status: "active",
      conversionTypes: ["order"],
      commission: { kind: "percent", value: 80000, basis: "subtotal" },
      holdbackDays: 7,
      ...stamp(179),
    })
    .returning();
  const purchases = await tx
    .select()
    .from(orders)
    .where(eq(orders.status, "fulfilled"))
    .orderBy(orders.createdAt)
    .limit(12);
  const codes = await tx
    .insert(affiliateCodes)
    .values(
      ["TIDE", "ALBUM", "SPIT", "CEDAR", "LENS", "COVE"].map((code, i) => ({
        programId: partners!.id,
        contactId: client(i),
        code,
        landingPath: "/products",
        status: "active" as const,
        clicks: 0,
        ...stamp(179),
      })),
    )
    .returning();
  const matches = purchases.map((order, i) => {
    const code = codes.find((c, k) => k >= i % 5 && c.contactId !== order.contactId)!;
    return { order, code, at: new Date(+order.createdAt - 3600000) };
  });
  await tx.insert(attributionTouches).values(
    matches.map(({ order, code, at }) => ({
      codeId: code.id,
      contactId: order.contactId,
      landingPath: code.landingPath,
      kind: "click" as const,
      at,
    })),
  );
  for (const code of codes)
    await tx
      .update(affiliateCodes)
      .set({ clicks: matches.filter((m) => m.code.id === code.id).length })
      .where(eq(affiliateCodes.id, code.id));
  await tx.insert(referralInvitations).values(
    matches.map(({ order, code, at }) => ({
      codeId: code.id,
      programId: code.programId,
      referrerContactId: code.contactId,
      channel: "link" as const,
      tokenHash: digest("studio-invitation-" + order.id),
      sentAt: at,
      acceptedAt: at,
      convertedAt: order.createdAt,
      createdAt: at,
      updatedAt: order.createdAt,
    })),
  );
  await tx.insert(commissionEvents).values(
    matches.map(({ order, code }) => ({
      programId: code.programId,
      codeId: code.id,
      affiliateContactId: code.contactId,
      referredContactId: order.contactId,
      conversionType: "order" as const,
      subjectType: "order",
      subjectId: order.id,
      invoiceId: order.invoiceId,
      currency: "CAD",
      basisMinor: order.subtotalMinor,
      amountMinor: Math.round(order.subtotalMinor * 0.08),
      status: "approved" as const,
      payableAt: new Date(+order.createdAt + 7 * 86400000),
      createdAt: order.createdAt,
      updatedAt: order.createdAt,
    })),
  );

  const questions = [
    ["How much time do you need?", "Half an hour", "An afternoon", "All day"],
    ["Who is coming?", "Just me", "My family", "Our wedding guests"],
  ].map(([label, ...options], i) => ({
    key: "q" + i,
    label,
    kind: "single",
    required: true,
    options: options.map((choice, score) => ({ key: "a" + score, label: choice, score })),
  }));
  const [quiz] = await tx
    .insert(assessments)
    .values({
      slug: "find-your-session",
      name: "Find Your Ideal Photography Session",
      status: "active",
      intro: "Tell us who will be there and how long you have together.",
      questions,
      ...stamp(179),
    })
    .returning();
  const bands = await tx
    .insert(assessmentBands)
    .values(
      ["Mini Portrait & Reel", "Full Family Story", "Documentary Wedding"].map((label, i) => ({
        assessmentId: quiz!.id,
        key: "session" + i,
        label,
        body: [
          "Meet at the shore for ten portraits in thirty minutes.",
          "Plan a walk and a studio sitting with space for breaks.",
          "Start with a planning call to map out the ceremony and reception.",
        ][i]!,
        ordinal: i,
        minScore: [0, 2, 4][i]!,
        maxScore: [1, 3, 4][i]!,
        ...stamp(179),
      })),
    )
    .returning();
  await tx.insert(assessmentResponses).values(
    series(54, (i) => {
      const score = i % 5;
      return {
        assessmentId: quiz!.id,
        contactId: client(i),
        score,
        bandId: bands[Math.floor(score / 2)]!.id,
        answers: { q0: "a" + Math.min(2, score), q1: "a" + Math.max(0, score - 2) },
        createdAt: ago(166 - i * 3),
      };
    }),
  );

  const docs = await tx
    .insert(documents)
    .values(
      GUIDES.map(([title, description]) => ({
        title,
        description,
        status: "shared" as const,
        createdByUserId: userId,
        ...stamp(166),
      })),
    )
    .returning();
  const versions = await tx
    .insert(documentVersions)
    .values(
      docs.map((d, i) => ({
        documentId: d.id,
        version: 1,
        assetId: image(GUIDES[i]![2]),
        note: d.description,
        createdByUserId: userId,
        createdAt: d.createdAt,
      })),
    )
    .returning();
  for (const v of versions)
    await tx
      .update(documents)
      .set({ currentVersionId: v.id, updatedAt: v.createdAt })
      .where(eq(documents.id, v.documentId));
  const shares = await tx
    .insert(documentShares)
    .values(
      series(24, (i) => ({
        documentId: docs[i % 4]!.id,
        contactId: client(i),
        access: "login" as const,
        downloadPolicy: "download" as const,
        createdByUserId: userId,
        ...stamp(130 - i * 5),
      })),
    )
    .returning();
  await tx.insert(documentAccessLogs).values(
    shares.flatMap((s, i) =>
      (["view", "download"] as const).map((action, k) => ({
        action,
        shareId: s.id,
        documentId: s.documentId,
        versionId: versions[i % 4]!.id,
        contactId: s.contactId,
        at: ago(129 - i * 5 - k),
      })),
    ),
  );

  // Offline profiles never have provider credentials or permission to send.
  const profiles = await tx
    .insert(socialProfiles)
    .values(
      ["google_business", "instagram"].map((provider) => ({
        provider,
        providerAccountId: "sample-" + provider,
        displayName: "New Vibe City Photography",
        status: "needs_reconnect" as const,
        allowRead: false,
        allowRespond: false,
        allowPublish: false,
        ...stamp(179),
      })),
    )
    .returning();
  const posts = [...POSTS].sort((a, b) => b.daysAgo - a.daysAgo);
  posts.push({
    ...posts[0]!,
    daysAgo: 1,
    image: "courtyard",
    description:
      "Autumn print preview. Join us at the framing table to choose oak or maple for your edition.",
  });
  const packages = await tx
    .insert(socialPackages)
    .values(
      posts.map((p) => ({
        sourceKind: "authored" as const,
        contentDigest: digest(p.description),
        authorUserId: userId,
        body: p.description,
        rights: "owned" as const,
        locale: "en",
        ...stamp(p.daysAgo),
      })),
    )
    .returning();
  const variants = await tx
    .insert(socialVariants)
    .values(
      packages.map((p, i) => ({
        packageId: p.id,
        profileId: profiles[i % 2]!.id,
        caption: posts[i]!.description,
        hashtags: ["New Vibe City", "ArtsDistrict"],
        assetIds: [image(posts[i]!.image)],
        aspectRatio: "1:1" as const,
        safeArea: { top: 0, bottom: 0, start: 0, end: 0 },
        status: "approved" as const,
        ...stamp(posts[i]!.daysAgo),
      })),
    )
    .returning();
  await tx.insert(socialPublications).values(
    variants.map((v, i) => {
      const pending = i >= variants.length - 2;
      return {
        packageId: v.packageId,
        variantId: v.id,
        profileId: v.profileId,
        provider: profiles[i % 2]!.provider,
        providerRef: pending ? null : "sample-post-" + i,
        status: pending ? ("scheduled" as const) : ("published" as const),
        createdAt: v.createdAt,
        scheduledAt: pending ? w.daysAhead(i - 9) : null,
        publishedAt: pending ? null : v.createdAt,
      };
    }),
  );
  const imported = await tx
    .select()
    .from(reviews)
    .where(eq(reviews.source, "google_business"))
    .orderBy(reviews.title);
  await tx.insert(socialGbpReviews).values(
    imported.map((r, i) => ({
      reviewId: r.id,
      profileId: profiles[0]!.id,
      providerRef: "local-review-" + i,
      createdAt: r.createdAt,
    })),
  );

  const size = { width: 600, height: 400 };
  await tx
    .insert(adSizes)
    .values({ label: "Print feature", breakpoint: "desktop", ...size, createdAt: ago(100) });
  const [slot] = await tx
    .insert(adSlots)
    .values({
      name: "Journal footer",
      code: "journal-footer",
      status: "active",
      formats: [{ breakpoint: "desktop", sizes: [size] }],
      ...stamp(100),
    })
    .returning();
  await tx
    .insert(advertisers)
    .values({ contactId: client(0), displayName: "New Vibe City Photography", ...stamp(100) });
  const [campaign] = await tx
    .insert(adCampaigns)
    .values({
      advertiserContactId: client(0),
      name: "Autumn Archival Print Edition",
      startsAt: ago(91),
      status: "live",
      pricing: "house",
      approvalState: "approved",
      approvedBy: userId,
      approvedAt: ago(92),
      ...stamp(92),
    })
    .returning();
  const [line] = await tx
    .insert(adLineItems)
    .values({
      campaignId: campaign!.id,
      name: "Signed Waterfront prints",
      slotIds: [slot!.id],
      status: "active",
      ...stamp(92),
    })
    .returning();
  const [creative] = await tx
    .insert(adCreatives)
    .values({
      lineItemId: line!.id,
      kind: "image",
      ...size,
      assetId: image("waterfront"),
      clickUrl: new URL("/products", env().APP_URL).toString(),
      altText: IMAGES.waterfront.alt,
      status: "active",
      reviewState: "approved",
      reviewedBy: userId,
      reviewedAt: ago(92),
      ...stamp(92),
    })
    .returning();
  await tx.insert(adStats).values(
    series(90, (i) => ({
      lineItemId: line!.id,
      creativeId: creative!.id,
      slotId: slot!.id,
      day: ago(i + 1)
        .toISOString()
        .slice(0, 10),
      impressions: w.r.int(160, 290),
      viewableImpressions: w.r.int(100, 156),
      uniques: w.r.int(68, 95),
      clicks: w.r.int(2, 12),
      ...stamp(i + 1),
    })),
  );
  const plans = await tx
    .insert(trackedSubscriptions)
    .values(
      series(12, (i) => ({
        contactId: client(i),
        name: i % 2 ? "Family portrait anniversary" : "Commercial image licence",
        costMinor: i % 2 ? 45000 : 90000,
        currency: "CAD",
        alertDays: 14,
        cycle: "annual" as const,
        firstChargeAt: ago(358 + i),
        nextRenewalAt: w.daysAhead(7 - i + Number(i >= 7) * 365),
        ...stamp(75),
      })),
    )
    .returning();
  await tx.insert(renewalAlerts).values(
    plans.map((p, i) => ({
      subscriptionId: p.id,
      contactId: p.contactId,
      renewalAt: w.daysAhead(7 - i),
      daysAhead: 14,
      createdAt: ago(7 + i),
    })),
  );
  await tx.insert(proofNotices).values(
    // The proof plugin publishes these paths in the sitemap. Point each
    // notice to the corresponding published studio journal entry.
    ([
      ["Verified print edition", "the-print-wall-this-season"],
      ["Verified gallery delivery", "behind-the-scenes-editing-a-gallery"],
      ["Verified colour proof", "caring-for-your-prints"],
    ] as const).map(([title, slug], i) => ({
      title,
      slug: "blog/" + slug,
      published: true,
      ...stamp(75 - i * 24),
    })),
  );
  return {
    projects: jobs.length,
    timeEntries: hours.length,
    rentalTerms: terms.length,
    agreements: rentals.length,
    loyaltyAccounts: members.length,
    points: members.length * 4 + spent.length,
    redemptions: spent.length,
    commissions: matches.length,
    documents: docs.length,
    shares: shares.length,
    socialPackages: packages.length,
    googleReviews: imported.length,
    trackedSubscriptions: plans.length,
    assessmentResponses: 54,
    adDays: 90,
    proofNotices: 3,
  };
};

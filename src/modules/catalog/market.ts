// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The member market (MASTER.md §44.8, C12.08): active, public listings sold by
// members, newest first. The site's own shop never includes them.
import { z } from "zod";
import { and, desc, eq, ilike, inArray, isNotNull, sql } from "drizzle-orm";
import { listed, row, timestamp, uuid } from "@/core/contract";
import { defineService, ServiceError, type ServiceContext } from "@/core/service";
import { PRODUCT_KINDS } from "./contract";
import {
  orderItems,
  orders,
  priceListEntries,
  priceLists,
  productVariants,
  products,
} from "./schema";
import { hiddenListings } from "./listing-gate";
import { getInvoice } from "@/modules/invoicing/invoice-service";
import { QUANTITY_SCALE } from "@/modules/invoicing/money";

const listing = row({
  id: uuid,
  name: z.string(),
  slug: z.string(),
  kind: z.enum(PRODUCT_KINDS),
  sellerUserId: uuid,
  priceMinor: z.number().int().nullable(),
  currency: z.string().nullable(),
  publishedAt: timestamp.nullable(),
});

export const marketListings = defineService({
  name: "catalog.marketListings",
  summary:
    "Public listings sold by members, newest first, optionally by seller, kind or search text.",
  kind: "query",
  permission: "public",
  input: z.object({
    sellerUserId: uuid.optional(),
    kind: z.enum(PRODUCT_KINDS).optional(),
    term: z.string().trim().max(100).optional(),
    limit: z.number().int().min(1).max(100).default(48),
  }),
  output: listed(listing),
  handler: async (input, ctx) => {
    const price = sql<number | null>`(
      select min(${priceListEntries.amountMinor})::int from ${priceListEntries}
      join ${priceLists} on ${priceLists.id} = ${priceListEntries.priceListId} and ${priceLists.active}
      where ${priceListEntries.variantId} = ${productVariants.id})`;
    const currency = sql<string | null>`(
      select ${priceLists.currency} from ${priceListEntries}
      join ${priceLists} on ${priceLists.id} = ${priceListEntries.priceListId} and ${priceLists.active}
      where ${priceListEntries.variantId} = ${productVariants.id} order by ${priceListEntries.amountMinor} limit 1)`;
    const rows = await ctx.tx
      .select({
        id: products.id,
        name: products.name,
        slug: products.slug,
        kind: products.kind,
        sellerUserId: products.sellerUserId,
        priceMinor: price,
        currency,
        publishedAt: products.publishedAt,
      })
      .from(products)
      .leftJoin(
        productVariants,
        and(eq(productVariants.productId, products.id), eq(productVariants.isDefault, true)),
      )
      .where(
        and(
          eq(products.status, "active"),
          eq(products.visibility, "public"),
          isNotNull(products.sellerUserId),
          input.sellerUserId ? eq(products.sellerUserId, input.sellerUserId) : undefined,
          input.kind ? eq(products.kind, input.kind) : undefined,
          input.term
            ? ilike(products.name, `%${input.term.replace(/[%_\\]/g, (m) => `\\${m}`)}%`)
            : undefined,
        ),
      )
      .orderBy(desc(products.publishedAt), desc(products.id))
      .limit(input.limit);
    const hidden = await hiddenListings(
      ctx,
      rows.map((r) => r.id),
    );
    return rows
      .filter((r) => !hidden.has(r.id))
      .map((r) => ({ ...r, sellerUserId: r.sellerUserId! }));
  },
});

/**
 * §44.8: whether member listings may be sold right now. The members module
 * registers the answer (payouts configured, sellers ready, payout model);
 * the catalog only asks. With nothing registered, member listings are never
 * sold — money must not be collected for a seller the site cannot pay.
 */
export type SellerGate = (
  ctx: ServiceContext,
  sellerIds: (string | null)[],
) => Promise<string | null>;
let gate: SellerGate | null = null;

export function registerSellerGate(next: SellerGate): void {
  gate = next;
}

/** Whether one seller's listings can be bought right now (null is the site). */
export async function sellerCanSell(
  ctx: ServiceContext,
  sellerUserId: string | null,
): Promise<boolean> {
  if (sellerUserId === null) return true;
  return gate ? (await gate(ctx, [sellerUserId])) === null : false;
}

/** Refuse with a ServiceError when these variants cannot be sold together. */
export async function assertSellable(ctx: ServiceContext, variantIds: string[]): Promise<void> {
  if (variantIds.length === 0) return;
  const rows = await ctx.tx
    .select({ productId: products.id, sellerUserId: products.sellerUserId })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(inArray(productVariants.id, variantIds));
  const sellers = [...new Set(rows.map((r) => r.sellerUserId))];
  if (sellers.every((s) => s === null)) return;
  if (
    (
      await hiddenListings(
        ctx,
        rows.filter((r) => r.sellerUserId !== null).map((r) => r.productId),
      )
    ).size
  ) {
    throw new ServiceError("not_found", "That product is not available.");
  }
  const refusal = gate
    ? await gate(ctx, sellers)
    : "Buying from members is not available on this site yet.";
  if (refusal) throw new ServiceError("conflict", refusal);
}

export const orderSellers = defineService({
  name: "catalog.orderSellers",
  summary: "Which member sold each line of an order, for the payout ledger.",
  kind: "query",
  permission: "system",
  input: z.object({ orderId: uuid }),
  output: z.object({
    orderId: uuid,
    invoiceId: uuid.nullable(),
    contactId: uuid,
    currency: z.string(),
    status: z.string(),
    createdAt: timestamp,
    containsSiteItems: z.boolean(),
    lines: listed(
      row({
        orderItemId: uuid,
        sellerUserId: uuid,
        lineTotalMinor: z.number().int(),
        name: z.string(),
        quantity: z.number().int(),
        requiresShipping: z.boolean(),
      }),
    ),
  }),
  handler: async (input, ctx) => {
    const [order] = await ctx.tx.select().from(orders).where(eq(orders.id, input.orderId));
    if (!order) throw new ServiceError("not_found", "That order does not exist.");
    const lines = await ctx.tx
      .select({
        orderItemId: orderItems.id,
        sellerUserId: products.sellerUserId,
        lineTotalMinor: orderItems.lineTotalMinor,
        name: products.name,
        quantity: orderItems.quantity,
        requiresShipping: productVariants.requiresShipping,
        snapshot: orderItems.snapshot,
      })
      .from(orderItems)
      .innerJoin(productVariants, eq(productVariants.id, orderItems.variantId))
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(eq(orderItems.orderId, order.id));
    const originalLines = lines.map((line) => {
      const original = z
        .object({ sellerUserId: uuid.nullable(), requiresShipping: z.boolean() })
        .safeParse(line.snapshot);
      if (Object.hasOwn(line.snapshot, "sellerUserId") && !original.success)
        throw new ServiceError(
          "conflict",
          "The purchased line's original seller and shipping terms need reconciliation.",
        );
      // Historical orders predate this receipt. Preserve their existing
      // behavior; a new portion capture below never guesses their ownership.
      const { snapshot: _snapshot, ...current } = line;
      return original.success
        ? {
            ...current,
            sellerUserId: original.data.sellerUserId,
            requiresShipping: original.data.requiresShipping,
          }
        : current;
    });
    return {
      orderId: order.id,
      invoiceId: order.invoiceId,
      contactId: order.contactId,
      currency: order.currency,
      status: order.status,
      createdAt: order.createdAt,
      containsSiteItems: originalLines.some((line) => line.sellerUserId === null),
      lines: originalLines
        .filter((line) => line.sellerUserId !== null)
        .map((l) => ({ ...l, sellerUserId: l.sellerUserId! })),
    };
  },
});

export const orderInvoiceRevenue = defineService({
  name: "catalog.orderInvoiceRevenue",
  summary: "Read each original order line's discounted invoice revenue for its seller ledger.",
  kind: "query",
  permission: "system",
  external: false,
  input: z.object({ orderId: uuid, invoiceId: uuid }),
  output: listed(
    row({
      orderItemId: uuid,
      invoiceLineId: uuid,
      originalMinor: z.number().int().nonnegative(),
      revenueMinor: z.number().int().nonnegative(),
    }),
  ),
  handler: async (input, ctx) => {
    const [order] = await ctx.tx.select().from(orders).where(eq(orders.id, input.orderId));
    if (!order) throw new ServiceError("not_found", "That order does not exist.");
    const invoice = await ctx.callAsSystem(getInvoice, { id: input.invoiceId });
    if (
      invoice.invoice.sourceType !== "order" ||
      invoice.invoice.sourceId !== order.id ||
      invoice.invoice.contactId !== order.contactId ||
      invoice.invoice.currency !== order.currency ||
      (order.invoiceId !== null && order.invoiceId !== input.invoiceId)
    )
      throw new ServiceError(
        "conflict",
        "The original order and invoice need reconciliation before seller earnings are recorded.",
      );
    const ordered = await ctx.tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .orderBy(orderItems.id);
    const used = new Set<string>();
    return ordered.map((item) => {
      const bound =
        typeof item.snapshot.invoiceLineId === "string" ? item.snapshot.invoiceLineId : null;
      const candidates = invoice.lines.filter(
        (line) =>
          line.sourceType === "variant" &&
          line.sourceId === item.variantId &&
          line.quantityMicros === item.quantity * QUANTITY_SCALE &&
          line.unitAmountMinor === item.unitAmountMinor,
      );
      // Pre-binding orders may use an unambiguous original variant/quantity/
      // price. A stored pointer never falls back to another invoice line.
      const original = bound
        ? candidates.find((line) => line.id === bound)
        : candidates.length === 1
          ? candidates[0]
          : undefined;
      if (!original || used.has(original.id))
        throw new ServiceError(
          "conflict",
          "The original order line needs its exact invoice line before seller earnings are recorded.",
        );
      used.add(original.id);
      return {
        orderItemId: item.id,
        invoiceLineId: original.id,
        originalMinor: item.lineTotalMinor,
        revenueMinor: original.subtotalMinor - original.discountMinor,
      };
    });
  },
});

export const orderInvoiceLineOwners = defineService({
  name: "catalog.orderInvoiceLineOwners",
  summary: "Read proven original seller and shipping ownership for every order invoice line.",
  kind: "query",
  permission: "system",
  external: false,
  input: z.object({ orderId: uuid, invoiceId: uuid }),
  output: listed(
    row({ invoiceLineId: uuid, sellerUserId: uuid.nullable(), requiresShipping: z.boolean() }),
  ),
  handler: async (input, ctx) => {
    const revenue = await ctx.callAsSystem(orderInvoiceRevenue, input);
    const items = await ctx.tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, input.orderId));
    return revenue.map((line) => {
      const item = items.find((item) => item.id === line.orderItemId);
      const original = z
        .object({
          invoiceLineId: uuid,
          sellerUserId: uuid.nullable(),
          requiresShipping: z.boolean(),
        })
        .safeParse(item?.snapshot);
      if (!original.success || original.data.invoiceLineId !== line.invoiceLineId)
        throw new ServiceError(
          "conflict",
          "This original order has no proven seller and shipping ownership. Historical money must be reconciled before allocation.",
        );
      return original.data;
    });
  },
});

export const anonymizeSellerOrderReceipts = defineService({
  name: "catalog.anonymizeSellerOrderReceipts",
  summary:
    "Project settled original order ownership to the member erasure identity in the privacy transaction.",
  kind: "mutation",
  permission: "system",
  external: false,
  input: z.object({ sellerUserId: uuid, anonymousSellerUserId: uuid }),
  output: z.object({ affected: z.number().int().nonnegative() }),
  handler: async ({ sellerUserId, anonymousSellerUserId }, ctx) => {
    await ctx.tx.execute(
      sql`select set_config('freeholder.order_commercial_writes_v1','1',true),set_config('freeholder.order_commercial_privacy_v1','1',true)`,
    );
    const changed = await ctx.tx
      .update(orderItems)
      .set({
        snapshot: sql`jsonb_set(${orderItems.snapshot}, '{sellerUserId}', to_jsonb(${anonymousSellerUserId}::text), false)`,
      })
      .where(sql`${orderItems.snapshot}->>'sellerUserId' = ${sellerUserId}`)
      .returning({ id: orderItems.id });
    return { affected: changed.length };
  },
});

export const orderForInvoice = defineService({
  name: "catalog.orderForInvoice",
  summary: "The order an invoice belongs to, if any.",
  kind: "query",
  permission: "system",
  input: z.object({ invoiceId: uuid }),
  output: z.object({ orderId: uuid.nullable(), totalMinor: z.number().int().nullable() }),
  handler: async (input, ctx) => {
    const [order] = await ctx.tx
      .select({ id: orders.id, totalMinor: orders.totalMinor })
      .from(orders)
      .where(eq(orders.invoiceId, input.invoiceId));
    return { orderId: order?.id ?? null, totalMinor: order?.totalMinor ?? null };
  },
});

export const memberOrdersForContact = defineService({
  name: "catalog.memberOrdersForContact",
  summary: "Orders by one contact that include something a member sold.",
  kind: "query",
  permission: "system",
  input: z.object({ contactId: uuid }),
  output: listed(uuid),
  handler: async (input, ctx) => {
    const rows = await ctx.tx
      .selectDistinct({ id: orders.id, createdAt: orders.createdAt })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .innerJoin(productVariants, eq(productVariants.id, orderItems.variantId))
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(and(eq(orders.contactId, input.contactId), isNotNull(products.sellerUserId)))
      .orderBy(desc(orders.createdAt))
      .limit(200);
    return rows.map((r) => r.id);
  },
});

export default [
  marketListings,
  orderSellers,
  orderInvoiceRevenue,
  orderInvoiceLineOwners,
  anonymizeSellerOrderReceipts,
  orderForInvoice,
  memberOrdersForContact,
];

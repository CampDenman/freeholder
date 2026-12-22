// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// C12.38: immutable first requests and agreement-specific saved-method proof.
import type { MerchantChargeScope } from "@/adapters/payments";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { registerContactPrivacySource } from "@/core/privacy/service";
import { registerContactReference } from "@/core/contacts/service";
import { ServiceError, type ServiceContext, type Tx } from "@/core/service";
import { paymentMethods } from "@/modules/invoicing/schema";
import { subscriptionCardSetups, subscriptionSetupDispatches, subscriptions } from "./schema";

export const setupRequest = z.object({
  setupAttemptId: z.uuid(),
  subscriptionId: z.uuid(),
  contactId: z.uuid(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  providerAccountId: z
    .string()
    .regex(/^(?:|acct_[A-Za-z0-9]+)$/)
    .max(200)
    .optional(),
  providerPlatformAccountId: z
    .string()
    .regex(/^acct_[A-Za-z0-9]+$/)
    .max(200)
    .optional(),
  destinationAccountId: z
    .string()
    .regex(/^acct_[A-Za-z0-9]+$/)
    .max(200)
    .optional(),
  settlementMerchantAccountId: z
    .string()
    .regex(/^acct_[A-Za-z0-9]+$/)
    .max(200)
    .optional(),
  customer: z.object({ email: z.email(), name: z.string().max(200).optional() }),
  providerCustomerRef: z.string().min(1).max(500).optional(),
  successUrl: z.url(),
  cancelUrl: z.url(),
  idempotencyKey: z.string().min(8).max(240),
});
export type SetupRequest = z.infer<typeof setupRequest>;
export type CardSetup = typeof subscriptionCardSetups.$inferSelect;
export function originalSetupRequest(attempt: CardSetup): SetupRequest {
  const request = setupRequest.parse(attempt.request);
  if (
    request.setupAttemptId !== attempt.id ||
    request.subscriptionId !== attempt.subscriptionId ||
    (request.providerAccountId ?? "") !== attempt.providerAccountId ||
    (request.providerPlatformAccountId ?? null) !== attempt.providerPlatformAccountId ||
    createHash("sha256").update(JSON.stringify(request)).digest("hex") !== attempt.requestHash
  )
    throw new ServiceError(
      "conflict",
      "Reconcile this card setup's immutable original request before retrying.",
    );
  return request;
}

export async function claimSetup(
  ctx: ServiceContext,
  input: MerchantChargeScope & {
    subscriptionId: string;
    contactId: string;
    provider: string;
    customer: { email: string | null; name: string };
    providerCustomerRef?: string;
    currency: string;
    successUrl: string;
    cancelUrl: string;
  },
) {
  const attempts = await ctx.tx
    .select()
    .from(subscriptionCardSetups)
    .where(eq(subscriptionCardSetups.subscriptionId, input.subscriptionId))
    .orderBy(desc(subscriptionCardSetups.createdAt), desc(subscriptionCardSetups.id))
    .for("update");
  const pending = attempts.find((attempt) => !attempt.confirmedAt && !attempt.closedAt);
  let existing = pending;
  if (!existing) {
    const latest = attempts[0];
    if (latest?.confirmedMethodId && !latest.closedAt) {
      const [method] = await ctx.tx
        .select()
        .from(paymentMethods)
        .where(
          and(
            eq(paymentMethods.id, latest.confirmedMethodId),
            eq(paymentMethods.status, "active"),
            eq(paymentMethods.contactId, input.contactId),
          ),
        );
      if (method) existing = latest;
    }
  }
  if (existing) {
    if (
      existing.provider !== input.provider ||
      existing.providerAccountId !== (input.providerAccountId ?? "") ||
      existing.providerPlatformAccountId !== (input.providerPlatformAccountId ?? null)
    )
      throw new ServiceError(
        "conflict",
        "This card setup belongs to its original payment provider and account.",
      );
    const request = originalSetupRequest(existing);
    if (existing.erasureRequestId)
      throw new ServiceError("conflict", "This original setup is awaiting privacy cleanup.");
    if (existing.confirmedMethodId)
      return { attempt: existing, request, url: request.successUrl, recover: false };
    if (existing.checkoutUrl) {
      if (existing.expiresAt && existing.expiresAt.getTime() <= Date.now())
        return { attempt: existing, request, url: null, recover: true };
      return { attempt: existing, request, url: existing.checkoutUrl, recover: false };
    }
    const kind = existing.providerCustomerRef ? "session" : "customer";
    const [first] = await ctx.tx
      .select({
        expired: sql<boolean>`${subscriptionSetupDispatches.startedAt} <= clock_timestamp() - interval '23 hours'`,
      })
      .from(subscriptionSetupDispatches)
      .where(
        and(
          eq(subscriptionSetupDispatches.setupId, existing.id),
          eq(subscriptionSetupDispatches.kind, kind),
        ),
      )
      .orderBy(asc(subscriptionSetupDispatches.startedAt))
      .limit(1);
    if (first?.expired) return { attempt: existing, request, url: null, recover: true };
    return { attempt: existing, request, url: null, recover: false };
  }
  if (!input.customer.email)
    throw new ServiceError("conflict", "Verify your email before saving a card.");
  const attemptId = randomUUID();
  const request = setupRequest.parse({
    setupAttemptId: attemptId,
    subscriptionId: input.subscriptionId,
    contactId: input.contactId,
    currency: input.currency,
    providerAccountId: input.providerAccountId,
    providerPlatformAccountId: input.providerPlatformAccountId,
    destinationAccountId: input.destinationAccountId,
    settlementMerchantAccountId: input.settlementMerchantAccountId,
    customer: { email: input.customer.email, name: input.customer.name.slice(0, 200) },
    providerCustomerRef:
      input.providerCustomerRef ??
      (attempts[0]?.closedReason === "provider_cancelled" &&
      attempts[0]?.provider === input.provider &&
      attempts[0]?.providerAccountId === (input.providerAccountId ?? "") &&
      attempts[0]?.providerPlatformAccountId === (input.providerPlatformAccountId ?? null)
        ? (attempts[0].providerCustomerRef ?? undefined)
        : undefined),
    successUrl: input.successUrl,
    cancelUrl: input.cancelUrl,
    idempotencyKey: `trial-card:${input.subscriptionId}:${attemptId}`,
  });
  const [attempt] = await ctx.tx
    .insert(subscriptionCardSetups)
    .values({
      id: attemptId,
      subscriptionId: input.subscriptionId,
      provider: input.provider,
      providerAccountId: input.providerAccountId ?? "",
      providerPlatformAccountId: input.providerPlatformAccountId ?? null,
      request,
      requestHash: createHash("sha256").update(JSON.stringify(request)).digest("hex"),
      providerCustomerRef: request.providerCustomerRef ?? null,
    })
    .returning();
  return { attempt: attempt!, request, url: null, recover: false };
}

/** Called only inside authenticated provider application, never from a public caller. */
export async function bindSetupEvidence(
  ctx: ServiceContext,
  input: {
    provider: string;
    providerAccountId: string;
    providerPlatformAccountId?: string;
    contactId?: string;
    customerRef?: string;
    methodRef: string;
    setup: {
      attemptId: string;
      subscriptionId: string;
      checkoutRef: string;
      setupIntentRef: string;
      settlementMerchantAccountId?: string;
    };
  },
) {
  const [attempt] = await ctx.tx
    .select()
    .from(subscriptionCardSetups)
    .where(eq(subscriptionCardSetups.id, input.setup.attemptId))
    .for("update");
  // Erasure removes completed local setup copies. A late callback cannot recreate them.
  if (!attempt) return null;
  if (attempt.erasureRequestId) return null;
  if (attempt.closedAt)
    throw new ServiceError("conflict", "This saved-card setup was already reconciled as closed.");
  const request = originalSetupRequest(attempt);
  const [sub] = await ctx.tx
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.id, attempt.subscriptionId));
  if (
    !sub ||
    !attempt.providerCustomerRef ||
    sub.id !== input.setup.subscriptionId ||
    request.contactId !== input.contactId ||
    attempt.provider !== input.provider ||
    attempt.providerAccountId !== input.providerAccountId ||
    attempt.providerPlatformAccountId !== (input.providerPlatformAccountId ?? null) ||
    (request.providerPlatformAccountId &&
      request.settlementMerchantAccountId !== input.setup.settlementMerchantAccountId) ||
    !input.customerRef ||
    (attempt.providerCustomerRef && attempt.providerCustomerRef !== input.customerRef) ||
    (attempt.providerCheckoutRef && attempt.providerCheckoutRef !== input.setup.checkoutRef) ||
    (attempt.providerSetupIntentRef &&
      attempt.providerSetupIntentRef !== input.setup.setupIntentRef)
  )
    throw new ServiceError("conflict", "The saved card does not match its original setup request.");
  if (attempt.confirmedMethodId) {
    const [method] = await ctx.tx
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.id, attempt.confirmedMethodId));
    if (!method || method.providerMethodRef !== input.methodRef)
      throw new ServiceError("conflict", "This setup already confirmed a different saved method.");
  }
  return { attempt, contactId: sub.contactId };
}

export async function applySetupEvidence(
  tx: Tx,
  input: {
    attemptId: string;
    methodId: string;
    customerRef: string;
    checkoutRef: string;
    setupIntentRef: string;
    occurredAt: Date;
  },
) {
  await tx
    .update(subscriptionCardSetups)
    .set({
      providerCustomerRef: input.customerRef,
      providerCheckoutRef: input.checkoutRef,
      providerSetupIntentRef: input.setupIntentRef,
      confirmedMethodId: input.methodId,
      confirmedAt: sql`coalesce(${subscriptionCardSetups.confirmedAt},${input.occurredAt.toISOString()}::timestamptz)`,
    })
    .where(eq(subscriptionCardSetups.id, input.attemptId));
}

export const MAX_SETUP_UNDO_RECORDS = 5_000;
const setupUndoState = z
  .array(
    z.object({
      kind: z.enum(["setup", "dispatch"]),
      id: z.uuid(),
      fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    }),
  )
  .max(MAX_SETUP_UNDO_RECORDS);
async function setupIdentityState(tx: Tx, duplicateId: string, survivingId: string) {
  const parents = await tx
    .select({
      id: subscriptionCardSetups.id,
      material: sql<string>`to_jsonb(${subscriptionCardSetups})::text`,
    })
    .from(subscriptionCardSetups)
    .innerJoin(subscriptions, eq(subscriptions.id, subscriptionCardSetups.subscriptionId))
    .where(inArray(subscriptions.contactId, [duplicateId, survivingId]))
    .orderBy(subscriptionCardSetups.id)
    .limit(MAX_SETUP_UNDO_RECORDS + 1)
    .for("update", { of: subscriptionCardSetups });
  if (parents.length > MAX_SETUP_UNDO_RECORDS) return { state: [], overflow: true };
  const remaining = MAX_SETUP_UNDO_RECORDS - parents.length;
  const dispatches = parents.length
    ? await tx
        .select({
          id: subscriptionSetupDispatches.id,
          material: sql<string>`to_jsonb(${subscriptionSetupDispatches})::text`,
        })
        .from(subscriptionSetupDispatches)
        .where(
          inArray(
            subscriptionSetupDispatches.setupId,
            parents.map((row) => row.id),
          ),
        )
        .orderBy(subscriptionSetupDispatches.id)
        .limit(remaining + 1)
    : [];
  if (dispatches.length > remaining) return { state: [], overflow: true };
  // Parent locks serialize every legitimate dispatch writer. Never aggregate
  // unbounded child history or copy personal inputs into merge snapshots.
  const fingerprint = (row: { id: string; material: string }, kind: "setup" | "dispatch") => ({
    kind,
    id: row.id,
    fingerprint: createHash("sha256").update(row.material).digest("hex"),
  });
  return {
    state: [
      ...parents.map((row) => fingerprint(row, "setup")),
      ...dispatches.map((row) => fingerprint(row, "dispatch")),
    ],
    overflow: false,
  };
}
registerContactReference({
  table: "subscription_card_setups",
  columns: [],
  // The subscription owns the pointer. Original provider metadata is immutable.
  repoint: async () => {},
  captureForUndo: async (tx, duplicateId, survivingId) => {
    const snapshot = await setupIdentityState(tx, duplicateId, survivingId);
    return {
      state: snapshot.state,
      undoable: !snapshot.overflow,
      ...(snapshot.overflow
        ? {
            blocker:
              "Card-setup history exceeds the safe undo limit, so this merge cannot be undone.",
          }
        : {}),
    };
  },
  restoreAfterUndo: async (tx, _before, after, duplicateId, survivingId) => {
    const expected = setupUndoState.parse(after),
      current = await setupIdentityState(tx, duplicateId, survivingId);
    if (current.overflow || JSON.stringify(current.state) !== JSON.stringify(expected))
      throw new ServiceError(
        "conflict",
        "A card-setup request changed or exceeded the safe undo limit. Leave the merge in place and reconcile its original provider work before separating identities.",
      );
  },
});

registerContactPrivacySource({
  scope: "subscriptions.cardSetups",
  tables: ["subscription_card_setups", "subscription_setup_dispatches"],
  retentionScopes: ["commerce.money"],
  eraseOrder: 5,
  exportData: async (tx, contactId) => {
    const rows = await tx
      .select({ attempt: subscriptionCardSetups })
      .from(subscriptionCardSetups)
      .innerJoin(subscriptions, eq(subscriptions.id, subscriptionCardSetups.subscriptionId))
      .where(eq(subscriptions.contactId, contactId));
    return rows.map(({ attempt }) => ({
      id: attempt.id,
      subscriptionId: attempt.subscriptionId,
      provider: attempt.provider,
      createdAt: attempt.createdAt,
      confirmedAt: attempt.confirmedAt,
      customer: originalSetupRequest(attempt).customer,
    }));
  },
  erase: async (tx, contactId, context) => {
    const { queueTrialSetupErasure } = await import("./provider/setup-erasure");
    return queueTrialSetupErasure(tx, contactId, context.requestId);
  },
});

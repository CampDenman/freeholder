// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { and, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { AdapterError } from "@/adapters/types";
import { ServiceError } from "@/core/service";
import { refunds } from "../schema";
import { idempotencyKey, positiveMinor, provider } from "./shared";

export const beginCheckoutInput = z.object({
  invoiceId: z.string().uuid(),
  provider,
  amountMinor: positiveMinor.optional(),
  methodIds: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  saveMethod: z.boolean().default(false),
  saveMethodConsent: z.literal(true).optional(),
  successUrl: z.string().url().max(2_000),
  cancelUrl: z.string().url().max(2_000),
  idempotencyKey,
});

/**
 * Provider codes that prove the request was refused outright: nothing was
 * created, and the same idempotency key will replay the same refusal. Any
 * other failure (a concurrent same-key request, a busy reader, a timeout, an
 * outage, an unknown 4xx) may hide an accepted request, so the committed
 * attempt is kept for a same-key retry or reconciliation instead.
 */
const DEFINITE_REFUSALS = new Set([
  "amount_too_large",
  "amount_too_small",
  "email_invalid",
  "parameter_invalid_empty",
  "parameter_invalid_integer",
  "parameter_missing",
  "parameter_unknown",
  "url_invalid",
]);

export function definitiveRefusal(error: unknown): boolean {
  return (
    error instanceof AdapterError &&
    error.code === "invalid_request" &&
    error.providerCode !== undefined &&
    DEFINITE_REFUSALS.has(error.providerCode)
  );
}

/**
 * The provider says this charge has (or would exceed) nothing left to refund:
 * money already went back, through another ledger refund or the provider's
 * own dashboard. That is not an ordinary refusal; it needs owner review.
 */
const ALREADY_REFUNDED = new Set(["charge_already_refunded", "amount_too_large"]);

/** The failure code a refund records for a definite provider refusal, or null when the outcome is uncertain. */
export function refundRefusalCode(
  error: unknown,
): "provider_already_refunded" | "provider_refused" | null {
  if (
    !(error instanceof AdapterError) ||
    error.code !== "invalid_request" ||
    error.providerCode === undefined
  )
    return null;
  if (ALREADY_REFUNDED.has(error.providerCode)) return "provider_already_refunded";
  return DEFINITE_REFUSALS.has(error.providerCode) ? "provider_refused" : null;
}

/** Provider idempotency keys expire after 24 hours (Stripe); stop an hour early. */
const RETRY_WINDOW_MS = 23 * 60 * 60 * 1000;

/**
 * A same-key retry may contact the provider again only for an attempt that is
 * still open and young enough that the provider will replay, not repeat, it.
 */
export function assertRetryableAttempt(
  attempt: { status: string; createdAt: Date },
  noun: "payment" | "refund",
): void {
  if (attempt.status !== "created" && attempt.status !== "processing") {
    throw new ServiceError(
      "conflict",
      `That ${noun} attempt has already ${attempt.status === "succeeded" ? "succeeded" : `ended as ${attempt.status}`}. Use a new idempotency key for another attempt.`,
    );
  }
  if (Date.now() - attempt.createdAt.getTime() > RETRY_WINDOW_MS) {
    throw new ServiceError(
      "conflict",
      `That ${noun} attempt is more than 23 hours old. Reconcile it with the provider before trying again.`,
    );
  }
}

/**
 * Orchestrator phases are `permission: "system"`: the public orchestrator has
 * already authorized its caller (grants, scopes, step-up), so its fixed steps
 * run as the system and an API key scoped to the public service needs no
 * grant for steps it could never name. Each mutating phase records who asked
 * in `initiatedBy`, which the audit row keeps with the phase's input.
 */
export const initiatedBy = z.string().min(1).max(300);

/** Refunds an owner must check with the provider: still open, or reported as already refunded. */
export const refundNeedsReview = or(
  inArray(refunds.status, ["created", "processing"]),
  and(eq(refunds.status, "failed"), eq(refunds.failureCode, "provider_already_refunded")),
)!;

export const OPEN_INVOICE_STATUSES = ["sent", "viewed", "partially_paid", "overdue"];

/** Human-readable failure for a refund the provider definitely refused. */
export function refundRefusalMessage(
  code: "provider_already_refunded" | "provider_refused",
  provider: string,
): string {
  return code === "provider_already_refunded"
    ? `${provider} reports this charge was already refunded. Check the provider and the ledger before refunding again.`
    : `${provider} refused this refund.`;
}

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use server";
// Plans and the people on them. Thin, like every other caller (§11).
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/core/auth/sessions";
import { actorFromToken } from "@/core/http/actor";
import { ServiceError } from "@/core/service";
import { reconcileTrialSetupDispatch } from "@/modules/subscriptions/provider/setup-reconciliation";
import {
  cancelAgreement,
  changePlan,
  enroll,
  pauseSubscription,
  resumeSubscription,
  savePlan,
} from "@/modules/subscriptions/service";

async function actor() {
  return actorFromToken((await cookies()).get(SESSION_COOKIE)?.value);
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function digits(form: FormData, name: string, fallback: number): number {
  const value = Number(text(form, name));
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function done(error?: unknown, flag = "saved"): never {
  if (error instanceof ServiceError) {
    redirect(`/admin/subscriptions?error=${encodeURIComponent(error.message)}`);
  }
  if (error instanceof Error) throw error;
  if (error !== undefined) throw new Error("subscription action failed");
  redirect(`/admin/subscriptions?${flag}=1`);
}

export async function savePlanAction(form: FormData): Promise<void> {
  const caller = await actor();
  const id = text(form, "id");
  try {
    await savePlan.call(
      {
        ...(id ? { id } : {}),
        productId: text(form, "productId"),
        name: text(form, "name"),
        interval: (text(form, "interval") || "month") as "day" | "week" | "month" | "year",
        intervalCount: digits(form, "intervalCount", 1) || 1,
        trialDays: digits(form, "trialDays", 0),
        setupFeeMinor: digits(form, "setupFeeMinor", 0),
        billingMode: (text(form, "billingMode") || "manual") as "provider" | "platform" | "manual",
        proration: (text(form, "proration") || "create_prorations") as "create_prorations" | "none",
        cancelBehaviour: (text(form, "cancelBehaviour") || "period_end") as
          | "period_end"
          | "immediate",
        status: (text(form, "status") || "draft") as "draft" | "active" | "archived",
        ...(text(form, "dunningEnabled") === "yes"
          ? {
              dunning: {
                retries: (() => {
                  const days = text(form, "dunningRetries")
                    .split(/[,\s]+/)
                    .map(Number)
                    .filter((day) => Number.isFinite(day) && day >= 0);
                  return days.length > 0 ? days : [3, 7, 14];
                })(),
                graceDays: digits(form, "dunningGraceDays", 14),
                notifyChannels: ["email" as const],
                finalAction: (text(form, "dunningFinalAction") || "pause") as
                  | "pause"
                  | "cancel"
                  | "downgrade",
                downgradeToPlanId: text(form, "dunningDowngradeToPlanId") || null,
              },
            }
          : {}),
      },
      caller,
    );
  } catch (error) {
    done(error);
  }
  done();
}

export async function subscribeAction(form: FormData): Promise<void> {
  const caller = await actor();
  const paymentMethodId = text(form, "paymentMethodId");
  try {
    await enroll.call(
      {
        contactId: text(form, "contactId"),
        planId: text(form, "planId"),
        ...(paymentMethodId ? { paymentMethodId } : {}),
      },
      caller,
    );
  } catch (error) {
    done(error);
  }
  done(undefined, "enrolled");
}

export async function changePlanAction(form: FormData): Promise<void> {
  const caller = await actor();
  let awaitingPayment = false;
  let invoiceId: string | null = null;
  try {
    const result = await changePlan.call(
      { id: text(form, "id"), planId: text(form, "planId") },
      caller,
    );
    awaitingPayment = result.awaitingPayment;
    invoiceId = result.invoiceId;
  } catch (error) {
    done(error);
  }
  if (awaitingPayment)
    redirect(
      `/admin/subscriptions?awaiting=1${invoiceId ? `&invoice=${encodeURIComponent(invoiceId)}` : ""}`,
    );
  done(undefined, "changed");
}

export async function pauseSubscriptionAction(form: FormData): Promise<void> {
  const caller = await actor();
  try {
    await pauseSubscription.call({ id: text(form, "id") }, caller);
  } catch (error) {
    done(error);
  }
  done(undefined, "paused");
}

export async function resumeSubscriptionAction(form: FormData): Promise<void> {
  const caller = await actor();
  try {
    await resumeSubscription.call({ id: text(form, "id") }, caller);
  } catch (error) {
    done(error);
  }
  done(undefined, "resumed");
}

export async function cancelSubscriptionAction(form: FormData): Promise<void> {
  const caller = await actor();
  try {
    await cancelAgreement.call(
      {
        id: text(form, "id"),
        // The owner's override of the plan's stated behaviour, for the case
        // they are also refunding.
        ...(text(form, "immediately") === "1" ? { immediately: true } : {}),
      },
      caller,
    );
  } catch (error) {
    done(error);
  }
  done(undefined, "cancelled");
}

export async function reconcileTrialSetupDispatchAction(form: FormData): Promise<void> {
  const back = `/admin/subscriptions/${encodeURIComponent(text(form, "subscriptionId"))}`;
  try {
    await reconcileTrialSetupDispatch.call(
      {
        dispatchId: text(form, "dispatchId"),
        outcome: text(form, "outcome") as "completed" | "cancelled",
        providerOperationRef: text(form, "providerOperationRef"),
        providerEvidence: text(form, "providerEvidence"),
        callerStopEvidence: text(form, "callerStopEvidence"),
        confirmation: text(form, "confirmation") as "PROVIDER OUTCOME CONFIRMED",
        providerCustomerRef: text(form, "providerCustomerRef") || undefined,
        providerRef: text(form, "providerRef") || undefined,
      },
      await actor(),
    );
  } catch (error) {
    if (error instanceof ServiceError && error.code === "step_up_required")
      redirect(`/security/verify?returnTo=${encodeURIComponent(back)}`);
    if (error instanceof ServiceError)
      redirect(
        `${back}?setupError=${["validation", "permission", "conflict"].includes(error.code) ? error.code : "conflict"}`,
      );
    throw error;
  }
  redirect(`${back}?setupReconciled=1`);
}

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The calendar, kept (MASTER.md §4.15, C9.13).
//
// Hourly rather than nightly. A period ends at the hour it began, and a
// business that sells a monthly membership at nine in the morning should not
// have its renewals cluster at midnight — nor should a customer who cancels at
// noon keep access until the small hours of the following day.
import { defineJob } from "@/core/jobs";
import {eraseTrialSetupCustomers} from "./provider/setup-erasure";
import { APPLY_GROSS_PRORATION_JOB, grossProrationTask } from "./proration/proration-service";
import { PRORATION_CARD_JOB, prorationCardTask } from "./proration/proration-card-contract";
import { ServiceError } from "@/core/service";

export const applyGrossProration = defineJob({ name: APPLY_GROSS_PRORATION_JOB,
  summary: "Apply this original accepted gross-proration effect only after exact canonical consideration, preserving actual partial money for recovery.",
  concurrency: 1,
  handler: async (data, context) => {
    const task = grossProrationTask.parse(data);
    if (context && context.id !== task.originalJobId) throw new ServiceError("permission", "This running worker is not the original accepted proration effect job.");
    await context?.throwIfCancelled();
    const { applyGrossProrationTask } = await import("./proration/proration-service"); return applyGrossProrationTask.call(task, { kind: "system" });
  },
});

export const collectProrationCardJob = defineJob({ name: PRORATION_CARD_JOB,
  summary: "Collect only the exact accepted stored-method target after verifying its actual original worker body.", concurrency: 1,
  handler: async (data, context) => {
    const task = prorationCardTask.parse(data);
    if (context && context.id !== task.originalJobId) throw new ServiceError("permission", "This worker is not the original accepted card collection job.");
    await context?.throwIfCancelled();
    const { collectProrationCardTask, collectProrationCard } = await import("./proration/proration-card-service");
    await collectProrationCardTask.call(task, { kind: "system" });
    await context?.throwIfCancelled();
    return collectProrationCard.call({ prorationId: task.prorationId }, { kind: "system" });
  },
});

export const renewSubscriptions = defineJob({
  name: "subscriptions.renewDue",
  summary: "Advance the period of every subscription that has reached its end.",
  schedule: "7 * * * *",
  // One sweep. Two workers picking up the same subscription would both try to
  // raise its invoice, and while the idempotency key would stop the second
  // one, it would do so by failing rather than by not trying.
  concurrency: 1,
  handler: async () => {
    const { chargePlatformDue, renewDue } = await import("./service");
    const manual = await renewDue.call({}, { kind: "system" });
    const platform = await chargePlatformDue.call({}, { kind: "system" });
    return { ...manual, charged: platform.charged };
  },
});

export const advanceDunning = defineJob({
  name: "subscriptions.advanceDunning",
  summary: "Retry a failed renewal, keep access through grace, then take the final action.",
  schedule: "17 * * * *",
  concurrency: 1,
  handler: async () => {
    const { advanceDunning: run } = await import("./service");
    return run.call({}, { kind: "system" });
  },
});

export const finishCustomerSignups = defineJob({
  name: "subscriptions.finishCustomerSignups", summary: "Activate paid signups and recover future provider schedules.", schedule: "* * * * *", concurrency: 1,
  handler: async () => {
    const { finishMembershipSignups, pendingMembershipSchedules } = await import("./public-signup");
    const { attachProviderSchedule } = await import("./billing");
    const result = await finishMembershipSignups.call({}, { kind: "system" });
    const failures: unknown[] = [];
    for (const id of await pendingMembershipSchedules.call({}, { kind: "system" })) {
      try { await attachProviderSchedule.call({ subscriptionId: id }, { kind: "system" }); } catch (error) { failures.push(error); }
    }
    if (failures.length) throw new AggregateError(failures, "Some membership renewal schedules need retrying.");
    return result;
  },
});
export const applyPaidControlledPeriods = defineJob({
  name: "subscriptions.applyPaidControlledPeriods", summary: "Apply actual fully paid accepted original periods after the money transaction commits.",
  schedule: "* * * * *", concurrency: 1,
  handler: async () => {
    const { pendingPaidControlledPeriods, completePaidControlledPeriod } = await import("./controlled/controlled-provider-paid-period");
    const invoices = await pendingPaidControlledPeriods.call({}, { kind: "system" });
    let applied = 0, reviewRequired = 0;
    for (const invoiceId of invoices) {
      const effect = await completePaidControlledPeriod.call({ invoiceId }, { kind: "system" });
      if (effect.state === "applied") applied++;
      if (effect.state === "review_required") reviewRequired++;
    }
    return { considered: invoices.length, applied, reviewRequired };
  },
});
export default [renewSubscriptions, advanceDunning, finishCustomerSignups,eraseTrialSetupCustomers,applyGrossProration,collectProrationCardJob,applyPaidControlledPeriods];

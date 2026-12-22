// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Exact commission recovery never rolls back a successful customer refund.
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { paymentAdapter } from "@/adapters/payments";
import { defineJob, enqueueJob } from "@/core/jobs";
import {
  actorString,
  defineOrchestratedService,
  defineService,
  ServiceError,
  type ServiceContext,
} from "@/core/service";
import {
  merchantFeeObservations,
  merchantFeeRefunds,
  merchantPaymentObservations,
} from "./merchant-collection-schema";
import { paymentRouting, routingForPayment } from "./merchant-charge";
import { remainingMerchantFeeRefund } from "./merchant-fee-amounts";
import { originalMerchantFeeTarget } from "./merchant-line-fee-target";
import {
  merchantObservationRef,
  recordMerchantPaymentObservation,
} from "./merchant-payment-observations";
import { paymentRow } from "../contract";
import { payments } from "../schema";
import { merchantFeeInvocationClaim } from "./merchant-fee-invocation-contract";

const reference = z.string().min(1).max(500);
const minor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const physicalFee = z.object({
  providerRef: reference,
  applicationFeeRef: reference,
  amountMinor: minor,
  currency: z.string().regex(/^[A-Z]{3}$/),
  bindingVerified: z.boolean(),
});
const operation = z.object({
  id: z.uuid(),
  paymentId: z.uuid(),
  applicationFeeRef: reference,
  providerChargeRef: reference,
  amountMinor: minor,
  currency: z.string(),
  idempotencyKey: reference,
  status: z.enum(["reserved", "dispatching", "accepted", "unknown", "refused"]),
});
const claim = z.object({
  state: z.enum(["satisfied", "pending", "ready", "review", "accepted"]),
  operation: operation.nullable(),
  routing: paymentRouting,
});

export const merchantFeeSource = defineService({
  name: "invoicing.merchantFeeSource",
  summary: "Read immutable original money and routing before commission inspection.",
  kind: "query",
  permission: "system",
  external: false,
  input: z.object({ paymentId: z.uuid() }),
  output: z.object({
    payment: paymentRow,
    routing: paymentRouting,
    atomicAuxiliaryOwner: z
      .object({
        recoveryId: z.uuid(),
        collectionId: z.uuid(),
        receiptId: z.uuid(),
        auxiliaryIds: z.array(z.uuid()).max(5000),
      })
      .optional(),
  }),
  handler: async ({ paymentId }, ctx) => {
    const [payment] = await ctx.tx.select().from(payments).where(eq(payments.id, paymentId));
    if (!payment) throw new ServiceError("not_found", "That original payment is not here.");
    const routing = await routingForPayment(ctx, paymentId);
    if (!routing.providerPlatformAccountId || payment.provider !== "stripe")
      throw new ServiceError(
        "conflict",
        "This reconciliation requires an original versioned merchant charge.",
      );
    const { controlledAtomicFeeOwner } = await import("../controlled/controlled-atomic-refund-target");
    const original = await controlledAtomicFeeOwner(ctx, paymentId);
    if (original) {
      const { originalCashRecoveryFinancialWitness } = await import(
        "../refunds/original-cash-recovery-store"
      );
      const witness = await originalCashRecoveryFinancialWitness(
        ctx.tx,
        [paymentId],
        [original.receiptId],
      );
      const owner = witness.owners[0];
      if (owner) {
        if (
          witness.owners.length !== 1 ||
          !owner.owner.cash.applied ||
          `${owner.owner.cash.providerPlatformAccountId}:${owner.owner.cash.chargeAccountId ?? ""}:${owner.owner.cash.providerRef}` !==
            original.namespaceKey
        )
          throw new ServiceError(
            "conflict",
            "Restore the one exact original fee owner and immutable namespace.",
          );
        return {
          payment,
          routing,
          atomicAuxiliaryOwner: {
            recoveryId: owner.id,
            collectionId: original.collectionId,
            receiptId: original.receiptId,
            auxiliaryIds: witness.operations
              .filter((row) => row.kind === "fee")
              .map((row) => row.id),
          },
        };
      }
    }
    return { payment, routing };
  },
});

export const claimMerchantFeeReconciliation = defineService({
  name: "invoicing.claimMerchantFeeReconciliation",
  summary:
    "Reserve the remaining exact commission refund against retained original provider evidence.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "money",
  input: z.object({ paymentId: z.uuid(), initiatedBy: z.string().min(1).max(300) }),
  output: claim,
  handler: async ({ paymentId }, ctx) => {
    const { lockControlledAtomicRefundTarget } = await import("../controlled/controlled-atomic-refund-target");
    await lockControlledAtomicRefundTarget(ctx, paymentId);
    const [payment] = await ctx.tx
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .for("update");
    if (!payment) throw new ServiceError("not_found", "That original payment is not here.");
    const routing = await routingForPayment(ctx, paymentId);
    if (
      !routing.providerPlatformAccountId ||
      routing.applicationFeeMinor === undefined ||
      payment.amountMinor <= 0
    )
      throw new ServiceError("conflict", "The original merchant commission needs review.");
    const operations = await ctx.tx
      .select()
      .from(merchantFeeRefunds)
      .where(eq(merchantFeeRefunds.paymentId, paymentId))
      .orderBy(desc(merchantFeeRefunds.createdAt));
    const pending = operations.find((row) =>
      ["reserved", "dispatching", "unknown"].includes(row.status),
    );
    const targetRetainedFeeMinor = await originalMerchantFeeTarget(ctx, payment, routing);
    if (pending) {
      if (
        pending.status === "reserved" &&
        (targetRetainedFeeMinor === null ||
          pending.targetRetainedFeeMinor !== targetRetainedFeeMinor)
      )
        return { state: "review" as const, operation: null, routing };
      return { state: "pending" as const, operation: pending, routing };
    }
    if (targetRetainedFeeMinor === null)
      return { state: "review" as const, operation: null, routing };
    const [unapplied] = await ctx.tx
      .select({ id: merchantFeeObservations.id })
      .from(merchantFeeObservations)
      .innerJoin(merchantFeeRefunds, eq(merchantFeeRefunds.id, merchantFeeObservations.operationId))
      .where(
        and(
          eq(merchantFeeRefunds.paymentId, paymentId),
          sql`${merchantFeeRefunds.status} <> 'accepted'`,
        ),
      )
      .limit(1);
    if (unapplied) return { state: "review" as const, operation: null, routing };
    const { controlledAtomicFeeOwner } = await import("../controlled/controlled-atomic-refund-target");
    const atomicOwner = await controlledAtomicFeeOwner(ctx, paymentId);
    const actualSource = atomicOwner
      ? await (
          await import("./merchant-fee-invocation-store")
        ).returnedMerchantFeeSource(ctx.tx, paymentId)
      : null;
    const [proof] = await ctx.tx
      .select()
      .from(merchantPaymentObservations)
      .where(
        and(
          eq(merchantPaymentObservations.paymentId, paymentId),
          eq(merchantPaymentObservations.customerChargeVerified, true),
          eq(merchantPaymentObservations.routeVerified, true),
          ...(actualSource
            ? [
                eq(
                  merchantPaymentObservations.providerEventRef,
                  merchantObservationRef(actualSource.evidence),
                ),
              ]
            : []),
        ),
      )
      .orderBy(desc(merchantPaymentObservations.observedAt), desc(merchantPaymentObservations.id))
      .limit(1);
    if (!proof) return { state: "review" as const, operation: null, routing };
    if (atomicOwner && routing.applicationFeeMinor === 0 && targetRetainedFeeMinor === 0) {
      const { controlledAtomicRefundFeeState } = await import("../controlled/controlled-atomic-refund-target");
      const actual = await controlledAtomicRefundFeeState(ctx, paymentId);
      if (
        actual?.pending === false &&
        actual.proof.originalFeeMinor === 0 &&
        actual.proof.acceptedReturnedFeeMinor === 0 &&
        actual.actualRetainedFeeMinor === 0
      )
        return { state: "satisfied" as const, operation: null, routing };
    }
    if (
      !proof.applicationFeeRef &&
      proof.applicationFeeMinor === 0 &&
      routing.applicationFeeMinor === 0 &&
      proof.settlementVerified
    )
      return { state: "satisfied" as const, operation: null, routing };
    if (
      !proof.providerChargeRef ||
      !proof.applicationFeeRef ||
      proof.observedApplicationFeeMinor === null ||
      proof.applicationFeeCurrency !== payment.currency ||
      proof.observedFeeRefundedMinor === null
    )
      return { state: "review" as const, operation: null, routing };
    const history = operations.filter((row) => row.applicationFeeRef === proof.applicationFeeRef);
    const knownReturned = history
      .filter((row) => row.status === "accepted")
      .reduce((sum, row) => sum + BigInt(row.amountMinor), 0n);
    // A dashboard/manual refund is an actual fact, but it is not silently
    // adopted as our missing operation or ignored before another dispatch.
    if (knownReturned !== BigInt(proof.observedFeeRefundedMinor))
      return { state: "review" as const, operation: null, routing };
    const next = remainingMerchantFeeRefund({
      observedOriginalFeeMinor: proof.observedApplicationFeeMinor,
      targetRetainedFeeMinor,
      operations: history,
    });
    if (next.state !== "ready")
      return {
        state: next.state === "pending" ? ("pending" as const) : ("review" as const),
        operation: null,
        routing,
      };
    if (next.amountMinor === 0) return { state: "satisfied" as const, operation: null, routing };
    const sourceKey = `merchant-fee:${paymentId}:${targetRetainedFeeMinor}`;
    const prior = operations
      .filter((row) => row.sourceKey === sourceKey)
      .sort((left, right) => right.attemptNumber - left.attemptNumber)[0];
    const attemptNumber = (prior?.attemptNumber ?? 0) + 1;
    const [saved] = await ctx.tx
      .insert(merchantFeeRefunds)
      .values({
        paymentId,
        providerPlatformAccountId: routing.providerPlatformAccountId,
        refundId: null,
        sourceKey,
        purpose: "commission_reconciliation",
        originalChargeReceiptId: routing.originalChargeReceiptId,
        applicationFeeRef: proof.applicationFeeRef,
        providerChargeRef: proof.providerChargeRef,
        observedOriginalFeeMinor: proof.observedApplicationFeeMinor,
        targetRetainedFeeMinor,
        amountMinor: next.amountMinor,
        currency: proof.applicationFeeCurrency,
        attemptNumber,
        idempotencyKey: `${sourceKey}:${attemptNumber}`,
      })
      .returning();
    ctx.setSubject("payment", paymentId);
    return { state: "ready" as const, operation: saved!, routing };
  },
});

export const recordMerchantFeeObservation = defineService({
  name: "invoicing.recordMerchantFeeObservation",
  summary: "Retain the actual physical fee-refund acknowledgement before logical reconciliation.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "money",
  input: z.object({ operationId: z.uuid(), observation: physicalFee }),
  output: z.object({ retained: z.literal(true) }),
  handler: async ({ operationId, observation }, ctx) => {
    const [original] = await ctx.tx
      .select()
      .from(merchantFeeRefunds)
      .where(eq(merchantFeeRefunds.id, operationId));
    if (!original)
      throw new ServiceError(
        "conflict",
        "Retain the original commission operation before its physical acknowledgement.",
      );
    const bindingVerified =
      observation.bindingVerified &&
      observation.applicationFeeRef === original.applicationFeeRef &&
      observation.amountMinor === original.amountMinor &&
      observation.currency === original.currency;
    await ctx.tx
      .insert(merchantFeeObservations)
      .values({ operationId, ...observation, bindingVerified })
      .onConflictDoNothing();
    ctx.setSubject("payment", original.paymentId);
    return { retained: true as const };
  },
});

export const applyMerchantFeeResult = defineService({
  name: "invoicing.applyMerchantFeeResult",
  summary:
    "Apply an original fee-operation state while retaining unknown outcomes and physical proof.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "money",
  input: z.object({
    operationId: z.uuid(),
    outcome: z.enum(["dispatching", "accepted", "unknown", "refused"]),
    providerRef: reference.optional(),
  }),
  output: operation,
  handler: async ({ operationId, outcome, providerRef }, ctx) => {
    const [selected] = await ctx.tx
      .select()
      .from(merchantFeeRefunds)
      .where(eq(merchantFeeRefunds.id, operationId));
    if (!selected) throw new ServiceError("not_found", "That original fee operation is not here.");
    // The resource/parent/canonical prefix precedes the actual fee row latch.
    // Recording a genuine earlier result never requires fresh dispatch safety.
    const { lockControlledAtomicRefundEvidence } = await import(
      "../controlled/controlled-atomic-refund-target"
    );
    await lockControlledAtomicRefundEvidence(ctx, selected.paymentId);
    const [original] = await ctx.tx
      .select()
      .from(merchantFeeRefunds)
      .where(eq(merchantFeeRefunds.id, operationId))
      .for("update");
    if (!original) throw new ServiceError("not_found", "That original fee operation is not here.");
    // A terminal result is idempotent for reconciliation, but cannot grant
    // a paused caller fresh permission to perform its original POST.
    if (outcome === "dispatching" && original.status !== "reserved")
      throw new ServiceError(
        "conflict",
        "Reconcile the original fee operation without dispatching it again.",
      );
    if (original.status === "accepted" || original.status === "refused") return original;
    if (outcome === "dispatching") {
      const { lockControlledAtomicRefundTarget } = await import(
        "../controlled/controlled-atomic-refund-target"
      );
      await lockControlledAtomicRefundTarget(ctx, original.paymentId);
      const [payment] = await ctx.tx
        .select()
        .from(payments)
        .where(eq(payments.id, original.paymentId));
      const target = payment
        ? await originalMerchantFeeTarget(ctx, payment, await routingForPayment(ctx, payment.id))
        : null;
      if (target === null || target !== original.targetRetainedFeeMinor)
        throw new ServiceError(
          "conflict",
          "The original line commission changed before dispatch. Keep this reservation for review without sending it.",
        );
    }
    if (outcome === "accepted" && !providerRef)
      throw new ServiceError("conflict", "The actual original fee acknowledgement is required.");
    if (outcome === "refused" && original.status === "unknown")
      throw new ServiceError(
        "conflict",
        "A missing fee lookup cannot release an unknown original operation.",
      );
    const [saved] = await ctx.tx
      .update(merchantFeeRefunds)
      .set({
        status: outcome,
        ...(outcome === "dispatching" ? { dispatchedAt: new Date() } : {}),
        ...(outcome === "accepted" ? { providerRef, acceptedAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(merchantFeeRefunds.id, operationId))
      .returning();
    ctx.setSubject("payment", original.paymentId);
    return saved!;
  },
});

export const prepareMerchantFeeSourceInvocation = defineService({
  name: "invoicing.prepareMerchantFeeSourceInvocation",
  summary:
    "Durably admit the actual original atomic fee source GET before SDK I/O, including satisfied/no-operation histories.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "money",
  input: z.object({ paymentId: z.uuid() }).strict(),
  output: merchantFeeInvocationClaim.nullable(),
  handler: async ({ paymentId }, ctx) => {
    const { controlledAtomicFeeOwner } = await import("../controlled/controlled-atomic-refund-target");
    if (!(await controlledAtomicFeeOwner(ctx, paymentId))) return null;
    const { admitMerchantFeeInvocation } = await import("./merchant-fee-invocation-store");
    return admitMerchantFeeInvocation(ctx, {
      paymentId,
      feeOperationId: null,
      kind: "source_inspect",
    });
  },
});
export const prepareMerchantFeeDispatchInvocation = defineService({
  name: "invoicing.prepareMerchantFeeDispatchInvocation",
  summary:
    "Reserve the genuine original fee and its unique physical caller in one transaction after the actual returned source GET.",
  kind: "mutation",
  permission: "system",
  external: false,
  writeClass: "money",
  input: z.object({ paymentId: z.uuid(), initiatedBy: z.string().min(1).max(300) }).strict(),
  output: z.object({ reserved: claim, invocation: merchantFeeInvocationClaim.nullable() }),
  handler: async (input, ctx) => {
    const { controlledAtomicFeeOwner } = await import("../controlled/controlled-atomic-refund-target");
    const owner = await controlledAtomicFeeOwner(ctx, input.paymentId);
    const reserved = await ctx.callAsSystem(claimMerchantFeeReconciliation, input);
    if (!owner || !reserved.operation) return { reserved, invocation: null };
    const { admitMerchantFeeInvocation } = await import("./merchant-fee-invocation-store");
    const dispatch = reserved.operation.status === "reserved";
    const invocation = await admitMerchantFeeInvocation(ctx, {
      paymentId: input.paymentId,
      feeOperationId: reserved.operation.id,
      kind: dispatch ? "post" : "recover_get",
    });
    const operation = dispatch
      ? await ctx.callAsSystem(applyMerchantFeeResult, {
          operationId: reserved.operation.id,
          outcome: "dispatching",
        })
      : reserved.operation;
    return { reserved: { ...reserved, operation }, invocation };
  },
});

export const reconcileMerchantApplicationFee = defineOrchestratedService({
  name: "invoicing.reconcileMerchantApplicationFee",
  summary:
    "Verify and refund only remaining original commission, independently of customer payment and refund outcomes.",
  kind: "mutation",
  permission: "scoped",
  stepUp: true,
  writeClass: "money",
  input: z.object({ paymentId: z.uuid() }).strict(),
  output: claim,
  handler: async ({ paymentId }, caller) => {
    const system = { kind: "system", request: caller.request } as const;
    const {
      performMerchantFeeInvocation,
      flushMerchantFeeInvocationFinishes,
      performMerchantFeePreflight,
      assertMerchantFeePostPreflight,
      recordMerchantFeeInvocationObservation,
    } = await import("./merchant-fee-invocation-runtime");
    await flushMerchantFeeInvocationFinishes(paymentId);
    const source = await merchantFeeSource.call({ paymentId }, system);
    if (source.atomicAuxiliaryOwner) {
      const { reconcileAtomicAuxiliaryFeeReturn } = await import(
        "../credits/atomic-auxiliary-fee-reconciliation"
      );
      return reconcileAtomicAuxiliaryFeeReturn(
        { routing: source.routing, atomicAuxiliaryOwner: source.atomicAuxiliaryOwner },
        caller,
      );
    }
    const adapter = paymentAdapter(source.payment.provider);
    if (
      !adapter.inspectMerchantPayment ||
      !adapter.refundMerchantFee ||
      !adapter.recoverMerchantFeeRefund ||
      !source.payment.providerRef
    )
      throw new ServiceError("conflict", "The original provider cannot yet reconcile this fee.");
    const { routing } = source;
    const subscriptionOrigin = routing.originalChargeReceiptId
      ? {
          providerApiVersion: routing.providerApiVersion as "2026-10-28.endive",
          providerSubscriptionRef: routing.providerSubscriptionRef!,
          providerInvoiceRef: routing.providerInvoiceRef!,
          providerPaymentIntentRef: routing.providerPaymentIntentRef!,
        }
      : undefined;
    const sourceInvocation = await prepareMerchantFeeSourceInvocation.call({ paymentId }, system);
    const inspect = async (retain?: (value: unknown) => Promise<void>) =>
      adapter.inspectMerchantPayment!({
        ...routing,
        providerPlatformAccountId: routing.providerPlatformAccountId!,
        providerRef: source.payment.providerRef!,
        ...(subscriptionOrigin ? { subscriptionOrigin } : { paymentAttemptId: paymentId }),
        onPaymentObserved: async (evidence) => {
          if (sourceInvocation)
            await recordMerchantFeeInvocationObservation.call(
              { invocation: sourceInvocation, paymentEvidence: evidence },
              system,
            );
          else
            await recordMerchantPaymentObservation.call(
              { paymentId, providerEventRef: merchantObservationRef(evidence), evidence },
              system,
            );
          await retain?.(evidence);
        },
      });
    const observed = sourceInvocation
      ? await performMerchantFeeInvocation(sourceInvocation, inspect)
      : await inspect();
    const prepared = await prepareMerchantFeeDispatchInvocation.call(
        { paymentId, initiatedBy: actorString(caller) },
        system,
      ),
      reserved = prepared.reserved;
    if (!reserved.operation) return reserved;
    const original = reserved.operation;
    const invocation = prepared.invocation;
    const request = {
      ...reserved.routing,
      providerPlatformAccountId: reserved.routing.providerPlatformAccountId!,
      operationId: original.id,
      ...(invocation?.kind === "post"
        ? {
            expectedOriginalFeeMinor: observed.observedApplicationFeeMinor,
            expectedFeeRefundedMinor: observed.observedFeeRefundedMinor,
          }
        : {}),
      ...(invocation
        ? {
            performFeeSourceRead: (read: () => Promise<Record<string, unknown>>) =>
              performMerchantFeePreflight(invocation, read),
            ...(invocation.kind === "post"
              ? {
                  beforeFeePost: async () => {
                    await assertMerchantFeePostPreflight.call(invocation, system);
                  },
                }
              : {}),
          }
        : {}),
      applicationFeeRef: original.applicationFeeRef,
      providerChargeRef: original.providerChargeRef,
      amountMinor: original.amountMinor,
      currency: original.currency,
      idempotencyKey: original.idempotencyKey,
      onFeeRefundObserved: async (observation: z.infer<typeof physicalFee>) => {
        if (invocation)
          await recordMerchantFeeInvocationObservation.call(
            { invocation, feeObservation: observation },
            system,
          );
        else
          await recordMerchantFeeObservation.call(
            { operationId: original.id, observation },
            system,
          );
      },
    };
    const dispatch = prepared.invocation
      ? prepared.invocation.kind === "post"
      : original.status === "reserved";
    if (dispatch && !prepared.invocation)
      await applyMerchantFeeResult.call(
        { operationId: original.id, outcome: "dispatching" },
        system,
      );
    try {
      const perform = async (retain?: (value: unknown) => Promise<void>) => {
        const actualRequest = {
          ...request,
          onFeeRefundObserved: async (observation: z.infer<typeof physicalFee>) => {
            await request.onFeeRefundObserved(observation);
            await retain?.(observation);
          },
        };
        return dispatch
          ? adapter.refundMerchantFee!(actualRequest)
          : adapter.recoverMerchantFeeRefund!(actualRequest);
      };
      const actual = prepared.invocation
        ? await performMerchantFeeInvocation(prepared.invocation, perform)
        : await perform();
      if (!actual) {
        const unknown = await applyMerchantFeeResult.call(
          { operationId: original.id, outcome: "unknown" },
          system,
        );
        return { ...reserved, state: "pending" as const, operation: unknown };
      }
      // The adapter callback has already committed physical evidence in its
      // own phase, so a later row transition cannot erase a positive ACK.
      const accepted = await applyMerchantFeeResult.call(
        { operationId: original.id, outcome: "accepted", providerRef: actual.providerRef },
        system,
      );
      return { ...reserved, state: "accepted" as const, operation: accepted };
    } catch (error) {
      // Retryability describes the transport error, not whether the original
      // physical refund exists. Preserve its capacity and key until recovery
      // proves the original resource; an unreadable success is still unknown.
      await applyMerchantFeeResult.call({ operationId: original.id, outcome: "unknown" }, system);
      throw error;
    }
  },
});

export const reconcileOriginalMerchantFeeJob = defineJob({
  name: "invoicing.reconcileOriginalMerchantFee",
  summary:
    "Recover the original merchant fee separately from a completed customer payment or refund.",
  concurrency: 1,
  leaseSeconds: 300,
  retry: { limit: 40, delaySeconds: 30, backoff: true, maxDelaySeconds: 3600 },
  handler: async (data) => {
    const { paymentId } = z.object({ paymentId: z.uuid() }).parse(data);
    const result = await reconcileMerchantApplicationFee.call({ paymentId }, { kind: "system" });
    if (result.state !== "satisfied")
      throw new Error(
        result.state === "review"
          ? "Original commission evidence needs owner review; the customer outcome remains recorded."
          : "Original commission reconciliation is pending its verified provider outcome.",
      );
    const { refreshAtomicFeeBankEvidence } = await import("../controlled/controlled-atomic-fee-review");
    const bank = await refreshAtomicFeeBankEvidence.call({ paymentId }, { kind: "system" });
    if (bank.handled && bank.feeReconciled !== true)
      throw new Error(
        "The real original fee outcome is retained; fresh complete bank evidence still requires reconciliation.",
      );
    return { reconciled: true };
  },
});

/** Enqueued in the customer-money TX; all provider I/O starts after commit. */
export async function queueMerchantFeeReconciliation(
  ctx: ServiceContext,
  paymentId: string,
): Promise<void> {
  const routing = await routingForPayment(ctx, paymentId);
  if (!routing.providerPlatformAccountId) return;
  const [payment] = await ctx.tx
    .select({ refundedMinor: payments.refundedMinor })
    .from(payments)
    .where(eq(payments.id, paymentId));
  if (!payment) throw new ServiceError("conflict", "The original fee source payment is missing.");
  await enqueueJob(
    ctx.tx,
    reconcileOriginalMerchantFeeJob.name,
    { paymentId },
    { idempotencyKey: `merchant-fee:${paymentId}:${payment.refundedMinor}`, startAfter: 5 },
  );
  // A real refund of the tiny receipt can move the WHOLE original atomic fee
  // target on its actual sibling. Queue that exact FK-owned source, never
  // reassign the fee to the refunded equal-value payment or guess chronology.
  const [installed] = await ctx.tx.execute<{ present: boolean }>(
    sql`select to_regclass('controlled_cash_application_batches') is not null as present`,
  );
  if (!installed?.present) return;
  const siblings = await ctx.tx.execute<{
    paymentId: string;
    invoiceReturnedMinor: number;
  }>(sql`select sibling.id::text as "paymentId",i.refunded_minor::float8 as "invoiceReturnedMinor" from payments original
   join invoices i on i.id=original.invoice_id join payments sibling on sibling.invoice_id=i.id
   join controlled_cash_application_links l on l.payment_id=sibling.id join controlled_cash_application_batches b on b.id=l.batch_id and b.invoice_id=i.id
   where original.id=${paymentId}::uuid and i.refunded_minor>0 and sibling.id<>original.id and exists(select 1 from controlled_cash_application_batches atomic_epoch where atomic_epoch.invoice_id=i.id and atomic_epoch.protocol='controlled_cash_atomic.v1')
   order by sibling.id limit 5001`);
  if (siblings.length > 5000)
    throw new ServiceError(
      "conflict",
      "Restore every exact original atomic fee sibling before scheduling bounded reconciliation.",
    );
  for (const sibling of siblings)
    await enqueueJob(
      ctx.tx,
      reconcileOriginalMerchantFeeJob.name,
      { paymentId: sibling.paymentId },
      {
        idempotencyKey: `merchant-fee:${sibling.paymentId}:atomic:${sibling.invoiceReturnedMinor}`,
        startAfter: 5,
      },
    );
}

export default [
  merchantFeeSource,
  claimMerchantFeeReconciliation,
  recordMerchantFeeObservation,
  applyMerchantFeeResult,
  prepareMerchantFeeSourceInvocation,
  prepareMerchantFeeDispatchInvocation,
  reconcileMerchantApplicationFee,
];

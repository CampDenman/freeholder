// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// C12.38/C1.08: exact source-owned private evidence, bounded and authenticated.
import { asc, eq, inArray, or } from "drizzle-orm";
import { originalCashEvidenceKeys } from "./original-cash-evidence-keys";
export { originalCashEvidenceKeys, originalCashSigningKey } from "./original-cash-evidence-keys";
import { ServiceError, type Tx } from "@/core/service";
import {
  originalCashRecoveries,
  originalCashRecoveryOperations,
  originalCashRecoveryFacts,
  originalCashRecoveryClosures,
} from "./original-cash-recovery-schema";
import { cashNamespaceKey, verifyOriginalCashRecovery } from "./original-cash-recovery-proof";
import type { MerchantRefundCashOrigin } from "./merchant-refund-origin";
import { merchantTaxDigest } from "../tax/merchant-tax-store";
import { originalCashFeedbackFinancialWitness } from "./original-cash-feedback-witness";
import { merchantAgreementPaymentRoutes } from "../merchant/merchant-agreement-schema";
export function recoveryOwnerBody(row: typeof originalCashRecoveries.$inferSelect) {
  return {
    namespaceKey: row.namespaceKey,
    paymentId: row.paymentId,
    subscriptionChargeReceiptId: row.subscriptionChargeReceiptId,
    owner: row.owner,
  };
}
export function recoveryOperationBody(row: typeof originalCashRecoveryOperations.$inferSelect) {
  return {
    recoveryId: row.recoveryId,
    kind: row.kind,
    request: row.request,
    caller: row.caller,
    nonceHash: row.nonceHash,
  };
}
export function recoveryFactBody(row: typeof originalCashRecoveryFacts.$inferSelect) {
  return {
    recoveryId: row.recoveryId,
    operationId: row.operationId,
    sequence: row.sequence,
    kind: row.kind,
    evidence: row.evidence,
  };
}
export function recoveryClosureBody(row: typeof originalCashRecoveryClosures.$inferSelect) {
  return {
    recoveryId: row.recoveryId,
    operationId: row.operationId,
    revision: row.revision,
    unappliedReturnReceiptId: row.unappliedReturnReceiptId,
  };
}
export async function originalCashRecoveryFinancialWitness(
  tx: Tx,
  paymentIds: readonly string[],
  receiptIds: readonly string[],
  excludeOperationId?: string,
) {
  const payment = [...new Set(paymentIds)].sort(),
    receipts = [...new Set(receiptIds)].sort();
  if (payment.length + receipts.length > 5000)
    throw new ServiceError("conflict", "Restore a bounded exact original cash-owner inventory.");
  const owners =
    payment.length || receipts.length
      ? await tx
          .select()
          .from(originalCashRecoveries)
          .where(
            or(
              ...(payment.length ? [inArray(originalCashRecoveries.paymentId, payment)] : []),
              ...(receipts.length
                ? [inArray(originalCashRecoveries.subscriptionChargeReceiptId, receipts)]
                : []),
            ),
          )
          .orderBy(asc(originalCashRecoveries.id))
          .limit(5001)
      : [];
  const ids = owners.map((row) => row.id);
  const operations = ids.length
    ? await tx
        .select()
        .from(originalCashRecoveryOperations)
        .where(inArray(originalCashRecoveryOperations.recoveryId, ids))
        .orderBy(asc(originalCashRecoveryOperations.id))
        .limit(5001)
    : [];
  const facts = ids.length
    ? await tx
        .select()
        .from(originalCashRecoveryFacts)
        .where(inArray(originalCashRecoveryFacts.recoveryId, ids))
        .orderBy(asc(originalCashRecoveryFacts.id))
        .limit(5001)
    : [];
  const closures = ids.length
    ? await tx
        .select()
        .from(originalCashRecoveryClosures)
        .where(inArray(originalCashRecoveryClosures.recoveryId, ids))
        .orderBy(asc(originalCashRecoveryClosures.id))
        .limit(5001)
    : [];
  const feedback = await originalCashFeedbackFinancialWitness(
    tx,
    payment,
    receipts,
    excludeOperationId,
  );
  if (owners.length + operations.length + facts.length + closures.length + feedback.length > 5000)
    throw new ServiceError(
      "conflict",
      "Retain recovery debt; a truncated original cash-return inventory cannot authorize financial undo or export.",
    );
  const keys = originalCashEvidenceKeys();
  if (
    owners.some(
      (row) =>
        !verifyOriginalCashRecovery("owner", row, recoveryOwnerBody(row), keys) ||
        row.namespaceKey !== cashNamespaceKey(row.owner.cash),
    ) ||
    operations.some(
      (row) => !verifyOriginalCashRecovery("operation", row, recoveryOperationBody(row), keys),
    ) ||
    facts.some((row) => !verifyOriginalCashRecovery("fact", row, recoveryFactBody(row), keys)) ||
    closures.some(
      (row) => !verifyOriginalCashRecovery("closure", row, recoveryClosureBody(row), keys),
    )
  )
    throw new ServiceError(
      "conflict",
      "Restore the authentic original cash-return evidence; never rewrite or re-sign corrupt history.",
    );
  return { owners, operations, facts, closures, feedback };
}
export async function originalCashRecoveryCashWitness(
  tx: Tx,
  cash: MerchantRefundCashOrigin,
  excludeOperationId?: string,
) {
  const [owner] = await tx
    .select()
    .from(originalCashRecoveries)
    .where(eq(originalCashRecoveries.namespaceKey, cashNamespaceKey(cash)));
  const owns = (entry: Awaited<ReturnType<typeof originalCashFeedbackFinancialWitness>>[number]) =>
    entry.namespace.providerPlatformAccountId === cash.providerPlatformAccountId &&
    entry.namespace.chargeAccountId === cash.chargeAccountId &&
    entry.namespace.originalPaymentRef === cash.providerRef;
  if (!owner)
    return {
      owners: [],
      operations: [],
      facts: [],
      closures: [],
      feedback: (
        await originalCashFeedbackFinancialWitness(
          tx,
          cash.paymentId ? [cash.paymentId] : [],
          cash.subscriptionChargeReceiptId ? [cash.subscriptionChargeReceiptId] : [],
          excludeOperationId,
        )
      ).filter(owns),
    } as Awaited<ReturnType<typeof originalCashRecoveryFinancialWitness>>;
  const witness = await originalCashRecoveryFinancialWitness(
    tx,
    owner.paymentId ? [owner.paymentId] : [],
    owner.subscriptionChargeReceiptId ? [owner.subscriptionChargeReceiptId] : [],
    excludeOperationId,
  );
  return {
    owners: witness.owners.filter((row) => row.id === owner.id),
    operations: witness.operations.filter(
      (row) => row.recoveryId === owner.id && row.id !== excludeOperationId,
    ),
    facts: witness.facts.filter(
      (row) => row.recoveryId === owner.id && row.operationId !== excludeOperationId,
    ),
    closures: witness.closures.filter((row) => row.recoveryId === owner.id),
    feedback: witness.feedback.filter(owns),
  };
}
export function originalCashCallersFinished(
  witness: Pick<
    Awaited<ReturnType<typeof originalCashRecoveryFinancialWitness>>,
    "operations" | "facts"
  >,
) {
  return witness.operations.every((operation) =>
    witness.facts.some(
      (fact) =>
        fact.operationId === operation.id &&
        ((fact.kind === "finish" && fact.evidence.callerInstanceId === operation.caller.id) ||
          (fact.kind === "stop" && fact.evidence.operationDigest === operation.digest)),
    ),
  );
}
export async function originalCashHistoricalFeesQuiesced(
  tx: Tx,
  cash: MerchantRefundCashOrigin,
  fees: readonly { id: string }[],
) {
  const aliases = cash.subscriptionChargeReceiptId
    ? await tx
        .select({ paymentId: merchantAgreementPaymentRoutes.paymentId })
        .from(merchantAgreementPaymentRoutes)
        .where(
          eq(
            merchantAgreementPaymentRoutes.originalChargeReceiptId,
            cash.subscriptionChargeReceiptId,
          ),
        )
        .limit(2)
    : [];
  if (
    aliases.length > 1 ||
    (cash.paymentId && aliases.some((row) => row.paymentId !== cash.paymentId))
  )
    return false;
  const actualPaymentIds = [
    ...new Set([
      ...(cash.paymentId ? [cash.paymentId] : []),
      ...aliases.map((row) => row.paymentId),
    ]),
  ];
  const { merchantFeeInvocationPaymentCallers } = await import("../merchant/merchant-fee-invocation-store");
  for (const paymentId of actualPaymentIds)
    if ((await merchantFeeInvocationPaymentCallers(tx, paymentId)).unfinishedIds.length)
      return false;
  if (!fees.length) return true;
  const witness = await originalCashRecoveryCashWitness(tx, cash);
  for (const fee of fees) {
    if (
      witness.facts.some(
        (fact) =>
          fact.kind === "legacy_fee_stop" &&
          fact.evidence.originalFeeOperationId === fee.id &&
          fact.evidence.originalFeeDigest === merchantTaxDigest(fee),
      )
    )
      continue;
    const { merchantFeeInvocationCallersClosed } = await import("../merchant/merchant-fee-invocation-store");
    if (!(await merchantFeeInvocationCallersClosed(tx, fee.id))) return false;
  }
  return true;
}
export async function originalCashRecoveryOwner(tx: Tx, id: string) {
  const [row] = await tx
    .select()
    .from(originalCashRecoveries)
    .where(eq(originalCashRecoveries.id, id));
  if (
    !row ||
    !verifyOriginalCashRecovery("owner", row, recoveryOwnerBody(row), originalCashEvidenceKeys())
  )
    throw new ServiceError("conflict", "Restore this exact authentic original cash-return owner.");
  return row;
}
export async function originalCashRecoveryOperation(tx: Tx, id: string) {
  const [row] = await tx
    .select()
    .from(originalCashRecoveryOperations)
    .where(eq(originalCashRecoveryOperations.id, id));
  if (
    !row ||
    !verifyOriginalCashRecovery(
      "operation",
      row,
      recoveryOperationBody(row),
      originalCashEvidenceKeys(),
    )
  )
    throw new ServiceError(
      "conflict",
      "Restore this exact original physical cash-return admission.",
    );
  return row;
}
export async function originalCashOperationFacts(tx: Tx, operationId: string) {
  const rows = await tx
    .select()
    .from(originalCashRecoveryFacts)
    .where(eq(originalCashRecoveryFacts.operationId, operationId))
    .orderBy(asc(originalCashRecoveryFacts.sequence))
    .limit(5001);
  if (
    rows.length > 5000 ||
    rows.some(
      (row) =>
        !verifyOriginalCashRecovery("fact", row, recoveryFactBody(row), originalCashEvidenceKeys()),
    )
  )
    throw new ServiceError(
      "conflict",
      "Restore the complete authentic original physical caller facts.",
    );
  return rows;
}

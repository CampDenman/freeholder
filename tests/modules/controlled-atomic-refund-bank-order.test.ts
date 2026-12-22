// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN: pure ordering only, never a ServiceContext/MAC/bank grant.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { controlledAtomicRefundOriginalReadOrder } from "@/modules/invoicing/controlled/controlled-atomic-refund-bank-policy";
import { controlledAtomicRefundMaximalInventories } from "@/modules/invoicing/controlled/controlled-atomic-refund-bank-maximal";
import { cashNamespaceKey } from "@/modules/invoicing/refunds/original-cash-recovery-proof";
import {
  ORIGINAL_INVENTORY_CAUSAL_PROTOCOL,
  originalInventoryComparison,
} from "@/modules/invoicing/refunds/original-cash-inventory-causal-contract";
import { merchantReturnedCashEvidenceSchema } from "@/modules/invoicing/merchant/merchant-returned-cash-contract";
import { merchantTaxDigest } from "@/modules/invoicing/tax/merchant-tax-store";
type Input = Parameters<typeof controlledAtomicRefundOriginalReadOrder>[0];
function source(): Input {
  const createdAt = new Date("2026-11-14T10:00:00Z"),
    paymentId = randomUUID(),
    recoveryId = randomUUID(),
    operationId = randomUUID(),
    callerId = randomUUID(),
    nonceHash = "a".repeat(64),
    history = "b".repeat(64);
  const cash: Input["cash"] = {
    paymentId,
    originalObservationId: randomUUID(),
    subscriptionChargeReceiptId: null,
    subscriptionChargeObservationId: null,
    providerPlatformAccountId: "acct_original",
    chargeAccountId: null,
    providerApiVersion: "2026-10-28.endive",
    providerRef: "pi_original",
    originalChargeRef: "ch_original",
    amountMinor: 1,
    currency: "CAD",
    applied: true,
  };
  const bank = merchantReturnedCashEvidenceSchema.parse({
    providerPlatformAccountId: "acct_original",
    chargeAccountId: null,
    providerApiVersion: "2026-10-28.endive",
    paymentProviderRef: "pi_original",
    providerChargeRef: "ch_original",
    amountMinor: 1,
    currency: "CAD",
    paymentIntentStatus: "succeeded",
    amountCapturableMinor: 0,
    chargePaymentProviderRef: "pi_original",
    chargeAmountMinor: 1,
    chargeCurrency: "CAD",
    paid: true,
    captured: true,
    refunded: false,
    amountRefundedMinor: 0,
    refundsComplete: true,
    refunds: [],
    feeFieldObserved: true,
    fee: null,
    transferFieldObserved: true,
    transfer: null,
    disputesComplete: true,
    disputes: [],
  });
  const sourceRevision = merchantTaxDigest({ cash, history }),
    header = originalInventoryComparison.parse({
      protocol: ORIGINAL_INVENTORY_CAUSAL_PROTOCOL,
      recoveryId,
      namespaceKey: cashNamespaceKey(cash),
      operationId,
      callerId,
      nonceHash,
      sourceCashDigest: merchantTaxDigest(cash),
      sourceHistoryDigest: history,
      sourceRevision,
      preimageEntries: [],
      controlledResolutionPreimages: [],
    });
  const original: Input["original"] = {
    owners: [
      {
        id: recoveryId,
        namespaceKey: cashNamespaceKey(cash),
        paymentId,
        subscriptionChargeReceiptId: null,
        owner: {
          source: { kind: "payment", paymentId },
          cash,
          recipientAccountId: null,
          authorizedBy: "pure fixture",
          authorizedAt: createdAt.toISOString(),
        },
        digest: "c".repeat(64),
        authentication: "d".repeat(64),
        createdAt,
      },
    ],
    operations: [
      {
        id: operationId,
        recoveryId,
        kind: "inspection",
        request: { sourceRevision, inventoryComparison: header },
        caller: {
          id: callerId,
          pid: 1234,
          host: "pure-fixture",
          startedAt: createdAt.toISOString(),
          bootId: null,
          pidNamespace: null,
          startTicks: null,
        },
        nonceHash,
        digest: "e".repeat(64),
        authentication: "f".repeat(64),
        createdAt,
      },
    ],
    facts: [
      {
        id: randomUUID(),
        recoveryId,
        operationId,
        sequence: 1,
        kind: "primary",
        evidence: {
          providerRef: cash.providerRef,
          providerPlatformAccountId: cash.providerPlatformAccountId,
          providerApiVersion: cash.providerApiVersion,
          amountMinor: cash.amountMinor,
          currency: cash.currency,
        },
        digest: "a".repeat(64),
        authentication: "b".repeat(64),
        createdAt,
      },
      {
        id: randomUUID(),
        recoveryId,
        operationId,
        sequence: 2,
        kind: "state",
        evidence: structuredClone(bank),
        digest: "a".repeat(64),
        authentication: "b".repeat(64),
        createdAt,
      },
      {
        id: randomUUID(),
        recoveryId,
        operationId,
        sequence: 3,
        kind: "finish",
        evidence: { callerInstanceId: callerId, outcome: "returned" },
        digest: "a".repeat(64),
        authentication: "b".repeat(64),
        createdAt,
      },
    ],
    closures: [],
    feedback: [],
  };
  return { cash, currentBank: bank, lineageInspectionId: randomUUID(), original };
}
describe("actual identity domains and exact original-read causal ordering", () => {
  it("covers the last prior v2 GET's OWN packets and FIN without demanding another preimage", () => {
    const input = source(),
      operation = input.original.operations[0];
    if (!operation) throw Error("Keep the original operation.");
    expect(controlledAtomicRefundOriginalReadOrder(input)).toMatchObject({
      namespaceKey: cashNamespaceKey(input.cash),
      priorOperationIds: [operation.id],
      suppliesDispatchAuthority: false,
    });
  });
  it("does not compare original SHA namespace with literal platform/account/PI bytes", () => {
    const input = source(),
      owner = input.original.owners[0];
    if (!owner) throw Error("Keep the owner.");
    owner.namespaceKey = `${input.cash.providerPlatformAccountId}::${input.cash.providerRef}`;
    expect(() => controlledAtomicRefundOriginalReadOrder(input)).toThrow();
  });
  it("refuses a selected-lineage UUID already present in the authenticated admission preimage, without equating its hash domain to PG", () => {
    const input = source(),
      operation = input.original.operations[0];
    if (!operation) throw Error("Keep the operation.");
    const header = originalInventoryComparison.parse(operation.request.inventoryComparison);
    header.preimageEntries = [
      {
        table: "subscription_controlled_cash_inspection_lineages",
        id: input.lineageInspectionId,
        fingerprints: { history_canonical: "d".repeat(64) },
      },
    ];
    operation.request.inventoryComparison = header;
    expect(() => controlledAtomicRefundOriginalReadOrder(input)).toThrow();
  });
  it("refuses a second/foreign FIN or a new packet appended after the actual FIN", () => {
    for (const kind of ["foreign", "late", "second"]) {
      const input = source(),
        finish = input.original.facts.find((row) => row.kind === "finish");
      if (!finish) throw Error("Keep the actual FIN.");
      if (kind === "foreign") finish.evidence.callerInstanceId = randomUUID();
      else
        input.original.facts.push({
          ...finish,
          id: randomUUID(),
          sequence: 4,
          kind: kind === "second" ? "finish" : "state",
          evidence: kind === "second" ? finish.evidence : input.currentBank,
        });
      expect(() => controlledAtomicRefundOriginalReadOrder(input)).toThrow();
    }
  });
  it("keeps unsequenced legacy source rows and detached/foreign primary facts in review", () => {
    const legacy = source(),
      operation = legacy.original.operations[0];
    if (!operation) throw Error("Keep the operation.");
    delete operation.request.inventoryComparison;
    expect(() => controlledAtomicRefundOriginalReadOrder(legacy)).toThrow();
    const foreign = source(),
      primary = foreign.original.facts.find((row) => row.kind === "primary");
    if (!primary) throw Error("Keep the primary.");
    primary.evidence.providerRef = "pi_foreign";
    expect(() => controlledAtomicRefundOriginalReadOrder(foreign)).toThrow();
  });
  it("retains the combined5000 limit over prior preimage identities plus actual own packet identities", () => {
    const input = source(),
      operation = input.original.operations[0];
    if (!operation) throw Error("Keep the operation.");
    const header = originalInventoryComparison.parse(operation.request.inventoryComparison);
    header.preimageEntries = Array.from({ length: 5000 }, () => ({
      table: "payments",
      id: randomUUID(),
      fingerprints: { history_canonical: "f".repeat(64) },
    }));
    operation.request.inventoryComparison = header;
    expect(() => controlledAtomicRefundOriginalReadOrder(input)).toThrow();
  });
  it("accepts the actual complete maximal own state while preserving every own packet/FIN", () => {
    const input = source(),
      order = controlledAtomicRefundOriginalReadOrder(input);
    expect(controlledAtomicRefundMaximalInventories(input, order)).toEqual({
      maximalOperationIds: order.priorOperationIds,
      suppliesDispatchAuthority: false,
    });
  });
  it("refuses a missing/partial or changed maximal state even when its admission omits the selected lineage", () => {
    for (const change of ["missing", "partial", "counter"]) {
      const input = source(),
        state = input.original.facts.find((row) => row.kind === "state");
      if (!state) throw Error("Keep the own state.");
      if (change === "missing")
        input.original.facts = input.original.facts.filter((row) => row.id !== state.id);
      else if (change === "partial") state.evidence.refundsComplete = false;
      else state.evidence.amountRefundedMinor = 1;
      const order = controlledAtomicRefundOriginalReadOrder(input);
      expect(() => controlledAtomicRefundMaximalInventories(input, order)).toThrow();
    }
  });
  it("keeps genuinely covered older transfer0 history while requiring the later complete transfer1 state", () => {
    const input = source(),
      old = input.original.operations[0],
      oldState = input.original.facts.find((row) => row.kind === "state");
    if (!old || !oldState) throw Error("Keep actual old packet identities.");
    const transfer = {
      providerRef: "tr_original",
      sourceChargeRef: "ch_original",
      destinationAccountId: "acct_seller",
      amountMinor: 1,
      reversedMinor: 1,
      currency: "CAD",
      reversed: true,
    };
    input.currentBank.transfer = transfer;
    oldState.evidence.transfer = { ...transfer, reversedMinor: 0, reversed: false };
    const oldFacts = [...input.original.facts],
      id = randomUUID(),
      header = originalInventoryComparison.parse(old.request.inventoryComparison);
    header.operationId = id;
    header.sourceHistoryDigest = "c".repeat(64);
    header.sourceRevision = merchantTaxDigest({
      cash: input.cash,
      history: header.sourceHistoryDigest,
    });
    header.preimageEntries = [
      {
        table: "original_cash_recovery_operations",
        id: old.id,
        fingerprints: { history_canonical: "d".repeat(64) },
      },
      ...oldFacts.map((row) => ({
        table: "original_cash_recovery_facts",
        id: row.id,
        fingerprints: { history_canonical: "e".repeat(64) },
      })),
    ];
    input.original.operations.push({
      ...old,
      id,
      request: { sourceRevision: header.sourceRevision, inventoryComparison: header },
    });
    input.original.facts.push(
      ...oldFacts.map((row, index) => ({
        ...row,
        id: randomUUID(),
        operationId: id,
        sequence: index + 4,
        evidence: structuredClone(row.kind === "state" ? input.currentBank : row.evidence),
      })),
    );
    const order = controlledAtomicRefundOriginalReadOrder(input);
    expect(controlledAtomicRefundMaximalInventories(input, order).maximalOperationIds).toEqual([
      id,
    ]);
    const newerState = input.original.facts.find(
      (row) => row.operationId === id && row.kind === "state",
    );
    if (!newerState) throw Error("Keep the actual maximal state.");
    newerState.evidence = {
      ...input.currentBank,
      transfer: { ...transfer, reversedMinor: 0, reversed: false },
    };
    expect(() => controlledAtomicRefundMaximalInventories(input, order)).toThrow();
  });
  it("does not use a threw FIN as a complete maximal bank result", () => {
    const input = source(),
      finish = input.original.facts.find((row) => row.kind === "finish");
    if (!finish) throw Error("Keep the FIN.");
    finish.evidence.outcome = "threw";
    const order = controlledAtomicRefundOriginalReadOrder(input);
    expect(() => controlledAtomicRefundMaximalInventories(input, order)).toThrow();
  });
});

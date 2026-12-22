// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Real multipart-parent inventory, never a fabricated ordinary receipt/plan.
import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "@/core/service";
import type {
  TransferInventoryConfiguration,
  TransferInventoryPage,
} from "../../../../scripts/media-transfer.mjs";
import {
  mediaStorageProviderInventories as inventories,
  mediaStorageProviderInventoryPages as pages,
  mediaStorageProviderInventoryEntries as entries,
} from "../transfer/transfer-inventory-schema";
import { mediaStorageTransferCalls as calls } from "../transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as facts,
} from "../transfer/transfer-request-schema";
import { lockedIdleOriginalMultipart } from "./multipart-idle-retirement-context";
import { readProviderInventoryPass } from "../transfer/transfer-inventory";
import {
  inventoryResourceDigest,
  physicalInventoryBytes,
  providerInventoryDigest,
} from "../transfer/transfer-inventory-proof";
import { requireIdleOriginalMultipartAbsence } from "./multipart-idle-retirement-proof";
import { objectKeyDigest } from "../writes/write-ledger";
import { transferConflict, transferDigest } from "../transfer/transfer-proof";
export interface IdleMultipartScope {
  resourceId: string;
  operationId: string;
  witness: string;
}
export async function lockedIdleMultipartReturn(tx: Tx, scope: IdleMultipartScope) {
  const original = await lockedIdleOriginalMultipart(tx, scope.resourceId, scope.operationId),
    operation = original.operation;
  if (!operation) transferConflict();
  const [caller] = await tx
      .select()
      .from(calls)
      .where(and(eq(calls.multipartOperationId, operation.id), eq(calls.kind, "multipart_abort")))
      .limit(1),
    [proven] = await tx.execute<{ proven: boolean }>(
      sql`select freeholder_media_multipart_idle_abort_return(${operation.id}::uuid) as proven`,
    );
  if (
    !caller ||
    proven?.proven !== true ||
    transferDigest({ resource: original.resource.id, operation, caller }) !== scope.witness
  )
    transferConflict(
      "Restore the exact original finished idle ABORT and immutable acknowledgement before fresh verification.",
    );
  return { ...original, operation, caller };
}
async function lockedProof(tx: Tx, scope: IdleMultipartScope, proofCallId: string) {
  const original = await lockedIdleMultipartReturn(tx, scope),
    [proof] = await tx.select().from(calls).where(eq(calls.id, proofCallId)).limit(1),
    [proven] = await tx.execute<{ proven: boolean }>(
      sql`select freeholder_media_multipart_idle_absence_read(${scope.operationId}::uuid,${proofCallId}::uuid) as proven`,
    );
  if (!proof || proven?.proven !== true)
    transferConflict(
      "Both the exact session and current object absence must have genuine finished original read callers; a lone404 cannot retire bytes.",
    );
  return { ...original, proof };
}
export async function captureIdleMultipartInventory(
  tx: Tx,
  scope: IdleMultipartScope,
  proofCallId: string,
) {
  const original = await lockedProof(tx, scope, proofCallId),
    binding = {
      kind: "s3" as const,
      namespace: original.resource.namespace!,
      location: original.resource.storageLocation,
    },
    [prior] = await tx
      .select()
      .from(inventories)
      .where(
        and(
          eq(inventories.anchorCallId, original.caller.id),
          eq(inventories.proofCallId, proofCallId),
          eq(inventories.purpose, "retirement"),
        ),
      )
      .limit(1)
      .for("update");
  if (prior) {
    if (prior.multipartOperationId !== scope.operationId || prior.originalWitness !== scope.witness)
      transferConflict();
    return prior;
  }
  const [header] = await tx
    .insert(inventories)
    .values({
      multipartOperationId: scope.operationId,
      anchorCallId: original.caller.id,
      proofCallId,
      originalWitness: scope.witness,
      side: "source",
      purpose: "retirement",
      binding,
      namespace: binding.namespace,
    })
    .returning();
  return header!;
}
export async function lockedIdleMultipartInventory(
  tx: Tx,
  scope: IdleMultipartScope,
  inventoryId: string,
) {
  const [identity] = await tx
    .select()
    .from(inventories)
    .where(eq(inventories.id, inventoryId))
    .limit(1);
  if (
    !identity?.proofCallId ||
    identity.multipartOperationId !== scope.operationId ||
    identity.originalWitness !== scope.witness ||
    identity.purpose !== "retirement" ||
    identity.side !== "source" ||
    identity.planId ||
    identity.objectReceiptId
  )
    transferConflict();
  const original = await lockedProof(tx, scope, identity.proofCallId),
    [header] = await tx
      .select()
      .from(inventories)
      .where(eq(inventories.id, inventoryId))
      .limit(1)
      .for("update");
  if (
    !header ||
    header.namespace !== original.resource.namespace ||
    header.proofCallId !== identity.proofCallId
  )
    transferConflict();
  return { ...original, inventory: header };
}
export async function appendIdleMultipartInventory(
  tx: Tx,
  scope: IdleMultipartScope,
  input: {
    inventoryId: string;
    callId: string;
    pass: 0 | 1;
    kind: "configuration" | "objects" | "versions" | "sessions";
    cursor: Record<string, string> | null;
    configuration?: TransferInventoryConfiguration;
    page?: TransferInventoryPage;
  },
) {
  const original = await lockedIdleMultipartInventory(tx, scope, input.inventoryId),
    header = original.inventory;
  if (
    header.state !== "capturing" ||
    (input.pass !== 0 && input.pass !== 1) ||
    (input.kind === "configuration"
      ? !(input.configuration && !input.page && input.cursor === null)
      : !(input.page && !input.configuration && input.page.entries.length <= 250))
  )
    transferConflict();
  const result = input.configuration ?? input.page,
    [caller] = await tx.select().from(calls).where(eq(calls.id, input.callId)).limit(1),
    expected = input.configuration
      ? { configurationDigest: transferDigest(input.configuration) }
      : { inventoryDigest: transferDigest(input.page), inventoryCount: input.page!.entries.length };
  if (
    !result ||
    !caller ||
    caller.multipartOperationId !== scope.operationId ||
    caller.kind !== "multipart_retirement_inventory" ||
    caller.state !== "returned" ||
    !caller.returnedAt ||
    caller.namespace !== header.namespace ||
    caller.physicalKey !== original.resource.key ||
    caller.resultDigest !== transferDigest(expected)
  )
    transferConflict();
  const physical = await tx.select().from(requests).where(eq(requests.callId, caller.id));
  if (
    physical.length !== 1 ||
    !physical[0]?.returnedAt ||
    physical[0].state !== "returned" ||
    physical[0].descriptor.kind !==
      (input.configuration ? "bucket.metadata" : `inventory.${input.kind}`) ||
    transferDigest(physical[0].descriptor.cursor ?? null) !== transferDigest(input.cursor) ||
    transferDigest(physical[0].descriptor.binding) !== transferDigest(header.binding)
  )
    transferConflict();
  const observed = await tx.select().from(facts).where(eq(facts.requestId, physical[0].id)),
    digest = createHash("sha256").update(JSON.stringify(result)).digest("hex");
  if (
    !observed.some(
      (row) =>
        row.facts.stage === (input.configuration ? "configuration" : "inventory") &&
        row.facts.detailDigest === digest,
    ) ||
    !observed.some((row) => row.facts.stage === "inventory_raw" && row.facts.detailDigest)
  )
    transferConflict();
  const chain = await tx
    .select()
    .from(pages)
    .where(
      and(eq(pages.inventoryId, header.id), eq(pages.pass, input.pass), eq(pages.kind, input.kind)),
    )
    .orderBy(asc(pages.createdAt), asc(pages.id));
  if (
    input.configuration
      ? chain.length > 0
      : chain.length
        ? chain.at(-1)!.nextCursor === null ||
          transferDigest(chain.at(-1)!.nextCursor) !== transferDigest(input.cursor)
        : input.cursor !== null
  )
    transferConflict();
  await tx.execute(
    sql`select set_config('freeholder.media_multipart_recovery_page_v1',${JSON.stringify(result)},true)`,
  );
  const [saved] = await tx
    .insert(pages)
    .values({
      id: randomUUID(),
      inventoryId: header.id,
      callId: caller.id,
      pass: input.pass,
      kind: input.kind,
      cursor: input.cursor,
      cursorDigest: transferDigest(input.cursor),
      nextCursor: input.page?.next ?? null,
      pageDigest: transferDigest(result),
      membershipDigest: transferDigest(
        input.page?.entries.map((entry) => transferDigest(entry)) ?? [],
      ),
      entryCount: input.page?.entries.length ?? 0,
      configuration: input.configuration,
    })
    .returning();
  if (input.page?.entries.length)
    await tx
      .insert(entries)
      .values(
        input.page.entries.map((entry, ordinal) => ({
          inventoryId: header.id,
          pageId: saved!.id,
          ordinal,
          pass: input.pass,
          entry,
          entryDigest: transferDigest(entry),
          keyDigest: objectKeyDigest(entry.key),
          resourceDigest: inventoryResourceDigest(entry),
          attribution: "unattributed" as const,
        })),
      );
  return { ok: true as const };
}
export async function finishIdleMultipartInventory(
  tx: Tx,
  scope: IdleMultipartScope,
  inventoryId: string,
) {
  const original = await lockedIdleMultipartInventory(tx, scope, inventoryId),
    header = original.inventory;
  if (header.state !== "capturing") return header;
  const first = await readProviderInventoryPass(tx, header, 0),
    confirmed = await readProviderInventoryPass(tx, header, 1);
  requireIdleOriginalMultipartAbsence({ key: original.resource.key, first, confirmed });
  const [saved] = await tx
    .update(inventories)
    .set({
      state: "complete",
      firstDigest: providerInventoryDigest(first.configuration, first.entries),
      confirmedDigest: providerInventoryDigest(confirmed.configuration, confirmed.entries),
      configuration: first.configuration,
      entryCount: first.entries.length,
      totalBytes: physicalInventoryBytes(first.configuration, first.entries),
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(inventories.id, header.id))
    .returning();
  return saved!;
}

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Genuine short phases after one real idle ABORT. No provider I/O in a TX.
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import type {
  AccountedTransferStore,
  TransferInventoryPage,
} from "../../../../scripts/media-transfer.mjs";
import {
  mediaMultipartOperations as operations,
  mediaMultipartResources as resources,
} from "./multipart-schema";
import { mediaObjects } from "../schema";
import { mediaStorageTransferCalls as calls } from "../transfer/transfer-schema";
import {
  mediaStorageTransferRequests as requests,
  mediaStorageTransferRequestObservations as facts,
} from "../transfer/transfer-request-schema";
import { lockedIdleOriginalMultipart } from "./multipart-idle-retirement-context";
import {
  lockedIdleMultipartReturn,
  captureIdleMultipartInventory,
  appendIdleMultipartInventory,
  finishIdleMultipartInventory,
  lockedIdleMultipartInventory,
  type IdleMultipartScope,
} from "./multipart-idle-retirement-inventory";
import { requireIdleOriginalAbortReturn } from "./multipart-idle-retirement-proof";
import {
  admitOriginalMediaCaller,
  retainOriginalMediaCallerReturn,
  type OriginalMediaCallerReturn,
} from "../provider-callers";
import { actualStorageCallerRuntimeIdentity } from "../physical-caller-runtime";
import { withTransferRequestScope } from "../transfer/transfer-requests";
import { configuredOriginalRequestStore } from "../transfer/transfer-storage";
import { transferConflict, transferDigest } from "../transfer/transfer-proof";
import { reconcileMediaErasureCohorts } from "../erasure-cohorts";
import {
  captureOriginalMultipartRetirementAdmission,
  type OriginalMultipartRetirementAdmission,
} from "./multipart-retirement-certificate";
const SYSTEM = { kind: "system" } as const;
async function capture(resourceId: string, operationId: string) {
  return db().transaction(async (tx) => {
    const original = await lockedIdleOriginalMultipart(tx, resourceId, operationId),
      operation = original.operation;
    if (!operation) transferConflict();
    const [caller] = await tx
      .select()
      .from(calls)
      .where(and(eq(calls.multipartOperationId, operation.id), eq(calls.kind, "multipart_abort")))
      .limit(1);
    if (!caller) transferConflict();
    const physical = await tx.select().from(requests).where(eq(requests.callId, caller.id)),
      observed = physical.length
        ? await tx.select().from(facts).where(eq(facts.requestId, physical[0]!.id))
        : [];
    requireIdleOriginalAbortReturn({
      caller,
      requests: physical,
      facts: observed,
      namespace: original.resource.namespace!,
      key: original.resource.key,
      uploadId: original.resource.providerUploadId!,
      writerFinishedAt: operation.writerFinishedAt,
      providerAcceptedAt: operation.providerAcceptedAt,
    });
    const scope: IdleMultipartScope = {
      resourceId,
      operationId,
      witness: transferDigest({ resource: original.resource.id, operation, caller }),
    };
    await lockedIdleMultipartReturn(tx, scope);
    return {
      scope,
      binding: {
        kind: "s3" as const,
        namespace: original.resource.namespace!,
        location: original.resource.storageLocation,
      },
      key: original.resource.key,
      uploadId: original.resource.providerUploadId!,
    };
  });
}
async function physical<T>(
  scope: IdleMultipartScope,
  kind: "multipart_recovery_inspect" | "multipart_retirement_inventory",
  work: () => Promise<T>,
  result: (value: T) => OriginalMediaCallerReturn,
): Promise<{ id: string; value: T }> {
  const token = randomUUID() + randomUUID(),
    runtimeIdentity = await actualStorageCallerRuntimeIdentity(),
    caller = await db().transaction(async (tx) => {
      await lockedIdleMultipartReturn(tx, scope);
      return admitOriginalMediaCaller(
        tx,
        { kind, multipartOperationId: scope.operationId, token, runtimeIdentity },
        SYSTEM,
      );
    });
  let retained = false;
  try {
    const value = await withTransferRequestScope(
        { callId: caller.id, token, runtimeIdentity },
        work,
      ),
      finished = await retainOriginalMediaCallerReturn(caller.id, token, result(value));
    retained = true;
    if (!finished.settled) transferConflict();
    return { id: caller.id, value };
  } catch (error) {
    if (!retained)
      await retainOriginalMediaCallerReturn(caller.id, token, { failed: true }).catch(() => {});
    throw error;
  } finally {
    await reconcileMediaErasureCohorts({ multipartResourceId: scope.resourceId }).catch(() => {});
  }
}
async function inventory(
  scope: IdleMultipartScope,
  store: AccountedTransferStore,
  proofCallId: string,
) {
  const header = await db().transaction((tx) =>
    captureIdleMultipartInventory(tx, scope, proofCallId),
  );
  for (const pass of [0, 1] as const) {
    const configuration = await physical(
      scope,
      "multipart_retirement_inventory",
      () => store.inventoryConfiguration(),
      (value) => ({ configurationDigest: transferDigest(value) }),
    );
    await db().transaction((tx) =>
      appendIdleMultipartInventory(tx, scope, {
        inventoryId: header.id,
        callId: configuration.id,
        pass,
        kind: "configuration",
        cursor: null,
        configuration: configuration.value,
      }),
    );
    for (const kind of ["objects", "versions", "sessions"] as const) {
      let cursor: Record<string, string> | null = null;
      for (let index = 0; ; index++) {
        if (index >= 200)
          transferConflict(
            "An incomplete or truncated physical inventory cannot retire the original idle session.",
          );
        const requestCursor: Record<string, string> | null = cursor,
          actual: { id: string; value: TransferInventoryPage } =
            await physical<TransferInventoryPage>(
              scope,
              "multipart_retirement_inventory",
              (): Promise<TransferInventoryPage> => store.inventoryPage(kind, requestCursor),
              (value: TransferInventoryPage) => ({
                inventoryDigest: transferDigest(value),
                inventoryCount: value.entries.length,
              }),
            );
        await db().transaction((tx) =>
          appendIdleMultipartInventory(tx, scope, {
            inventoryId: header.id,
            callId: actual.id,
            pass,
            kind,
            cursor: requestCursor,
            page: actual.value,
          }),
        );
        cursor = actual.value.next;
        if (cursor === null) break;
      }
    }
  }
  await db().transaction((tx) => finishIdleMultipartInventory(tx, scope, header.id));
  return header.id;
}
export async function finishIdleOriginalMultipartRetirement(
  resourceId: string,
  operationId: string,
): Promise<OriginalMultipartRetirementAdmission> {
  const original = await capture(resourceId, operationId),
    store = await configuredOriginalRequestStore(original.binding);
  if (!store.inspectMultipart || !store.metadataVersioned)
    transferConflict(
      "Restore complete original private provider session and physical inventory support before idle retirement.",
    );
  try {
    const read = await physical(
        original.scope,
        "multipart_recovery_inspect",
        async () => {
          const session = await store.inspectMultipart!(original.key, original.uploadId);
          if (session.state !== "absent")
            transferConflict("The exact original session still retains provider bytes.");
          const object = await store.metadataVersioned!(original.key);
          if (object)
            transferConflict(
              "Current object bytes cannot be attributed or deleted by an idle-session ABORT.",
            );
          return { session: "absent" as const, object: "absent" as const };
        },
        (value) => ({ absent: true, inspectionDigest: transferDigest(value) }),
      ),
      inventoryId = await inventory(original.scope, store, read.id);
    return await db().transaction(async (tx) => {
      const current = await lockedIdleMultipartInventory(tx, original.scope, inventoryId),
        [proven] = await tx.execute<{ proven: boolean }>(
          sql`select freeholder_media_multipart_idle_retirement(${operationId}::uuid,${inventoryId}::uuid) as proven`,
        );
      if (
        proven?.proven !== true ||
        current.inventory.state !== "complete" ||
        !current.inventory.completedAt
      )
        transferConflict(
          "Preserve the original idle upload until every exact real absence and caller/inventory proof has committed.",
        );
      const now = new Date();
      await tx
        .update(operations)
        .set({ verifiedAt: now, updatedAt: now })
        .where(eq(operations.id, operationId));
      await tx
        .update(resources)
        .set({ state: "aborted", retiredAt: sql`transaction_timestamp()`, updatedAt: now })
        .where(eq(resources.id, resourceId));
      await tx
        .delete(mediaObjects)
        .where(
          and(
            eq(mediaObjects.key, current.resource.key),
            eq(mediaObjects.reservationId, current.resource.originalReservationId!),
            eq(mediaObjects.uploadId, current.resource.uploadId),
            eq(mediaObjects.state, "pending"),
          ),
        );
      return captureOriginalMultipartRetirementAdmission(
        tx,
        resourceId,
        current.resource.uploadId,
        current.resource.keyDigest,
        operationId,
        inventoryId,
      );
    });
  } finally {
    await reconcileMediaErasureCohorts({ multipartResourceId: resourceId }).catch(() => {});
  }
}

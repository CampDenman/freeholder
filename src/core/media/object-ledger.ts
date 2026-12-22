// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Shared infrastructure: reserve before provider I/O on the owning service TX.
import {eq} from "drizzle-orm";
import { mediaObjects } from "./schema";
import type { ServiceContext, Tx } from "@/core/service";
import {actorString} from "@/core/service";
import {lockContactIdentityForRead} from "@/core/contacts/identity-lock";
import {originalUploadContact,assertOriginalUploadWritable} from "./upload-ownership";
import {allowMediaReceiptWrites} from "./writes/write-ledger";

const owners = new Map<string, (key: string, now: Date, tx?: Tx) => Promise<boolean>>();
export function registerPendingObjectOwner(prefix: string, owns: (key: string, now: Date, tx?: Tx) => Promise<boolean>): void {
  if (!prefix || !prefix.endsWith("/")) throw new Error("A pending object owner needs a namespace prefix.");
  owners.set(prefix, owns);
}
export async function pendingObjectIsOwned(key: string, now = new Date(), tx?: Tx): Promise<boolean> {
  for (const [prefix, owns] of owners) if (key.startsWith(prefix) && await owns(key, now, tx)) return true;
  return false;
}
/** A queued deletion never overrides later, explicitly retained ownership. */
export async function deleteUnownedPendingObjects(keys: readonly string[]): Promise<{ deleted: number }> {
  let deleted = 0;
  const{discardUnwrittenObjectReservation}=await import("./writes/write-ledger");
  const{deleteWithReceipt}=await import("./delete-with-receipt");
  for (const key of keys) if (!await pendingObjectIsOwned(key)&&(await discardUnwrittenObjectReservation(key)||await deleteWithReceipt(key))) deleted += 1;
  return { deleted };
}

/** The caller authorizes the operation and derives its own storage namespace. */
export async function reservePendingMediaObject(
  ctx: Pick<ServiceContext, "tx"|"actor">,
  input: { key: string; role: "original" | "staged"; contentType: string; bytes: number;requireNewBirth?:boolean },
): Promise<{reservationId:string|null}> {
  await lockContactIdentityForRead(ctx.tx);
  await allowMediaReceiptWrites(ctx.tx);
  const uploadedBy=actorString(ctx.actor),ownerContactId=await originalUploadContact(ctx.tx,uploadedBy);
  await assertOriginalUploadWritable(ctx.tx,ownerContactId,uploadedBy);
  const[created]=await ctx.tx.insert(mediaObjects).values({
    key: input.key, role: input.role, state: "pending", bytes: input.bytes, contentType: input.contentType,ownerContactId,
  }).onConflictDoNothing().returning();
  if(input.requireNewBirth&&!created?.reservationId)throw new Error("A new original object claim needs its actual new reservation; an equal existing key cannot supply its birth.");
  const original=created??(await ctx.tx.select().from(mediaObjects).where(eq(mediaObjects.key,input.key)).limit(1))[0];
  return{reservationId:original?.reservationId??null};
}

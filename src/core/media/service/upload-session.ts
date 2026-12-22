// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { assertDurableMultipartPartIssuance } from "../multipart/multipart-part-authority";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { listed, timestamp, uuid } from "@/core/contract";
import { db } from "@/core/db";
import { assets, mediaObjects, mediaUploads } from "@/core/media/schema";
import { actorString, defineOrchestratedService, ServiceError, type Tx } from "@/core/service";
import { boundStorage } from "@/adapters/storage";
import { defineMediaService as defineService } from "../guarded-service";
import { lockContactIdentityForRead } from "@/core/contacts/identity-lock";
import { originalUploadContact, assertOriginalUploadWritable } from "../upload-ownership";
import { declareOriginalMultipartPartBodies } from "../multipart/multipart-part-bodies";
import {
  claimOriginalPartIssuance,
  finishUnattemptedPartIssuance,
  issueOriginalMultipartPart,
} from "../multipart/multipart-part-issuance";
import { transferDigest } from "../transfer/transfer-proof";
import { withOriginalMultipartInvocation } from "../provider-callers";
import {
  reserveMultipart,
  createOriginalMultipart,
  originalMultipartParts,
  lockMultipartUpload,
} from "../multipart/multipart-operations";
import { storageKey, type MultipartPart } from "@/adapters/storage/types";
import {
  expectedKind,
  MEDIA_LIMITS,
  PROXY_UPLOAD_LIMIT,
  type MediaKind,
} from "@/core/media/validation";
import {
  MAX_MULTIPART_PARTS,
  MULTIPART_PART_BYTES,
  UPLOAD_TTL_MS,
  checkCaptureUpload,
  mediaMetadataSchema,
  provenanceSchema,
  requireUploadAccess,
  serviceValidation,
  sourceSchema,
  callVerifyCaptureUpload,
} from "./shared";

const uploadIntent = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1).max(255),
  bytes: z.number().int().positive().max(MEDIA_LIMITS.video),
  altText: z.string().max(500).optional(),
  source: sourceSchema.default("upload"),
  provenance: provenanceSchema,
  metadata: mediaMetadataSchema,
});

const beginUploadOutput = z.object({
  id: uuid,
  strategy: z.enum(["direct_multipart", "proxy"]),
  partSize: z.number().int().nullable(),
  partCount: z.number().int().nullable(),
  expiresAt: timestamp,
});

export const beginUploadApply = defineService({
  name: "media.beginUploadApply",
  summary: "Reserve original ownership and physical intent before storage work.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  input: uploadIntent.extend({
    key: z.string().min(1),
    strategy: z.enum(["direct_multipart", "proxy"]),
    binding: z
      .object({
        kind: z.enum(["s3", "local", "replit"]),
        namespace: z.string().regex(/^[a-f0-9]{64}$/),
        location: z.record(z.string(), z.string()),
      })
      .optional(),
  }),
  auditInputFields: ["strategy"],
  output: beginUploadOutput.extend({ operationId: uuid.nullable() }),
  handler: async (input, ctx) => {
    await lockContactIdentityForRead(ctx.tx);
    await checkCaptureUpload(ctx.tx, ctx.actor, input.provenance);
    const uploadedBy = input.provenance.captureToken
      ? `capture:${input.provenance.captureToken}`
      : actorString(ctx.actor);
    const ownerContactId = await originalUploadContact(ctx.tx, uploadedBy);
    await assertOriginalUploadWritable(ctx.tx, ownerContactId, uploadedBy);
    const originalReservationId = randomUUID();
    const [session] = await ctx.tx
      .insert(mediaUploads)
      .values({
        originalReservationId,
        strategy: input.strategy,
        storageKey: input.key,
        filename: input.filename,
        declaredMime: input.contentType,
        expectedBytes: input.bytes,
        ownerContactId,
        uploadedBy,
        source: input.provenance.captureToken ? "capture" : input.source,
        provenance: input.provenance,
        mediaMetadata: input.metadata,
        expiresAt: new Date(Date.now() + UPLOAD_TTL_MS),
      })
      .returning();
    await ctx.tx.insert(mediaObjects).values({
      reservationId: originalReservationId,
      key: input.key,
      uploadId: session!.id,
      role: "staged",
      state: "pending",
      contentType: input.contentType,
      ownerContactId,
    });
    if (input.strategy === "direct_multipart" && !input.binding)
      throw new ServiceError("conflict", "Direct uploads require their original storage binding.");
    const operationId =
      input.strategy === "direct_multipart"
        ? await reserveMultipart(ctx, session!, input.binding!)
        : null;
    ctx.setSubject("mediaUpload", session!.id);
    return {
      id: session!.id,
      strategy: input.strategy,
      partSize: input.strategy === "direct_multipart" ? MULTIPART_PART_BYTES : null,
      partCount:
        input.strategy === "direct_multipart"
          ? Math.ceil(input.bytes / MULTIPART_PART_BYTES)
          : null,
      expiresAt: session!.expiresAt,
      operationId,
    };
  },
});

/** Reserve a durable upload and choose the capability the active adapter has. */
export const beginUpload = defineOrchestratedService({
  name: "media.beginUpload",
  summary: "Reserve a resumable direct upload or bounded proxy fallback.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: uploadIntent,
  output: beginUploadOutput,
  handler: async (input, actor) =>
    withOriginalMultipartInvocation(async () => {
      await callVerifyCaptureUpload(
        {
          captureToken: input.provenance.captureToken,
          captureSessionId: input.provenance.captureSessionId,
        },
        actor,
      );
      let kind: MediaKind;
      try {
        kind = expectedKind(input.filename, input.contentType);
      } catch (error) {
        return serviceValidation(error);
      }
      if (/[\u0000-\u001f/\\]/.test(input.filename)) {
        throw new ServiceError("validation", "The filename contains unsafe characters.");
      }
      if (input.bytes > MEDIA_LIMITS[kind]) {
        throw new ServiceError(
          "validation",
          `That ${kind} file is larger than ${Math.floor(MEDIA_LIMITS[kind] / 1024 / 1024)} MB.`,
        );
      }

      const { store, binding } = await boundStorage();
      const strategy = store.directMultipart ? ("direct_multipart" as const) : ("proxy" as const);
      if (strategy === "proxy" && input.bytes > PROXY_UPLOAD_LIMIT) {
        throw new ServiceError(
          "validation",
          "This storage accepts files up to 25 MB through its upload proxy. Choose a smaller file or ask the site owner about support for larger uploads.",
        );
      }

      const key = storageKey(input.filename, new Date(), randomUUID());
      const reserved = await beginUploadApply.call(
        {
          ...input,
          key,
          strategy,
          binding,
        },
        actor,
      );
      if (reserved.operationId) await createOriginalMultipart(reserved.id, reserved.operationId);
      const { operationId: _, ...result } = reserved;
      return result;
    }),
});

export async function uploadSession(tx: Tx, id: string) {
  const [session] = await tx.select().from(mediaUploads).where(eq(mediaUploads.id, id)).limit(1);
  return session;
}

export async function lockedUploadSession(tx: Tx, id: string) {
  const [session] = await tx
    .select()
    .from(mediaUploads)
    .where(eq(mediaUploads.id, id))
    .limit(1)
    .for("update");
  return session;
}

export async function assetForCompletedUpload(tx: Tx, session: typeof mediaUploads.$inferSelect) {
  if (!session.assetId) return undefined;
  const [asset] = await tx.select().from(assets).where(eq(assets.id, session.assetId)).limit(1);
  return asset;
}

const uploadStatusOutput = z.object({
  id: uuid,
  strategy: z.enum(["direct_multipart", "proxy"]),
  state: z.enum([
    "created",
    "uploading",
    "uploaded",
    "processing",
    "complete",
    "failed",
    "aborted",
    "expired",
  ]),
  filename: z.string(),
  contentType: z.string(),
  expectedBytes: z.number(),
  partSize: z.number().int().nullable(),
  partCount: z.number().int().nullable(),
  parts: listed(
    z.object({
      partNumber: z.number().int(),
      etag: z.string(),
      bytes: z.number().optional(),
      checksumSha256: z
        .string()
        .regex(/^[A-Za-z0-9+/]{43}=$/)
        .optional(),
    }),
  ),
  assetId: uuid.nullable(),
  failureReason: z.string().nullable(),
  expiresAt: timestamp,
  storageKey: z.string(),
  providerUploadId: z.string().nullable(),
});

export const uploadStatusSource = defineService({
  name: "media.uploadStatusSource",
  summary: "Authorize and snapshot an upload reservation before listing provider parts.",
  kind: "query",
  permission: "public",
  external: false,
  input: z.object({ id: z.string().uuid() }),
  output: uploadStatusOutput.omit({ parts: true }),
  handler: async (input, ctx) => {
    const session = await uploadSession(ctx.tx, input.id);
    if (!session) throw new ServiceError("not_found", "That upload is not here.");
    requireUploadAccess(ctx.actor, session.uploadedBy);
    return {
      id: session.id,
      strategy: session.strategy,
      state: session.state,
      filename: session.filename,
      contentType: session.declaredMime,
      expectedBytes: session.expectedBytes,
      partSize: session.strategy === "direct_multipart" ? MULTIPART_PART_BYTES : null,
      partCount:
        session.strategy === "direct_multipart"
          ? Math.ceil(session.expectedBytes / MULTIPART_PART_BYTES)
          : null,
      assetId: session.assetId,
      failureReason: session.failureReason,
      expiresAt: session.expiresAt,
      storageKey: session.storageKey,
      providerUploadId: session.providerUploadId,
    };
  },
});

export const uploadStatus = defineOrchestratedService({
  name: "media.uploadStatus",
  summary: "Report durable progress for an interrupted upload.",
  kind: "query",
  permission: "public",
  input: z.object({ id: z.string().uuid() }),
  output: uploadStatusOutput.omit({ storageKey: true, providerUploadId: true }),
  handler: async (input, actor) => {
    const session = await uploadStatusSource.call(input, actor);
    let parts: MultipartPart[] = [];
    if (
      session.strategy === "direct_multipart" &&
      session.providerUploadId &&
      !["complete", "failed", "aborted", "expired"].includes(session.state)
    ) {
      parts = await originalMultipartParts(input.id);
    }
    return {
      id: session.id,
      strategy: session.strategy,
      state: session.state,
      filename: session.filename,
      contentType: session.contentType,
      expectedBytes: session.expectedBytes,
      partSize: session.partSize,
      partCount: session.partCount,
      parts,
      assetId: session.assetId,
      failureReason: session.failureReason,
      expiresAt: session.expiresAt,
    };
  },
});

export const declareUploadParts = defineService({
  name: "media.declareUploadParts",
  summary: "Bind the complete selected file's part sizes and checksums to its original upload.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  auditInputFields: ["id"],
  input: z.object({
    id: uuid,
    parts: z
      .array(
        z.object({
          partNumber: z.number().int().min(1).max(MAX_MULTIPART_PARTS),
          bytes: z.number().int().positive().max(MULTIPART_PART_BYTES),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
        }),
      )
      .min(1)
      .max(MAX_MULTIPART_PARTS),
  }),
  output: z.object({
    declarationId: uuid,
    digest: z.string().regex(/^[a-f0-9]{64}$/),
    partCount: z.number().int().positive(),
  }),
  handler: async (input, ctx) => {
    const session = await uploadSession(ctx.tx, input.id);
    if (!session || session.strategy !== "direct_multipart")
      throw new ServiceError("not_found", "That direct upload is not here.");
    requireUploadAccess(ctx.actor, session.uploadedBy);
    const manifest = await declareOriginalMultipartPartBodies(ctx, input.id, input.parts);
    ctx.setSubject("mediaUpload", input.id);
    return {
      declarationId: manifest.id,
      digest: transferDigest(manifest),
      partCount: manifest.parts.length,
    };
  },
});

export const signUploadClaim = defineService({
  name: "media.signUploadClaim",
  summary: "Mark a direct upload as accepting parts before signing provider URLs.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  input: z.object({
    id: z.string().uuid(),
    partNumbers: z.array(z.number().int().min(1).max(MAX_MULTIPART_PARTS)).min(1).max(25),
  }),
  output: z.object({
    storageKey: z.string(),
    providerUploadId: z.string(),
    expiresAt: timestamp,
    partNumbers: z.array(z.number().int()),
    issuances: z.array(z.object({ operationId: uuid, partNumber: z.number().int() })),
  }),
  handler: async (input, ctx) => {
    await assertDurableMultipartPartIssuance(ctx.tx);
    const { upload: session, resource } = await lockMultipartUpload(ctx.tx, input.id);
    if (!session || session.strategy !== "direct_multipart") {
      throw new ServiceError("not_found", "That direct upload is not here.");
    }
    requireUploadAccess(ctx.actor, session.uploadedBy);
    await assertOriginalUploadWritable(ctx.tx, session.ownerContactId, session.uploadedBy);
    if (resource.state !== "open")
      throw new ServiceError(
        "conflict",
        "The original multipart upload no longer accepts new part signatures.",
      );
    if (session.expiresAt <= new Date()) {
      throw new ServiceError("conflict", "That upload reservation has expired.");
    }
    if (!["created", "uploading"].includes(session.state)) {
      throw new ServiceError("conflict", "That upload is no longer accepting parts.");
    }
    if (!session.providerUploadId) {
      throw new ServiceError("conflict", "Direct uploads are unavailable.");
    }
    const partCount = Math.ceil(session.expectedBytes / MULTIPART_PART_BYTES);
    const partNumbers = [...new Set(input.partNumbers)].sort((a, b) => a - b);
    if (partNumbers.some((part) => part > partCount)) {
      throw new ServiceError("validation", "A requested upload part is outside the file.");
    }
    await assertDurableMultipartPartIssuance(ctx.tx);
    // A metadata-only upload birth never bypasses the exact resource key fence.
    await (
      await import("../originals/original-key-tombstone")
    ).assertOriginalKeyCreator(ctx.tx, {
      namespace: resource.namespace,
      key: resource.key,
      role: "multipart_part",
    });
    const issuances: Array<{ operationId: string; partNumber: number }> = [];
    for (const partNumber of partNumbers)
      issuances.push(await claimOriginalPartIssuance(ctx, session.id, partNumber));
    if (session.state === "created") {
      await ctx.tx
        .update(mediaUploads)
        .set({ state: "uploading", updatedAt: new Date() })
        .where(eq(mediaUploads.id, session.id));
    }
    ctx.setSubject("mediaUpload", session.id);
    return {
      storageKey: session.storageKey,
      providerUploadId: session.providerUploadId,
      expiresAt: session.expiresAt,
      partNumbers,
      issuances,
    };
  },
});

export const signUploadParts = defineOrchestratedService({
  name: "media.signUploadParts",
  summary: "Sign a bounded set of direct multipart upload requests.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({
    id: z.string().uuid(),
    partNumbers: z.array(z.number().int().min(1).max(MAX_MULTIPART_PARTS)).min(1).max(25),
  }),
  output: z.object({
    parts: listed(
      z.object({
        partNumber: z.number().int(),
        url: z.string(),
        method: z.literal("PUT"),
        headers: z.record(z.string(), z.string()),
      }),
    ),
    expiresAt: timestamp,
  }),
  handler: async (input, actor) =>
    withOriginalMultipartInvocation(async () => {
      const claimed = await signUploadClaim.call(input, actor);
      try {
        await db().transaction(async (tx) => {
          await assertDurableMultipartPartIssuance(tx);
          const { resource } = await lockMultipartUpload(tx, input.id);
          await (
            await import("../originals/original-key-tombstone")
          ).assertOriginalKeyCreator(tx, {
            namespace: resource.namespace,
            key: resource.key,
            role: "multipart_part",
          });
        });
      } catch (error) {
        await Promise.allSettled(
          claimed.issuances.map((issuance) => finishUnattemptedPartIssuance(issuance.operationId)),
        );
        throw error;
      }
      // Every genuine local signer must settle before the owning invocation
      // closes, including siblings when one attempt fails. No orphan promises.
      const results = await Promise.allSettled(
          claimed.issuances.map((issuance) =>
            issueOriginalMultipartPart(input.id, issuance.operationId, actor),
          ),
        ),
        signed: Array<Awaited<ReturnType<typeof issueOriginalMultipartPart>>> = [],
        failures: unknown[] = [];
      for (const result of results)
        if (result.status === "fulfilled") signed.push(result.value);
        else failures.push(result.reason);
      if (failures.length)
        throw new AggregateError(
          failures,
          "Original upload link attempts are retained. Keep the upload for recovery before trying again.",
        );
      return {
        parts: signed,
        expiresAt: new Date(Math.min(...signed.map((part) => part.expiresAt.getTime()))),
      };
    }),
});

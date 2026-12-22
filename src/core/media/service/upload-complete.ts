// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { eq } from "drizzle-orm";
import {
  discardUnwrittenProxyReservation,
  originalStoredObject,
  objectKeyDigest,
} from "../writes/write-ledger";
import { deleteWithReceipt } from "../delete-with-receipt";
import { okResult, uuid } from "@/core/contract";
import { mediaObjects, mediaUploads } from "@/core/media/schema";
import { defineOrchestratedService, permits, ServiceError } from "@/core/service";
import { defineMediaService as defineService } from "../guarded-service";
import { withOriginalMultipartInvocation } from "../provider-callers";
import {
  originalMultipartRetirementAdmission,
  sealOriginalMultipartRetirement,
} from "../multipart/multipart-retirement-certificate";
import {
  claimMultipartComplete,
  completeOriginalMultipart,
  adoptCompletedMultipart,
  claimMultipartAbort,
  abortOriginalMultipart,
} from "../multipart/multipart-operations";
import {
  MediaValidationError,
  SIGNATURE_BYTES,
  mediaSignatureSample,
  validateMediaFile,
} from "@/core/media/validation";
import { assetForCompletedUpload, lockedUploadSession, uploadSession } from "./upload-session";
import {
  MAX_MULTIPART_PARTS,
  MULTIPART_PART_BYTES,
  assetRow,
  completeUploadResult,
  loadWatermarkMark,
  mediaMetadataSchema,
  prepareDerivedObjects,
  provenanceSchema,
  requireLiveCaptureToken,
  requireUploadAccess,
  scanStoredAndHash,
  serviceValidation,
  sourceSchema,
} from "./shared";
import { applyStoredOriginal } from "./upload-proxy";

export const failDirectUpload = defineService({
  name: "media.failDirectUpload",
  summary: "Record that a direct upload failed validation after provider work.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  input: z.object({
    id: z.string().uuid(),
    storageKey: z.string().min(1),
    message: z.string().min(1).max(500),
  }),
  output: z.object({ ok: z.literal(false), message: z.string() }),
  handler: async (input, ctx) => {
    const session = await lockedUploadSession(ctx.tx, input.id);
    if (!session) throw new ServiceError("not_found", "That upload is not here.");
    requireUploadAccess(ctx.actor, session.uploadedBy);
    if (session.state === "failed") {
      return {
        ok: false as const,
        message: session.failureReason ?? input.message,
      };
    }
    if (session.state === "complete") {
      throw new ServiceError("conflict", "That upload already became a library file.");
    }
    // Only the receipt-backed cleanup may remove physical ownership. A failed
    // validation result never asserts that a DELETE actually completed.
    await ctx.tx
      .update(mediaUploads)
      .set({ state: "failed", failureReason: input.message, updatedAt: new Date() })
      .where(eq(mediaUploads.id, session.id));
    ctx.setSubject("mediaUpload", session.id);
    return { ok: false as const, message: input.message };
  },
});

export const applyCaptureComplete = defineService({
  name: "media.applyCaptureComplete",
  summary: "Hold a finished direct upload on a capture session and close the reservation.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  input: z.object({
    uploadId: z.string().uuid(),
    token: z.string().optional(),
    sessionId: z.string().uuid().optional(),
    filename: z.string().min(1).max(255),
    contentType: z.string().min(1).max(255),
    key: z.string().min(1),
    bytes: z.number().int().positive(),
    checksumSha256: z.string().length(64).optional(),
    detectedMime: z.string().min(1),
  }),
  output: completeUploadResult,
  handler: async (input, ctx) => {
    // Staging runs as the platform, so the caller's capability is proved
    // here: a live token, or media authority for a session id (C11.10).
    if (input.token) {
      await requireLiveCaptureToken(ctx.tx, input.token);
    } else if (!permits(ctx.actor, "scoped", "media.stageCompletedUpload", "mutation")) {
      throw new ServiceError("permission", "Use an upload link or an authorized media account.");
    }
    const { stageCompletedUpload } = await import("../capture");
    await ctx.callAsSystem(stageCompletedUpload, {
      uploadId: input.uploadId,
      token: input.token,
      sessionId: input.sessionId,
      filename: input.filename,
      contentType: input.contentType,
      key: input.key,
      bytes: input.bytes,
      checksumSha256: input.checksumSha256,
    });
    await ctx.tx
      .update(mediaUploads)
      .set({
        state: "complete",
        detectedMime: input.detectedMime,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(mediaUploads.id, input.uploadId));
    return { ok: true as const, asset: null };
  },
});

const multipartPartSchema = z.object({
  partNumber: z.number().int().min(1).max(MAX_MULTIPART_PARTS),
  etag: z.string().trim().min(1).max(256),
});

export const completeUploadSource = defineService({
  name: "media.completeUploadSource",
  summary: "Authorize a direct upload before assembling and scanning stored bytes.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  auditInputFields: ["id"],
  input: z.object({
    id: z.string().uuid(),
    parts: z.array(multipartPartSchema).min(1).max(MAX_MULTIPART_PARTS),
  }),
  output: z.union([
    z.object({ kind: z.literal("done"), result: completeUploadResult }),
    z.object({
      kind: z.literal("open"),
      id: uuid,
      storageKey: z.string(),
      filename: z.string(),
      declaredMime: z.string(),
      expectedBytes: z.number(),
      providerUploadId: z.string(),
      source: sourceSchema,
      provenance: provenanceSchema,
      metadata: mediaMetadataSchema,
      parts: z.array(multipartPartSchema),
      operationId: uuid,
      recoverOnly: z.boolean(),
    }),
  ]),
  handler: async (input, ctx) => {
    const session = await uploadSession(ctx.tx, input.id);
    if (!session || session.strategy !== "direct_multipart") {
      throw new ServiceError("not_found", "That direct upload is not here.");
    }
    requireUploadAccess(ctx.actor, session.uploadedBy);
    if (session.state === "complete") {
      const asset = await assetForCompletedUpload(ctx.tx, session);
      if (asset) return { kind: "done" as const, result: { ok: true as const, asset } };
      const provenance = session.provenance as { captureToken?: string; captureSessionId?: string };
      if (provenance.captureToken || provenance.captureSessionId) {
        return { kind: "done" as const, result: { ok: true as const, asset: null } };
      }
      throw new ServiceError(
        "conflict",
        "That upload completed without a recoverable asset record.",
      );
    }
    if (session.state === "failed") {
      return {
        kind: "done" as const,
        result: {
          ok: false as const,
          message: session.failureReason ?? "That upload failed validation.",
        },
      };
    }
    if (session.expiresAt <= new Date()) {
      throw new ServiceError("conflict", "That upload reservation has expired.");
    }
    if (!["created", "uploading", "processing"].includes(session.state)) {
      throw new ServiceError("conflict", "That upload cannot be completed again.");
    }
    if (!session.providerUploadId) {
      throw new ServiceError("conflict", "Direct uploads are unavailable.");
    }
    const expectedParts = Math.ceil(session.expectedBytes / MULTIPART_PART_BYTES);
    const parts = [...input.parts].sort((a, b) => a.partNumber - b.partNumber);
    if (
      parts.length !== expectedParts ||
      parts.some((part, index) => part.partNumber !== index + 1)
    ) {
      throw new ServiceError(
        "validation",
        `This file requires exactly ${expectedParts} ordered upload parts.`,
      );
    }
    const claim = await claimMultipartComplete(ctx, session.id, parts);
    return {
      kind: "open" as const,
      id: session.id,
      storageKey: session.storageKey,
      filename: session.filename,
      declaredMime: session.declaredMime,
      expectedBytes: session.expectedBytes,
      providerUploadId: session.providerUploadId,
      source: session.source,
      provenance: session.provenance as z.output<typeof provenanceSchema>,
      metadata: session.mediaMetadata as z.output<typeof mediaMetadataSchema>,
      parts,
      ...claim,
    };
  },
});

export const completeUpload = defineOrchestratedService({
  name: "media.completeUpload",
  summary: "Assemble, validate, scan, and register a direct upload.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({
    id: z.string().uuid(),
    parts: z.array(multipartPartSchema).min(1).max(MAX_MULTIPART_PARTS),
    altText: z.string().max(500).optional(),
  }),
  output: completeUploadResult,
  handler: async (input, actor) =>
    withOriginalMultipartInvocation(async () => {
      const source = await completeUploadSource.call({ id: input.id, parts: input.parts }, actor);
      if (source.kind === "done") return source.result;
      const captured = await completeOriginalMultipart(
        source.id,
        source.operationId,
        source.recoverOnly,
      );
      const completed = await captured.store.head(source.storageKey);
      if (!completed)
        throw new ServiceError(
          "conflict",
          "The original completed object is not available for validation.",
        );
      const fail = async (message: string) => {
        await adoptCompletedMultipart(source.id, source.operationId, null, completed.bytes, false);
        await deleteWithReceipt(source.storageKey, captured).catch(() => undefined);
        return failDirectUpload.call(
          { id: source.id, storageKey: source.storageKey, message },
          actor,
        );
      };
      if (completed.bytes !== source.expectedBytes) {
        return fail(
          `The object store received ${completed.bytes} bytes; ${source.expectedBytes} were expected.`,
        );
      }

      const prefix = await captured.store.readRange(source.storageKey, 0, SIGNATURE_BYTES - 1);
      const suffixStart = Math.max(0, completed.bytes - SIGNATURE_BYTES);
      const suffix =
        suffixStart > 0
          ? await captured.store.readRange(source.storageKey, suffixStart, completed.bytes - 1)
          : undefined;
      try {
        const validated = validateMediaFile({
          filename: source.filename,
          declaredMime: source.declaredMime,
          bytes: completed.bytes,
          prefix: mediaSignatureSample(prefix ?? new Uint8Array(), suffix ?? new Uint8Array()),
        });
        const verified = await scanStoredAndHash(
          source.storageKey,
          source.filename,
          validated.mime,
          completed.bytes,
          captured.store,
        );
        await adoptCompletedMultipart(
          source.id,
          source.operationId,
          verified.checksumSha256,
          completed.bytes,
        );
        const provenance = source.provenance;
        if (provenance.captureToken || provenance.captureSessionId) {
          return applyCaptureComplete.call(
            {
              uploadId: source.id,
              token: provenance.captureToken,
              sessionId: provenance.captureSessionId,
              filename: source.filename,
              contentType: validated.mime,
              key: source.storageKey,
              bytes: completed.bytes,
              checksumSha256: verified.checksumSha256,
              detectedMime: validated.mime,
            },
            actor,
          );
        }
        const prepared = await prepareDerivedObjects(
          {
            key: source.storageKey,
            kind: validated.kind,
            scan: verified.scan,
            uploadId: source.id,
          },
          await loadWatermarkMark(captured.store),
          actor,
          captured,
        );
        const asset = await applyStoredOriginal.call(
          {
            filename: source.filename,
            mime: validated.mime,
            kind: validated.kind,
            bytes: completed.bytes,
            key: source.storageKey,
            altText: input.altText,
            source: source.source,
            provenance,
            metadata: source.metadata,
            scan: verified.scan,
            checksumSha256: verified.checksumSha256,
            uploadId: source.id,
            method: "direct_multipart",
            variants: prepared.variants,
            trackedKeys: prepared.trackedKeys,
            width: prepared.facts?.width ?? null,
            height: prepared.facts?.height ?? null,
          },
          actor,
        );
        return { ok: true as const, asset };
      } catch (error) {
        if (error instanceof MediaValidationError) {
          return fail(error.message);
        }
        throw error;
      }
    }),
});

export const registerStoredOriginal = defineOrchestratedService({
  name: "media.registerStoredOriginal",
  summary: "Turn an already-stored original into a library Asset.",
  kind: "mutation",
  permission: "system",
  writeClass: "write",
  input: z.object({
    key: z.string().min(1).max(500),
    filename: z.string().min(1).max(255),
    contentType: z.string().min(1).max(255),
    bytes: z.number().int().positive(),
    altText: z.string().max(500).optional(),
    source: sourceSchema.default("capture"),
    provenance: provenanceSchema,
    metadata: mediaMetadataSchema,
    checksumSha256: z.string().length(64).optional(),
  }),
  output: assetRow,
  handler: async (input, actor) => {
    const captured = await originalStoredObject(input.key);
    if (
      input.bytes !== captured.receipt.bytes ||
      (input.checksumSha256 && input.checksumSha256 !== captured.receipt.sha256)
    )
      throw new ServiceError(
        "conflict",
        "The staged metadata does not match its original accepted byte witness.",
      );
    const head = await captured.store.head(captured.key);
    if (!head) throw new ServiceError("not_found", "The staged file is gone.");
    if (head.bytes !== captured.receipt.bytes)
      throw new ServiceError("conflict", "The original staged object has different bytes.");
    const prefix = await captured.store.readRange(captured.key, 0, SIGNATURE_BYTES - 1);
    const suffixStart = Math.max(0, input.bytes - SIGNATURE_BYTES);
    const suffix =
      suffixStart > 0
        ? await captured.store.readRange(captured.key, suffixStart, input.bytes - 1)
        : undefined;
    try {
      const validated = validateMediaFile({
        filename: input.filename,
        declaredMime: input.contentType,
        bytes: input.bytes,
        prefix: mediaSignatureSample(prefix ?? new Uint8Array(), suffix ?? new Uint8Array()),
      });
      const verified = await scanStoredAndHash(
        captured.key,
        input.filename,
        validated.mime,
        input.bytes,
        captured.store,
      );
      if (verified.checksumSha256 !== captured.receipt.sha256)
        throw new ServiceError("conflict", "The original staged object's SHA-256 changed.");
      const prepared = await prepareDerivedObjects(
        {
          key: input.key,
          physicalKey: captured.key,
          kind: validated.kind,
          scan: verified.scan,
        },
        await loadWatermarkMark(captured.store),
        actor,
        captured,
      );
      return applyStoredOriginal.call(
        {
          filename: input.filename,
          mime: validated.mime,
          kind: validated.kind,
          bytes: input.bytes,
          key: input.key,
          altText: input.altText,
          source: input.source,
          provenance: input.provenance,
          metadata: input.metadata,
          scan: verified.scan,
          checksumSha256: input.checksumSha256 ?? verified.checksumSha256,
          method: "proxy",
          variants: prepared.variants,
          trackedKeys: prepared.trackedKeys,
          width: prepared.facts?.width ?? null,
          height: prepared.facts?.height ?? null,
        },
        actor,
      );
    } catch (error) {
      return serviceValidation(error);
    }
  },
});

export const abortUploadClaim = defineService({
  name: "media.abortUploadClaim",
  summary: "Mark an unfinished upload aborted before deleting provider bytes.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  input: z.object({ id: z.string().uuid() }),
  output: z.object({
    alreadyTerminal: z.boolean(),
    storageKey: z.string(),
    providerUploadId: z.string().nullable(),
    operationId: uuid.nullable(),
  }),
  handler: async (input, ctx) => {
    const session = await uploadSession(ctx.tx, input.id);
    if (!session) throw new ServiceError("not_found", "That upload is not here.");
    requireUploadAccess(ctx.actor, session.uploadedBy);
    if (session.state === "complete") {
      return {
        alreadyTerminal: true,
        storageKey: session.storageKey,
        providerUploadId: session.providerUploadId,
        operationId: null,
      };
    }
    if (session.strategy === "direct_multipart") {
      const claim = await claimMultipartAbort(ctx, session.id);
      return {
        alreadyTerminal: claim.terminal,
        storageKey: session.storageKey,
        providerUploadId: session.providerUploadId,
        operationId: claim.terminal ? null : claim.operationId,
      };
    }
    await ctx.tx
      .update(mediaUploads)
      .set({ state: "aborted", completedAt: new Date(), updatedAt: new Date() })
      .where(eq(mediaUploads.id, session.id));
    ctx.setSubject("mediaUpload", session.id);
    return {
      alreadyTerminal: false,
      storageKey: session.storageKey,
      providerUploadId: session.providerUploadId,
      operationId: null,
    };
  },
});

export const abortUploadApply = defineService({
  name: "media.abortUploadApply",
  summary: "Drop the staged object ledger after provider bytes are gone.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  input: z.object({
    id: z.string().uuid(),
    storageKey: z.string().min(1),
    retirementAdmission: originalMultipartRetirementAdmission.optional(),
  }),
  output: okResult,
  handler: async (input, ctx) => {
    const remaining = await ctx.tx
      .select({ key: mediaObjects.key })
      .from(mediaObjects)
      .where(eq(mediaObjects.key, input.storageKey))
      .limit(1);
    if (remaining.length)
      throw new ServiceError(
        "conflict",
        "The upload is stopped, but its original storage cleanup still needs recovery.",
      );
    if (input.retirementAdmission) {
      if (
        input.retirementAdmission.uploadId !== input.id ||
        input.retirementAdmission.keyDigest !== objectKeyDigest(input.storageKey)
      )
        throw new ServiceError(
          "conflict",
          "Keep the exact original upload retirement receipt for review.",
        );
      await ctx.callAsSystem(sealOriginalMultipartRetirement, input.retirementAdmission);
    }
    ctx.setSubject("mediaUpload", input.id);
    return { ok: true };
  },
});

export const abortUpload = defineOrchestratedService({
  name: "media.abortUpload",
  summary: "Abort an unfinished upload and remove its staged bytes.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: z.object({ id: z.string().uuid() }),
  output: okResult,
  handler: async (input, actor) =>
    withOriginalMultipartInvocation(async () => {
      const claimed = await abortUploadClaim.call(input, actor);
      if (claimed.alreadyTerminal) return { ok: true };
      if (claimed.operationId) {
        const retirementAdmission = await abortOriginalMultipart(input.id, claimed.operationId);
        return abortUploadApply.call(
          { id: input.id, storageKey: claimed.storageKey, retirementAdmission },
          actor,
        );
      }
      if (claimed.providerUploadId)
        throw new ServiceError(
          "conflict",
          "Confirm this multipart upload's original storage resource before aborting it.",
        );
      if (
        !(await discardUnwrittenProxyReservation(input.id, claimed.storageKey)) &&
        !(await deleteWithReceipt(claimed.storageKey))
      )
        throw new ServiceError(
          "conflict",
          "The upload is stopped, but its original storage operation remains unresolved.",
        );
      return abortUploadApply.call({ id: input.id, storageKey: claimed.storageKey }, actor);
    }),
});

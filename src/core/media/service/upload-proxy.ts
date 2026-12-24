// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { eq } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { uuid } from "@/core/contract";
import { assets, mediaObjects, mediaUploads } from "@/core/media/schema";
import { defineOrchestratedService, permits, ServiceError } from "@/core/service";
import { storage } from "@/adapters/storage";
import { defineMediaService as defineService } from "../guarded-service";
import { lockContactIdentityForRead } from "@/core/contacts/identity-lock";
import { assertOriginalUploadWritable } from "../upload-ownership";
import { storageKey } from "@/adapters/storage/types";
import {
  PROXY_UPLOAD_LIMIT,
  SIGNATURE_BYTES,
  mediaSignatureSample,
  validateMediaFile,
} from "@/core/media/validation";
import {
  acceptPreparedImportMedia,
  importMediaNote,
  importMediaReceiptSchema,
  verifyPreparedImportMedia,
} from "@/core/import/media-receipts";
import {
  assetRow,
  checkCaptureUpload,
  insertPreparedAsset,
  loadWatermarkMark,
  mediaMetadataSchema,
  prepareDerivedObjects,
  provenanceSchema,
  putTrackedObject,
  requireLiveCaptureToken,
  requireUploadAccess,
  reserveProxyObject,
  safeProvenance,
  scanBytes,
  serviceValidation,
  sourceSchema,
  callVerifyCaptureUpload,
} from "./shared";
import { lockedUploadSession } from "./upload-session";

const proxyUploadInput = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1).max(255),
  bytes: z.instanceof(Uint8Array),
  altText: z.string().max(500).optional(),
  uploadId: z.string().uuid().optional(),
  importReceipt: importMediaReceiptSchema.optional(),
  source: sourceSchema.default("upload"),
  provenance: provenanceSchema,
  metadata: mediaMetadataSchema,
});

export const claimProxyUpload = defineService({
  name: "media.claimProxyUpload",
  summary: "Authorize a proxied upload reservation before scanner and storage work.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  input: z.object({
    uploadId: z.string().uuid(),
    filename: z.string().min(1).max(255),
    bytes: z.number().int().positive(),
  }),
  output: z.object({
    key: z.string(),
    uploadId: uuid,
    asset: assetRow.nullable(),
  }),
  handler: async (input, ctx) => {
    const [session] = await ctx.tx
      .select()
      .from(mediaUploads)
      .where(eq(mediaUploads.id, input.uploadId))
      .limit(1)
      .for("update");
    if (!session || session.strategy !== "proxy") {
      throw new ServiceError("not_found", "That upload is not here.");
    }
    requireUploadAccess(ctx.actor, session.uploadedBy);
    if (session.state === "complete" && session.assetId) {
      const [asset] = await ctx.tx
        .select()
        .from(assets)
        .where(eq(assets.id, session.assetId))
        .limit(1);
      if (asset) {
        return { key: session.storageKey, uploadId: session.id, asset };
      }
    }
    if (session.expiresAt <= new Date()) {
      throw new ServiceError("conflict", "That upload reservation has expired.");
    }
    if (!["created", "processing"].includes(session.state)) {
      throw new ServiceError("conflict", "That upload is no longer accepting bytes.");
    }
    if (session.filename !== input.filename || session.expectedBytes !== input.bytes) {
      throw new ServiceError(
        "validation",
        "The selected file no longer matches the upload reservation.",
      );
    }
    if (session.state === "created") {
      await ctx.tx
        .update(mediaUploads)
        .set({ state: "processing", updatedAt: new Date() })
        .where(eq(mediaUploads.id, session.id));
    }
    return { key: session.storageKey, uploadId: session.id, asset: null };
  },
});

export const applyStoredOriginal = defineService({
  name: "media.applyStoredOriginal",
  summary: "Attach a scanned original and its derived objects as a library asset.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  input: z.object({
    filename: z.string().min(1).max(255),
    mime: z.string().min(1).max(255),
    kind: z.enum(["image", "video", "doc", "audio"]),
    bytes: z.number(),
    key: z.string().min(1),
    altText: z.string().max(500).optional(),
    source: sourceSchema,
    provenance: provenanceSchema,
    metadata: mediaMetadataSchema,
    scan: z.object({
      status: z.enum(["clean", "infected", "not_configured", "error"]),
      engine: z.string(),
      message: z.string().optional(),
    }),
    checksumSha256: z.string().min(1),
    uploadId: z.string().uuid().optional(),
    importReceipt: importMediaReceiptSchema.optional(),
    method: z.enum(["proxy", "direct_multipart"]),
    variants: z.unknown(),
    trackedKeys: z.array(z.string().min(1)).min(1).max(64),
    width: z.number().int().nullable().optional(),
    height: z.number().int().nullable().optional(),
  }),
  output: assetRow,
  handler: async (input, ctx) => {
    await lockContactIdentityForRead(ctx.tx);
    const [originalObject] = await ctx.tx
      .select({ owner: mediaObjects.ownerContactId })
      .from(mediaObjects)
      .where(eq(mediaObjects.key, input.key))
      .limit(1);
    await assertOriginalUploadWritable(ctx.tx, originalObject?.owner ?? null, null);
    if (input.importReceipt && input.uploadId)
      throw new ServiceError(
        "validation",
        "An import receipt uses its own source claim, not an upload-session claim.",
      );
    if (
      input.provenance.captureToken ||
      input.provenance.captureSessionId ||
      (!input.uploadId && ctx.actor.kind === "anonymous")
    ) {
      await checkCaptureUpload(ctx.tx, ctx.actor, input.provenance);
    }
    let provenance = input.provenance;
    if (input.uploadId) {
      const session = await lockedUploadSession(ctx.tx, input.uploadId);
      if (!session) throw new ServiceError("not_found", "That upload is not here.");
      requireUploadAccess(ctx.actor, session.uploadedBy);
      await assertOriginalUploadWritable(ctx.tx, session.ownerContactId, session.uploadedBy);
      // The reservation decides what the file is for: the proxy body cannot
      // turn a private form upload into a public library file, or back.
      const reserved = (session.provenance ?? {}) as { purpose?: "form" };
      provenance = { ...provenance, purpose: reserved.purpose };
      if (session.state === "complete" && session.assetId) {
        const [asset] = await ctx.tx
          .select()
          .from(assets)
          .where(eq(assets.id, session.assetId))
          .limit(1);
        if (asset) return asset;
      }
      if (ctx.actor.kind === "anonymous" && session.uploadedBy?.startsWith("capture:")) {
        await requireLiveCaptureToken(ctx.tx, session.uploadedBy.slice("capture:".length));
      }
      if (["aborted", "expired", "failed"].includes(session.state)) {
        throw new ServiceError("conflict", "That upload can no longer become a library file.");
      }
    }
    if (input.importReceipt) {
      if (
        input.source !== "import" ||
        provenance.purpose ||
        provenance.captureToken ||
        provenance.captureSessionId
      )
        throw new ServiceError(
          "validation",
          "An import receipt cannot attach a capture or private form upload.",
        );
      const accepted = await ctx.call(verifyPreparedImportMedia, {
        receipt: input.importReceipt,
        checksum: input.checksumSha256,
        bytes: input.bytes,
      });
      if (accepted.assetId) {
        const [existing] = await ctx.tx
          .select()
          .from(assets)
          .where(eq(assets.id, accepted.assetId))
          .limit(1);
        if (!existing) throw new ServiceError("conflict", "The accepted import asset is missing.");
        ctx.setSubject("asset", existing.id);
        return existing;
      }
      provenance = {
        ...provenance,
        note: importMediaNote(
          input.importReceipt.runId,
          input.importReceipt.previewDigest,
          input.importReceipt.key,
        ),
      };
    }
    const saved = await insertPreparedAsset(
      {
        filename: input.filename,
        mime: input.mime,
        kind: input.kind,
        bytes: input.bytes,
        key: input.key,
        altText: input.altText,
        source: input.source,
        provenance: safeProvenance(ctx, input.source, provenance, input.method),
        metadata: input.metadata,
        scan: input.scan,
        checksumSha256: input.checksumSha256,
        uploadId: input.uploadId,
      },
      {
        facts:
          input.width != null && input.height != null
            ? { width: input.width, height: input.height }
            : undefined,
        variants: input.variants ?? {},
        trackedKeys: input.trackedKeys,
      },
      ctx,
    );
    if (input.importReceipt)
      await ctx.call(acceptPreparedImportMedia, {
        receipt: input.importReceipt,
        assetId: saved.id,
      });
    return saved;
  },
});

export const uploadAsset = defineOrchestratedService({
  name: "media.upload",
  summary: "Validate and store a bounded proxied upload.",
  kind: "mutation",
  permission: "public",
  writeClass: "write",
  input: proxyUploadInput,
  output: assetRow,
  handler: async (input, actor) => {
    if (input.importReceipt) {
      if (!permits(actor, "scoped", "imports.commit", "mutation"))
        throw new ServiceError("permission", "This connection cannot commit imports.");
      if (
        input.uploadId ||
        input.source !== "import" ||
        input.provenance.purpose ||
        input.provenance.captureToken ||
        input.provenance.captureSessionId
      )
        throw new ServiceError(
          "validation",
          "An import receipt uses its own source claim, not a capture or upload-session claim.",
        );
    }
    if (actor.kind === "anonymous" && !input.uploadId && !input.provenance.captureToken) {
      throw new ServiceError("permission", "Sign in or use an upload link.");
    }
    if (input.provenance.captureToken || input.provenance.captureSessionId) {
      await callVerifyCaptureUpload(
        {
          captureToken: input.provenance.captureToken,
          captureSessionId: input.provenance.captureSessionId,
        },
        actor,
      );
    }
    const body = new Uint8Array(input.bytes);
    if (body.byteLength > PROXY_UPLOAD_LIMIT) {
      throw new ServiceError(
        "validation",
        "Files larger than 25 MB use the resumable direct-upload path.",
      );
    }
    try {
      const validated = validateMediaFile({
        filename: input.filename,
        declaredMime: input.contentType,
        bytes: body.byteLength,
        prefix: mediaSignatureSample(
          body.subarray(0, SIGNATURE_BYTES),
          body.byteLength > SIGNATURE_BYTES
            ? body.subarray(Math.max(SIGNATURE_BYTES, body.byteLength - SIGNATURE_BYTES))
            : new Uint8Array(),
        ),
      });
      let key = storageKey(input.filename, new Date(), randomUUID());
      let uploadId = input.uploadId;
      if (input.uploadId) {
        const claimed = await claimProxyUpload.call(
          {
            uploadId: input.uploadId,
            filename: input.filename,
            bytes: body.byteLength,
          },
          actor,
        );
        if (claimed.asset) return claimed.asset;
        key = claimed.key;
        uploadId = claimed.uploadId;
      } else {
        await reserveProxyObject.call(
          {
            key,
            contentType: validated.mime,
            bytes: body.byteLength,
            provenance: input.provenance,
          },
          actor,
        );
      }
      const scan = await scanBytes(body, input.filename, validated.mime);
      if (
        storage().id === "s3" &&
        storage().isPublic &&
        (scan.status === "infected" || scan.status === "error")
      ) {
        throw new ServiceError(
          "validation",
          "The scanner did not clear this file, and public storage cannot quarantine it safely.",
        );
      }
      await putTrackedObject(
        {
          key,
          body,
          contentType: validated.mime,
          role: "original",
          uploadId,
          requiresReservation: true,
        },
        actor,
      );
      const prepared = await prepareDerivedObjects(
        {
          key,
          kind: validated.kind,
          demo: input.provenance.note === "Freeholder demo seed",
          scan,
          body,
          uploadId,
        },
        await loadWatermarkMark(),
        actor,
      );
      return applyStoredOriginal.call(
        {
          filename: input.filename,
          mime: validated.mime,
          kind: validated.kind,
          bytes: body.byteLength,
          key,
          altText: input.altText,
          source: input.source,
          provenance: input.provenance,
          metadata: input.metadata,
          scan,
          checksumSha256: createHash("sha256").update(body).digest("hex"),
          uploadId,
          importReceipt: input.importReceipt,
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

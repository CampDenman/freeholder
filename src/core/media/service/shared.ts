// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { eq, inArray } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { reservePendingMediaObject } from "../object-ledger";
import { putWithReceipt, type CapturedStorage, type TrackedPut } from "../writes/write-ledger";
import { okResult, row, timestamp, uuid } from "@/core/contract";
import { db, type Database } from "@/core/db";
import { assets, mediaCaptureSessions, mediaObjects, mediaUploads } from "@/core/media/schema";
import {
  actorString,
  actsByKey,
  hasModuleAccess,
  permits,
  ServiceError,
  type Actor,
  type ServiceContext,
  type Tx,
} from "@/core/service";
import { storage } from "@/adapters/storage";
import { defineMediaService as defineService } from "../guarded-service";
import { ORIGINAL_MULTIPART_PART_BYTES } from "../multipart/multipart-part-bodies-proof";
import type { StorageAdapter } from "@/adapters/storage/types";
import { malwareScanner, type MalwareScanResult } from "@/adapters/malware";
import { MediaValidationError, sniffRasterImage, type MediaKind } from "@/core/media/validation";
import {
  buildRenditions,
  readImageFacts,
  toVariantSet,
  withWatermarked,
  type VariantSet,
} from "@/core/media/variants";
import { buildWatermarked, type WatermarkMark } from "@/core/media/watermark";
import { designSettings } from "@/core/design/schema";
import { businessProfile } from "@/core/settings/schema";

export const assetRow = row({
  id: uuid,
  kind: z.enum(["image", "video", "doc", "audio"]),
  storageKey: z.string(),
  filename: z.string(),
  mime: z.string(),
  legacyBytes: z.number().int(),
  bytes: z.number(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  durationSeconds: z.number().int().nullable(),
  variants: z.unknown(),
  altText: z.string().nullable(),
  blurhash: z.string().nullable(),
  status: z.enum(["processing", "ready", "quarantined", "failed", "trashed"]),
  scanStatus: z.enum(["pending", "clean", "not_configured", "infected", "error"]),
  scanEngine: z.string().nullable(),
  scanMessage: z.string().nullable(),
  scannedAt: timestamp.nullable(),
  checksumSha256: z.string().nullable(),
  metadata: z.unknown(),
  provenance: z.unknown(),
  source: z.enum(["upload", "import", "generated", "migration", "capture"]),
  uploadedBy: z.string().nullable(),
  focalX: z.number().int(),
  focalY: z.number().int(),
  deletedAt: timestamp.nullable(),
  purgeAfter: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const suggestionRow = row({
  id: uuid,
  assetId: uuid,
  status: z.enum(["ready", "accepted", "dismissed", "superseded"]),
  suggestion: z.string(),
  provider: z.string(),
  model: z.string(),
  promptVersion: z.string(),
  sourceChecksum: z.string(),
  authoredAltTextAtRequest: z.string().nullable(),
  requestedBy: z.string(),
  reviewedBy: z.string().nullable(),
  reviewedAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const suggestionProviderState = {
  available: z.boolean(),
  provider: z.string(),
  model: z.string().nullable(),
  unavailableReason: z.string().nullable(),
};

export const completeUploadResult = z.union([
  z.object({ ok: z.literal(true), asset: assetRow.nullable() }),
  z.object({ ok: z.literal(false), message: z.string() }),
]);

export const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export const MULTIPART_PART_BYTES = ORIGINAL_MULTIPART_PART_BYTES;

export const MAX_MULTIPART_PARTS = 10_000;

const LEGACY_MAX_BYTES = 2_147_483_647;

export const ALT_TEXT_PROMPT_VERSION = "accessible-image-v1";

export const sourceSchema = z.enum(["upload", "import", "generated", "migration", "capture"]);

export const provenanceSchema = z
  .object({
    sourceUrl: z.string().url().max(2_048).optional(),
    capturedAt: z.string().datetime().optional(),
    lastModifiedAt: z.string().datetime().optional(),
    note: z.string().trim().max(500).optional(),
    captureToken: z.string().trim().min(16).max(128).optional(),
    captureSessionId: z.string().uuid().optional(),
    /**
     * C3.38: `form` is a file somebody uploads as a form answer. It is private
     * from the moment it exists — never served from a public URL, readable by
     * library staff — and only the person who uploaded it can attach it.
     */
    purpose: z.enum(["form"]).optional(),
  })
  .default({});

export const mediaMetadataSchema = z
  .object({
    width: z.number().int().positive().max(100_000).optional(),
    height: z.number().int().positive().max(100_000).optional(),
    durationSeconds: z.number().int().nonnegative().max(31_536_000).optional(),
    pageCount: z.number().int().positive().max(1_000_000).optional(),
    codec: z.string().trim().max(100).optional(),
    trimStartMs: z.number().int().min(0).max(31_536_000_000).optional(),
    trimEndMs: z.number().int().min(0).max(31_536_000_000).optional(),
  })
  .default({});

export function serviceValidation(error: unknown): never {
  if (error instanceof MediaValidationError) {
    throw new ServiceError("validation", error.message);
  }
  throw error;
}

function userOwnsUpload(actor: Actor, uploadedBy: string | null): boolean {
  if (actor.kind === "system") return true;
  if (actor.kind !== "user") return false;
  if (actorString(actor) === uploadedBy) return true;
  return !actsByKey(actor) && actor.role === "owner" && hasModuleAccess(actor, "media", "manage");
}

export function requireUploadAccess(actor: Actor, uploadedBy: string | null): void {
  if (actor.kind === "anonymous" && uploadedBy?.startsWith("capture:")) return;
  if (!userOwnsUpload(actor, uploadedBy)) {
    throw new ServiceError("not_found", "That upload is not here.");
  }
}

/**
 * A capture token is a capability only while its session is open: a token
 * that names no session, or a confirmed, discarded or expired one, admits
 * nothing. Anonymous uploads must present a live token (C11.10).
 */
export async function requireLiveCaptureToken(tx: Tx, token: string): Promise<void> {
  const [session] = await tx
    .select({
      status: mediaCaptureSessions.status,
      expiresAt: mediaCaptureSessions.expiresAt,
    })
    .from(mediaCaptureSessions)
    .where(eq(mediaCaptureSessions.token, token))
    .limit(1);
  if (
    !session ||
    ["confirmed", "discarded", "expired"].includes(session.status) ||
    session.expiresAt.getTime() <= Date.now()
  ) {
    throw new ServiceError("permission", "That upload link is no longer open.");
  }
}

export async function checkCaptureUpload(
  tx: Tx,
  actor: Actor,
  provenance: { captureToken?: string; captureSessionId?: string },
): Promise<void> {
  if (provenance.captureToken) {
    await requireLiveCaptureToken(tx, provenance.captureToken);
  } else if (actor.kind === "anonymous") {
    throw new ServiceError("permission", "Sign in or use an upload link.");
  } else if (
    provenance.captureSessionId &&
    !permits(actor, "scoped", "media.stageCompletedUpload", "mutation")
  ) {
    // A session id names a capture; it is not the capability to add to one.
    // Without the link's token only media staff may stage into it.
    throw new ServiceError("permission", "Use an upload link or an authorized media account.");
  }
}

const verifyCaptureUploadService = defineService({
  name: "media.verifyCaptureUpload",
  summary: "Refuse an upload whose capture link is unknown or closed before storage work.",
  kind: "query",
  permission: "public",
  external: false,
  input: z.object({
    captureToken: z.string().optional(),
    captureSessionId: z.string().uuid().optional(),
  }),
  output: z.object({ ok: z.literal(true) }),
  handler: async (input, ctx) => {
    await checkCaptureUpload(ctx.tx, ctx.actor, input);
    return { ok: true as const };
  },
});

export function callVerifyCaptureUpload(
  input: { captureToken?: string; captureSessionId?: string },
  actor: Actor,
) {
  return verifyCaptureUploadService.call(input, actor);
}

export const reserveProxyObject = defineService({
  name: "media.reserveProxyObject",
  summary: "Reserve the original owner before scanning a one-shot upload.",
  kind: "mutation",
  permission: "public",
  external: false,
  writeClass: "write",
  auditInputFields: [],
  input: z.object({
    key: z.string().min(1),
    contentType: z.string(),
    bytes: z.number().int().positive(),
    provenance: provenanceSchema,
  }),
  output: okResult,
  handler: async (input, ctx) => {
    await checkCaptureUpload(ctx.tx, ctx.actor, input.provenance);
    await reservePendingMediaObject(ctx, { ...input, role: "original" });
    return { ok: true as const };
  },
});

export async function putTrackedObject(
  input: TrackedPut,
  actor: Actor,
  captured?: CapturedStorage,
): Promise<void> {
  await putWithReceipt(input, actor, captured);
}

export async function putTrackedObjects(
  inputs: TrackedPut[],
  actor: Actor,
  ownerAssetId?: string,
  captured?: CapturedStorage,
): Promise<void> {
  const outcomes = await Promise.allSettled(
    inputs.map((input) => putWithReceipt({ ...input, ownerAssetId }, actor, captured)),
  );
  const failure = outcomes.find((result) => result.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
}

export async function attachObjects(tx: Tx, keys: string[], assetId: string): Promise<void> {
  if (keys.length === 0) return;
  await tx
    .update(mediaObjects)
    .set({ assetId, state: "attached", updatedAt: new Date() })
    .where(inArray(mediaObjects.key, keys));
}

async function sha256Stream(body: AsyncIterable<Uint8Array<ArrayBuffer>>): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of body) hash.update(chunk);
  return hash.digest("hex");
}

export async function scanStoredAndHash(
  key: string,
  filename: string,
  contentType: string,
  bytes: number,
  store: StorageAdapter = storage(),
): Promise<{ scan: MalwareScanResult; checksumSha256: string }> {
  const source = await store.stream(key);
  if (!source) throw new Error(`storage: ${key} disappeared before scanning`);
  const scanner = malwareScanner();
  if (scanner.id === "none") {
    const scan = await scanner.scan({ filename, contentType, bytes, body: source });
    return { scan, checksumSha256: await sha256Stream(source) };
  }

  const hash = createHash("sha256");
  let hashedBytes = 0;
  const hashingBody = (async function* () {
    for await (const chunk of source) {
      hash.update(chunk);
      hashedBytes += chunk.byteLength;
      yield chunk;
    }
  })();
  const scan = await scanner.scan({
    filename,
    contentType,
    bytes,
    body: hashingBody,
  });
  if (hashedBytes === bytes) {
    return { scan, checksumSha256: hash.digest("hex") };
  }
  // A scanner can fail before consuming the stream. Quarantine truth and the
  // original's digest are independent, so finish the digest with a fresh read.
  const retry = await store.stream(key);
  if (!retry) throw new Error(`storage: ${key} disappeared before hashing`);
  return { scan, checksumSha256: await sha256Stream(retry) };
}

function bodyOnce(bytes: Uint8Array<ArrayBuffer>) {
  return (async function* () {
    yield bytes;
  })();
}

export async function scanBytes(
  bytes: Uint8Array<ArrayBuffer>,
  filename: string,
  contentType: string,
): Promise<MalwareScanResult> {
  return malwareScanner().scan({
    filename,
    contentType,
    bytes: bytes.byteLength,
    body: bodyOnce(bytes),
  });
}

export async function scanStored(
  key: string,
  filename: string,
  contentType: string,
  bytes: number,
): Promise<MalwareScanResult> {
  const body = await storage().stream(key);
  if (!body) throw new Error(`storage: ${key} disappeared before scanning`);
  return malwareScanner().scan({ filename, contentType, bytes, body });
}

export function scanFields(scan: MalwareScanResult) {
  return {
    scanStatus: scan.status,
    scanEngine: scan.engine,
    scanMessage: scan.message ?? null,
    scannedAt: scan.status === "not_configured" ? null : new Date(),
    status:
      scan.status === "infected" || scan.status === "error"
        ? ("quarantined" as const)
        : ("ready" as const),
  };
}

export function safeProvenance(
  ctx: ServiceContext,
  source: z.output<typeof sourceSchema>,
  supplied: z.output<typeof provenanceSchema>,
  method: "proxy" | "direct_multipart",
) {
  return {
    ...supplied,
    source,
    method,
    introducedBy: actorString(ctx.actor),
    receivedAt: new Date().toISOString(),
  };
}

interface CreateAssetInput {
  filename: string;
  mime: string;
  kind: MediaKind;
  bytes: number;
  body?: Uint8Array<ArrayBuffer>;
  key: string;
  altText?: string;
  source: z.output<typeof sourceSchema>;
  provenance: Record<string, unknown>;
  metadata: z.output<typeof mediaMetadataSchema>;
  scan: MalwareScanResult;
  checksumSha256: string;
  uploadId?: string;
}

/**
 * The mark this install stamps proofs with: the brand logo when one is set,
 * the business name otherwise (C8.04). Undefined before setup has named the
 * business — there is nothing to mark with yet, and an unnamed watermark is
 * worse than none.
 */
async function watermarkMarkFrom(reader: {
  select: Database["select"];
}): Promise<{ text: string; logoKey: string | null } | undefined> {
  const [business] = await reader
    .select({ name: businessProfile.name })
    .from(businessProfile)
    .limit(1);
  if (!business?.name) return undefined;
  const [design] = await reader
    .select({ logoAssetId: designSettings.logoAssetId })
    .from(designSettings)
    .limit(1);
  if (!design?.logoAssetId) return { text: business.name, logoKey: null };
  const [asset] = await reader
    .select({ storageKey: assets.storageKey })
    .from(assets)
    .where(eq(assets.id, design.logoAssetId))
    .limit(1);
  return { text: business.name, logoKey: asset?.storageKey ?? null };
}

/** Brand mark for orchestrators: DB snapshot, then logo bytes with no tx held. */
export async function loadWatermarkMark(
  store: StorageAdapter = storage(),
): Promise<WatermarkMark | undefined> {
  const source = await watermarkMarkFrom(db());
  if (!source) return undefined;
  let logo: Uint8Array<ArrayBuffer> | undefined;
  if (source.logoKey) logo = (await store.get(source.logoKey)) ?? undefined;
  return { logo, text: source.text };
}

interface PreparedOriginal {
  facts?: { width: number; height: number };
  variants: VariantSet | Record<string, never>;
  trackedKeys: string[];
}

export async function prepareDerivedObjects(
  input: {
    key: string;
    kind: MediaKind;
    scan: MalwareScanResult;
    body?: Uint8Array<ArrayBuffer>;
    physicalKey?: string;
    demo?: boolean;
    uploadId?: string;
  },
  mark: WatermarkMark | undefined,
  actor: Actor,
  captured?: CapturedStorage,
): Promise<PreparedOriginal> {
  const scan = scanFields(input.scan);
  const trackedKeys = [input.key];
  let facts: Awaited<ReturnType<typeof readImageFacts>>;
  let variants: VariantSet = {};
  const renditionVersion = randomUUID();
  if (input.kind === "image" && scan.status === "ready") {
    const body =
      input.body ?? (await (captured?.store ?? storage()).get(input.physicalKey ?? input.key));
    if (!body) throw new Error(`storage: ${input.key} disappeared during processing`);
    // Upload validation already sniffed the prefix; the stored bytes are
    // checked again here because they are what sharp would actually read.
    if (!sniffRasterImage(body)) {
      throw new MediaValidationError(
        "The image contents are not a JPEG, PNG, GIF, WebP or AVIF image.",
      );
    }
    facts = await readImageFacts(body);
    if (!facts) {
      throw new MediaValidationError(
        "The image signature is recognized, but the image data is damaged.",
      );
    }
    const built = await buildRenditions(
      body,
      facts,
      (format, width) => `${input.key}.r-${renditionVersion}.${width}.${format}`,
      actor.kind === "system" && input.demo,
    );
    await putTrackedObjects(
      built.map((rendition) => ({
        key: rendition.key,
        body: rendition.body,
        contentType: rendition.contentType,
        role: "variant" as const,
        uploadId: input.uploadId,
        originalKey: input.key,
      })),
      actor,
      undefined,
      captured,
    );
    trackedKeys.push(...built.map((rendition) => rendition.key));
    variants = toVariantSet(built);

    // Marked renditions are built here, with the ladder, so serving a proof
    // is a key lookup rather than an image job on the client's first view.
    const marked = mark
      ? await buildWatermarked(
          body,
          facts,
          mark,
          (format, width) => `${input.key}.r-${renditionVersion}.wm.${width}.${format}`,
        )
      : [];
    if (marked.length) {
      await putTrackedObjects(
        marked.map((rendition) => ({
          key: rendition.key,
          body: rendition.body,
          contentType: rendition.contentType,
          role: "variant" as const,
          uploadId: input.uploadId,
          originalKey: input.key,
        })),
        actor,
        undefined,
        captured,
      );
      trackedKeys.push(...marked.map((rendition) => rendition.key));
      variants = withWatermarked(variants, marked);
    }
  }
  return { facts, variants, trackedKeys };
}

export async function insertPreparedAsset(
  input: CreateAssetInput,
  prepared: PreparedOriginal,
  ctx: ServiceContext,
) {
  const scan = scanFields(input.scan);
  const [asset] = await ctx.tx
    .insert(assets)
    .values({
      kind: input.kind,
      storageKey: input.key,
      filename: input.filename,
      mime: input.mime,
      bytes: input.bytes,
      legacyBytes: Math.min(input.bytes, LEGACY_MAX_BYTES),
      width: prepared.facts?.width ?? input.metadata.width,
      height: prepared.facts?.height ?? input.metadata.height,
      durationSeconds: input.metadata.durationSeconds,
      variants: prepared.variants,
      altText: input.altText,
      checksumSha256: input.checksumSha256,
      metadata: input.metadata,
      provenance: input.provenance,
      source: input.source,
      uploadedBy: actorString(ctx.actor),
      // C3.38: a form answer is the submitter's private file from the start.
      isPrivate: input.provenance.purpose === "form",
      ...scan,
    })
    .returning();
  await ctx.tx
    .update(mediaObjects)
    .set({
      role: "original",
      bytes: input.bytes,
      contentType: input.mime,
      updatedAt: new Date(),
    })
    .where(eq(mediaObjects.key, input.key));
  await attachObjects(ctx.tx, prepared.trackedKeys, asset!.id);
  if (input.uploadId) {
    await ctx.tx
      .update(mediaUploads)
      .set({
        state: "complete",
        assetId: asset!.id,
        detectedMime: input.mime,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(mediaUploads.id, input.uploadId));
  }

  ctx.setSubject("asset", asset!.id);
  ctx.queueEvent("media.uploaded", {
    assetId: asset!.id,
    kind: asset!.kind,
    scanStatus: asset!.scanStatus,
  });
  return asset!;
}

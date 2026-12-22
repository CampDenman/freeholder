// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { z } from "zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { listed, okResult, uuid } from "@/core/contract";
import { assets, mediaAltTextSuggestions } from "@/core/media/schema";
import { actorString, defineOrchestratedService, ServiceError, type Actor } from "@/core/service";
import { storage } from "@/adapters/storage";
import { defineMediaService as defineService } from "../guarded-service";
import { altTextSuggester, AltTextSuggestionError } from "@/adapters/alt-text";
import type { VariantSet } from "@/core/media/variants";
import {
  ALT_TEXT_PROMPT_VERSION,
  assetRow,
  suggestionProviderState,
  suggestionRow,
} from "./shared";

export const setAltText = defineService({
  name: "media.setAltText",
  summary: "Describe an image for people who cannot see it.",
  kind: "mutation",
  permission: "scoped",
  input: z.object({
    id: z.string().uuid(),
    altText: z.string().max(500),
  }),
  output: assetRow,
  handler: async (input, ctx) => {
    const [existing] = await ctx.tx
      .select({ kind: assets.kind })
      .from(assets)
      .where(eq(assets.id, input.id))
      .limit(1);
    if (!existing) throw new ServiceError("not_found", "That file is not here.");
    if (existing.kind !== "image") {
      throw new ServiceError("validation", "Only images use alternative text.");
    }
    const now = new Date();
    const [asset] = await ctx.tx
      .update(assets)
      .set({ altText: input.altText, updatedAt: now })
      .where(eq(assets.id, input.id))
      .returning();
    if (!asset) throw new ServiceError("not_found", "That file is not here.");
    // A person or agent authored new text outside the suggestion review. Any
    // proposal still on screen is now stale and may never overwrite it.
    await ctx.tx
      .update(mediaAltTextSuggestions)
      .set({
        status: "superseded",
        reviewedBy: actorString(ctx.actor),
        reviewedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(mediaAltTextSuggestions.assetId, asset.id),
          eq(mediaAltTextSuggestions.status, "ready"),
        ),
      );
    ctx.setSubject("asset", asset.id);
    return asset;
  },
});

function requireHumanReview(actor: Actor): void {
  if (actor.kind !== "user") {
    throw new ServiceError(
      "permission",
      "Sign in as a person to review generated alternative text.",
    );
  }
}

type AltTextSuggestionSource = Pick<
  typeof assets.$inferSelect,
  "id" | "storageKey" | "mime" | "variants" | "checksumSha256" | "altText"
>;

const altTextSuggestionSource = z.object({
  id: uuid,
  storageKey: z.string(),
  mime: z.string(),
  variants: z.unknown(),
  checksumSha256: z.string().nullable(),
  altText: z.string().nullable(),
});

export function sourceIdentity(asset: {
  checksumSha256: string | null;
  storageKey: string;
}): string {
  return asset.checksumSha256 ?? `storage:${asset.storageKey}`;
}

async function suggestionPreview(asset: AltTextSuggestionSource): Promise<{
  image: Uint8Array<ArrayBuffer>;
  contentType: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
}> {
  const variants = asset.variants as VariantSet;
  const webp = variants.webp ?? [];
  const rendition = webp.find((candidate) => candidate.width >= 800) ?? webp.at(-1);
  if (rendition) {
    const image = await storage().get(rendition.key);
    if (image) return { image, contentType: "image/webp" };
  }

  const supported = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
  const contentType = supported.find((candidate) => candidate === asset.mime);
  if (!contentType) {
    throw new ServiceError(
      "conflict",
      "This image has no safe provider-compatible preview. Rescan it to rebuild renditions, then try again.",
    );
  }
  const image = await storage().get(asset.storageKey);
  if (!image) throw new ServiceError("not_found", "That image file is missing.");
  return { image, contentType };
}

/** Provider readiness plus the one proposal awaiting a person's decision. */
export const altTextSuggestionState = defineService({
  name: "media.altTextSuggestionState",
  summary: "Show provider readiness and the pending alt-text suggestion.",
  kind: "query",
  permission: "scoped",
  input: z.object({ id: z.string().uuid() }),
  output: z.object({
    ...suggestionProviderState,
    suggestion: suggestionRow.nullable(),
  }),
  handler: async (input, ctx) => {
    const [asset] = await ctx.tx
      .select({ id: assets.id, kind: assets.kind })
      .from(assets)
      .where(eq(assets.id, input.id))
      .limit(1);
    if (!asset) throw new ServiceError("not_found", "That file is not here.");
    if (asset.kind !== "image") {
      throw new ServiceError("validation", "Only images use alternative text.");
    }
    const [suggestion] = await ctx.tx
      .select()
      .from(mediaAltTextSuggestions)
      .where(
        and(
          eq(mediaAltTextSuggestions.assetId, asset.id),
          eq(mediaAltTextSuggestions.status, "ready"),
        ),
      )
      .orderBy(desc(mediaAltTextSuggestions.createdAt))
      .limit(1);
    const provider = altTextSuggester();
    return {
      available: provider.available,
      provider: provider.id,
      model: provider.model ?? null,
      unavailableReason: provider.unavailableReason ?? null,
      suggestion: suggestion ?? null,
    };
  },
});

/** One provider status and pending proposals for a media-library page. */
export const listAltTextSuggestionStates = defineService({
  name: "media.listAltTextSuggestionStates",
  summary: "List pending alt-text suggestions for a set of images.",
  kind: "query",
  permission: "scoped",
  input: z.object({
    ids: z.array(z.string().uuid()).min(1).max(100),
  }),
  output: z.object({
    ...suggestionProviderState,
    suggestions: listed(suggestionRow),
  }),
  handler: async (input, ctx) => {
    const suggestions = await ctx.tx
      .select()
      .from(mediaAltTextSuggestions)
      .where(
        and(
          inArray(mediaAltTextSuggestions.assetId, input.ids),
          eq(mediaAltTextSuggestions.status, "ready"),
        ),
      )
      .orderBy(desc(mediaAltTextSuggestions.createdAt));
    const provider = altTextSuggester();
    return {
      available: provider.available,
      provider: provider.id,
      model: provider.model ?? null,
      unavailableReason: provider.unavailableReason ?? null,
      suggestions,
    };
  },
});

/**
 * Generate only a proposal. This operation cannot write `assets.alt_text` and
 * is unavailable to API keys because each call can have provider cost and the
 * workflow is intentionally initiated by a person looking at the image.
 */
export const altTextSuggestionSourceService = defineService({
  name: "media.altTextSuggestionSource",
  summary: "Authorize and snapshot an image before provider-assisted alt-text generation.",
  kind: "query",
  permission: "scoped",
  agentCallable: false,
  external: false,
  input: z.object({ id: z.string().uuid() }),
  output: altTextSuggestionSource,
  handler: async (input, ctx) => {
    requireHumanReview(ctx.actor);
    const [asset] = await ctx.tx.select().from(assets).where(eq(assets.id, input.id)).limit(1);
    if (!asset || asset.status === "trashed") {
      throw new ServiceError("not_found", "That image is not here.");
    }
    if (asset.kind !== "image" || asset.status !== "ready") {
      throw new ServiceError(
        "conflict",
        "Only a ready, verified image can be sent for an alt-text suggestion.",
      );
    }
    return asset;
  },
});

export const applyAltTextSuggestion = defineService({
  name: "media.applyAltTextSuggestion",
  summary: "Revalidate an image and atomically store a provider-generated alt-text proposal.",
  kind: "mutation",
  permission: "scoped",
  agentCallable: false,
  external: false,
  writeClass: "write",
  input: z.object({
    id: z.string().uuid(),
    suggestion: z.string().trim().min(1).max(500),
    provider: z.string().min(1),
    model: z.string().min(1),
    sourceChecksum: z.string().min(1),
    authoredAltTextAtRequest: z.string().nullable(),
  }),
  output: suggestionRow,
  handler: async (input, ctx) => {
    requireHumanReview(ctx.actor);
    const now = new Date();
    const reviewer = actorString(ctx.actor);
    // The provider runs outside this transaction. Re-lock and compare its
    // source snapshot so newer image bytes or authored text always win.
    const [currentAsset] = await ctx.tx
      .select()
      .from(assets)
      .where(eq(assets.id, input.id))
      .limit(1)
      .for("update");
    if (
      !currentAsset ||
      currentAsset.status !== "ready" ||
      currentAsset.kind !== "image" ||
      sourceIdentity(currentAsset) !== input.sourceChecksum ||
      currentAsset.altText !== input.authoredAltTextAtRequest
    ) {
      throw new ServiceError(
        "conflict",
        "The image or its authored alt text changed while the suggestion was generated. Nothing was overwritten; try again from the current image.",
      );
    }
    await ctx.tx
      .update(mediaAltTextSuggestions)
      .set({
        status: "superseded",
        reviewedBy: reviewer,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(mediaAltTextSuggestions.assetId, currentAsset.id),
          eq(mediaAltTextSuggestions.status, "ready"),
        ),
      );
    const [stored] = await ctx.tx
      .insert(mediaAltTextSuggestions)
      .values({
        assetId: currentAsset.id,
        suggestion: input.suggestion,
        provider: input.provider,
        model: input.model,
        promptVersion: ALT_TEXT_PROMPT_VERSION,
        sourceChecksum: input.sourceChecksum,
        authoredAltTextAtRequest: input.authoredAltTextAtRequest,
        requestedBy: reviewer,
      })
      .returning();
    ctx.setSubject("asset", currentAsset.id);
    ctx.queueEvent("media.altTextSuggested", {
      assetId: currentAsset.id,
      suggestionId: stored!.id,
      provider: stored!.provider,
      model: stored!.model,
    });
    return stored!;
  },
});

export const generateAltTextSuggestion = defineOrchestratedService({
  name: "media.generateAltTextSuggestion",
  summary: "Generate an image description for explicit human review.",
  kind: "mutation",
  permission: "scoped",
  agentCallable: false,
  writeClass: "write",
  rateLimit: {
    windowSeconds: 60 * 60,
    limit: 5,
    subject: (input) => input.id,
    message:
      "That image has had several suggestions generated recently. Review one or try again later.",
  },
  input: z.object({ id: z.string().uuid() }),
  output: suggestionRow,
  handler: async (input, actor) => {
    requireHumanReview(actor);
    const asset = await altTextSuggestionSourceService.call(input, actor);
    const provider = altTextSuggester();
    if (!provider.available) {
      throw new ServiceError(
        "conflict",
        provider.unavailableReason ?? "Generated alt text is not configured.",
      );
    }
    const preview = await suggestionPreview(asset);
    let generated;
    try {
      generated = await provider.suggest(preview);
    } catch (error) {
      if (error instanceof AltTextSuggestionError) {
        throw new ServiceError("conflict", error.message);
      }
      throw new ServiceError(
        "conflict",
        "The alt-text provider could not produce a suggestion. Try again in a moment.",
      );
    }
    const suggestion = generated.text.replace(/\s+/g, " ").trim();
    if (!suggestion || suggestion.length > 500) {
      throw new ServiceError(
        "conflict",
        "The provider returned a suggestion that cannot be reviewed safely.",
      );
    }
    return applyAltTextSuggestion.call(
      {
        id: asset.id,
        suggestion,
        provider: generated.provider,
        model: generated.model,
        sourceChecksum: sourceIdentity(asset),
        authoredAltTextAtRequest: asset.altText,
      },
      actor,
    );
  },
});

export const acceptAltTextSuggestion = defineService({
  name: "media.acceptAltTextSuggestion",
  summary: "Accept or edit a generated image description after human review.",
  kind: "mutation",
  permission: "scoped",
  agentCallable: false,
  input: z.object({
    id: z.string().uuid(),
    suggestionId: z.string().uuid(),
    altText: z.string().trim().min(1).max(500),
  }),
  output: assetRow,
  handler: async (input, ctx) => {
    requireHumanReview(ctx.actor);
    const [asset] = await ctx.tx
      .select()
      .from(assets)
      .where(eq(assets.id, input.id))
      .limit(1)
      .for("update");
    const [suggestion] = await ctx.tx
      .select()
      .from(mediaAltTextSuggestions)
      .where(eq(mediaAltTextSuggestions.id, input.suggestionId))
      .limit(1)
      .for("update");
    if (!asset || asset.kind !== "image" || suggestion?.assetId !== asset.id) {
      throw new ServiceError("not_found", "That alt-text suggestion is not here.");
    }
    if (asset.status !== "ready") {
      throw new ServiceError(
        "conflict",
        "Only a ready, verified image can receive reviewed alternative text.",
      );
    }
    if (suggestion.status !== "ready") {
      throw new ServiceError("conflict", "That suggestion has already been reviewed.");
    }
    if (
      suggestion.sourceChecksum !== sourceIdentity(asset) ||
      suggestion.authoredAltTextAtRequest !== asset.altText
    ) {
      throw new ServiceError(
        "conflict",
        "The image or its authored alt text changed after this suggestion was generated. Generate a fresh suggestion instead.",
      );
    }
    const now = new Date();
    const reviewer = actorString(ctx.actor);
    const [updated] = await ctx.tx
      .update(assets)
      .set({ altText: input.altText, updatedAt: now })
      .where(eq(assets.id, asset.id))
      .returning();
    await ctx.tx
      .update(mediaAltTextSuggestions)
      .set({
        status: "accepted",
        reviewedBy: reviewer,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(mediaAltTextSuggestions.id, suggestion.id));
    ctx.setSubject("asset", asset.id);
    ctx.queueEvent("media.altTextAccepted", {
      assetId: asset.id,
      suggestionId: suggestion.id,
      edited: input.altText !== suggestion.suggestion,
    });
    return updated!;
  },
});

export const dismissAltTextSuggestion = defineService({
  name: "media.dismissAltTextSuggestion",
  summary: "Dismiss a generated image description after human review.",
  kind: "mutation",
  permission: "scoped",
  agentCallable: false,
  input: z.object({ id: z.string().uuid(), suggestionId: z.string().uuid() }),
  output: okResult,
  handler: async (input, ctx) => {
    requireHumanReview(ctx.actor);
    const [suggestion] = await ctx.tx
      .select()
      .from(mediaAltTextSuggestions)
      .where(eq(mediaAltTextSuggestions.id, input.suggestionId))
      .limit(1)
      .for("update");
    if (suggestion?.assetId !== input.id || suggestion.status !== "ready") {
      throw new ServiceError("not_found", "That pending suggestion is not here.");
    }
    const now = new Date();
    await ctx.tx
      .update(mediaAltTextSuggestions)
      .set({
        status: "dismissed",
        reviewedBy: actorString(ctx.actor),
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(mediaAltTextSuggestions.id, suggestion.id));
    ctx.setSubject("asset", input.id);
    ctx.queueEvent("media.altTextDismissed", {
      assetId: input.id,
      suggestionId: suggestion.id,
    });
    return { ok: true };
  },
});

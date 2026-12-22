"use client";

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState } from "react";
import { UploadSimple } from "@phosphor-icons/react/dist/ssr";
import { Button } from "@/ui/primitives";
import { uploadMediaFile } from "../media/upload-client";
import {
  BASIS,
  clampCrop,
  clampFocal,
  cropForAspect,
  IMAGE_ASPECTS,
  imageFraming,
  isFullCrop,
  resizeCrop,
  type Focal,
  type ImageAspect,
  type ImageCrop,
} from "@/core/media/framing";
import type { CropImage, MediaLabels } from "./types";
import { AnchoredPopover } from "./popover";

/** The picker's upload door (C2.25): one file, the library's own pipeline. */
export interface PickerUpload {
  labels: MediaLabels;
  send: (
    file: File,
    options: { signal: AbortSignal; onProgress: (percent: number) => void },
  ) => Promise<{ id: string; filename: string }>;
  onUploaded: (asset: { id: string; filename: string }) => void;
}

const IMAGE_ACCEPT = "image/jpeg,image/png,image/gif,image/webp,image/avif";

/**
 * Upload from the anchored picker. The file travels the media library's
 * resumable pipeline (reservation, parts or bounded proxy, validation, scan,
 * dedupe, provenance) and the Asset it becomes is applied to the block the
 * moment it exists — no trip to the library, no second pick.
 */
export function PickerUploadControl({ upload }: { upload: PickerUpload }) {
  const input = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | undefined>(undefined);
  const [progress, setProgress] = useState<number | undefined>();
  const [failed, setFailed] = useState<string | undefined>();
  useEffect(() => () => controller.current?.abort(), []);
  const labels = upload.labels;
  return (
    <div className="mb-1 grid gap-1 border-b border-rule pb-2">
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        aria-label={labels.upload}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          setFailed(undefined);
          setProgress(0);
          controller.current = new AbortController();
          upload
            .send(file, { signal: controller.current.signal, onProgress: setProgress })
            .then((asset) => {
              setProgress(undefined);
              upload.onUploaded(asset);
            })
            .catch((error: unknown) => {
              setProgress(undefined);
              if ((error as Error)?.name === "AbortError") return;
              setFailed(
                error instanceof Error && error.message ? error.message : labels.uploadFailed,
              );
            });
        }}
      />
      <button
        type="button"
        disabled={progress !== undefined}
        onClick={() => input.current?.click()}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-rule-strong bg-field px-2.5 py-1.5 text-sm font-medium text-ink hover:bg-surface-muted focus-visible:bg-surface-muted disabled:opacity-60"
      >
        <UploadSimple size={14} weight="bold" />
        {labels.upload}
      </button>
      {progress !== undefined ? (
        <div className="grid gap-1" aria-live="polite">
          <span className="text-xs text-ink-muted">
            {labels.uploading.replace("{percent}", String(progress))}
          </span>
          <progress className="h-1.5 w-full accent-accent" max={100} value={progress} />
        </div>
      ) : null}
      {failed ? (
        <p role="alert" className="text-xs text-danger">
          {failed}
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------ crop & focal tool */

type Corner = "nw" | "ne" | "sw" | "se";

const CORNERS: Corner[] = ["nw", "ne", "sw", "se"];

function cornerPoint(crop: ImageCrop, corner: Corner): Focal {
  return {
    x: corner.includes("w") ? crop.x : crop.x + crop.w,
    y: corner.includes("n") ? crop.y : crop.y + crop.h,
  };
}

/** Arrow keys → a basis-point step; Shift moves ten times as far. */
function arrowDelta(event: React.KeyboardEvent): Focal | undefined {
  const step = event.shiftKey ? 1_000 : 100;
  switch (event.key) {
    case "ArrowLeft":
      return { x: -step, y: 0 };
    case "ArrowRight":
      return { x: step, y: 0 };
    case "ArrowUp":
      return { x: 0, y: -step };
    case "ArrowDown":
      return { x: 0, y: step };
    default:
      return undefined;
  }
}

const pct = (bp: number) => `${bp / 100}%`;

/**
 * The crop & focal-point tool, anchored to the picture on the canvas (the
 * audit's gap 7, the half a text patch cannot carry).
 *
 * The picture is shown whole. Clicking it marks the subject (the focal
 * point); a toggle adds a crop window with four corner handles and a
 * draggable body, locked to the chosen frame shape. Every control is a real
 * button, so the same edits work from the keyboard: arrows nudge 1%, Shift
 * 10%. A live "Result" swatch draws the placement with the very framing
 * function the page renderer uses. Apply is one edit of the block's own
 * `crop`, `focalX`/`focalY` and `aspect` props — the file is never touched.
 */
export function CropFocalEditor({
  assetId,
  initial,
  x,
  y,
  labels,
  cancelLabel,
  load,
  onApply,
  onClose,
}: {
  assetId: string;
  initial: {
    crop?: ImageCrop;
    focalX?: number;
    focalY?: number;
    aspect: ImageAspect;
  };
  x: number;
  y: number;
  labels: MediaLabels;
  cancelLabel: string;
  load: (assetId: string) => Promise<CropImage | null>;
  onApply: (patch: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const [image, setImage] = useState<CropImage | null | undefined>();
  const [aspect, setAspect] = useState<ImageAspect>(initial.aspect);
  const [cropOn, setCropOn] = useState(!isFullCrop(initial.crop));
  const [crop, setCrop] = useState<ImageCrop>(
    initial.crop ? clampCrop(initial.crop) : { x: 0, y: 0, w: BASIS, h: BASIS },
  );
  const [focalOverride, setFocalOverride] = useState<Focal | undefined>(
    initial.focalX !== undefined || initial.focalY !== undefined
      ? { x: initial.focalX ?? BASIS / 2, y: initial.focalY ?? BASIS / 2 }
      : undefined,
  );
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<
    | { kind: "move"; start: Focal; origin: ImageCrop }
    | { kind: "corner"; corner: Corner }
    | { kind: "focal" }
    | undefined
  >(undefined);

  useEffect(() => {
    let live = true;
    load(assetId)
      .then((result) => {
        if (live) setImage(result);
      })
      .catch(() => {
        if (live) setImage(null);
      });
    return () => {
      live = false;
    };
  }, [assetId, load]);

  const width = image?.width ?? 0;
  const height = image?.height ?? 0;
  const known = width > 0 && height > 0;
  const assetFocal: Focal = {
    x: image?.focalX ?? BASIS / 2,
    y: image?.focalY ?? BASIS / 2,
  };
  const focal: Focal = focalOverride ?? assetFocal;
  const ratio = IMAGE_ASPECTS[aspect] ?? null;

  const pointAt = (clientX: number, clientY: number): Focal => {
    const box = stage.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return focal;
    return clampFocal({
      x: ((clientX - box.left) / box.width) * BASIS,
      y: ((clientY - box.top) / box.height) * BASIS,
    });
  };

  const resizeTo = (corner: Corner, point: Focal) =>
    setCrop((current) => resizeCrop(current, corner, point, width, height, ratio));

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const active = drag.current;
      if (!active) return;
      const point = pointAt(event.clientX, event.clientY);
      if (active.kind === "focal") setFocalOverride(point);
      else if (active.kind === "corner") resizeTo(active.corner, point);
      else
        setCrop(
          clampCrop({
            ...active.origin,
            x: active.origin.x + point.x - active.start.x,
            y: active.origin.y + point.y - active.start.y,
          }),
        );
    };
    const up = () => {
      drag.current = undefined;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  });

  const chooseAspect = (next: ImageAspect) => {
    setAspect(next);
    const nextRatio = IMAGE_ASPECTS[next] ?? null;
    if (cropOn && nextRatio && known) setCrop(cropForAspect(width, height, nextRatio, focal));
  };

  const toggleCrop = (on: boolean) => {
    setCropOn(on);
    if (on && known) {
      setCrop(
        ratio
          ? cropForAspect(width, height, ratio, focal)
          : { x: 1_000, y: 1_000, w: 8_000, h: 8_000 },
      );
    }
  };

  const framing = known
    ? imageFraming({
        width,
        height,
        crop: cropOn ? crop : undefined,
        aspect,
        focal,
      })
    : undefined;

  const focalLabel = labels.focalPoint
    .replace("{x}", String(Math.round(focal.x / 100)))
    .replace("{y}", String(Math.round(focal.y / 100)));

  return (
    <AnchoredPopover
      x={x}
      y={y}
      width={360}
      height={560}
      label={labels.cropTitle}
      onClose={onClose}
    >
      <div className="grid gap-3">
        <p className="font-mono text-xs font-medium text-ink-muted">{labels.cropTitle}</p>
        {image === undefined ? (
          <p className="text-sm text-ink-muted" aria-live="polite">
            {labels.loading}
          </p>
        ) : !image || !known ? (
          <p className="text-sm text-ink-muted">{labels.unavailable}</p>
        ) : (
          <>
            <p className="text-xs text-ink-muted">{labels.focalHint}</p>
            <div
              ref={stage}
              // Image space is physical — a photograph is not mirrored in a
              // right-to-left admin — so the stage is always left-to-right
              // and its logical offsets are its physical ones.
              dir="ltr"
              data-crop-stage=""
              className="relative w-full touch-none select-none overflow-hidden rounded-md border border-rule bg-surface-muted"
              style={{ aspectRatio: `${width} / ${height}` }}
              onPointerDown={(event) => {
                if (
                  event.target !== event.currentTarget &&
                  !(event.target as Element).matches("img")
                )
                  return;
                event.preventDefault();
                drag.current = { kind: "focal" };
                setFocalOverride(pointAt(event.clientX, event.clientY));
              }}
            >
              <img src={image.src} alt="" draggable={false} className="block h-full w-full" />
              {cropOn ? (
                <>
                  {/* The discarded area, dimmed with the paper token. */}
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 top-0 bg-paper opacity-70"
                    style={{ height: pct(crop.y) }}
                  />
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 bottom-0 bg-paper opacity-70"
                    style={{ height: pct(BASIS - crop.y - crop.h) }}
                  />
                  <div
                    aria-hidden
                    className="pointer-events-none absolute bg-paper opacity-70"
                    style={{
                      top: pct(crop.y),
                      height: pct(crop.h),
                      insetInlineStart: 0,
                      width: pct(crop.x),
                    }}
                  />
                  <div
                    aria-hidden
                    className="pointer-events-none absolute bg-paper opacity-70"
                    style={{
                      top: pct(crop.y),
                      height: pct(crop.h),
                      insetInlineEnd: 0,
                      width: pct(BASIS - crop.x - crop.w),
                    }}
                  />
                  <button
                    type="button"
                    data-crop-area=""
                    aria-label={labels.cropArea}
                    className="absolute cursor-move border-2 border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    style={{
                      insetInlineStart: pct(crop.x),
                      top: pct(crop.y),
                      width: pct(crop.w),
                      height: pct(crop.h),
                    }}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      drag.current = {
                        kind: "move",
                        start: pointAt(event.clientX, event.clientY),
                        origin: crop,
                      };
                    }}
                    onKeyDown={(event) => {
                      const delta = arrowDelta(event);
                      if (!delta) return;
                      event.preventDefault();
                      setCrop((current) =>
                        clampCrop({ ...current, x: current.x + delta.x, y: current.y + delta.y }),
                      );
                    }}
                  />
                  {CORNERS.map((corner) => {
                    const point = cornerPoint(crop, corner);
                    return (
                      <button
                        key={corner}
                        type="button"
                        data-crop-handle={corner}
                        aria-label={labels.corners[corner]}
                        className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-surface bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        style={{
                          insetInlineStart: pct(point.x),
                          top: pct(point.y),
                          cursor:
                            corner === "nw" || corner === "se" ? "nwse-resize" : "nesw-resize",
                        }}
                        onPointerDown={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          drag.current = { kind: "corner", corner };
                        }}
                        onKeyDown={(event) => {
                          const delta = arrowDelta(event);
                          if (!delta) return;
                          event.preventDefault();
                          resizeTo(corner, { x: point.x + delta.x, y: point.y + delta.y });
                        }}
                      />
                    );
                  })}
                </>
              ) : null}
              <button
                type="button"
                data-focal-marker=""
                aria-label={focalLabel}
                className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-surface opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                style={{ insetInlineStart: pct(focal.x), top: pct(focal.y) }}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  drag.current = { kind: "focal" };
                }}
                onKeyDown={(event) => {
                  const delta = arrowDelta(event);
                  if (!delta) return;
                  event.preventDefault();
                  // Functional, so key repeats faster than a render compound.
                  setFocalOverride((current) => {
                    const base = current ?? assetFocal;
                    return clampFocal({ x: base.x + delta.x, y: base.y + delta.y });
                  });
                }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={cropOn}
                  onChange={(event) => toggleCrop(event.target.checked)}
                />
                {labels.cropToggle}
              </label>
              <label className="ms-auto flex items-center gap-2 text-xs font-medium text-ink-muted">
                {labels.shape}
                <select
                  value={aspect}
                  onChange={(event) => chooseAspect(event.target.value as ImageAspect)}
                  className="rounded-md border border-rule bg-field px-2 py-1 text-xs text-ink"
                >
                  {(Object.keys(IMAGE_ASPECTS) as ImageAspect[]).map((value) => (
                    <option key={value} value={value}>
                      {labels.aspects[value]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-1">
              <span className="font-mono text-xs font-medium text-ink-muted">{labels.preview}</span>
              <div className="w-32 overflow-hidden rounded-md border border-rule">
                {framing && framing.mode !== "natural" ? (
                  <div data-crop-preview={framing.mode} style={{ ...framing.frame, width: "100%" }}>
                    <img src={image.src} alt="" style={framing.image} />
                  </div>
                ) : (
                  <img
                    data-crop-preview="natural"
                    src={image.src}
                    alt=""
                    className="block h-auto w-full"
                  />
                )}
              </div>
            </div>
          </>
        )}
        <div className="flex items-center gap-2">
          <Button
            type="button"
            disabled={!known}
            onClick={() =>
              onApply({
                aspect,
                crop: cropOn && !isFullCrop(crop) ? clampCrop(crop) : undefined,
                focalX: focalOverride?.x,
                focalY: focalOverride?.y,
              })
            }
          >
            {labels.apply}
          </Button>
          <button
            type="button"
            onClick={() => {
              setCropOn(false);
              setCrop({ x: 0, y: 0, w: BASIS, h: BASIS });
              setAspect("original");
              setFocalOverride(undefined);
            }}
            className="rounded-md px-2.5 py-1 text-xs text-ink-muted underline decoration-rule underline-offset-2"
          >
            {labels.reset}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2.5 py-1 text-xs text-ink-muted underline decoration-rule underline-offset-2"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </AnchoredPopover>
  );
}

/** Upload one picture through the library's pipeline; the Asset it became. */
export async function defaultUploadImage(
  file: File,
  options: { signal: AbortSignal; onProgress: (percent: number) => void },
): Promise<{ id: string; filename: string }> {
  const result = await uploadMediaFile(file, options);
  if (!result.assetId) throw new Error("The upload did not produce a file.");
  return { id: result.assetId, filename: file.name };
}

/** The crop tool's picture: the same public resolve the renderer uses. */
export async function defaultLoadImage(assetId: string): Promise<CropImage | null> {
  const response = await fetch("/api/v1/media.resolveImage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: assetId }),
    credentials: "omit",
  });
  if (!response.ok) return null;
  const data = (await response.json().catch(() => null)) as CropImage | null;
  return data && typeof data.src === "string" ? data : null;
}

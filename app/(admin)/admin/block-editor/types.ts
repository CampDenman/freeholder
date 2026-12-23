// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import type { PreviewLabels } from "../PreviewCanvas";
import type { ImageAspect } from "@/core/media/framing";

export interface EditorField {
  name: string;
  kind:
    | "text"
    | "multiline"
    | "rich"
    | "boolean"
    | "choice"
    | "list"
    | "datetime"
    | "asset"
    | "collection"
    | "product";
  required: boolean;
  label: string;
  choices?: { value: string; label: string }[];
  itemFields?: EditorField[];
  /** For `asset`: the one media kind the field accepts. */
  assetKind?: "image" | "video";
}

export interface EditorBlockType {
  type: string;
  /** Distinct palette row when several entries share a type (saved Sections). */
  paletteId?: string;
  label: string;
  container: boolean;
  fields: EditorField[];
  starter: Record<string, unknown>;
}

export interface EditorNode {
  id: string;
  type: string;
  props: Record<string, unknown>;
  children?: EditorNode[];
}

/**
 * The canvas image tools (C2.25): upload from the anchored picker, and the
 * crop & focal-point editor. Optional so an editor screen that cannot upload
 * (none today) simply shows neither.
 */
export interface MediaLabels {
  upload: string;
  /** "Uploading… {percent}%" */
  uploading: string;
  uploadFailed: string;
  cropTitle: string;
  /** Screen-reader name of the focal marker: "{x}% across, {y}% down". */
  focalPoint: string;
  focalHint: string;
  cropToggle: string;
  /** Screen-reader name of the crop window. */
  cropArea: string;
  corners: { nw: string; ne: string; sw: string; se: string };
  shape: string;
  aspects: Record<ImageAspect, string>;
  preview: string;
  reset: string;
  apply: string;
  loading: string;
  unavailable: string;
}

/** What the crop tool needs to draw the picture: the public resolve's answer. */
export interface CropImage {
  src: string;
  width: number | null;
  height: number | null;
  focalX: number;
  focalY: number;
}

/** One row a store picker offers — a collection or a product. */
export interface StoreChoice {
  slug: string;
  title: string;
  detail?: string | null;
}

export interface EditorLabels {
  preview: PreviewLabels;
  inspector?: string;
  addBlock: string;
  cancel: string;
  remove: string;
  moveUp: string;
  moveDown: string;
  reorder: string;
  empty: string;
  addItem: string;
  removeItem: string;
  saving: string;
  saved: string;
  unsaved: string;
  saveFailed: string;
  retry: string;
  conflict: string;
  reload: string;
  keepMine: string;
  slash: string;
  undo: string;
  redo: string;
  /** The history menu button and its states (audit gap 6). */
  history: string;
  historyCurrent: string;
  /** One history row: the action's human label. */
  historyAdd: string;
  historyRemove: string;
  historyDuplicate: string;
  historyMove: string;
  historyEdit: string;
  /** The zen/full-screen surface (audit gap 10). */
  focusMode: string;
  exitFocus: string;
  showOutlines: string;
  hideOutlines: string;
  zoom: string;
  /** The store-section pickers raised from the canvas. */
  chooseCollection: string;
  chooseProducts: string;
  noCollections: string;
  noProducts: string;
  pickedProducts: string;
  done: string;
  /** The image block's on-canvas alt editor. */
  altText: string;
  altApply: string;
  /** Upload and crop/focal on the canvas (C2.25). */
  media?: MediaLabels;
  duplicate: string;
  copy: string;
  paste: string;
  bold: string;
  italic: string;
  code: string;
  link: string;
  bullet: string;
  numbered: string;
  richHint: string;
  richHtmlRefused: string;
  saveAsSection?: string;
  detachSection?: string;
  sectionName?: string;
  /** "Live" chip — the page is published. */
  live: string;
  /** "Draft" chip — the page has never been published. */
  draft: string;
  /** Push the saved draft to the live page without unpublishing first. */
  publishChanges: string;
  publishing: string;
  publishFailed: string;
  /** Screen-reader confirmation of an editor-side move: "Moved {label} to position {position} of {total}". */
  movedTo: string;
  a11y: {
    title: string;
    ok: string;
    missingH1: string;
    multipleH1: string;
    headingOrder: string;
    imageMissing: string;
    imageAltUnset: string;
    vagueLink: string;
    emptyHref: string;
    htmlImage: string;
    htmlLandmarks: string;
    videoMissing: string;
    popupH1: string;
    popupRawHtml: string;
  };
}

/** Distinct enough per session; ids only need to be stable within a tree. */
export function newId(type: string): string {
  return `${type}-${Math.random().toString(36).slice(2, 9)}`;
}

/** An anchored store-source pick raised from the canvas. */
export interface StorePick {
  blockId: string;
  prop: string;
  current: string;
  x: number;
  y: number;
}

/** One list item moved to another position; the rest keep their order. */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved as T);
  return next;
}

/**
 * What a freshly added list item holds for one field.
 *
 * An empty string for everything was wrong for a checkbox or a choice: the
 * schema refused "" where it wanted `false` or one of its values, and the new
 * item could not be saved until somebody touched every control in it.
 */
export function emptyValue(field: EditorField): unknown {
  if (field.kind === "boolean") return false;
  if (field.kind === "choice") {
    const first = field.choices?.[0]?.value;
    if (first === undefined) return "";
    const asNumber = Number(first);
    return first !== "" && !Number.isNaN(asNumber) ? asNumber : first;
  }
  if (field.kind === "list") return [];
  return "";
}

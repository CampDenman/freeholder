"use client";

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState } from "react";
import { Button, cx } from "@/ui/primitives";
import { type PickerUpload, PickerUploadControl } from "./crop-focal";
import type { StoreChoice } from "./types";
import { AnchoredPopover } from "./popover";

/* --------------------------------------------------------- choice picker */

/**
 * Choosing the value a canvas replace affordance names — the image block's
 * asset, a commerce block's collection or product — raised from the block's
 * own on-canvas button and anchored next to it.
 *
 * A pick is an ordinary canvas edit (the tree's named prop), so the canvas
 * swaps the value through the same draft broadcast as a keystroke and the
 * autosave persists it like one. One picker, three entity kinds: the field
 * descriptor's translated choices and the caller's labels do the shaping.
 */
export function AnchoredPicker({
  choices,
  x,
  y,
  label,
  emptyLabel,
  cancelLabel,
  onPick,
  onClose,
  upload,
}: {
  /** Present for image fields: an upload through the media pipeline. */
  upload?: PickerUpload;
  /** The field's choices, "None" first, exactly as the form shows them. */
  choices: { value: string; label: string }[];
  /** Physical viewport coordinates the canvas reported for the block. */
  x: number;
  y: number;
  label: string;
  /** Shown above the list when there is nothing to pick yet. */
  emptyLabel: string;
  cancelLabel: string;
  onPick: (value: string) => void;
  onClose: () => void;
}) {
  // Anchor next to the block through logical margins: the block axis never
  // flips, and the inline offset is computed from the physical x in whichever
  // direction the document runs, so RTL admins anchor just as LTR ones do.
  const width = 256; // w-64
  const inlineStart =
    document.documentElement.dir === "rtl"
      ? Math.max(8, window.innerWidth - x - width)
      : Math.max(8, Math.min(x, Math.max(8, window.innerWidth - width - 8)));
  const blockStart = Math.max(8, Math.min(y, Math.max(8, window.innerHeight - 280)));
  const hasAssets = choices.some((choice) => choice.value !== "");
  return (
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <div
        role="dialog"
        aria-label={label}
        className="fixed start-0 top-0 w-64 rounded-lg border border-rule bg-surface p-2 shadow-raised"
        style={{
          marginInlineStart: inlineStart,
          marginBlockStart: blockStart,
        }}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
      >
        {upload ? <PickerUploadControl upload={upload} /> : null}
        {hasAssets ? null : <p className="px-2 py-1.5 text-sm text-ink-muted">{emptyLabel}</p>}
        <ul className="grid max-h-56 list-none gap-1 overflow-auto p-0">
          {choices.map((choice) => (
            <li key={choice.value || "none"}>
              <button
                type="button"
                autoFocus={choice === choices[0]}
                onClick={() => onPick(choice.value)}
                className="w-full truncate rounded-md px-2.5 py-1.5 text-start text-sm text-ink hover:bg-surface-muted focus-visible:bg-surface-muted"
              >
                {choice.label}
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-1 border-t border-rule pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2.5 py-1 text-xs text-ink-muted underline decoration-rule underline-offset-2"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Choosing the collection a store section reads from, raised from the
 * section's swap affordance on the canvas. Choices load when the picker
 * opens; a pick is a structural canvas edit — it saves at once so the
 * canvas's invisible reload shows the new shelf without waiting out the
 * debounce.
 */
export function CollectionPicker({
  load,
  current,
  x,
  y,
  label,
  emptyLabel,
  cancelLabel,
  onPick,
  onClose,
}: {
  load: () => Promise<StoreChoice[]>;
  current: string;
  x: number;
  y: number;
  label: string;
  emptyLabel: string;
  cancelLabel: string;
  onPick: (slug: string) => void;
  onClose: () => void;
}) {
  const [choices, setChoices] = useState<StoreChoice[] | undefined>();
  useEffect(() => {
    let active = true;
    load()
      .then((rows) => {
        if (active) setChoices(rows);
      })
      .catch(() => {
        if (active) setChoices([]);
      });
    return () => {
      active = false;
    };
  }, [load]);
  return (
    <AnchoredPopover x={x} y={y} width={288} label={label} onClose={onClose}>
      {choices === undefined ? (
        <p className="px-2 py-1.5 text-sm text-ink-muted">…</p>
      ) : choices.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-ink-muted">{emptyLabel}</p>
      ) : (
        <ul className="grid max-h-64 list-none gap-1 overflow-auto p-0">
          {choices.map((choice, index) => (
            <li key={choice.slug}>
              <button
                type="button"
                autoFocus={index === 0}
                aria-current={choice.slug === current ? "true" : undefined}
                onClick={() => onPick(choice.slug)}
                className={cx(
                  "w-full truncate rounded-md px-2.5 py-1.5 text-start text-sm hover:bg-surface-muted focus-visible:bg-surface-muted",
                  choice.slug === current ? "font-semibold text-accent" : "text-ink",
                )}
              >
                {choice.title}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1 border-t border-rule pt-1">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-2.5 py-1 text-xs text-ink-muted underline decoration-rule underline-offset-2"
        >
          {cancelLabel}
        </button>
      </div>
    </AnchoredPopover>
  );
}

/**
 * Picking the products a product row shows, in the owner's order, raised
 * from the row's pick affordance. Multi-select against the live product
 * list; the pick replaces the row's `products` prop as one structural edit.
 */
export function ProductPicker({
  load,
  current,
  x,
  y,
  label,
  doneLabel,
  pickedLabel,
  emptyLabel,
  cancelLabel,
  onPick,
  onClose,
}: {
  load: () => Promise<StoreChoice[]>;
  /** Comma-separated slugs the row currently holds. */
  current: string;
  x: number;
  y: number;
  label: string;
  doneLabel: string;
  pickedLabel: string;
  emptyLabel: string;
  cancelLabel: string;
  onPick: (slugs: string[]) => void;
  onClose: () => void;
}) {
  const [choices, setChoices] = useState<StoreChoice[] | undefined>();
  const [picked, setPicked] = useState<string[]>(() =>
    current
      .split(",")
      .map((slug) => slug.trim())
      .filter(Boolean),
  );
  useEffect(() => {
    let active = true;
    load()
      .then((rows) => {
        if (active) setChoices(rows);
      })
      .catch(() => {
        if (active) setChoices([]);
      });
    return () => {
      active = false;
    };
  }, [load]);
  const toggle = (slug: string) =>
    setPicked((rows) =>
      rows.includes(slug) ? rows.filter((row) => row !== slug) : [...rows, slug],
    );
  return (
    <AnchoredPopover x={x} y={y} width={320} label={label} onClose={onClose}>
      <p className="px-2 py-1 text-xs text-ink-muted">
        {pickedLabel.replace("{count}", String(picked.length))}
      </p>
      {choices === undefined ? (
        <p className="px-2 py-1.5 text-sm text-ink-muted">…</p>
      ) : choices.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-ink-muted">{emptyLabel}</p>
      ) : (
        <ul className="grid max-h-64 list-none gap-1 overflow-auto p-0">
          {choices.map((choice) => (
            <li key={choice.slug}>
              <label
                className={cx(
                  "flex cursor-pointer items-baseline gap-2 rounded-md px-2.5 py-1.5 text-sm hover:bg-surface-muted",
                  picked.includes(choice.slug) ? "text-ink" : "text-ink-muted",
                )}
              >
                <input
                  type="checkbox"
                  checked={picked.includes(choice.slug)}
                  onChange={() => toggle(choice.slug)}
                  className="shrink-0"
                />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{choice.title}</span>
                  {choice.detail ? (
                    <span className="block truncate text-xs text-ink-muted">{choice.detail}</span>
                  ) : null}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex items-center gap-2 border-t border-rule pt-2">
        <Button type="button" onClick={() => onPick(picked)} disabled={!choices}>
          {doneLabel}
        </Button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-2.5 py-1 text-xs text-ink-muted underline decoration-rule underline-offset-2"
        >
          {cancelLabel}
        </button>
      </div>
    </AnchoredPopover>
  );
}

/**
 * Editing an image's alt text where the image renders (the audit's gap 7,
 * the half a text patch can carry): a small anchored field seeded with the
 * alt the picture currently shows. The apply is an ordinary canvas edit of
 * the block's own `alt` override.
 */
export function AltEditor({
  initial,
  x,
  y,
  label,
  applyLabel,
  cancelLabel,
  onApply,
  onClose,
}: {
  initial: string;
  x: number;
  y: number;
  label: string;
  applyLabel: string;
  cancelLabel: string;
  onApply: (value: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <AnchoredPopover x={x} y={y} width={288} label={label} onClose={onClose}>
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onApply(value);
        }}
      >
        <label className="grid gap-1">
          <span className="font-mono text-xs font-medium text-ink-muted">{label}</span>
          <input
            autoFocus
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="w-full rounded-md border border-rule bg-field px-3 py-2 text-sm text-ink"
          />
        </label>
        <div className="flex items-center gap-2">
          <Button type="submit">{applyLabel}</Button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2.5 py-1 text-xs text-ink-muted underline decoration-rule underline-offset-2"
          >
            {cancelLabel}
          </button>
        </div>
      </form>
    </AnchoredPopover>
  );
}

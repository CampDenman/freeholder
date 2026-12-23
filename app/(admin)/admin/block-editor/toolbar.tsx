"use client";

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import type { analyzeAccessibility } from "@/modules/cms/a11y-hints";
import { Button, cx } from "@/ui/primitives";
import type { EditorLabels } from "./types";

/* -------------------------------------------------------------- toolbar */

/**
 * The editor's own chrome (audit gaps 6 and 10): visible undo and redo with
 * disabled states, a history menu listing every recorded edit, and the way
 * into the zen surface. The keyboard shortcuts survive; they are no longer
 * the only door.
 */
export function EditorToolbar({
  labels,
  canUndo,
  canRedo,
  history,
  onUndo,
  onRedo,
  onJump,
  zen,
  onToggleZen,
}: {
  labels: EditorLabels;
  canUndo: boolean;
  canRedo: boolean;
  history: { undoable: { label: string; at: number }[]; redoable: { label: string; at: number }[] };
  onUndo: () => void;
  onRedo: () => void;
  onJump: (kind: "undo" | "redo", index: number) => void;
  zen: boolean;
  onToggleZen: () => void;
}) {
  const count = history.undoable.length + history.redoable.length;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="quiet" onClick={onUndo} disabled={!canUndo}>
        {labels.undo}
      </Button>
      <Button type="button" variant="quiet" onClick={onRedo} disabled={!canRedo}>
        {labels.redo}
      </Button>
      <details className="relative">
        <summary
          className={cx(
            "inline-flex cursor-pointer list-none items-center rounded-md border border-rule px-2.5 py-1.5 text-xs font-medium",
            count > 0 ? "text-ink" : "text-ink-muted",
          )}
        >
          {labels.history}
          {count > 0 ? ` (${count})` : ""}
        </summary>
        <div className="absolute start-0 z-40 mt-1 w-72 rounded-lg border border-rule bg-surface p-2 shadow-float">
          {history.undoable.length === 0 && history.redoable.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-ink-muted">{labels.historyCurrent}</p>
          ) : (
            <ol className="grid max-h-64 list-none gap-0.5 overflow-auto p-0">
              {history.undoable.map((entry, index) => (
                <li key={`u-${index}-${entry.at}`}>
                  <button
                    type="button"
                    onClick={() => onJump("undo", index)}
                    className="w-full rounded-md px-2.5 py-1.5 text-start text-sm text-ink-muted hover:bg-surface-muted focus-visible:bg-surface-muted"
                  >
                    {entry.label}
                  </button>
                </li>
              ))}
              <li
                aria-current="true"
                className="rounded-md bg-accent-soft px-2.5 py-1.5 text-sm font-medium text-accent"
              >
                {labels.historyCurrent}
              </li>
              {history.redoable.map((entry, index) => (
                <li key={`r-${index}-${entry.at}`}>
                  <button
                    type="button"
                    onClick={() => onJump("redo", index)}
                    className="w-full rounded-md px-2.5 py-1.5 text-start text-sm text-ink-muted hover:bg-surface-muted focus-visible:bg-surface-muted"
                  >
                    {entry.label}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </details>
      <Button type="button" variant="quiet" onClick={onToggleZen} className="ms-auto">
        {zen ? labels.exitFocus : labels.focusMode}
      </Button>
    </div>
  );
}

/* --------------------------------------------------------------------- a11y */

export function A11yHints({
  hints,
  labels,
}: {
  hints: ReturnType<typeof analyzeAccessibility>;
  labels: EditorLabels["a11y"];
}) {
  return (
    <section
      aria-label={labels.title}
      className="grid gap-2 rounded-lg border border-rule bg-surface p-4"
    >
      <h2 className="text-sm font-semibold text-ink">{labels.title}</h2>
      {hints.length === 0 ? (
        <p className="text-sm text-ink-muted">{labels.ok}</p>
      ) : (
        <ul className="grid gap-1.5 text-sm">
          {hints.map((hint, index) => (
            <li
              key={`${hint.code}-${hint.blockId ?? index}`}
              className={hint.severity === "error" ? "text-danger" : "text-ink-muted"}
            >
              {labels[hint.code]}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ status */

export function SaveStatus({
  status,
  error,
  conflict,
  conflictCounts,
  labels,
  onRetry,
  onReload,
  onKeepMine,
}: {
  status: "clean" | "dirty" | "saving" | "saved" | "failed";
  error?: string;
  conflict: boolean;
  conflictCounts?: string;
  labels: EditorLabels;
  onRetry: () => void;
  onReload?: () => void | Promise<void>;
  onKeepMine?: () => void | Promise<void>;
}) {

  if (status === "failed") {
    return (
      <p role="status" className="flex flex-wrap items-center gap-3 text-sm text-danger">
        {conflict ? labels.conflict : (error ?? labels.saveFailed)}
        {conflict && conflictCounts ? (
          <span className="text-ink-muted">{conflictCounts}</span>
        ) : null}
        {conflict ? (
          <>
            <button
              type="button"
              onClick={() => (onReload ? void onReload() : window.location.reload())}
              className="rounded-md border border-rule px-2.5 py-1 text-xs font-medium text-ink"
            >
              {labels.reload}
            </button>
            {onKeepMine ? (
              <button
                type="button"
                onClick={() => void onKeepMine()}
                className="rounded-md border border-rule px-2.5 py-1 text-xs font-medium text-ink"
              >
                {labels.keepMine}
              </button>
            ) : null}
          </>
        ) : (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md border border-rule px-2.5 py-1 text-xs font-medium text-ink"
          >
            {labels.retry}
          </button>
        )}
      </p>
    );
  }
  const text = {
    clean: labels.saved,
    dirty: labels.unsaved,
    saving: labels.saving,
    saved: labels.saved,
  }[status];
  // aria-live so the save state is announced rather than only seen.
  return (
    <p role="status" aria-live="polite" className="font-mono text-xs text-ink-muted">
      {text}
    </p>
  );
}

/* ---------------------------------------------------------------- publish */

/**
 * The audit's gap 8: one obvious way to push draft edits live.
 *
 * A draft/live chip says which state the page is in, and — while the page is
 * live — a single "Publish changes" action saves the draft and publishes it
 * atomically. Taking the site down to bring it back up is never part of the
 * flow; the header's Unpublish toggle stays as the separate, scarier action.
 */
export function PublishControl({
  published,
  focus,
  busy,
  labels,
  onPublish,
}: {
  published: boolean;
  focus?: boolean;
  busy: boolean;
  labels: EditorLabels;
  onPublish: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span
        className={cx(
          "rounded-full px-2.5 py-0.5 text-xs font-semibold",
          published ? "bg-success-soft text-success" : "bg-surface-muted text-ink-muted",
        )}
      >
        {published ? labels.live : labels.draft}
      </span>
      {published || focus ? (
        <Button type="button" onClick={onPublish} disabled={busy}>
          {busy ? labels.publishing : labels.publishChanges}
        </Button>
      ) : null}
    </div>
  );
}

export function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cx(
        "rounded-md border border-rule px-1.5 py-1 text-ink-muted",
        disabled && "opacity-40",
      )}
    >
      {children}
    </button>
  );
}

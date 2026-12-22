"use client";

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0

/* --------------------------------------------------------- store pickers */

/**
 * Where an anchored popover opens: logical margins, so an RTL admin's picker
 * anchors exactly where an LTR admin's does. Shared by every picker the
 * canvas raises.
 */
function popoverOrigin(x: number, y: number, width: number, height = 312) {
  const inlineStart =
    document.documentElement.dir === "rtl"
      ? Math.max(8, window.innerWidth - x - width)
      : Math.max(8, Math.min(x, Math.max(8, window.innerWidth - width - 8)));
  const blockStart = Math.max(8, Math.min(y, Math.max(8, window.innerHeight - height - 8)));
  return { marginInlineStart: inlineStart, marginBlockStart: blockStart };
}

export function AnchoredPopover({
  x,
  y,
  width,
  height,
  label,
  onClose,
  children,
}: {
  x: number;
  y: number;
  width: number;
  /** Expected height, so a tall popover still opens inside the viewport. */
  height?: number;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <div
        role="dialog"
        aria-label={label}
        className="fixed start-0 top-0 max-h-[calc(100vh-1rem)] overflow-auto rounded-lg border border-rule bg-surface p-2 shadow-raised"
        style={{ width, ...popoverOrigin(x, y, width, height) }}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

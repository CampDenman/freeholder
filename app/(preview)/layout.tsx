// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The editor canvas's shell (MASTER.md §32: "live responsive preview").
//
// Its own route group so the frame gets a bare document — no admin nav, no
// site chrome — while still inheriting the root layout's design tokens and
// theme attribute. The owner is editing the page, not the frame around it.
//
// Rendering the real blocks through the real `renderBlocks` is the whole point.
// A second "editor rendering" is how every page builder eventually shows you
// something you do not get; here the canvas and the public page are the same
// function, and only a flag differs.
//
// The frame renders the *stored* tree; `canvas-bridge.ts` layers the editor's
// local draft onto the typeable elements so a keystroke's preview does not
// wait for the autosave debounce, and a save still reloads the frame from
// stored state.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { headers } from "next/headers";
import { CSP_NONCE_HEADER } from "@/core/http/csp";
import { serializeInlineJson } from "@/core/http/inline-json";
import { getT } from "../i18n";
import { CanvasReady } from "./CanvasReady";
import { CANVAS_BRIDGE, CANVAS_DRAG, CANVAS_STUDIO } from "./canvas-bridge";

export const dynamic = "force-dynamic";

/** Authenticated view of unpublished content, so it is never indexable. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Selection affordances exist only here, never on the real page. */
const CANVAS_CSS = `
  .fh-canvas { display: grid; gap: 2rem; max-width: var(--fh-measure, 64rem); margin: 0 auto; padding: 3rem var(--fh-gutter, 1.5rem); }
  [data-block-id] { outline-offset: 3px; cursor: pointer; }
  [data-editable-prop] { cursor: text; }
  [data-editable-prop]:focus { outline: 2px solid var(--fh-accent); outline-offset: 2px; }
  [data-editable-rich] { cursor: text; white-space: normal; }
  [data-editable-rich]:focus { outline: 2px solid var(--fh-accent); outline-offset: 2px; }
  [data-hovered] { outline: 1px dashed var(--fh-rule); }
  [data-selected] { outline: 2px solid var(--fh-accent); }
  [data-block-id] { position: relative; }
  .fh-grip {
    position: absolute; inset-inline-start: -2rem; inset-block-start: 0;
    width: 24px; height: 24px;
    display: flex; align-items: center; justify-content: center;
    cursor: grab; border-radius: 0.25rem; appearance: none; padding: 0;
    background: var(--fh-surface); border: 1px solid var(--fh-rule-strong);
    font-size: 0.75rem; line-height: 1; font-family: inherit; user-select: none;
    /* Always rendered: a hidden control can never take focus, which would
       make the keyboard path unreachable, and the persistent handle is also
       how a first-timer sees where the blocks are. Full-strength ink keeps
       it inside the WCAG AA contrast budget in both themes; hover and focus
       sharpen the chrome around it. */
    color: var(--fh-ink);
    transition: border-color 0.12s ease, box-shadow 0.12s ease;
  }
  [data-hovered] > .fh-grip, [data-selected] > .fh-grip,
  [data-block-id]:focus-within > .fh-grip {
    border-color: var(--fh-accent);
    box-shadow: var(--fh-shadow-sm);
  }
  .fh-grip:focus-visible { outline: 2px solid var(--fh-focus); outline-offset: 2px; }
  [data-dragging] { opacity: 0.4; }
  [data-drop="before"]::before, [data-drop="after"]::after {
    content: ""; position: absolute; inset-inline: 0; height: 3px;
    background: var(--fh-accent); border-radius: 2px;
  }
  [data-drop="before"]::before { inset-block-start: -0.625rem; }
  [data-drop="after"]::after { inset-block-end: -0.625rem; }
  [data-drop="inside"] {
    outline: 2px dashed var(--fh-accent);
    outline-offset: 4px;
    background: var(--fh-accent-soft);
  }

  /* The drag ghost: the dragged block's own render, lifted translucent. The
     browser paints it as the drag image, offset so it sits under the
     pointer where the block was grabbed; it lives far off-screen in the
     document and is removed at dragend. */
  .fh-ghost {
    position: fixed; inset-inline-start: -10000px; inset-block-start: -10000px;
    z-index: -1; pointer-events: none; overflow: hidden;
    opacity: 0.92; border: 1px solid var(--fh-accent); border-radius: 0.5rem;
    background: var(--fh-surface); box-shadow: var(--fh-shadow-raised);
    padding: 0.5rem;
  }

  /* The move announcer for screen readers: status role, visually hidden,
     present in the frame because that is where grip focus lives. */
  .fh-sr-only {
    position: absolute; width: 1px; height: 1px; overflow: hidden;
    clip-path: inset(50%); white-space: nowrap;
  }

  /* The image block's on-canvas replace affordance, and the store sections'
     source-swap affordance — one pattern (a host wrapper, a replace button),
     two data attributes so the bridge can tell an asset swap from a
     collection swap. Token colours so both themes render it correctly;
     keyboard focus reveals it without a hover. */
  .fh-asset, .fh-store { position: relative; }
  .fh-asset-empty {
    display: flex; align-items: center; justify-content: center;
    min-height: 9rem; border: 1px dashed var(--fh-rule); border-radius: 0.5rem;
    color: var(--fh-ink-muted); font-size: 0.875rem;
  }
  .fh-store-empty {
    margin: 0; padding: 1.5rem; border: 1px dashed var(--fh-rule); border-radius: 0.5rem;
    color: var(--fh-ink-muted); font-size: 0.875rem;
  }
  .fh-replace {
    position: absolute; inset-block-start: 0.5rem; inset-inline-end: 0.5rem;
    padding: 0.3rem 0.65rem; border-radius: 0.375rem;
    border: 1px solid var(--fh-rule); background: var(--fh-surface);
    color: var(--fh-ink); font-size: 0.75rem; font-weight: 600;
    cursor: pointer; opacity: 0; transition: opacity 0.12s ease;
  }
  .fh-asset:hover .fh-replace, .fh-asset:focus-within .fh-replace,
  .fh-store:hover .fh-replace, .fh-store:focus-within .fh-replace,
  [data-selected] > .fh-replace,
  .fh-replace:focus { opacity: 1; }
  .fh-replace:focus-visible { outline: 2px solid var(--fh-accent); outline-offset: 2px; }

  /* The image block's alt-text affordance: the corner opposite the replace
     button, revealed the same way. */
  .fh-alt {
    position: absolute; inset-block-start: 0.5rem; inset-inline-start: 0.5rem;
    padding: 0.3rem 0.65rem; border-radius: 0.375rem;
    border: 1px solid var(--fh-rule); background: var(--fh-surface);
    color: var(--fh-ink); font-size: 0.75rem; font-weight: 600;
    cursor: pointer; opacity: 0; transition: opacity 0.12s ease;
  }
  .fh-asset:hover .fh-alt, .fh-asset:focus-within .fh-alt,
  [data-selected] > .fh-alt,
  .fh-alt:focus { opacity: 1; }
  .fh-alt:focus-visible { outline: 2px solid var(--fh-accent); outline-offset: 2px; }

  /* The image block's crop & focal affordance (C2.25): the bottom corner
     under the replace button, revealed the same way. */
  .fh-crop {
    position: absolute; inset-block-end: 0.5rem; inset-inline-end: 0.5rem;
    padding: 0.3rem 0.65rem; border-radius: 0.375rem;
    border: 1px solid var(--fh-rule); background: var(--fh-surface);
    color: var(--fh-ink); font-size: 0.75rem; font-weight: 600;
    cursor: pointer; opacity: 0; transition: opacity 0.12s ease;
  }
  .fh-asset:hover .fh-crop, .fh-asset:focus-within .fh-crop,
  [data-selected] > .fh-crop,
  .fh-crop:focus { opacity: 1; }
  .fh-crop:focus-visible { outline: 2px solid var(--fh-accent); outline-offset: 2px; }

  /* Persistent block outlines (the zen surface's "show structure"): every
     block keeps a dashed rule around it, sharpened to the accent when
     hovered or selected exactly as before. */
  .fh-outlines [data-block-id] { outline: 1px dashed var(--fh-rule-strong); outline-offset: 3px; }
  .fh-outlines [data-block-id]:hover { outline-color: var(--fh-rule); }
  .fh-outlines [data-block-id][data-selected] { outline: 2px solid var(--fh-accent); }
  .fh-outlines [data-block-id][data-hovered]:not([data-selected]) { outline: 1px dashed var(--fh-accent); }

  .fh-format, .fh-actions {
    display: flex; align-items: center; gap: .2rem; padding: .2rem;
    border: 1px solid var(--fh-rule); background: var(--fh-surface);
    color: var(--fh-ink); border-radius: .65rem; box-shadow: var(--fh-shadow-float);
  }
  .fh-format { position: fixed; z-index: 100; flex-wrap: wrap; width: 16rem; max-width: 97vw; }
  .fh-format [hidden], .fh-format[hidden] { display: none; }
  .fh-format form { display: flex; gap: .25rem; max-width: 100%; }
  .fh-format input { min-width: 0; background: var(--fh-field); padding: .25rem; border: 1px solid var(--fh-rule-strong); }
  .fh-format button, .fh-actions button { border-radius: .4rem; cursor: pointer; padding: .2rem .45rem; min-width: 1.8rem; min-height: 1.8rem; font-weight: 600; }
  .fh-format > button { flex: 1; }
  .fh-format [data-command="italic"] { font-style: italic; }
  .fh-format button:hover, .fh-actions button:hover { background: var(--fh-accent); color: var(--fh-on-accent); }
  .fh-actions {
    position: absolute; z-index: 12; inset-block-end: 100%; inset-inline-start: 0;
    opacity: 0; pointer-events: none; width: max-content; max-width: 100%;
    font: 600 .75rem var(--fh-font-sans, sans-serif);
    scroll-margin-top: 6rem;
  }
  .fh-actions button { scroll-margin-top: 6rem; }
  .fh-actions span { padding-inline: .4rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fh-grip { inset-inline-start: -24px; z-index: 10; }
  .fh-seam {
    position: absolute; z-index: 11; inset-inline: 0; top: 100%; height: 1.65rem;
    opacity: 0; cursor: pointer; color: var(--fh-accent); background: var(--fh-paper);
    font: 600 .75rem var(--fh-font-sans, sans-serif); border-block: 1px solid currentColor;
  }
  .fh-inside { top: auto; bottom: 0; inset-inline: auto 0; width: 1.7rem; }
  :is([data-hovered],[data-selected]) > .fh-actions, .fh-actions:focus-within,
  .fh-seam:is(:hover,:focus-visible) { opacity: 1; pointer-events: auto; }
  .fh-seam:is(:hover,:focus-visible) { z-index: 16; }
  [data-drop]::before, [data-drop]::after { z-index: 20; box-shadow: 0 0 .6rem var(--fh-accent); }
  [data-container="true"] { min-height: 2rem; }
  [data-editable-rich] :is(ol,ul) { padding-inline-start: 1.5rem; list-style: revert; }
  .fh-canvas > [data-block-id] { min-width: 0; }
  .fh-canvas > [data-block-id]:is([data-hovered],[data-selected],:focus-within) { z-index: 25; }
  .fh-canvas:has([data-editorial-home]) :is(h1,h2) {
    font-family: Georgia, "Iowan Old Style", "Palatino Linotype", serif; font-weight: 400; letter-spacing: -.025em; line-height: .98;
  }
  .fh-canvas:has([data-editorial-home]) h1 { font-size: clamp(2.5rem,5.2vw,4.25rem); }
  .fh-canvas:has([data-editorial-home]) h2 { font-size: clamp(2rem, 4vw, 3rem); }
  .fh-canvas:has([data-editorial-home]) [data-block-id="home-hero"] .fh-asset-body > picture img {
    width: 100%; height: 100%; object-fit: cover; object-position: 58% center;
    border-radius: 0;
  }
  [data-block-id="home-actions"] > .grid { display: flex; flex-wrap: wrap; gap: 1.75rem; padding-inline-start: 1.75rem; }
  [data-block-id="home-actions"] a { padding: .9rem 1.1rem; border-radius: .25rem; }
  @media (min-width: 48rem) {
    .fh-canvas:has([data-editorial-home] + [data-block-id="home-h1"] + [data-block-id="home-intro"] + [data-block-id="home-hero"] + [data-block-id="home-actions"]) {
      max-width:77.5rem; isolation:isolate; grid-template-columns: repeat(2,minmax(0,1fr));
      grid-template-rows: minmax(min-content, 1fr) auto minmax(min-content, 1fr);
    }
    .fh-canvas:has([data-editorial-home] + [data-block-id="home-h1"] + [data-block-id="home-intro"] + [data-block-id="home-hero"] + [data-block-id="home-actions"]) > [data-block-id] {
      grid-column: 1 / -1;
      &:is([data-block-id="home-h1"],[data-block-id="home-intro"],[data-block-id="home-actions"]) { grid-column: 1; z-index:1; background:var(--fh-paper); padding:1rem; margin-inline-start:2rem; }
      &[data-block-id="home-h1"] { align-self: end; }
      &[data-block-id="home-actions"] { align-self: start; }
      &[data-block-id="home-hero"] { grid-area: 1 / 1 / 4 / 3; min-height: 34rem; }
      &[data-block-id="home-hero"] :is(.fh-asset,.fh-asset-body,.fh-asset-body > picture) { display: block; height: 100%; }
    }
  }
`;

export default async function PreviewLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [t, requestHeaders] = await Promise.all([getT(), headers()]);
  const nonce = requestHeaders.get(CSP_NONCE_HEADER) ?? undefined;
  // The grip's tooltip and the move announcements are copy, so they come from
  // the catalog like the rest — injected as constants the scripts read
  // rather than hardcoded in them.
  const dragLabel = serializeInlineJson(t("cms.editor.dragBlock"));
  const announceUp = serializeInlineJson(t("cms.editor.announceMoveUp"));
  const announceDown = serializeInlineJson(t("cms.editor.announceMoveDown"));
  const announceMove = serializeInlineJson(t("cms.editor.announceMove"));
  return (
    <>
      <style nonce={nonce} dangerouslySetInnerHTML={{ __html: CANVAS_CSS }} />
      <div className="fh-canvas">{children}</div>
      <div className="fh-format" role="group" aria-label={t("cms.editor.format")} hidden>
        {(["bold", "italic", "code", "link", "bullet", "numbered"] as const).map((key, i) => (
          <button key={key} type="button" title={t(`cms.editor.${key}`)} aria-label={t(`cms.editor.${key}`)}
            data-command={["bold", "italic", "code", "link", "insertUnorderedList", "insertOrderedList"][i]}>
            {["B", "I", "<>", "↗", "• ≡", "1."][i]}
          </button>
        ))}
        <form hidden>
          <input aria-label={t("cms.editor.linkUrl")} placeholder={t("cms.editor.linkUrl")} required />
          <button type="submit">{t("common.save")}</button>
          <button type="button" data-cancel="">{t("common.cancel")}</button>
        </form>
      </div>
      <CanvasReady />
      <script
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html:
            `document.addEventListener("fh-hydrated", function () {
` +
            `var FH_DRAG_LABEL = ${dragLabel};` +
            `var FH_ANNOUNCE_UP = ${announceUp};` +
            `var FH_ANNOUNCE_DOWN = ${announceDown};` +
            `var FH_ANNOUNCE_MOVE = ${announceMove};` +
            CANVAS_BRIDGE +
            CANVAS_DRAG + CANVAS_STUDIO + "\n}, {once:true});",
        }}
      />
    </>
  );
}

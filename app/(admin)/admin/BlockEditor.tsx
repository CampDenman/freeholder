"use client";

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { analyzeAccessibility, type A11yContext } from "@/modules/cms/a11y-hints";
import { ListBullets } from "@phosphor-icons/react/dist/ssr";
import { Button, cx } from "@/ui/primitives";
import { moveBlock, type DropPosition } from "@/modules/cms/blocks/move";
import {
  collectById,
  duplicateNodes,
  EditorHistory,
  insertAfter,
  moveSiblings,
  readClipboard, removeNodes,
  setPropAtPath,
  writeClipboard,
} from "@/modules/cms/blocks/edit";
import { replaceNodes } from "@/modules/cms/section-instances";
import { PreviewCanvas, type FrameAnchor, type CanvasAction, type InsertTarget } from "./PreviewCanvas";
import type { ImageAspect, ImageCrop } from "@/core/media/framing";
import { CropFocalEditor, defaultLoadImage, defaultUploadImage } from "./block-editor/crop-focal";
import type {
  CropImage,
  EditorBlockType,
  EditorLabels,
  EditorNode,
  StoreChoice,
  StorePick,
} from "./block-editor/types";
import { A11yHints, EditorToolbar, PublishControl, SaveStatus } from "./block-editor/toolbar";
import { newId } from "./block-editor/types";
import { AnchoredPopover } from "./block-editor/popover";
import { AddBlock, BlockList, SectionActions } from "./block-editor/block-list";
import { AltEditor, AnchoredPicker, CollectionPicker, ProductPicker } from "./block-editor/pickers";

export type {
  EditorField,
  EditorBlockType,
  EditorNode,
  MediaLabels,
  CropImage,
  StoreChoice,
  EditorLabels,
} from "./block-editor/types";

export function BlockEditor({
  initialBlocks,
  blockTypes,
  labels,
  previewSrc,
  a11yContext = "page",
  published,
  save,
  onPublish,
  onKeepMine,
  onReloadDraft,
  onSaveAsSection,
  onDetachSection,
  listCollections,
  listProducts,
  uploadImage = defaultUploadImage,
  loadImage = defaultLoadImage,
}: {
  initialBlocks: EditorNode[];
  blockTypes: EditorBlockType[];
  labels: EditorLabels;
  /** The preview page for this subject. */
  previewSrc: string;
  a11yContext?: A11yContext;
  /** Whether the subject is live — drives the draft/live chip. */
  published?: boolean;
  /** Persists the whole tree. Throws with a readable message on refusal. */
  save: (blocks: EditorNode[]) => Promise<{
    error?: string;
    version?: number;
    conflict?: boolean;
    serverVersion?: number;
    added?: number;
    removed?: number;
    changed?: number;
  }>;
  /**
   * Save the current draft and publish it in one step (audit gap 8: pushing
   * edits live must never mean unpublishing first). Only page subjects wire
   * this; without it no publish chrome renders.
   */
  onPublish?: (blocks: EditorNode[]) => Promise<{
    error?: string;
    version?: number;
    conflict?: boolean;
    serverVersion?: number;
    added?: number;
    removed?: number;
    changed?: number;
  }>;
  onKeepMine?: (
    blocks: EditorNode[],
    serverVersion: number,
  ) => Promise<{
    error?: string;
    version?: number;
    conflict?: boolean;
  }>;
  onReloadDraft?: () => Promise<{
    error?: string;
    version?: number;
    blocks?: EditorNode[];
  }>;
  onSaveAsSection?: (
    nodes: EditorNode[],
    name: string,
  ) => Promise<{ error?: string; instance?: EditorNode }>;
  onDetachSection?: (node: EditorNode) => Promise<{ error?: string; nodes?: EditorNode[] }>;
  /**
   * The store pickers' data sources. Injected so the editor stays testable;
   * page subjects wire the catalog-backed server actions.
   */
  listCollections?: () => Promise<StoreChoice[]>;
  listProducts?: () => Promise<StoreChoice[]>;
  /**
   * Upload one file from the canvas picker. Defaults to the media library's
   * own resumable pipeline (upload-client.ts) — injected only so tests can
   * observe it.
   */
  uploadImage?: (
    file: File,
    options: { signal: AbortSignal; onProgress: (percent: number) => void },
  ) => Promise<{ id: string; filename: string }>;
  /** Resolve a picture for the crop tool; defaults to `media.resolveImage`. */
  loadImage?: (assetId: string) => Promise<CropImage | null>;
}) {
  const [blocks, setBlocks] = useState<EditorNode[]>(initialBlocks);
  const [selectedId, setSelectedId] = useState<string | undefined>(initialBlocks[0]?.id);
  const [inspector, setInspector] = useState(true);
  const [insert, setInsert] = useState<InsertTarget>();
  const rail = useRef<HTMLDivElement>(null);
  const selectCanvas = useCallback((id?: string) => {
    setSelectedId(id);
    setSelectedIds(id ? [id] : []);
    if (id) requestAnimationFrame(() => {
      const item = rail.current?.querySelector<HTMLElement>('[data-outline-id="' + CSS.escape(id) + '"]');
      item?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    });
  }, []);
  const [selectedIds, setSelectedIds] = useState<string[]>(initialBlocks[0] ? [initialBlocks[0].id] : []);
  const history = useRef(new EditorHistory());
  /** Bumped on every history change so the undo chrome re-renders. */
  const [historyVersion, setHistoryVersion] = useState(0);
  /** Bumped on every successful save; reloads the canvas. */
  const [savedVersion, setSavedVersion] = useState(0);
  const [status, setStatus] = useState<"clean" | "dirty" | "saving" | "saved" | "failed">("clean");
  const [error, setError] = useState<string | undefined>();
  const [conflict, setConflict] = useState(false);
  const [serverVersion, setServerVersion] = useState<number | undefined>();
  const [conflictCounts, setConflictCounts] = useState<string | undefined>();
  /** Screen-reader confirmation of the last editor-side move. */
  const [moveAnnouncement, setMoveAnnouncement] = useState("");
  const [publishing, setPublishing] = useState(false);
  /** The zen/full-screen surface (audit gap 10). */
  const [zen, setZen] = useState(false);
  /** Persistent block outlines on the canvas. */
  const [outlines, setOutlines] = useState(false);
  /** The canvas zoom in the zen surface. */
  const [zoom, setZoom] = useState(1);

  /**
   * Files uploaded from the canvas picker this session. The server built the
   * asset choices when the editor opened; a fresh upload joins them here so
   * the picker, the form's select and the crop tool all know it at once.
   */
  const [uploaded, setUploaded] = useState<{ value: string; label: string }[]>([]);
  const effectiveTypes = useMemo(
    () =>
      uploaded.length === 0
        ? blockTypes
        : blockTypes.map((type) => ({
            ...type,
            fields: type.fields.map((field) =>
              field.kind === "asset" && field.assetKind !== "video"
                ? {
                    ...field,
                    choices: [
                      ...(field.choices ?? []),
                      ...uploaded.filter(
                        (extra) =>
                          !(field.choices ?? []).some((choice) => choice.value === extra.value),
                      ),
                    ],
                  }
                : field,
            ),
          })),
    [blockTypes, uploaded],
  );
  const byType = useMemo(() => new Map(effectiveTypes.map((b) => [b.type, b])), [effectiveTypes]);

  const blockLabel = useCallback(
    (type: string | undefined) => (type ? (byType.get(type)?.label ?? type) : ""),
    [byType],
  );

  /** A history label from one of the templates, naming the block. */
  const historyLabel = useCallback(
    (template: string, type: string | undefined) => template.replace("{label}", blockLabel(type)),
    [blockLabel],
  );

  // The tree as last sent, so autosave can tell a real change from a rerender.
  const savedRef = useRef(JSON.stringify(initialBlocks));
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;

  const persist = useCallback(async () => {
    const snapshot = JSON.stringify(blocksRef.current);
    if (snapshot === savedRef.current) { setStatus("saved"); return; }
    setStatus("saving");
    const result = await save(blocksRef.current);
    if (result.error) {
      setError(result.error);
      setConflict(Boolean(result.conflict));
      setServerVersion(result.serverVersion);
      setConflictCounts(
        result.conflict
          ? `+${result.added ?? 0} / −${result.removed ?? 0} / ~${result.changed ?? 0}`
          : undefined,
      );
      setStatus("failed");
      return;
    }
    savedRef.current = snapshot;
    setError(undefined);
    setConflict(false);
    setServerVersion(undefined);
    setConflictCounts(undefined);
    setStatus(JSON.stringify(blocksRef.current) === snapshot ? "saved" : "dirty");
    setSavedVersion((n) => n + 1);
  }, [save]);

  /**
   * Commit the next tree: history record, the ref the autosave snapshots, and
   * React state, in that order — the ref must read as the new tree before
   * anything awaits, which is what lets a structural canvas edit save
   * immediately instead of waiting out the debounce.
   *
   * `editKey` coalesces: typing into one field (canvas or form) extends the
   * open record rather than stacking one entry per keystroke. Any edit
   * without a key (add, move, remove) closes the run.
   */
  const mutate = useCallback(
    (next: EditorNode[], options?: { label?: string; editKey?: string }) => {
      const current = blocksRef.current;
      history.current.push(
        current,
        options?.label ?? labels.historyEdit.replace("{label}", ""),
        next,
        options?.editKey,
      );
      blocksRef.current = next;
      setBlocks(next);
      setStatus("dirty");
      setHistoryVersion((n) => n + 1);
    },
    [labels.historyEdit],
  );

  // Autosave, debounced. Deliberately not on every keystroke: each save writes
  // a ContentRevision, and a version per character would make the history
  // useless as a history.
  useEffect(() => {
    if (status !== "dirty") return;
    const timer = setTimeout(() => void persist(), 1200);
    return () => clearTimeout(timer);
  }, [blocks, status, persist]);

  /**
   * Push the current draft live in one step (audit gap 8).
   *
   * The save runs first so the publish validates exactly what the owner sees;
   * `onPublish` performs both. The live page is never taken down to come back
   * up — `cms.publishPage` copies the draft over the published tree in one
   * transaction, so the storefront cannot 404 mid-flow.
   */
  const publishNow = useCallback(async () => {
    if (!onPublish || publishing) return;
    setPublishing(true);
    const snapshot = JSON.stringify(blocksRef.current);
    try {
      const result = await onPublish(blocksRef.current);
      if (result.error) {
        setError(result.error);
        setConflict(Boolean(result.conflict));
        setServerVersion(result.serverVersion);
        setConflictCounts(
          result.conflict
            ? `+${result.added ?? 0} / −${result.removed ?? 0} / ~${result.changed ?? 0}`
            : undefined,
        );
        setStatus("failed");
        return;
      }
      savedRef.current = snapshot;
      setError(undefined);
      setConflict(false);
      setStatus(JSON.stringify(blocksRef.current) === snapshot ? "saved" : "dirty");
      setSavedVersion((n) => n + 1);
    } catch {
      // A transport error can arrive after the server committed. Ask the owner
      // to check the live page before retrying rather than claiming no change.
      setError(labels.publishFailed);
      setStatus("failed");
    } finally {
      setPublishing(false);
    }
  }, [onPublish, publishing, labels.publishFailed]);

  /**
   * Confirm an editor-side move to screen readers: which block, and where it
   * now sits. Canvas-side moves (drops, grip arrows) announce inside the
   * frame instead, where grip focus lives, so a move is never announced twice.
   *
   * `tree` is the tree *after* the move: the callers pass the tree they just
   * committed, because the state ref still reads as the move's origin until
   * React commits.
   */
  const announcePosition = useCallback(
    (blockId: string | undefined, tree?: EditorNode[]) => {
      if (!blockId) return;
      const source = tree ?? blocksRef.current;
      const positionOf = (nodes: EditorNode[]): { index: number; total: number } | undefined => {
        for (let i = 0; i < nodes.length; i++) {
          if (nodes[i]!.id === blockId) return { index: i + 1, total: nodes.length };
          const children = nodes[i]!.children;
          if (children) {
            const hit = positionOf(children);
            if (hit) return hit;
          }
        }
        return undefined;
      };
      const node = collectById(source, new Set([blockId]))[0];
      const position = positionOf(source);
      if (!node || !position) return;
      const label = byType.get(node.type)?.label ?? node.type;
      setMoveAnnouncement(
        labels.movedTo
          .replace("{label}", label)
          .replace("{position}", String(position.index))
          .replace("{total}", String(position.total)),
      );
    },
    [byType, labels.movedTo],
  );

  const selectedSet = () =>
    new Set(selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : []);

  /**
   * Undo and redo (audit gap 6 — the buttons and the history menu above the
   * canvas route here, and so do Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y). The
   * keyboard shortcuts were always there; the visible chrome is what makes
   * them discoverable.
   */
  const applyHistory = useCallback((next: EditorNode[] | undefined) => {
    if (!next) return;
    history.current.breakRun();
    blocksRef.current = next;
    setBlocks(next);
    setStatus("dirty");
    setHistoryVersion((n) => n + 1);
  }, []);

  const undo = useCallback(() => {
    applyHistory(history.current.undo(blocksRef.current));
  }, [applyHistory]);

  const redo = useCallback(() => {
    applyHistory(history.current.redo(blocksRef.current));
  }, [applyHistory]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (typing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
        event.preventDefault();
        const taken = collectById(blocksRef.current, selectedSet());
        mutate(duplicateNodes(blocksRef.current, selectedSet()), {
          label: taken[0] ? historyLabel(labels.historyDuplicate, taken[0].type) : undefined,
        });
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
        const taken = collectById(blocksRef.current, selectedSet());
        if (taken.length === 0) return;
        event.preventDefault();
        void navigator.clipboard.writeText(writeClipboard(taken));
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") {
        event.preventDefault();
        void navigator.clipboard.readText().then((raw) => {
          const nodes = readClipboard(raw);
          if (!nodes) return;
          mutate(insertAfter(blocksRef.current, selectedId, nodes), {
            label: historyLabel(labels.historyAdd, nodes[0]?.type),
          });
        });
        return;
      }
      if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
        event.preventDefault();
        const selected = collectById(blocksRef.current, selectedSet());
        const next = moveSiblings(
          blocksRef.current,
          selectedSet(),
          event.key === "ArrowUp" ? -1 : 1,
        );
        mutate(next, {
          label: historyLabel(labels.historyMove, selected[0]?.type),
        });
        // `selectedIds` mirrors even a single selection, so one entry is
        // exactly the "one block selected" case worth announcing.
        const only = selectedIds.length === 1 ? selectedIds[0] : undefined;
        announcePosition(only, next);
        return;
      }
      if (event.key === "/") {
        event.preventDefault();
        setInsert({ x: 24, y: 100 });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, selectedIds, announcePosition, undo, redo, mutate, historyLabel, labels]);

  /**
   * Apply a block dragged somewhere else on the canvas.
   *
   * The decision about whether the move is legal lives in `moveBlock`, which
   * is pure and tested — a container dropped into its own child would detach
   * that branch, and a component is the wrong place to be sure about that. An
   * illegal move leaves the tree untouched and marks nothing dirty: the
   * canvas did not move its DOM either, so a refused drop simply never lands.
   */
  const applyMove = useCallback(
    (blockId: string, targetId: string, position: string) => {
      const current = blocksRef.current;
      // No cast needed: EditorNode and BlockNode are the same shape, which
      // is the point — the editor is holding the block tree, not a parallel
      // model of it that has to be translated back and forth.
      const moved = moveBlock(current, blockId, targetId, position as DropPosition);
      if (!moved) return;
      const movedNode = collectById(current, new Set([blockId]))[0];
      history.current.push(current, historyLabel(labels.historyMove, movedNode?.type), moved);
      blocksRef.current = moved;
      setBlocks(moved);
      setStatus("dirty");
      setHistoryVersion((n) => n + 1);
    },
    [historyLabel, labels.historyMove],
  );

  /**
   * Apply an edit made directly on the canvas.
   *
   * `useCallback` because the canvas subscribes to it: a new identity on every
   * render would tear down and re-add the message listener each keystroke.
   *
   * `prop` is usually a flat prop ("text"); it can also be a dotted path into
   * an array prop ("items.0.question"), and `value` anything the prop holds —
   * a string for a text edit, the typed document for a rich region, a slug
   * for a store source. The path walk lives in `setPropAtPath`, shared with
   * nothing else because nothing else needs it.
   *
   * Continuous typing into the same prop is one history record (the editKey
   * coalesces), and the ref is committed synchronously so a structural edit
   * — a swapped collection, a re-picked row — can persist immediately and
   * let the canvas's invisible reload show the new shelf at once instead of
   * waiting out the debounce.
   *
   * The canvas is *not* reloaded afterwards for plain text. It already shows
   * what was typed — it is where the typing happened — and refreshing the
   * frame mid-sentence would throw the caret away. The tree and the canvas
   * agree; the save catches up on its own rhythm.
   */
  const applyInlineEdit = useCallback(
    (blockId: string, prop: string, value: unknown, options?: { structural?: boolean }) => {
      const current = blocksRef.current;
      const walk = (nodes: EditorNode[]): EditorNode[] =>
        nodes.map((node) =>
          node.id === blockId
            ? { ...node, props: setPropAtPath(node.props, prop, value) }
            : node.children
              ? { ...node, children: walk(node.children) }
              : node,
        );
      const next = walk(current);
      if (next === current) return;
      const node = collectById(current, new Set([blockId]))[0];
      history.current.push(
        current,
        historyLabel(labels.historyEdit, node?.type),
        next,
        `${blockId}:${prop}`,
      );
      blocksRef.current = next;
      setBlocks(next);
      setStatus("dirty");
      setHistoryVersion((n) => n + 1);
      if (options?.structural) void persist();
    },
    [historyLabel, labels.historyEdit, persist],
  );

  /**
   * Several props of one block as one edit and one history record — the
   * crop tool's apply (crop, focal point and frame shape together), and an
   * asset swap that drops the old picture's crop. Structural: the canvas
   * cannot repaint a crop from the draft, so it saves at once and the
   * invisible reload shows the server's own rendering of the result.
   */
  const applyPropsEdit = useCallback(
    (blockId: string, patch: Record<string, unknown>, options?: { structural?: boolean }) => {
      const current = blocksRef.current;
      const walk = (nodes: EditorNode[]): EditorNode[] =>
        nodes.map((node) => {
          if (node.id === blockId) {
            let props = node.props;
            for (const [key, value] of Object.entries(patch)) {
              props = setPropAtPath(props, key, value);
            }
            return { ...node, props };
          }
          return node.children ? { ...node, children: walk(node.children) } : node;
        });
      const next = walk(current);
      const node = collectById(current, new Set([blockId]))[0];
      if (!node) return;
      history.current.push(current, historyLabel(labels.historyEdit, node.type), next);
      blocksRef.current = next;
      setBlocks(next);
      setStatus("dirty");
      setHistoryVersion((n) => n + 1);
      if (options?.structural) void persist();
    },
    [historyLabel, labels.historyEdit, persist],
  );

  // A replace affordance on the canvas — an image's, or a commerce block's
  // collection/product pick — raises the anchored picker; the pick itself is
  // an ordinary canvas edit (the named prop) from there on.
  const [propPick, setPropPick] = useState<
    { blockId: string; prop: string; x: number; y: number } | undefined
  >();
  // The store sections' source affordances and the image's alt affordance
  // raise anchored popovers; a store pick is *structural* — it changes what
  // the server must resolve — so it saves immediately and the canvas's
  // invisible reload shows the new shelf at once.
  const [collectionPick, setCollectionPick] = useState<StorePick | undefined>();
  const [productPickState, setProductPickState] = useState<StorePick | undefined>();
  const [altEdit, setAltEdit] = useState<StorePick | undefined>();
  const [cropEdit, setCropEdit] = useState<{ blockId: string; x: number; y: number } | undefined>();

  const pickerFor = (pick: { blockId: string; prop: string }) => {
    const node = collectById(blocksRef.current, new Set([pick.blockId]))[0];
    const field = node
      ? byType
          .get(node.type)
          ?.fields.find(
            (f) =>
              f.name === pick.prop &&
              (f.kind === "asset" || f.kind === "collection" || f.kind === "product"),
          )
      : undefined;
    if (!field) return undefined;
    // The field's own choices carry the translated "None" entry, exactly as
    // the form panel's select renders it — one library, two doors.
    const preview = labels.preview;
    const meta =
      field.kind === "asset"
        ? { label: preview.replaceImage, empty: preview.noAssets }
        : field.kind === "collection"
          ? { label: preview.replaceCollection, empty: preview.noCollections }
          : { label: preview.replaceProduct, empty: preview.noProducts };
    return {
      choices: field.choices ?? [],
      ...meta,
      // Upload rides the picker for image fields (the audit's gap 7): the
      // file goes through the media library's own resumable pipeline.
      uploadable: field.kind === "asset" && field.assetKind !== "video",
    };
  };

  const activePicker = propPick ? pickerFor(propPick) : undefined;

  // Stable identities matter: PreviewCanvas subscribes to these, and a new
  // function per render would tear the message listener down and re-add it on
  // every keystroke — measured as ~2ms of keystroke→preview regression.
  const handleAssetPick = useCallback(
    (blockId: string, prop: string, anchor: FrameAnchor) =>
      setPropPick({ blockId, prop, x: anchor.x, y: anchor.y }),
    [],
  );
  const handleCollectionPick = useCallback(
    (blockId: string, prop: string, current: string, anchor: FrameAnchor) =>
      setCollectionPick({ blockId, prop, current, x: anchor.x, y: anchor.y }),
    [],
  );
  const handleProductPick = useCallback(
    (blockId: string, prop: string, current: string, anchor: FrameAnchor) =>
      setProductPickState({ blockId, prop, current, x: anchor.x, y: anchor.y }),
    [],
  );
  const handleAltEdit = useCallback(
    (blockId: string, prop: string, current: string, anchor: FrameAnchor) =>
      setAltEdit({ blockId, prop, current, x: anchor.x, y: anchor.y }),
    [],
  );
  const handleCropEdit = useCallback(
    (blockId: string, _prop: string, anchor: FrameAnchor) =>
      setCropEdit({ blockId, x: anchor.x, y: anchor.y }),
    [],
  );

  /**
   * Choosing an asset from the picker. A different picture drops the old
   * one's crop and focal override — a rectangle drawn on one photograph means
   * nothing on another — in the same history record as the swap.
   */
  const pickAsset = useCallback(
    (blockId: string, prop: string, value: string | undefined) => {
      const node = collectById(blocksRef.current, new Set([blockId]))[0];
      const framed =
        node &&
        prop === "assetId" &&
        node.props[prop] !== value &&
        (node.props.crop !== undefined ||
          node.props.focalX !== undefined ||
          node.props.focalY !== undefined);
      if (framed) {
        applyPropsEdit(blockId, {
          [prop]: value,
          crop: undefined,
          focalX: undefined,
          focalY: undefined,
        });
      } else {
        applyInlineEdit(blockId, prop, value);
      }
    },
    [applyInlineEdit, applyPropsEdit],
  );
  const cropNode = cropEdit ? collectById(blocks, new Set([cropEdit.blockId]))[0] : undefined;

  const canvasProps = {
    src: previewSrc,
    version: savedVersion,
    draft: blocks,
    selectedId,
    onSelect: selectCanvas,
    onInsert: setInsert,
    onAction: (id: string, action: CanvasAction) => {
      const source = blocksRef.current;
      const ids = new Set([id]);
      const node = collectById(source, ids)[0];
      if (!node) return;
      const next = action === "duplicate" ? duplicateNodes(source, ids)
        : action === "remove" ? removeNodes(source, ids)
        : moveSiblings(source, ids, action === "moveUp" ? -1 : 1);
      const label = action === "duplicate" ? labels.historyDuplicate
        : action === "remove" ? labels.historyRemove : labels.historyMove;
      mutate(next, { label: historyLabel(label, node.type) });
      selectCanvas(action === "remove" ? undefined : id);
      if (action === "duplicate" || action === "remove") void persist();
      else announcePosition(id, next);
    },
    onEdit: applyInlineEdit,
    onMove: applyMove,
    // Media assets and commerce entity picks both raise the one anchored
    // picker (#453's unified propPick); the store sections' source swaps and
    // the image's alt editor raise their own.
    onAssetPick: handleAssetPick,
    onPropPick: handleAssetPick,
    onCollectionPick: handleCollectionPick,
    onProductPick: handleProductPick,
    onAltEdit: handleAltEdit,
    onCropEdit: labels.media ? handleCropEdit : undefined,
    outlines,
    labels: labels.preview,
  } as const;

  // The history snapshot the toolbar renders. `historyVersion` is read here
  // so every push/undo/redo/jump re-renders the chrome even though the stack
  // itself lives in a ref.
  const historyState =
    historyVersion < 0 ? { undoable: [], redoable: [] } : history.current.entries();

  return (
    <div data-studio="" role={zen ? "dialog" : undefined} aria-modal={zen || undefined} aria-label={zen ? labels.focusMode : undefined}
      className={cx("min-w-0", zen && "fixed inset-0 z-50 overflow-auto bg-paper p-3")}
      onKeyDown={event => { if (event.key === "Escape" && !event.defaultPrevented) setZen(false); }}>
      <div className="sticky top-0 z-30 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-rule bg-surface p-2 shadow-sm">
      <EditorToolbar
        labels={labels}
        canUndo={history.current.canUndo()}
        canRedo={history.current.canRedo()}
        history={historyState}
        onUndo={undo}
        onRedo={redo}
        onJump={(kind, index) => {
          const tree =
            kind === "undo"
              ? history.current.restoreUndo(index, blocksRef.current)
              : history.current.restoreRedo(index, blocksRef.current);
          applyHistory(tree);
        }}
        zen={zen}
        onToggleZen={() => { setInspector(zen); setZen(!zen); }}
      />

        <Button type="button" variant="quiet" onClick={event => {
          const box = event.currentTarget.getBoundingClientRect();
          setInsert({ x: box.left, y: box.bottom });
        }}><span aria-hidden="true">+</span>{labels.addBlock}</Button>
        <button type="button" className="rounded-md border border-rule px-3 py-2 text-xs font-semibold"
          aria-pressed={inspector} onClick={() => setInspector(!inspector)}>{labels.inspector ?? labels.preview.region}</button>
            <button
              type="button"
              aria-pressed={outlines}
              onClick={() => setOutlines((value) => !value)}
              className={cx(
                "inline-flex items-center gap-1.5 rounded-md border border-rule px-2.5 py-1.5 text-xs font-medium",
                outlines ? "bg-accent text-on-accent" : "text-ink-muted",
              )}
            >
              <ListBullets size={14} weight="bold" />
              {outlines ? labels.hideOutlines : labels.showOutlines}
            </button>
            <label className="ms-auto flex items-center gap-2 text-xs font-medium text-ink-muted">
              {labels.zoom}
              <select
                value={String(zoom)}
                onChange={(event) => setZoom(Number(event.target.value))}
                className="rounded-md border border-rule bg-field px-2 py-1 text-xs text-ink"
              >
                {["1", "0.75", "0.5"].map((value) => (
                  <option key={value} value={value}>
                    {Math.round(Number(value) * 100)}%
                  </option>
                ))}
              </select>
            </label>
          <SaveStatus
            status={status}
            error={error}
            conflict={conflict}
            conflictCounts={conflictCounts}
            labels={labels}
            onRetry={() => void persist()}
            onReload={
              onReloadDraft
                ? async () => {
                    const result = await onReloadDraft();
                    if (result.error || !result.blocks) {
                      setError(result.error ?? labels.saveFailed);
                      return;
                    }
                    setBlocks(result.blocks);
                    savedRef.current = JSON.stringify(result.blocks);
                    setConflict(false);
                    setError(undefined);
                    setStatus("saved");
                    setSavedVersion((n) => n + 1);
                  }
                : undefined
            }
            onKeepMine={
              onKeepMine && serverVersion !== undefined
                ? async () => {
                    const result = await onKeepMine(blocksRef.current, serverVersion);
                    if (result.error) {
                      setError(result.error);
                      setConflict(Boolean(result.conflict));
                      setStatus("failed");
                      return;
                    }
                    savedRef.current = JSON.stringify(blocksRef.current);
                    setConflict(false);
                    setError(undefined);
                    setStatus("saved");
                    setSavedVersion((n) => n + 1);
                  }
                : undefined
            }
          />
          {/* Announces editor-side moves to screen readers; canvas-side moves
              announce inside the frame, where grip focus lives. aria-live
              without role="status" so the save status stays the only status. */}
          <p className="sr-only" aria-live="polite">
            {moveAnnouncement}
          </p>
          {onPublish ? (
            <PublishControl
              published={published === true}
              focus={zen}
              busy={publishing}
              labels={labels}
              onPublish={() => void publishNow()}
            />
          ) : null}
      </div>
      <div className={cx("grid min-w-0 gap-4 lg:items-start", inspector && "lg:grid-cols-[minmax(300px,340px)_minmax(0,1fr)]")}>
        <div ref={rail} className={cx("grid max-h-[38svh] min-w-0 gap-3 overflow-auto overscroll-contain p-1 lg:max-h-[calc(100svh-9rem)]", !inspector && "hidden")}>
          <BlockList
            nodes={blocks}
            onChange={mutate}
            byType={byType}
            blockTypes={effectiveTypes}
            labels={labels}
            selectedId={selectedId}
            selectedIds={selectedIds}
            historyLabel={historyLabel}
            onAnnounce={announcePosition}
            onSelect={(id, additive) => {
              setSelectedId(id);
              if (!id) {
                setSelectedIds([]);
                return;
              }
              setSelectedIds((current) => {
                if (!additive) return [id];
                return current.includes(id)
                  ? current.filter((item) => item !== id)
                  : [...current, id];
              });
            }}
          />
          <SectionActions
            labels={labels}
            selected={collectById(blocks, selectedSet())}
            onSaveAsSection={onSaveAsSection}
            onDetachSection={onDetachSection}
            onReplace={(ids, next) =>
              mutate(replaceNodes(blocks, ids, next), {
                label: historyLabel(labels.historyAdd, collectById(blocks, ids)[0]?.type),
              })
            }
          />
          <A11yHints
            hints={analyzeAccessibility(blocks, { context: a11yContext })}
            labels={labels.a11y}
          />
        </div>

        {/* Sticky so the canvas stays in view while the controls scroll —
            otherwise editing the fourth block means losing sight of the page. */}
        <div className="min-w-0 lg:sticky lg:top-28">
          <div style={{ zoom }}><PreviewCanvas {...canvasProps} /></div>
        </div>
      </div>

      {insert && <AnchoredPopover x={insert.x} y={insert.y} width={Math.min(380, window.innerWidth - 16)}
        height={430} label={labels.addBlock} onClose={() => setInsert(undefined)}>
        <div className="max-h-[min(26rem,75vh)] overflow-auto">
          <AddBlock labels={labels} blockTypes={effectiveTypes} onClose={() => setInsert(undefined)}
            onAdd={(type, starter) => {
              const definition = byType.get(type);
              if (!definition) return;
              const node = { id: newId(type), type, props: structuredClone(starter ?? definition.starter),
                ...(definition.container ? { children: [] } : {}) };
              const next = insertAtSeam(blocksRef.current, insert, node);
              if (!next) return;
              mutate(next, { label: historyLabel(labels.historyAdd, type) });
              setInspector(true);
              selectCanvas(node.id);
              void persist();
            }} />
        </div>
      </AnchoredPopover>}

      {/* The anchored popovers ride above everything, zen surface included. */}
      {propPick && activePicker ? (
        <AnchoredPicker
          choices={activePicker.choices}
          x={propPick.x}
          y={propPick.y}
          label={activePicker.label}
          emptyLabel={activePicker.empty}
          cancelLabel={labels.cancel}
          onPick={(value) => {
            // An empty pick clears the prop, as the form select does.
            pickAsset(propPick.blockId, propPick.prop, value || undefined);
            setPropPick(undefined);
          }}
          onClose={() => setPropPick(undefined)}
          upload={
            activePicker.uploadable && labels.media
              ? {
                  labels: labels.media,
                  send: uploadImage,
                  onUploaded: (asset) => {
                    // The new file joins the library's choices and lands on
                    // the block in one step — upload *is* the pick.
                    setUploaded((current) => [
                      ...current.filter((entry) => entry.value !== asset.id),
                      { value: asset.id, label: asset.filename },
                    ]);
                    pickAsset(propPick.blockId, propPick.prop, asset.id);
                    setPropPick(undefined);
                  },
                }
              : undefined
          }
        />
      ) : null}
      {collectionPick && listCollections ? (
        <CollectionPicker
          load={listCollections}
          current={collectionPick.current}
          x={collectionPick.x}
          y={collectionPick.y}
          label={labels.chooseCollection}
          emptyLabel={labels.noCollections}
          cancelLabel={labels.cancel}
          onPick={(slug) => {
            applyInlineEdit(collectionPick.blockId, collectionPick.prop, slug, {
              structural: true,
            });
            setCollectionPick(undefined);
          }}
          onClose={() => setCollectionPick(undefined)}
        />
      ) : null}
      {productPickState && listProducts ? (
        <ProductPicker
          load={listProducts}
          current={productPickState.current}
          x={productPickState.x}
          y={productPickState.y}
          label={labels.chooseProducts}
          doneLabel={labels.done}
          pickedLabel={labels.pickedProducts}
          emptyLabel={labels.noProducts}
          cancelLabel={labels.cancel}
          onPick={(slugs) => {
            applyInlineEdit(
              productPickState.blockId,
              productPickState.prop,
              slugs.map((slug) => ({ slug })),
              { structural: true },
            );
            setProductPickState(undefined);
          }}
          onClose={() => setProductPickState(undefined)}
        />
      ) : null}
      {altEdit ? (
        <AltEditor
          initial={altEdit.current}
          x={altEdit.x}
          y={altEdit.y}
          label={labels.altText}
          applyLabel={labels.altApply}
          cancelLabel={labels.cancel}
          onApply={(value) => {
            applyInlineEdit(altEdit.blockId, altEdit.prop, value || undefined);
            setAltEdit(undefined);
          }}
          onClose={() => setAltEdit(undefined)}
        />
      ) : null}
      {cropEdit && labels.media && typeof cropNode?.props.assetId === "string" ? (
        <CropFocalEditor
          key={`${cropEdit.blockId}:${cropNode.props.assetId}`}
          assetId={cropNode.props.assetId}
          initial={{
            crop: cropNode.props.crop as ImageCrop | undefined,
            focalX: cropNode.props.focalX as number | undefined,
            focalY: cropNode.props.focalY as number | undefined,
            aspect: (cropNode.props.aspect as ImageAspect | undefined) ?? "original",
          }}
          x={cropEdit.x}
          y={cropEdit.y}
          labels={labels.media}
          cancelLabel={labels.cancel}
          load={loadImage}
          onApply={(patch) => {
            applyPropsEdit(cropEdit.blockId, patch, { structural: true });
            setCropEdit(undefined);
          }}
          onClose={() => setCropEdit(undefined)}
        />
      ) : null}
    </div>
  );
}


// Refuse stale targets instead of silently appending in a different container.
export function insertAtSeam(nodes: EditorNode[], target: InsertTarget, incoming: EditorNode): EditorNode[] | undefined {
  if (target.parentId) {
    for (const node of nodes) {
      if (!node.children) continue;
      const children = insertAtSeam(node.children, node.id === target.parentId
        ? { ...target, parentId: undefined } : target, incoming);
      if (children) return nodes.map(item => item === node ? { ...item, children } : item);
    }
    return undefined;
  }
  const at = target.insertAfterId ? nodes.findIndex(node => node.id === target.insertAfterId) + 1 : nodes.length;
  if (target.insertAfterId && !at) return undefined;
  return [...nodes.slice(0, at), incoming, ...nodes.slice(at)];
}

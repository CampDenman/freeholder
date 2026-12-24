"use client";

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  DotsSixVertical,
  Trash,
} from "@phosphor-icons/react/dist/ssr";
import { Button, cx } from "@/ui/primitives";
import { duplicateNodes, filterPalette, removeNodes } from "@/modules/cms/blocks/edit";
import { sectionKeyOf } from "@/modules/cms/section-instances";
import { type EditorBlockType, type EditorLabels, type EditorNode } from "./types";
import { IconButton } from "./toolbar";
import { Field } from "./field";

/* -------------------------------------------------------------- block list */

const blockMime = "application/x-freeholder-block-id";

export function BlockList({
  nodes,
  onChange,
  byType,
  blockTypes,
  labels,
  selectedId,
  selectedIds,
  historyLabel,
  onSelect,
  onAnnounce,
}: {
  nodes: EditorNode[];
  onChange: (next: EditorNode[], options?: { label?: string; editKey?: string }) => void;
  byType: Map<string, EditorBlockType>;
  blockTypes: EditorBlockType[];
  labels: EditorLabels;
  selectedId?: string;
  selectedIds: string[];
  historyLabel: (template: string, type: string | undefined) => string;
  onSelect: (id: string | undefined, additive?: boolean) => void;
  /** Confirms an editor-side reorder to screen readers, with the tree it produced. */
  onAnnounce?: (blockId: string, tree?: EditorNode[]) => void;
}) {
  const [dragging, setDragging] = useState<number | undefined>();

  const move = (from: number, to: number) => {
    if (to < 0 || to >= nodes.length) return;
    const next = [...nodes];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    onChange(next, { label: historyLabel(labels.historyMove, moved?.type) });
    onAnnounce?.(moved!.id, next);
  };

  const [line, setLine] = useState<number>();
  return (
    <div className="grid gap-3">
      {nodes.length === 0 ? (
        <p className="rounded-lg border border-dashed border-rule px-4 py-8 text-center text-sm text-ink-muted">
          {labels.empty}
        </p>
      ) : (
        <ol className="grid list-none gap-3 p-0">
          {nodes.map((node, index) => (
            <li
              key={node.id}
              data-outline-id={node.id}
              onDragOver={(event) => {
                if (dragging === undefined) return;
                event.preventDefault();
                event.stopPropagation();
                const box = event.currentTarget.getBoundingClientRect();
                setLine(index + Number(event.clientY > box.top + box.height / 2));
              }}
              onDrop={(event) => {
                if (dragging === undefined || line === undefined) return;
                if (event.dataTransfer.getData(blockMime) !== nodes[dragging]?.id) return;
                event.preventDefault();
                event.stopPropagation();
                move(dragging, line > dragging ? line - 1 : line);
                setDragging(undefined);
                setLine(undefined);
              }}
              className={cx(
                "rounded-lg border bg-surface transition-colors",
                selectedId === node.id || selectedIds.includes(node.id)
                  ? "border-accent"
                  : "border-rule",
                dragging === index && "opacity-50",
                line === index && "fh-before",
                line === nodes.length && index === nodes.length - 1 && "fh-after",
              )}
            >
              <BlockCard
                node={node}
                selectedId={selectedId}
                selectedIds={selectedIds}
                onSelect={onSelect}
                definition={byType.get(node.type)}
                labels={labels}
                blockTypes={blockTypes}
                byType={byType}
                historyLabel={historyLabel}
                onLift={() => setDragging(index)}
                onEnd={() => { setDragging(undefined); setLine(undefined); }}
                isFirst={index === 0}
                isLast={index === nodes.length - 1}
                onAnnounce={onAnnounce}
                onMoveUp={() => move(index, index - 1)}
                onMoveDown={() => move(index, index + 1)}
                onDuplicate={() =>
                  onChange(duplicateNodes(nodes, new Set([node.id])), {
                    label: historyLabel(labels.historyDuplicate, node.type),
                  })
                }
                onRemove={() =>
                  onChange(removeNodes(nodes, new Set([node.id])), {
                    label: historyLabel(labels.historyRemove, node.type),
                  })
                }
                onChange={(next, options) =>
                  onChange(
                    nodes.map((n, i) => (i === index ? next : n)),
                    options,
                  )
                }
              />
            </li>
          ))}
        </ol>
      )}


    </div>
  );
}

function snippet(props: Record<string, unknown>) {
  const value = props.text ?? props.label ?? props.heading ?? props.body;
  if (typeof value === "string") return value.slice(0, 42);
  return JSON.stringify(value)?.match(/"text":"([^"]+)/)?.[1]?.slice(0, 42);
}

function BlockCard({
  node,
  definition,
  labels,
  blockTypes,
  byType,
  selectedId,
  selectedIds,
  historyLabel,
  onSelect,
  onLift, onEnd,
  isFirst,
  isLast,
  onAnnounce,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onRemove,
  onChange,
}: {
  node: EditorNode;
  definition: EditorBlockType | undefined;
  labels: EditorLabels;
  blockTypes: EditorBlockType[];
  byType: Map<string, EditorBlockType>;
  selectedId?: string;
  selectedIds: string[];
  historyLabel: (template: string, type: string | undefined) => string;
  onSelect: (id: string | undefined, additive?: boolean) => void;
  onLift: () => void; onEnd: () => void;
  isFirst: boolean;
  isLast: boolean;
  onAnnounce?: (blockId: string, tree?: EditorNode[]) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onChange: (next: EditorNode, options?: { label?: string; editKey?: string }) => void;
}) {
  // A form-field edit coalesces with the typing run of the same field
  // (same edit key the canvas uses), so undo steps are whole edits.
  const setProp = (name: string, value: unknown) =>
    onChange(
      { ...node, props: { ...node.props, [name]: value } },
      {
        label: historyLabel(labels.historyEdit, node.type),
        editKey: `${node.id}:${name}`,
      },
    );

  return (
    <div>
      <div
        className="flex items-center gap-2 border-b border-rule bg-surface-muted px-3 py-2"
      >
        <span draggable onDragStart={event => {
          event.dataTransfer.setData(blockMime, node.id);
          onLift();
        }} onDragEnd={onEnd} aria-hidden="true" title={labels.reorder} className="cursor-grab text-ink-muted">
          <DotsSixVertical size={15} weight="bold" />
        </span>
        <button type="button" className="min-w-0 grow truncate text-start text-xs font-semibold"
          aria-expanded={selectedId === node.id}
          onClick={event => onSelect(selectedId === node.id && !event.shiftKey ? undefined : node.id, event.shiftKey)}>
          {definition?.label ?? node.type}
          <span className="ms-2 font-normal text-ink-muted">{snippet(node.props)}</span>
        </button>
        <div className="ms-auto flex items-center gap-1">
          <IconButton label={labels.moveUp} onClick={onMoveUp} disabled={isFirst}>
            <ArrowUp size={14} weight="bold" />
          </IconButton>
          <IconButton label={labels.moveDown} onClick={onMoveDown} disabled={isLast}>
            <ArrowDown size={14} weight="bold" />
          </IconButton>
          <IconButton label={labels.duplicate} onClick={onDuplicate}>
            <Copy size={14} weight="bold" />
          </IconButton>
          <IconButton label={labels.remove} onClick={onRemove}>
            <Trash size={14} weight="bold" />
          </IconButton>
        </div>
      </div>

      <div className={selectedId === node.id ? "grid min-w-0 gap-4 p-3" : "min-w-0"}>
        {selectedId === node.id && (definition?.fields ?? []).map((field) => (
          <Field
            key={field.name}
            field={field}
            value={node.props[field.name]}
            onChange={(value) => setProp(field.name, value)}
            idPrefix={node.id}
            labels={labels}
          />
        ))}

        {definition?.container ? (
          <div className="border-s-2 border-rule ps-1">
            <BlockList
              nodes={node.children ?? []}
              onChange={(children, options) => onChange({ ...node, children }, options)}
              byType={byType}
              blockTypes={blockTypes}
              labels={labels}
              selectedId={selectedId}
              selectedIds={selectedIds}
              historyLabel={historyLabel}
              onSelect={onSelect}
              onAnnounce={onAnnounce}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function SectionActions({
  labels,
  selected,
  onSaveAsSection,
  onDetachSection,
  onReplace,
}: {
  labels: EditorLabels;
  selected: EditorNode[];
  onSaveAsSection?: (
    nodes: EditorNode[],
    name: string,
  ) => Promise<{ error?: string; instance?: EditorNode }>;
  onDetachSection?: (node: EditorNode) => Promise<{ error?: string; nodes?: EditorNode[] }>;
  onReplace: (ids: Set<string>, next: EditorNode[]) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  if (!onSaveAsSection && !onDetachSection) return null;
  if (selected.length === 0) return null;
  const only = selected.length === 1 ? selected[0] : undefined;
  const canDetach = Boolean(only && sectionKeyOf(only) && onDetachSection);
  return (
    <div className="flex flex-wrap items-end gap-2">
      {onSaveAsSection ? (
        <>
          <label className="grid gap-1">
            <span className="bg-surface font-mono text-xs text-ink">
              {labels.sectionName ?? "Section name"}
            </span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="rounded-md border border-rule bg-field px-3 py-2 text-sm text-ink"
            />
          </label>
          <Button
            type="button"
            variant="quiet" className="!bg-surface !text-ink"
            onClick={() => {
              if (!name.trim()) return;
              void onSaveAsSection(selected, name.trim()).then((result) => {
                if (result.error) {
                  setError(result.error);
                  return;
                }
                if (result.instance) {
                  onReplace(new Set(selected.map((node) => node.id)), [result.instance]);
                  setName("");
                  setError(undefined);
                }
              });
            }}
          >
            {labels.saveAsSection ?? "Save as Section"}
          </Button>
        </>
      ) : null}
      {canDetach ? (
        <Button
          type="button"
          variant="quiet" className="!bg-surface !text-ink"
          onClick={() => {
            void onDetachSection!(only!).then((result) => {
              if (result.error) {
                setError(result.error);
                return;
              }
              if (result.nodes) {
                onReplace(new Set([only!.id]), result.nodes);
                setError(undefined);
              }
            });
          }}
        >
          {labels.detachSection ?? "Detach"}
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------ add a block */

export function AddBlock({
  onClose,
  blockTypes,
  labels,
  onAdd,
}: {
  blockTypes: EditorBlockType[];
  labels: EditorLabels;
  onClose: () => void;
  onAdd: (type: string, starter?: Record<string, unknown>) => void;
}) {
  const [query, setQuery] = useState("");
  const matches = filterPalette(
    blockTypes.map((block) => ({
      type: block.paletteId ?? block.type,
      insertType: block.type,
      label: block.label,
      starter: block.starter,
    })),
    query,
  );

  return (
    <div className="grid gap-2 rounded-lg border border-rule bg-surface p-3">
      <label className="grid gap-1">
        <span className="bg-surface font-mono text-xs text-ink">{labels.slash}</span>
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && matches[0]) {
              event.preventDefault();
              onAdd(matches[0].insertType, matches[0].starter);
              onClose();
              setQuery("");
            }
            if (event.key === "Escape") {
              onClose();
              setQuery("");
            }
          }}
          placeholder="/"
          className="w-full rounded-md border border-rule bg-field px-3 py-2 text-sm text-ink"
        />
      </label>
      <ul className="grid list-none grid-cols-2 gap-2 p-0">
        {matches.map((block) => (
          <li key={block.type}>
            <button
              type="button"
              onClick={() => {
                onAdd(block.insertType, block.starter);
                onClose();
                setQuery("");
              }}
              className="w-full rounded-md border border-rule px-3 py-2 text-start text-sm text-ink"
            >
              {block.label}
            </button>
          </li>
        ))}
      </ul>
      <div>
        <button
          type="button"
          onClick={() => {
            onClose();
            setQuery("");
          }}
          className="text-xs text-ink-muted underline decoration-rule underline-offset-2"
        >
          {labels.cancel}
        </button>
      </div>
    </div>
  );
}

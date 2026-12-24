"use client";

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
import { Plus } from "@phosphor-icons/react/dist/ssr";
import { RichField } from "../RichField";
import { type EditorField, type EditorLabels, emptyValue, moveItem } from "./types";

/* ----------------------------------------------------------------- fields */

export function Field({
  field,
  value,
  onChange,
  idPrefix,
  labels,
}: {
  field: EditorField;
  value: unknown;
  onChange: (value: unknown) => void;
  idPrefix: string;
  labels: EditorLabels;
}) {
  const id = `${idPrefix}-${field.name}`;
  const control =
    "w-full rounded-md border border-rule bg-field px-3 py-2 text-sm text-ink focus-visible:border-accent";

  if (field.kind === "boolean") {
    return (
      <label className="flex items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
        />
        {field.label}
      </label>
    );
  }

  if (field.kind === "asset" || field.kind === "collection" || field.kind === "product") {
    // Values stay strings: an asset id is a uuid, a collection/product pick
    // is a public slug, and the numeric coercion the literal-union control
    // needs would mangle both. All three pick from choices the server
    // resolved (media library, published collections, active products), so
    // the form select and the on-canvas picker draw from one list.
    return (
      <div className="grid gap-1.5">
        <label htmlFor={id} className="font-mono text-xs font-medium text-ink-muted">
          {field.label}
        </label>
        <select
          id={id}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value || undefined)}
          className={control}
        >
          {(field.choices ?? []).map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (field.kind === "choice") {
    return (
      <div className="grid gap-1.5">
        <label htmlFor={id} className="font-mono text-xs font-medium text-ink-muted">
          {field.label}
        </label>
        <select
          id={id}
          value={typeof value === "string" || typeof value === "number" ? String(value) : ""}
          onChange={(event) => {
            const raw = event.target.value;
            // Literal unions are numeric on the wire for things like heading
            // level; the schema will refuse a string where it wants 2.
            const asNumber = Number(raw);
            onChange(raw !== "" && !Number.isNaN(asNumber) ? asNumber : raw);
          }}
          className={control}
        >
          {(field.choices ?? []).map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (field.kind === "list") {
    const items = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
    const itemFields = field.itemFields ?? [];
    return (
      <div className="grid gap-2">
        <span className="font-mono text-xs font-medium text-ink-muted">{field.label}</span>
        <ol className="grid list-none gap-2 p-0">
          {items.map((item, index) => (
            <li key={index} className="grid gap-2 rounded-md border border-rule p-2.5">
              {itemFields.map((sub) => (
                <Field
                  key={sub.name}
                  field={sub}
                  value={item[sub.name]}
                  idPrefix={`${id}-${index}`}
                  labels={labels}
                  onChange={(next) =>
                    onChange(
                      items.map((row, i) => (i === index ? { ...row, [sub.name]: next } : row)),
                    )
                  }
                />
              ))}
              <div className="flex flex-wrap items-center gap-3">
                {/*
                  Order is meaning for most lists — a menu, a set of links —
                  so an item moves one place at a time with a real button,
                  which a keyboard and a screen reader can both reach.
                */}
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => onChange(moveItem(items, index, index - 1))}
                  className="text-xs text-ink-muted underline decoration-rule underline-offset-2 disabled:no-underline disabled:opacity-40"
                >
                  {labels.moveUp}
                </button>
                <button
                  type="button"
                  disabled={index === items.length - 1}
                  onClick={() => onChange(moveItem(items, index, index + 1))}
                  className="text-xs text-ink-muted underline decoration-rule underline-offset-2 disabled:no-underline disabled:opacity-40"
                >
                  {labels.moveDown}
                </button>
                <button
                  type="button"
                  onClick={() => onChange(items.filter((_, i) => i !== index))}
                  className="text-xs text-ink-muted underline decoration-rule underline-offset-2"
                >
                  {labels.removeItem}
                </button>
              </div>
            </li>
          ))}
        </ol>
        <div>
          <button
            type="button"
            onClick={() =>
              onChange([
                ...items,
                Object.fromEntries(itemFields.map((sub) => [sub.name, emptyValue(sub)])),
              ])
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-rule px-2.5 py-1.5 text-xs font-medium text-ink"
          >
            <Plus size={13} weight="bold" />
            {labels.addItem}
          </button>
        </div>
      </div>
    );
  }

  if (field.kind === "datetime") {
    // A wall-clock time with no zone of its own: the block reads it in the
    // business's zone, which is the clock the owner is looking at.
    return (
      <div className="grid gap-1.5">
        <label htmlFor={id} className="font-mono text-xs font-medium text-ink-muted">
          {field.label}
        </label>
        <input
          id={id}
          type="datetime-local"
          value={typeof value === "string" ? value.slice(0, 16) : ""}
          onChange={(event) => onChange(event.target.value)}
          className={control}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-1.5">
      {field.kind !== "rich" && <label htmlFor={id} className="font-mono text-xs font-medium text-ink-muted">
        {field.label}
      </label>}
      {field.kind === "rich" ? (
        <RichField
          id={id}
          label={field.label}
          value={value}
          onChange={onChange}
          labels={{
            bold: labels.bold,
            italic: labels.italic,
            code: labels.code,
            link: labels.link,
            bullet: labels.bullet,
            numbered: labels.numbered,
            hint: labels.richHint,
            htmlRefused: labels.richHtmlRefused,
          }}
        />
      ) : field.kind === "multiline" ? (
        <textarea
          id={id}
          rows={4}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
          className={control}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
          className={control}
        />
      )}
    </div>
  );
}

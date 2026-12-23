// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use client";
import { useActionState, type ReactNode } from "react";
import { change } from "./actions";
export function Form({
  op,
  labels,
  children,
  button,
  id,
}: {
  op: string;
  labels: Record<string, string>;
  children?: ReactNode;
  button: string;
  id?: string;
}) {
  const [result, action, pending] = useActionState(change, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="op" value={op} />
      {id && <input type="hidden" name="clientId" value={id} />}
      {children}
      <button
        disabled={pending}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
      >
        {button}
      </button>
      <div role="status">
        {result.message === "verify" ? (
          <a className="underline" href="/security/verify?returnTo=/admin/passport">
            {labels.verify}
          </a>
        ) : (
          result.message && labels[result.message]
        )}
      </div>
      {result.snippet && (
        <label className="block">
          {labels.once}
          <textarea
            className="block w-full font-mono text-sm"
            readOnly
            rows={7}
            onFocus={(e) => e.currentTarget.select()}
            value={result.snippet}
          />
        </label>
      )}
    </form>
  );
}

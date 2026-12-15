// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use client";
// The delivery-method picker's live half (C3.25 slice 3).
//
// The shopper always chooses: no method is picked on their behalf unless it
// is the only one, because a silent default once charged a parcel rate or
// handed out a free pickup depending on row order (2026-10-23 review).
// Without JavaScript the first submission carries no choice; when more than
// one method applies, catalog.checkoutCart refuses with a field error and the
// page renders those methods here from `initial`, already quoted for the
// address the shopper gave. With JavaScript, the address fields are watched
// and catalog.quoteShipping's eligible methods are offered as radios — the
// same service the server re-runs authoritatively, so the preview can never
// disagree with the charge.

import { useEffect, useRef, useState } from "react";
import { quoteDeliveryAction, type DeliveryQuotes } from "./checkout-actions";

export interface DeliveryMethodsLabels {
  legend: string;
  note: string;
  noShipping: string;
  noneReach: string;
  working: string;
}

const ADDRESS_IDS = ["checkout-country", "checkout-region", "checkout-postal"];

/**
 * Format integer minor units with the currency's own ISO-4217 exponent and no
 * float math (MASTER.md §15.4), keeping the client bundle free of the full
 * server locale catalog.
 */
export function formatDeliveryPrice(
  amountMinor: number,
  currency: string,
  locale?: string,
): string {
  const format = new Intl.NumberFormat(locale, { style: "currency", currency });
  const exponent = format.resolvedOptions().maximumFractionDigits ?? 2;
  const sign = amountMinor < 0 ? "-" : "";
  const digits = String(Math.abs(Math.trunc(amountMinor))).padStart(exponent + 1, "0");
  const whole = digits.slice(0, digits.length - exponent);
  const fraction = digits.slice(digits.length - exponent);
  const decimal = `${sign}${whole}${fraction ? `.${fraction}` : ""}`;
  return format.format(decimal as Intl.StringNumericLiteral);
}

export function DeliveryMethods({
  labels,
  initial = null,
  chosen,
  invalid,
  locale,
}: {
  labels: DeliveryMethodsLabels;
  /** Methods quoted on the server for a returned address. */
  initial?: DeliveryQuotes | null;
  /** The method the shopper picked before a refusal. */
  chosen?: string;
  /** The refusal was about the method: mark the group and name the error. */
  invalid?: { message: string };
  /** Active display locale for currency formatting. */
  locale?: string;
}) {
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [quotes, setQuotes] = useState<DeliveryQuotes | null>(initial);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const hadInitial = useRef(initial !== null);

  useEffect(() => {
    const root = rootRef.current;
    const form = root?.closest("form");
    if (!root || !form) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const valueOf = (id: string) =>
      form.querySelector<HTMLInputElement>(`#${id}`)?.value?.trim() ?? "";
    const refresh = () => {
      const country = valueOf("checkout-country");
      if (!country || country.length !== 2) {
        setQuotes(null);
        setBusy(false);
        return;
      }
      const run = ++seq.current;
      setBusy(true);
      void quoteDeliveryAction({
        country,
        region: valueOf("checkout-region") || undefined,
        postal: valueOf("checkout-postal") || undefined,
      })
        .then((result) => {
          if (seq.current === run) setQuotes(result);
        })
        .catch(() => undefined)
        .finally(() => {
          if (seq.current === run) setBusy(false);
        });
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 250);
    };
    for (const id of ADDRESS_IDS) {
      const field = form.querySelector(`#${id}`);
      field?.addEventListener("input", schedule);
      field?.addEventListener("change", schedule);
    }
    if (!hadInitial.current) {
      refresh();
    }
    return () => {
      clearTimeout(timer);
      for (const id of ADDRESS_IDS) {
        const field = form.querySelector(`#${id}`);
        field?.removeEventListener("input", schedule);
        field?.removeEventListener("change", schedule);
      }
    };
  }, []);

  const only = quotes?.quotes.length === 1 ? quotes.quotes[0]!.methodId : undefined;
  return (
    <fieldset
      ref={rootRef}
      className="grid gap-2"
      data-delivery-methods
      {...(invalid ? { "aria-invalid": true, "aria-describedby": "checkout-method-error" } : {})}
    >
      <legend className="text-sm font-semibold text-ink">{labels.legend}</legend>
      {invalid ? (
        <span id="checkout-method-error" className="text-xs font-semibold text-danger">
          {invalid.message}
        </span>
      ) : null}
      {quotes === null ? (
        <p className="text-sm text-ink-muted">{busy ? labels.working : labels.note}</p>
      ) : !quotes.needed ? (
        <p className="text-sm text-ink-muted">{labels.noShipping}</p>
      ) : quotes.quotes.length === 0 ? (
        <p className="text-sm text-danger">{labels.noneReach}</p>
      ) : (
        <div className="grid gap-2" role="radiogroup">
          {quotes.quotes.map((quote) => (
            <label
              key={quote.methodId}
              className="flex cursor-pointer items-center gap-3 rounded-md border border-rule bg-surface px-3 py-2.5 text-sm text-ink transition-colors hover:border-accent has-[:checked]:border-accent has-[:checked]:bg-paper"
            >
              <input
                type="radio"
                name="shippingMethodId"
                value={quote.methodId}
                required
                defaultChecked={quote.methodId === (chosen || only)}
              />
              <span className="font-medium text-ink">{quote.name}</span>
              <span className="ms-auto tabular-nums text-ink-muted">
                {formatDeliveryPrice(quote.amountMinor, quote.currency, locale)}
              </span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

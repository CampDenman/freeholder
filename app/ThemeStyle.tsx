// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use client";

// A server action can refresh the root layout with a new request nonce.
// The open document still enforces the nonce from its initial response.
export function ThemeStyle({ nonce, css }: { nonce?: string; css: string }) {
  const documentNonce = typeof document === "undefined"
    ? nonce
    : document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || nonce;
  return <style nonce={documentNonce} dangerouslySetInnerHTML={{ __html: css }} />;
}

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use client";

import { useEffect } from "react";

export function CanvasReady() {
  useEffect(() => {
    document.dispatchEvent(new Event("fh-hydrated"));
  }, []);
  return null;
}

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use client";
// Browser policy reconciliation and Core Web Vitals collection (C1.18).
import { useEffect, useState } from "react";
import { useReportWebVitals } from "next/web-vitals";
import {
  analyticsCollectionAllowed,
  analyticsConsentNeedsSync,
  type AnalyticsConsentPolicy,
} from "@/modules/analytics/settings";
import {
  analyticsIdentifiersAllowed,
  type AnalyticsConsentState,
} from "@/modules/analytics/visitor";

type WebVitalMetric = {
  id: string;
  name: string;
  value: number;
  delta: number;
  rating: string;
  navigationType: string;
};

const CORE_WEB_VITALS = new Set(["CLS", "FCP", "INP", "LCP", "TTFB"]);
const WEB_VITAL_RATINGS = new Set(["good", "needs-improvement", "poor"]);

function WebVitalsReporter() {
  useReportWebVitals((metric: WebVitalMetric) => {
    if (
      !CORE_WEB_VITALS.has(metric.name) ||
      !WEB_VITAL_RATINGS.has(metric.rating) ||
      !Number.isFinite(metric.value) ||
      metric.value < 0 ||
      !Number.isFinite(metric.delta)
    ) {
      return;
    }
    void fetch("/api/analytics/vitals", {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: metric.id,
        metric: metric.name,
        value: metric.value,
        delta: Math.max(0, metric.delta),
        rating: metric.rating,
        navigationType: metric.navigationType || "navigate",
      }),
    }).catch(() => undefined);
  });
  return null;
}

export function AnalyticsRuntime({
  policy,
  state,
  hasIdentity,
}: {
  policy: AnalyticsConsentPolicy;
  state: AnalyticsConsentState | null;
  hasIdentity: boolean;
}) {
  const [enabled, setEnabled] = useState(
    hasIdentity &&
      analyticsCollectionAllowed(policy, state) &&
      analyticsIdentifiersAllowed(state),
  );

  useEffect(() => {
    // Durable choices are refreshed through the policy-aware endpoint. The
    // edge can slide a 30-minute session, but only this endpoint knows the
    // owner's configured retention boundary for the visitor cookie.
    if (
      !analyticsConsentNeedsSync(policy, state) &&
      !analyticsIdentifiersAllowed(state)
    ) return;
    let live = true;
    void fetch("/api/analytics/consent", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "sync" }),
    })
      .then((response) => response.ok ? response.json() : null)
      .then((result: { enabled?: boolean } | null) => {
        if (live) setEnabled(result?.enabled === true);
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, [policy, state]);

  return enabled ? <WebVitalsReporter /> : null;
}

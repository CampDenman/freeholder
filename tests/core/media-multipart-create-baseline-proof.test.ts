// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Pure baseline controls confer no provider/session authority.
import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import type {
  TransferInventoryConfiguration,
  TransferInventoryPage,
} from "../../scripts/media-transfer.mjs";
import {
  appendMultipartCreateBaseline,
  finishMultipartCreateBaseline,
  multipartBaselineResultDigest,
  newMultipartCreateBaseline,
  nextMultipartBaselinePage,
  type MultipartCreateBaseline,
} from "@/core/media/multipart/multipart-create-baseline-proof";
const key = "original/new.bin",
  namespace = "a".repeat(64),
  configuration: TransferInventoryConfiguration = {
    versioning: "disabled",
    softDeleteSeconds: 0,
    retentionSeconds: 0,
  };
const initial = () =>
  newMultipartCreateBaseline({ callId: randomUUID(), namespace, keyDigest: "b".repeat(64) });
function step(
  baseline: MultipartCreateBaseline,
  result?: TransferInventoryConfiguration | TransferInventoryPage,
) {
  const next = nextMultipartBaselinePage(baseline);
  if (!next) throw Error("No page expected");
  const actual =
    result ?? (next.kind === "configuration" ? configuration : { entries: [], next: null });
  return appendMultipartCreateBaseline(
    baseline,
    {
      ...next,
      requestId: randomUUID(),
      resultDigest: multipartBaselineResultDigest(actual),
      count: "entries" in actual ? actual.entries.length : 0,
      nextCursorDigest: "entries" in actual && actual.next ? transferDigest(actual.next) : null,
      ...("versioning" in actual ? { configuration: actual } : {}),
    },
    key,
    actual,
  );
}
describe("first original multipart pre-dispatch baseline", () => {
  it("seals only after both exact complete policy/object/version/session passes, without assigning a session, FIN or remote terminal outcome", () => {
    let baseline = initial();
    for (let i = 0; i < 8; i++) baseline = step(baseline);
    expect(nextMultipartBaselinePage(baseline)).toBeNull();
    const sealed = finishMultipartCreateBaseline(baseline);
    expect(sealed).toMatchObject({
      state: "complete",
      callId: baseline.callId,
      namespace,
      keyDigest: baseline.keyDigest,
    });
    expect(sealed.pages).toHaveLength(8);
    expect(sealed).not.toHaveProperty("uploadId");
    expect(sealed).not.toHaveProperty("writerFinishedAt");
  });
  it("refuses a missing provider family or incomplete second pass", () => {
    let baseline = initial();
    for (let i = 0; i < 7; i++) baseline = step(baseline);
    expect(() => finishMultipartCreateBaseline(baseline)).toThrow("Both complete");
  });
  for (const kind of ["object", "version", "delete_marker", "session"] as const)
    it(`refuses an actually listed original ${kind} despite a current-key404`, () => {
      let baseline = step(initial());
      if (kind !== "object") baseline = step(baseline);
      if (kind === "session") baseline = step(baseline);
      expect(() =>
        step(baseline, {
          entries: [
            {
              kind,
              key,
              bytes: kind === "delete_marker" ? 0 : 6,
              current: false,
              ...(kind === "session" ? { sessionId: "retained-session" } : {}),
            },
          ],
          next: null,
        }),
      ).toThrow("Existing physical bytes");
    });
  it("refuses a namespace policy change between passes", () => {
    let baseline = initial();
    for (let i = 0; i < 4; i++) baseline = step(baseline);
    expect(() => step(baseline, { ...configuration, versioning: "Enabled" })).toThrow(
      "policy changed",
    );
  });
  it("retains complete original cursor ancestry and refuses an empty truncated page or loop", () => {
    const baseline = step(initial()),
      first = {
        entries: [{ kind: "object" as const, key: "other/original.bin", bytes: 4, current: true }],
        next: { token: "actual-next" },
      },
      paged = step(baseline, first);
    expect(nextMultipartBaselinePage(paged)).toEqual({
      pass: 0,
      kind: "objects",
      cursorDigest: transferDigest({ token: "actual-next" }),
    });
    expect(() => step(paged, { entries: [], next: { token: "again" } })).toThrow(
      "conflicting page",
    );
    expect(() => step(paged, { ...first, next: { token: "actual-next" } })).toThrow(
      "conflicting page",
    );
  });
  it("refuses another parsed page under an existing actual result digest and duplicate physical request identity", () => {
    const baseline = step(initial()),
      result = { entries: [], next: null },
      next = nextMultipartBaselinePage(baseline)!;
    expect(() =>
      appendMultipartCreateBaseline(
        baseline,
        {
          ...next,
          requestId: randomUUID(),
          resultDigest: "c".repeat(64),
          nextCursorDigest: null,
          count: 0,
        },
        key,
        result,
      ),
    ).toThrow("exact complete");
    expect(() =>
      appendMultipartCreateBaseline(
        baseline,
        {
          ...next,
          requestId: baseline.pages[0]!.requestId,
          resultDigest: multipartBaselineResultDigest(result),
          nextCursorDigest: null,
          count: 0,
        },
        key,
        result,
      ),
    ).toThrow("exact complete");
  });
  it("rejects another provider family or reordered pass instead of sealing a selected subset", () => {
    const baseline = initial(),
      result = { entries: [], next: null };
    expect(() =>
      appendMultipartCreateBaseline(
        baseline,
        {
          pass: 1,
          kind: "sessions",
          cursorDigest: transferDigest(null),
          nextCursorDigest: null,
          requestId: randomUUID(),
          resultDigest: multipartBaselineResultDigest(result),
          count: 0,
        },
        key,
        result,
      ),
    ).toThrow("exact complete");
  });
  it("retains unrelated-page digest and count without copying another subject's private locator into this baseline", () => {
    const baseline = step(step(initial())),
      result = {
        entries: [
          {
            kind: "version" as const,
            key: "other-subject/private.bin",
            bytes: 6,
            current: false,
            versionId: "private-original-version",
          },
        ],
        next: { key: "other-subject/private.bin", version: "private-original-version" },
      },
      next = step(baseline, result);
    expect(next.pages[2]).toMatchObject({
      count: 1,
      resultDigest: multipartBaselineResultDigest(result),
      nextCursorDigest: transferDigest(result.next),
    });
    expect(JSON.stringify(next)).not.toContain("other-subject/private.bin");
    expect(JSON.stringify(next)).not.toContain("private-original-version");
  });
  it("never refills or rewrites a sealed first baseline", () => {
    let baseline = initial();
    for (let i = 0; i < 8; i++) baseline = step(baseline);
    const sealed = finishMultipartCreateBaseline(baseline),
      original = JSON.stringify(sealed);
    expect(() =>
      appendMultipartCreateBaseline(
        sealed,
        {
          pass: 0,
          kind: "objects",
          cursorDigest: transferDigest(null),
          nextCursorDigest: null,
          requestId: randomUUID(),
          resultDigest: multipartBaselineResultDigest({ entries: [], next: null }),
          count: 0,
        },
        key,
        { entries: [], next: null },
      ),
    ).toThrow("exact complete");
    expect(JSON.stringify(sealed)).toBe(original);
  });
});

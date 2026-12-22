// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. No real provider/session retirement or executor claim.
import { describe, expect, it } from "vitest";
import {
  requireIdleOriginalAbortReturn,
  requireIdleOriginalMultipartAbsence,
} from "@/core/media/multipart/multipart-idle-retirement-proof";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const namespace = "a".repeat(64),
  key = "private/idle-original.pdf",
  uploadId = "original-session",
  id = "00000000-0000-4000-8000-000000000001",
  requestId = "00000000-0000-4000-8000-000000000002",
  instance = "00000000-0000-4000-8000-000000000003";
function abort(): Parameters<typeof requireIdleOriginalAbortReturn>[0] {
  const createdAt = new Date("2026-11-13T00:00:00Z"),
    returnedAt = new Date("2026-11-13T00:00:02Z"),
    runtimeIdentity = { kind: "node" as const, instance, pid: 123 },
    descriptor = {
      kind: "multipart.abort" as const,
      binding: { kind: "s3" as const, namespace, location: { bucket: "fictional-private" } },
      key,
      uploadId,
    };
  return {
    caller: { id, namespace, runtimeId: instance, runtimeIdentity, createdAt, returnedAt },
    requests: [
      {
        id: requestId,
        callId: id,
        tokenDigest: "b".repeat(64),
        descriptor,
        descriptorDigest: transferDigest(descriptor),
        runtimeIdentity,
        createdAt,
        returnedAt: new Date("2026-11-13T00:00:01Z"),
      },
    ],
    namespace,
    key,
    uploadId,
    writerFinishedAt: returnedAt,
    providerAcceptedAt: new Date("2026-11-13T00:00:01Z"),
    facts: [{ requestId, facts: { stage: "accepted", status: 204, uploadId } }],
  };
}
function absence(): Parameters<typeof requireIdleOriginalMultipartAbsence>[0] {
  const pass = {
    configuration: { versioning: "disabled" as const, softDeleteSeconds: 0, retentionSeconds: 0 },
    entries: [],
  };
  return { key, first: pass, confirmed: structuredClone(pass) };
}
describe("idle original session retirement evidence", () => {
  it("accepts the exact actual portable ABORT FIN and ACK without inventing an executor proof or changing evidence", () => {
    const input = abort(),
      before = structuredClone(input);
    expect(requireIdleOriginalAbortReturn(input).id).toBe(requestId);
    expect(input).toEqual(before);
  });
  it("refuses404/noACK or an unknown reply even when current metadata/session are absent", () => {
    for (const outcome of ["404", "none"]) {
      const input = abort();
      input.facts =
        outcome === "404"
          ? [{ requestId, facts: { stage: "absence", status: 404, uploadId } }]
          : [];
      expect(() => requireIdleOriginalAbortReturn(input)).toThrow();
    }
  });
  it("refuses an active caller or missing original physical FIN instead of using timeout/current absence", () => {
    const input = abort();
    input.caller.returnedAt = null;
    expect(() => requireIdleOriginalAbortReturn(input)).toThrow();
    const other = abort();
    other.requests[0]!.returnedAt = null;
    expect(() => requireIdleOriginalAbortReturn(other)).toThrow();
  });
  it("refuses another original session, runtime or rewritten request descriptor", () => {
    const input = abort();
    input.uploadId = "another";
    expect(() => requireIdleOriginalAbortReturn(input)).toThrow();
    const other = abort();
    other.requests[0]!.runtimeIdentity = { kind: "node", instance, pid: 999 };
    expect(() => requireIdleOriginalAbortReturn(other)).toThrow();
    const rewritten = abort();
    rewritten.requests[0]!.descriptor = { ...rewritten.requests[0]!.descriptor, key: "other" };
    expect(() => requireIdleOriginalAbortReturn(rewritten)).toThrow();
  });
  it("requires exactly one original physical ABORT and the exact real parent finish", () => {
    const input = abort();
    input.requests = [...input.requests, { ...input.requests[0]!, id: instance }];
    expect(() => requireIdleOriginalAbortReturn(input)).toThrow();
    const other = abort();
    other.writerFinishedAt = new Date("2026-11-13T00:00:03Z");
    expect(() => requireIdleOriginalAbortReturn(other)).toThrow();
  });
  it("accepts only full agreeing absence at the original key, leaving unrelated observations unadopted", () => {
    const input = absence();
    input.first.entries = [
      { kind: "session", key: "foreign", bytes: 0, current: false, sessionId: "foreign-session" },
    ];
    input.confirmed = structuredClone(input.first);
    const before = structuredClone(input);
    expect(() => requireIdleOriginalMultipartAbsence(input)).not.toThrow();
    expect(input).toEqual(before);
  });
  it("refuses any retained original object/version/session or policy difference after logical404", () => {
    for (const kind of ["object", "version", "session", "retained"] as const) {
      const input = absence();
      input.first.entries = [
        {
          kind,
          key,
          bytes: 1,
          current: false,
          ...(kind === "session" ? { sessionId: uploadId } : {}),
        },
      ];
      input.confirmed = structuredClone(input.first);
      expect(() => requireIdleOriginalMultipartAbsence(input)).toThrow();
    }
    const other = absence();
    other.confirmed.configuration = { ...other.confirmed.configuration, softDeleteSeconds: 60 };
    expect(() => requireIdleOriginalMultipartAbsence(other)).toThrow();
  });
});

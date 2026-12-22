// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Pure prepared proof controls only. No actual stop, provider outcome or native
// business acceptance is supplied by these fictional process/ledger values.
import { describe, expect, it } from "vitest";
import {
  requireQuiescentOriginalPut,
  requireStoppedPutRecoveryProof,
  type OriginalExecutorStop,
  type OriginalQuiescentCaller,
  type OriginalQuiescentRequest,
} from "@/core/media/originals/original-caller-quiescence";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const namespace = "a".repeat(64),
  instance = "00000000-0000-4000-8000-000000000001",
  boot = "00000000-0000-4000-8000-000000000002",
  id = "00000000-0000-4000-8000-000000000003",
  requestId = "00000000-0000-4000-8000-000000000004",
  stopId = "00000000-0000-4000-8000-000000000005",
  key = "private/original.bin";
function fixture() {
  const runtimeIdentity = { kind: "linux" as const, instance, pid: 123, boot, startTicks: "100" },
    createdAt = new Date("2026-11-13T00:00:00Z"),
    capturedAt = new Date("2026-11-13T00:01:00Z"),
    verifiedAt = new Date("2026-11-13T00:02:00Z"),
    descriptor = {
      kind: "object.put" as const,
      binding: { kind: "s3" as const, namespace, location: { bucket: "fictional-private" } },
      key,
      createOnly: true,
      sha256: "b".repeat(64),
      bytes: 6,
    };
  const caller: OriginalQuiescentCaller = {
      id,
      runtimeId: instance,
      runtimeIdentity,
      namespace,
      createdAt,
      returnedAt: null,
    },
    requests: OriginalQuiescentRequest[] = [
      {
        id: requestId,
        tokenDigest: "c".repeat(64),
        callId: id,
        runtimeIdentity: { ...runtimeIdentity },
        descriptor,
        descriptorDigest: transferDigest(descriptor),
        createdAt,
        returnedAt: null,
      },
    ],
    stop: OriginalExecutorStop = {
      id: stopId,
      namespace,
      state: "verified",
      sourceRevision: "d".repeat(40),
      executorIdentity: `linux-systemd:${boot}`,
      originalProcesses: {
        format: "freeholder.media-writer-drain/v1",
        boot,
        unit: "freeholder.service",
        invocation: "e".repeat(32),
        group: "/system.slice/freeholder.service",
        processes: [{ pid: 123, startTicks: "100" }],
      },
      stopProofDigest: "f".repeat(64),
      createdAt: capturedAt,
      verifiedAt,
      releasedAt: null,
    };
  return { caller, requests, stop };
}
describe("exact original caller quiescence for affirmative applied recovery", () => {
  it("preserves portable actual finishes without requiring any Linux/operator witness", () => {
    const input = fixture();
    input.caller.runtimeIdentity = { kind: "node", instance, pid: 123 };
    input.caller.returnedAt = new Date("2026-11-13T00:02:00Z");
    input.requests[0]!.runtimeIdentity = { ...input.caller.runtimeIdentity };
    input.requests[0]!.returnedAt = input.caller.returnedAt;
    expect(requireQuiescentOriginalPut(input.caller, input.requests, null).mode).toBe(
      "actual_finish",
    );
  });
  it("accepts an exact independently verified stopped runtime without inventing either actual return", () => {
    const input = fixture(),
      before = structuredClone(input),
      result = requireQuiescentOriginalPut(input.caller, input.requests, input.stop);
    expect(result.mode).toBe("independent_stop");
    expect(result.write.id).toBe(requestId);
    expect(input).toEqual(before);
    expect(input.caller.returnedAt).toBeNull();
    expect(input.requests[0]?.returnedAt).toBeNull();
  });
  it("retains a historical actual stop after namespace release without inventing a new global Linux requirement", () => {
    const input = fixture();
    input.stop.state = "released";
    input.stop.releasedAt = new Date("2026-11-13T00:03:00Z");
    expect(requireQuiescentOriginalPut(input.caller, input.requests, input.stop).mode).toBe(
      "independent_stop",
    );
  });
  it("refuses an unfinished caller without independent stop despite a supplied timeout or404 narrative", () => {
    const input = fixture();
    expect(() => requireQuiescentOriginalPut(input.caller, input.requests, null)).toThrow(
      "independently verified executor stop",
    );
  });
  it("refuses capture/readiness or a missing verified stop digest as a stopped executor", () => {
    for (const change of [{ state: "captured" }, { verifiedAt: null }, { stopProofDigest: null }]) {
      const input = fixture();
      Object.assign(input.stop, change);
      expect(() => requireQuiescentOriginalPut(input.caller, input.requests, input.stop)).toThrow(
        "independently verified executor stop",
      );
    }
  });
  it("refuses another boot, PID, process generation or executor identity", () => {
    for (const change of [
      { boot: instance },
      { processes: [{ pid: 124, startTicks: "100" }] },
      { processes: [{ pid: 123, startTicks: "101" }] },
    ]) {
      const input = fixture();
      Object.assign(input.stop.originalProcesses as Record<string, unknown>, change);
      expect(() => requireQuiescentOriginalPut(input.caller, input.requests, input.stop)).toThrow(
        "runtime birth",
      );
    }
    const input = fixture();
    input.stop.executorIdentity = "other-executor";
    expect(() => requireQuiescentOriginalPut(input.caller, input.requests, input.stop)).toThrow(
      "runtime birth",
    );
  });
  it("refuses portable node and old unbound identity records as synthetic Linux birth", () => {
    for (const runtimeIdentity of [
      { kind: "node" as const, instance, pid: 123 },
      { boot, pid: 123, startTicks: "100" },
    ]) {
      const input = fixture();
      input.caller.runtimeIdentity = runtimeIdentity;
      input.requests[0]!.runtimeIdentity = runtimeIdentity;
      expect(() => requireQuiescentOriginalPut(input.caller, input.requests, input.stop)).toThrow(
        "runtime birth",
      );
    }
  });
  it("refuses a caller born after capture or a mismatched original namespace", () => {
    const input = fixture();
    input.caller.createdAt = new Date("2026-11-13T00:01:30Z");
    expect(() => requireQuiescentOriginalPut(input.caller, input.requests, input.stop)).toThrow(
      "independently verified executor stop",
    );
    const other = fixture();
    other.stop.namespace = "b".repeat(64);
    expect(() => requireQuiescentOriginalPut(other.caller, other.requests, other.stop)).toThrow(
      "independently verified executor stop",
    );
  });
  it("refuses an original physical mutation admitted after the namespace fence", () => {
    const input = fixture();
    input.requests[0]!.createdAt = new Date("2026-11-13T00:01:30Z");
    expect(() => requireQuiescentOriginalPut(input.caller, input.requests, input.stop)).toThrow(
      "pre-fence create-only PUT",
    );
  });
  it("refuses another request runtime, changed first descriptor or a request observed after the stop", () => {
    for (const change of ["runtime", "descriptor", "time"]) {
      const input = fixture();
      if (change === "runtime")
        input.requests[0]!.runtimeIdentity = { kind: "node", instance, pid: 123 };
      else if (change === "descriptor") input.requests[0]!.descriptor.key = "other-generation.bin";
      else input.requests[0]!.createdAt = new Date("2026-11-13T00:03:00Z");
      expect(() => requireQuiescentOriginalPut(input.caller, input.requests, input.stop)).toThrow(
        "Every exact original physical request",
      );
    }
  });
  it("refuses missing or multiple mutating requests and non-create-only original writes", () => {
    for (const change of ["none", "multiple", "overwrite"]) {
      const input = fixture();
      if (change === "none") input.requests = [];
      else if (change === "multiple") input.requests.push({ ...input.requests[0]!, id: stopId });
      else {
        input.requests[0]!.descriptor.createOnly = false;
        input.requests[0]!.descriptorDigest = transferDigest(input.requests[0]!.descriptor);
      }
      expect(() => requireQuiescentOriginalPut(input.caller, input.requests, input.stop)).toThrow();
    }
  });
  it("requires affirmative exact original nonce/body plus agreeing complete inventories after stop without creating a return", () => {
    const input = fixture(),
      revision = { kind: "etag" as const, namespace, key, value: '"original"' },
      configuration = {
        versioning: "disabled" as const,
        softDeleteSeconds: 0,
        retentionSeconds: 0,
      },
      actual = {
        key,
        namespace,
        sha256: "b".repeat(64),
        bytes: 6,
        revision,
        requestProof: { id: requestId, tokenDigest: input.requests[0]!.tokenDigest },
      },
      entries = [{ kind: "object" as const, key, bytes: 6, current: true, revision }],
      before = structuredClone(input);
    expect(
      requireStoppedPutRecoveryProof({
        ...input,
        actual,
        first: { configuration, entries },
        confirmed: {
          configuration: structuredClone(configuration),
          entries: structuredClone(entries),
        },
      }),
    ).toEqual(revision);
    expect(input).toEqual(before);
    expect(input.caller.returnedAt).toBeNull();
  });
  it("refuses equal current bytes tagged by another physical request even under a valid stopped executor", () => {
    const input = fixture(),
      revision = { kind: "etag" as const, namespace, key, value: '"original"' },
      configuration = {
        versioning: "disabled" as const,
        softDeleteSeconds: 0,
        retentionSeconds: 0,
      },
      actual = {
        key,
        namespace,
        sha256: "b".repeat(64),
        bytes: 6,
        revision,
        requestProof: { id: stopId, tokenDigest: input.requests[0]!.tokenDigest },
      },
      entries = [{ kind: "object" as const, key, bytes: 6, current: true, revision }];
    expect(() =>
      requireStoppedPutRecoveryProof({
        ...input,
        actual,
        first: { configuration, entries },
        confirmed: { configuration, entries },
      }),
    ).toThrow("exact original admitted write");
  });
  it("refuses retained session/version debt and changing policy rather than convert independent stop into physical cleanup", () => {
    for (const kind of ["session", "version"] as const) {
      const input = fixture(),
        revision = { kind: "etag" as const, namespace, key, value: '"original"' },
        configuration = {
          versioning: "disabled" as const,
          softDeleteSeconds: 0,
          retentionSeconds: 0,
        },
        actual = {
          key,
          namespace,
          sha256: "b".repeat(64),
          bytes: 6,
          revision,
          requestProof: { id: requestId, tokenDigest: input.requests[0]!.tokenDigest },
        },
        entries = [
          { kind: "object" as const, key, bytes: 6, current: true, revision },
          {
            kind,
            key,
            bytes: 6,
            current: false,
            ...(kind === "session"
              ? { sessionId: "retained-session" }
              : { revision: { ...revision, value: '"older"', versionId: "older" } }),
          },
        ];
      expect(() =>
        requireStoppedPutRecoveryProof({
          ...input,
          actual,
          first: { configuration, entries },
          confirmed: { configuration, entries },
        }),
      ).toThrow("Retained versions, sessions");
      expect(() =>
        requireStoppedPutRecoveryProof({
          ...input,
          actual,
          first: { configuration, entries },
          confirmed: { configuration: { ...configuration, retentionSeconds: 60 }, entries },
        }),
      ).toThrow("inventories must agree");
    }
  });
});

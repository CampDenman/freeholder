// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Fictional local proof inputs do not prove remote ACK,
// provider absence, an actual independent host stop or erasure completion.
import { describe, expect, it } from "vitest";
import { requireLocallyClosedOriginalMultipartAbort } from "@/core/media/multipart/multipart-abort-recovery-proof";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const namespace = "a".repeat(64),
  key = "private/original.pdf",
  uploadId = "known-original-session",
  instance = "00000000-0000-4000-8000-000000000001",
  id = "00000000-0000-4000-8000-000000000002",
  requestId = "00000000-0000-4000-8000-000000000003",
  boot = "00000000-0000-4000-8000-000000000004";
function fixture(): Parameters<typeof requireLocallyClosedOriginalMultipartAbort>[0] {
  const createdAt = new Date("2026-11-13T00:00:00Z"),
    returnedAt = new Date("2026-11-13T00:00:03Z"),
    runtimeIdentity = { kind: "node" as const, instance, pid: 123 },
    descriptor = {
      kind: "multipart.abort" as const,
      key,
      uploadId,
      binding: { kind: "s3" as const, namespace, location: { bucket: "fictional-private" } },
    };
  return {
    namespace,
    key,
    uploadId,
    writerFinishedAt: returnedAt,
    caller: { id, namespace, runtimeId: instance, runtimeIdentity, createdAt, returnedAt },
    requests: [
      {
        id: requestId,
        callId: id,
        tokenDigest: "b".repeat(64),
        descriptor,
        descriptorDigest: transferDigest(descriptor),
        runtimeIdentity,
        createdAt: new Date("2026-11-13T00:00:01Z"),
        returnedAt: new Date("2026-11-13T00:00:02Z"),
      },
    ],
    stop: null,
  };
}
function stopped() {
  const input = fixture(),
    runtime = { kind: "linux" as const, instance, pid: 123, boot, startTicks: "100" };
  input.caller.runtimeIdentity = runtime;
  input.caller.returnedAt = null;
  input.writerFinishedAt = null;
  input.requests[0]!.runtimeIdentity = runtime;
  input.requests[0]!.returnedAt = null;
  input.stop = {
    id: boot,
    namespace,
    state: "verified",
    sourceRevision: "a".repeat(40),
    executorIdentity: `linux-systemd:${boot}`,
    originalProcesses: {
      format: "freeholder.media-writer-drain/v1",
      boot,
      unit: "freeholder.service",
      invocation: "a".repeat(32),
      group: "/system.slice/freeholder.service",
      processes: [{ pid: 123, startTicks: "100" }],
    },
    stopProofDigest: "b".repeat(64),
    createdAt: new Date("2026-11-13T00:00:04Z"),
    verifiedAt: new Date("2026-11-13T00:00:05Z"),
    releasedAt: null,
  };
  return input;
}
describe("verification-only original ABORT local closure", () => {
  it("accepts actual portable local FINs without inventing a provider ACK or Linux requirement", () => {
    const input = fixture(),
      before = structuredClone(input),
      proof = requireLocallyClosedOriginalMultipartAbort(input);
    expect(proof.mode).toBe("actual_finish");
    expect(proof).not.toHaveProperty("providerAcceptedAt");
    expect(proof).not.toHaveProperty("retiredAt");
    expect(input).toEqual(before);
  });
  it("leaves every first missing FIN unchanged after an exact independent original executor stop", () => {
    const input = stopped(),
      before = structuredClone(input);
    expect(requireLocallyClosedOriginalMultipartAbort(input).mode).toBe("independent_stop");
    expect(input).toEqual(before);
  });
  it("refuses a still-active caller without actual independent stop despite empty inventory/time/written claims", () => {
    const input = fixture();
    input.caller.returnedAt = null;
    input.writerFinishedAt = null;
    expect(() => requireLocallyClosedOriginalMultipartAbort(input)).toThrow(
      "independently verified executor stop",
    );
  });
  it("refuses another original namespace or UploadId instead of treating same-key absence as caller proof", () => {
    const input = fixture();
    input.namespace = "c".repeat(64);
    expect(() => requireLocallyClosedOriginalMultipartAbort(input)).toThrow();
    const other = fixture();
    other.uploadId = "unrelated";
    expect(() => requireLocallyClosedOriginalMultipartAbort(other)).toThrow();
  });
  it("refuses extra/missing original physical requests and any creator role", () => {
    for (const change of ["none", "extra", "creator"]) {
      const input = fixture();
      if (change === "none") input.requests = [];
      else if (change === "extra")
        input.requests = [...input.requests, { ...input.requests[0]!, id: boot }];
      else {
        input.requests[0]!.descriptor = {
          ...input.requests[0]!.descriptor,
          kind: "multipart.create",
        };
        input.requests[0]!.descriptorDigest = transferDigest(input.requests[0]!.descriptor);
      }
      expect(() => requireLocallyClosedOriginalMultipartAbort(input)).toThrow();
    }
  });
  it("refuses wrong runtime birth or rewritten original descriptor", () => {
    const input = fixture();
    input.requests[0]!.runtimeIdentity = { kind: "node", instance, pid: 999 };
    expect(() => requireLocallyClosedOriginalMultipartAbort(input)).toThrow();
    const other = fixture();
    other.requests[0]!.descriptor = { ...other.requests[0]!.descriptor, key: "later-key" };
    expect(() => requireLocallyClosedOriginalMultipartAbort(other)).toThrow();
  });
  it("refuses a wrong independently stopped executor and any ABORT admitted after captured stop intent", () => {
    const input = stopped();
    if (!input.stop) throw Error("Exact fictional stop fixture required");
    input.stop.executorIdentity = "another";
    expect(() => requireLocallyClosedOriginalMultipartAbort(input)).toThrow();
    const other = stopped();
    other.requests[0]!.createdAt = new Date("2026-11-13T00:00:04.500Z");
    expect(() => requireLocallyClosedOriginalMultipartAbort(other)).toThrow(
      "earlier stopped original executor",
    );
  });
  it("refuses partial/mismatched actual local FINs without independently valid stop", () => {
    const input = fixture();
    input.requests[0]!.returnedAt = null;
    expect(() => requireLocallyClosedOriginalMultipartAbort(input)).toThrow();
    const other = fixture();
    other.writerFinishedAt = new Date("2026-11-13T00:00:02Z");
    expect(() => requireLocallyClosedOriginalMultipartAbort(other)).toThrow();
  });
});

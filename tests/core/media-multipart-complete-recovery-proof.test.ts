// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Fictional proof values never establish an actual host stop,
// provider terminal authority, business acceptance or independent review.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  requireQuiescentOriginalMultipartComplete,
  requireAppliedOriginalMultipartObject,
} from "@/core/media/multipart/multipart-complete-recovery-proof";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const namespace = "a".repeat(64),
  key = "private/original.pdf",
  uploadId = "original-session",
  instance = "00000000-0000-4000-8000-000000000001",
  boot = "00000000-0000-4000-8000-000000000002",
  callId = "00000000-0000-4000-8000-000000000003",
  pageId = "00000000-0000-4000-8000-000000000004",
  completeId = "00000000-0000-4000-8000-000000000005",
  birthId = "00000000-0000-4000-8000-000000000006",
  body = new TextEncoder().encode("actual"),
  sha256 = createHash("sha256").update(body).digest("hex"),
  parts = [
    {
      partNumber: 1,
      etag: '"browser-part"',
      bytes: body.length,
      checksumSha256: Buffer.from(sha256, "hex").toString("base64"),
    },
  ],
  digest = createHash("sha256").update(JSON.stringify(parts)).digest("hex");
function fixture(): Parameters<typeof requireQuiescentOriginalMultipartComplete>[0] {
  const runtimeIdentity = { kind: "linux" as const, instance, pid: 123, boot, startTicks: "100" },
    createdAt = new Date("2026-11-13T00:00:00Z"),
    pageFinished = new Date("2026-11-13T00:00:01Z"),
    admitted = new Date("2026-11-13T00:00:02Z"),
    finished = new Date("2026-11-13T00:00:03Z"),
    binding = { kind: "s3" as const, namespace, location: { bucket: "fictional-private" } },
    inspect = {
      kind: "multipart.inspect" as const,
      binding,
      key,
      uploadId,
      partsDigest: digest,
      cursor: null,
    },
    complete = {
      kind: "multipart.complete" as const,
      binding,
      key,
      uploadId,
      partsDigest: digest,
      createOnly: true,
    };
  return {
    namespace,
    key,
    uploadId,
    parts: structuredClone(parts),
    partsDigest: digest,
    writerFinishedAt: finished,
    caller: {
      id: callId,
      runtimeId: instance,
      namespace,
      runtimeIdentity,
      createdAt,
      returnedAt: finished,
    },
    requests: [
      {
        id: pageId,
        callId,
        tokenDigest: "b".repeat(64),
        runtimeIdentity,
        descriptor: inspect,
        descriptorDigest: transferDigest(inspect),
        createdAt,
        returnedAt: pageFinished,
      },
      {
        id: completeId,
        callId,
        tokenDigest: "c".repeat(64),
        runtimeIdentity,
        descriptor: complete,
        descriptorDigest: transferDigest(complete),
        createdAt: admitted,
        returnedAt: finished,
      },
    ],
    facts: [
      {
        requestId: pageId,
        facts: { stage: "response_body", status: 200, detailDigest: "d".repeat(64) },
      },
      {
        requestId: pageId,
        facts: {
          stage: "inventory",
          status: 200,
          uploadId,
          count: 1,
          detailDigest: "e".repeat(64),
        },
      },
      {
        requestId: pageId,
        facts: {
          stage: "parts_verified",
          status: 200,
          uploadId,
          count: 1,
          detailDigest: digest,
          partPageIds: [pageId],
        },
      },
    ],
    stop: {
      id: birthId,
      namespace,
      state: "verified",
      sourceRevision: "f".repeat(40),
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
    },
  };
}
function applied(): Parameters<typeof requireAppliedOriginalMultipartObject>[0] {
  const descriptor = {
      kind: "multipart.create" as const,
      key,
      binding: { kind: "s3" as const, namespace, location: { bucket: "fictional-private" } },
      contentType: "application/pdf",
      checksumAlgorithm: "SHA256" as const,
      checksumType: "COMPOSITE" as const,
    },
    revision = { kind: "etag" as const, key, namespace, value: '"actual-original"' },
    configuration = { versioning: "disabled" as const, softDeleteSeconds: 0, retentionSeconds: 0 },
    entries = [{ kind: "object" as const, key, bytes: body.length, current: true, revision }];
  return {
    creation: {
      id: birthId,
      tokenDigest: "c".repeat(64),
      descriptor,
      descriptorDigest: transferDigest(descriptor),
      state: "returned",
      returnedAt: new Date("2026-11-13T00:00:00Z"),
      observedUploadId: uploadId,
    },
    actual: {
      key,
      namespace,
      revision,
      sha256,
      bytes: body.length,
      partsDigest: digest,
      requestProof: { id: birthId, tokenDigest: "c".repeat(64) },
    },
    parts: structuredClone(parts),
    uploadId,
    key,
    namespace,
    bytes: body.length,
    first: { configuration, entries },
    confirmed: { configuration: structuredClone(configuration), entries: structuredClone(entries) },
  };
}
describe("exact unknown original multipart completion proof", () => {
  it("accepts retained actual portable finishes without a Linux requirement or new original ACK", () => {
    const input = fixture();
    input.stop = null;
    input.caller.runtimeIdentity = { kind: "node", instance, pid: 123 };
    for (const request of input.requests)
      request.runtimeIdentity = { ...input.caller.runtimeIdentity };
    expect(requireQuiescentOriginalMultipartComplete(input).mode).toBe("actual_finish");
    expect(input.caller).not.toHaveProperty("observedAcceptedAt");
  });
  it("accepts an exact independent stop only as local closure and leaves every missing original FIN NULL", () => {
    const input = fixture();
    input.caller.returnedAt = null;
    input.writerFinishedAt = null;
    input.requests[1]!.returnedAt = null;
    const before = structuredClone(input);
    expect(requireQuiescentOriginalMultipartComplete(input).mode).toBe("independent_stop");
    expect(input).toEqual(before);
  });
  it("refuses a real-unfinished portable caller with no independently valid stop, never using404/time/statements", () => {
    const input = fixture();
    input.caller.returnedAt = null;
    input.writerFinishedAt = null;
    input.requests[1]!.returnedAt = null;
    input.stop = null;
    expect(() => requireQuiescentOriginalMultipartComplete(input)).toThrow(
      "independently verified executor stop",
    );
  });
  it("refuses another runtime or namespace instead of making current identity an old birth", () => {
    const input = fixture();
    input.requests[1]!.runtimeIdentity = { kind: "node", instance, pid: 999 };
    expect(() => requireQuiescentOriginalMultipartComplete(input)).toThrow();
    const other = fixture();
    other.namespace = "f".repeat(64);
    expect(() => requireQuiescentOriginalMultipartComplete(other)).toThrow();
  });
  it("refuses no/multiple/overwrite COMPLETE requests and another original UploadId", () => {
    for (const change of ["none", "duplicate", "overwrite", "session"]) {
      const input = fixture();
      if (change === "none") input.requests = input.requests.slice(0, 1);
      else if (change === "duplicate")
        input.requests = [...input.requests, { ...input.requests[1]!, id: birthId }];
      else {
        input.requests[1]!.descriptor = {
          ...input.requests[1]!.descriptor,
          ...(change === "overwrite" ? { createOnly: false } : { uploadId: "later-session" }),
        };
        input.requests[1]!.descriptorDigest = transferDigest(input.requests[1]!.descriptor);
      }
      expect(() => requireQuiescentOriginalMultipartComplete(input)).toThrow();
    }
  });
  it("refuses a missing page/body digest or verification obtained after original dispatch", () => {
    for (const change of ["page", "body", "late"]) {
      const input = fixture();
      if (change === "page")
        input.facts = input.facts.filter((row) => row.facts.stage !== "parts_verified");
      else if (change === "body")
        input.facts = input.facts.filter((row) => row.facts.stage !== "response_body");
      else input.requests[0]!.returnedAt = new Date("2026-11-13T00:00:06Z");
      expect(() => requireQuiescentOriginalMultipartComplete(input)).toThrow();
    }
  });
  it("refuses an extra mutation, rewritten selected manifest or foreign page identity", () => {
    const input = fixture();
    input.parts = [{ ...parts[0]!, etag: '"replacement"' }];
    expect(() => requireQuiescentOriginalMultipartComplete(input)).toThrow();
    const other = fixture();
    other.facts = other.facts.map((row) =>
      row.facts.stage === "parts_verified"
        ? { ...row, facts: { ...row.facts, partPageIds: [birthId] } }
        : row,
    );
    expect(() => requireQuiescentOriginalMultipartComplete(other)).toThrow();
    const mutation = fixture();
    mutation.requests = [
      ...mutation.requests,
      {
        ...mutation.requests[1]!,
        id: birthId,
        descriptor: { ...mutation.requests[1]!.descriptor, kind: "object.delete" },
      },
    ];
    expect(() => requireQuiescentOriginalMultipartComplete(mutation)).toThrow();
  });
  it("refuses a wrong-boot stop and any COMPLETE admitted after the captured fence", () => {
    const input = fixture();
    input.caller.returnedAt = null;
    input.writerFinishedAt = null;
    input.requests[1]!.returnedAt = null;
    if (!input.stop) throw Error("Exact fictional stop fixture required");
    input.stop.executorIdentity = "another-executor";
    expect(() => requireQuiescentOriginalMultipartComplete(input)).toThrow();
    const other = fixture();
    other.caller.returnedAt = null;
    other.writerFinishedAt = null;
    other.requests[1]!.returnedAt = null;
    other.requests[1]!.createdAt = new Date("2026-11-13T00:00:04.500Z");
    expect(() => requireQuiescentOriginalMultipartComplete(other)).toThrow(
      "earlier stopped executor",
    );
  });
  it("accepts only the actual original nonce/parts and two complete agreeing positive inventories without inventing terminal fields", () => {
    const input = applied(),
      before = structuredClone(input);
    expect(requireAppliedOriginalMultipartObject(input)).toEqual(input.actual.revision);
    expect(input).toEqual(before);
    expect(input.actual).not.toHaveProperty("consumedAt");
    expect(input.actual).not.toHaveProperty("writerFinishedAt");
  });
  it("refuses another CREATE nonce or missing per-part certificate even with equal current bytes", () => {
    const input = applied();
    input.actual.requestProof = { id: completeId, tokenDigest: "c".repeat(64) };
    expect(() => requireAppliedOriginalMultipartObject(input)).toThrow();
    const other = applied();
    other.actual.partsDigest = undefined;
    expect(() => requireAppliedOriginalMultipartObject(other)).toThrow();
  });
  it("refuses current absence, retained original session or a foreign historical version rather than turn stop into erasure", () => {
    for (const kind of ["absent", "session", "version"] as const) {
      const input = applied();
      if (kind === "absent") input.first.entries = [];
      else
        input.first.entries = [
          ...input.first.entries,
          {
            kind,
            key,
            bytes: body.length,
            current: false,
            ...(kind === "session"
              ? { sessionId: "retained-original" }
              : { revision: { ...input.actual.revision, value: '"older"', versionId: "older" } }),
          },
        ];
      input.confirmed = structuredClone(input.first);
      expect(() => requireAppliedOriginalMultipartObject(input)).toThrow();
    }
  });
  it("refuses changed provider policy or incomplete actual byte budgets instead of adopting a current generation", () => {
    const input = applied();
    input.confirmed.configuration = { ...input.confirmed.configuration, retentionSeconds: 60 };
    expect(() => requireAppliedOriginalMultipartObject(input)).toThrow();
    const other = applied();
    other.actual.bytes--;
    expect(() => requireAppliedOriginalMultipartObject(other)).toThrow();
  });
  it("refuses replacing a retained first actual COMPLETE revision with a later equal-body generation", () => {
    const input = applied();
    input.expectedRevision = { ...input.actual.revision, versionId: "original-retained-version" };
    input.actual.revision = { ...input.actual.revision, versionId: "later-equal-body-version" };
    expect(() => requireAppliedOriginalMultipartObject(input)).toThrow(
      "first actual original COMPLETE revision",
    );
  });
});

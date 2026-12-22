// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Fictional safe identity/stop shapes do not authenticate an
// actual certificate, kernel stop, provider outcome or compact erasure proof.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  retainedOriginalMultipartIdentity,
  requireRetainedMultipartCandidate,
  retainedMultipartSessionDecision,
  type RetainedOriginalMultipartIdentity,
} from "@/core/media/multipart/multipart-retained-identity";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
import { requireLocallyClosedOriginalMultipartAbort } from "@/core/media/multipart/multipart-abort-recovery-proof";
import type { TransferRequestDescriptor } from "../../scripts/media-transfer.mjs";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  namespace = "a".repeat(64),
  key = "private/original.pdf",
  uploadId = "first-known-original-session",
  keyDigest = createHash("sha256")
    .update("freeholder:media-object-key:v1\0")
    .update(key)
    .digest("hex"),
  binding = { kind: "s3" as const, namespace, location: { bucket: "fictional-private" } },
  runtime = { kind: "node" as const, instance: id(90), pid: 123 };
function identity(): RetainedOriginalMultipartIdentity {
  const caller = (n: number, op: number, kind: "multipart_create" | "multipart_abort") => ({
      id: id(n),
      operationId: id(op),
      kind,
      namespace,
      requestDigest: "b".repeat(64),
      tokenDigest: "c".repeat(64),
      runtimeId: runtime.instance,
      runtimeDigest: transferDigest(runtime),
      returnedAtEpoch: "1794614400.000000",
      resultDigest: "d".repeat(64),
      acceptedAtEpoch: null,
      stopReceiptId: kind === "multipart_abort" ? id(70) : null,
    }),
    request = (n: number, call: number, descriptor: TransferRequestDescriptor) => ({
      id: id(n),
      callId: id(call),
      keyDigest,
      descriptorDigest: transferDigest(descriptor),
      tokenDigest: "c".repeat(64),
      runtimeDigest: transferDigest(runtime),
      returnedAtEpoch: "1794614400.000000",
    });
  return {
    format: "freeholder.original-multipart-first-identity/v1",
    resource: {
      id: id(1),
      uploadId: id(2),
      reservationId: id(3),
      namespace,
      keyDigest,
      bindingDigest: transferDigest(binding),
      uploadIdDigest: transferDigest(uploadId),
      bytes: 64,
    },
    creation: {
      operationId: id(10),
      callerId: id(20),
      requestId: id(30),
      baselineDigest: "e".repeat(64),
      reviewId: null,
    },
    retirement: {
      operationId: id(11),
      callerId: id(21),
      requestId: id(31),
      stopDrainId: null,
      stopProofDigest: null,
    },
    operations: [
      {
        id: id(10),
        kind: "create",
        runtimeId: runtime.instance,
        writerFinishedAtEpoch: "1794614400.000000",
        acceptedAtEpoch: "1794614400.000000",
        baselineDigest: "e".repeat(64),
        partIssueDigest: null,
        partBodiesDigest: null,
        partsDigest: null,
      },
      {
        id: id(11),
        kind: "abort",
        runtimeId: runtime.instance,
        writerFinishedAtEpoch: "1794614400.000000",
        acceptedAtEpoch: null,
        baselineDigest: null,
        partIssueDigest: null,
        partBodiesDigest: null,
        partsDigest: null,
      },
    ],
    callers: [caller(20, 10, "multipart_create"), caller(21, 11, "multipart_abort")],
    requests: [
      request(30, 20, { kind: "multipart.create", binding, key, contentType: "application/pdf" }),
      request(31, 21, { kind: "multipart.abort", binding, key, uploadId }),
    ],
  };
}
function observation() {
  const first = identity(),
    descriptor: TransferRequestDescriptor = { kind: "multipart.abort", binding, key, uploadId };
  return {
    identity: first,
    callId: id(21),
    requestId: id(31),
    descriptor,
    descriptorDigest: transferDigest(descriptor),
    tokenDigest: "c".repeat(64),
    runtimeIdentity: runtime,
    fact: { stage: "session" as const, status: 200, uploadId },
    canonicalUploadId: uploadId as string | null,
    observedUploadId: uploadId as string | null,
  };
}
describe("historical original multipart identity is separate from current permission", () => {
  it("keeps the exact safe first resource/reservation/CREATE/ABORT/physical claim identities without a current/remote authority flag", () => {
    const first = identity();
    expect(retainedOriginalMultipartIdentity.parse(first)).toEqual(first);
    expect(first).not.toHaveProperty("current");
    expect(first).not.toHaveProperty("remoteTerminal");
    expect(() =>
      retainedOriginalMultipartIdentity.parse({ ...first, canonicalUploadId: uploadId }),
    ).toThrow();
  });
  it("compares a matching late session against the first digest while canonical/observed raw IDs are unavailable, without filling either", () => {
    const input = observation();
    input.canonicalUploadId = null;
    input.observedUploadId = null;
    const before = structuredClone(input);
    expect(retainedMultipartSessionDecision(input)).toBe("same");
    expect(input).toEqual(before);
  });
  it("classifies a different late provider ID as conflicting rather than adopting it when both raw canonical IDs are NULL", () => {
    const input = observation();
    input.canonicalUploadId = null;
    input.observedUploadId = null;
    input.fact.uploadId = "foreign-session";
    expect(retainedMultipartSessionDecision(input)).toBe("conflicting");
    expect(input.identity.resource.uploadIdDigest).toBe(transferDigest(uploadId));
  });
  it("refuses a current raw canonical value that conflicts with the first sealed identity", () => {
    const input = observation();
    input.canonicalUploadId = "later-current-session";
    expect(retainedMultipartSessionDecision(input)).toBe("conflicting");
  });
  it("requires the exact original caller/request/descriptor/token/runtime instead of an equal key or a supplied UUID-shaped context", () => {
    for (const field of ["callId", "requestId", "descriptorDigest", "tokenDigest"] as const) {
      const input = observation();
      input[field] = field.endsWith("Digest") ? "f".repeat(64) : id(99);
      expect(retainedMultipartSessionDecision(input)).toBe("conflicting");
    }
    const input = observation();
    input.runtimeIdentity = { ...runtime, pid: 999 };
    expect(retainedMultipartSessionDecision(input)).toBe("conflicting");
    const wrongKey = observation();
    wrongKey.descriptor = { ...wrongKey.descriptor, key: "foreign/key" };
    expect(retainedMultipartSessionDecision(wrongKey)).toBe("conflicting");
  });
  it("supports a minimized descriptor's retained original digest for classification only, never for a new provider mutation", () => {
    const input = observation();
    input.descriptor = {
      kind: "multipart.abort",
      binding: { ...binding, location: {} },
      key: `retained:${keyDigest}`,
    };
    input.canonicalUploadId = null;
    input.observedUploadId = null;
    expect(retainedMultipartSessionDecision(input)).toBe("same");
    expect(input.descriptor).not.toHaveProperty("uploadId");
  });
  it("checks every ephemeral namespace/key/session/configuration candidate against first digests before a recovery read", () => {
    const first = identity(),
      before = structuredClone(first);
    expect(() =>
      requireRetainedMultipartCandidate(first, { namespace, key, uploadId, binding }),
    ).not.toThrow();
    for (const candidate of [
      { namespace: "f".repeat(64), key, uploadId, binding },
      { namespace, key: "same-owner/other-key", uploadId, binding },
      { namespace, key, uploadId: "foreign", binding },
      { namespace, key, uploadId, binding: { ...binding, location: { bucket: "different" } } },
    ])
      expect(() => requireRetainedMultipartCandidate(first, candidate)).toThrow("original upload");
    expect(first).toEqual(before);
  });
  it("does not accept failed/nonpositive/local-signer evidence as same original session", () => {
    const input = observation();
    input.fact.status = 404;
    expect(retainedMultipartSessionDecision(input)).toBe("conflicting");
    const other = observation();
    other.descriptor = { kind: "multipart.sign", binding, key, uploadId };
    expect(retainedMultipartSessionDecision(other)).toBe("conflicting");
  });
  it("retains old NULL return/ACK/FIN/stop identity shapes without promoting the historical projection into local closure", () => {
    const first = identity();
    first.retirement.stopDrainId = id(71);
    first.retirement.stopProofDigest = "f".repeat(64);
    first.callers[1]!.returnedAtEpoch = null;
    first.callers[1]!.resultDigest = null;
    first.requests[1]!.returnedAtEpoch = null;
    const before = structuredClone(first);
    expect(retainedOriginalMultipartIdentity.parse(first)).toEqual(before);
    const createdAt = new Date("2026-11-14T00:00:00Z"),
      descriptor: TransferRequestDescriptor = { kind: "multipart.abort", binding, key, uploadId };
    expect(() =>
      requireLocallyClosedOriginalMultipartAbort({
        namespace,
        key,
        uploadId,
        writerFinishedAt: null,
        caller: {
          id: id(21),
          namespace,
          runtimeId: runtime.instance,
          runtimeIdentity: runtime,
          createdAt,
          returnedAt: null,
        },
        requests: [
          {
            id: id(31),
            callId: id(21),
            tokenDigest: "c".repeat(64),
            descriptor,
            descriptorDigest: transferDigest(descriptor),
            runtimeIdentity: runtime,
            createdAt,
            returnedAt: null,
          },
        ],
        stop: null,
      }),
    ).toThrow("independently verified");
    expect(first).toEqual(before);
  });
  it("refuses raw keys/session IDs/current-contact additions instead of silently stripping historical evidence", () => {
    const first = identity();
    expect(() =>
      retainedOriginalMultipartIdentity.parse({
        ...first,
        resource: { ...first.resource, key, providerUploadId: uploadId },
      }),
    ).toThrow();
    expect(() =>
      retainedOriginalMultipartIdentity.parse({ ...first, contactId: id(99) }),
    ).toThrow();
  });
});

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Fictional admission/read controls, not provider acceptance.
import { describe, expect, it } from "vitest";
import { requireExactTransferReadNonce } from "@/core/media/transfer/transfer-read-provenance";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const namespace = "a".repeat(64),
  instance = "00000000-0000-4000-8000-000000000001",
  writeId = "00000000-0000-4000-8000-000000000002",
  requestId = "00000000-0000-4000-8000-000000000003",
  readId = "00000000-0000-4000-8000-000000000004",
  key = "original/nonce.bin";
function fixture(): Parameters<typeof requireExactTransferReadNonce>[0] {
  const returnedAt = new Date("2026-11-13T00:00:00Z"),
    runtimeIdentity = { kind: "node" as const, instance, pid: 123 },
    binding = { kind: "s3" as const, namespace, location: { bucket: "fictional-private" } },
    descriptor = {
      kind: "object.put" as const,
      binding,
      key,
      createOnly: true,
      sha256: "b".repeat(64),
      bytes: 6,
    };
  return {
    writer: { id: writeId, runtimeIdentity, returnedAt },
    requests: [
      {
        id: requestId,
        callId: writeId,
        runtimeIdentity,
        returnedAt,
        tokenDigest: "c".repeat(64),
        descriptor,
        descriptorDigest: transferDigest(descriptor),
      },
    ],
    read: {
      id: readId,
      state: "returned",
      kind: "source_read",
      namespace,
      physicalKey: key,
      returnedAt,
      observedAcceptedAt: returnedAt,
      resultAbsent: null,
      resultRevision: { kind: "etag", key, namespace, value: '"same-content-etag"' },
      resultSha256: "b".repeat(64),
      resultBytes: 6,
      resultRequestProof: { id: requestId, tokenDigest: "c".repeat(64) },
    },
    binding,
    key,
    expected: { sha256: "b".repeat(64), bytes: 6 },
  };
}
describe("actual original transfer read nonce", () => {
  it("binds a portable finished full-byte read to its exact original physical nonce without changing first evidence", () => {
    const input = fixture(),
      before = structuredClone(input);
    expect(requireExactTransferReadNonce(input)).toEqual(input.read.resultRevision);
    expect(input).toEqual(before);
  });
  it("refuses equal bytes and the same ETag tagged by another later physical admission", () => {
    const input = fixture();
    input.read.resultRequestProof = { id: readId, tokenDigest: "c".repeat(64) };
    expect(() => requireExactTransferReadNonce(input)).toThrow("exact original admitted write");
  });
  it("refuses a wrong original token or a missing provider nonce rather than backfill old provenance", () => {
    const input = fixture();
    input.read.resultRequestProof = { id: requestId, tokenDigest: "d".repeat(64) };
    expect(() => requireExactTransferReadNonce(input)).toThrow("exact original admitted write");
    const missing = fixture();
    missing.read.resultRequestProof = null;
    expect(() => requireExactTransferReadNonce(missing)).toThrow("exact original admitted write");
  });
  it("refuses either missing original actual finish without pretending this portable path is stopped review", () => {
    for (const physical of [true, false]) {
      const input = fixture();
      if (physical) input.requests[0]!.returnedAt = null;
      else input.writer.returnedAt = null;
      expect(() => requireExactTransferReadNonce(input)).toThrow("Every actual original caller");
    }
  });
  it("refuses an unfinished or wrong-resource read even with the correct original nonce", () => {
    const input = fixture();
    input.read.returnedAt = null;
    expect(() => requireExactTransferReadNonce(input)).toThrow("fresh finished exact");
    const other = fixture();
    other.read.namespace = "e".repeat(64);
    expect(() => requireExactTransferReadNonce(other)).toThrow("fresh finished exact");
  });
  it("refuses another original descriptor, overwrite admission, payload or hidden second write", () => {
    for (const change of ["descriptor", "overwrite", "payload", "second"]) {
      const input = fixture();
      if (change === "descriptor") input.requests[0]!.descriptor.key = "another.bin";
      else if (change === "overwrite") {
        input.requests[0]!.descriptor.createOnly = false;
        input.requests[0]!.descriptorDigest = transferDigest(input.requests[0]!.descriptor);
      } else if (change === "payload") input.read.resultSha256 = "f".repeat(64);
      else input.requests = [...input.requests, { ...input.requests[0]!, id: readId }];
      expect(() => requireExactTransferReadNonce(input)).toThrow();
    }
  });
  it("uses the same exact original nonce rule for a returned target verification/current read", () => {
    for (const kind of ["target_verify", "target_current"]) {
      const input = fixture();
      input.read.kind = kind;
      expect(requireExactTransferReadNonce(input)).toEqual(input.read.resultRevision);
    }
  });
});

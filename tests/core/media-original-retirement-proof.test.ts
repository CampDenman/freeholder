// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Pure controls; real database/private-provider retirement acceptance is open.
import { describe, expect, it } from "vitest";
import type {
  TransferInventoryConfiguration,
  TransferInventoryEntry,
} from "../../scripts/media-transfer.mjs";
import type {
  OriginalPhysicalRequest,
  ReturnedOriginalCaller,
} from "@/core/media/originals/original-request-recovery-proof";
import type {
  OriginalAbsenceRead,
  OriginalAbsenceRequest,
} from "@/core/media/originals/original-retirement-proof";
import { requireOriginalPutRetirementProof } from "@/core/media/originals/original-retirement-proof";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const key = "private/owned-original.bin",
  namespace = "a".repeat(64),
  instance = "00000000-0000-4000-8000-000000000001",
  callerId = "00000000-0000-4000-8000-000000000002",
  requestId = "00000000-0000-4000-8000-000000000003",
  readId = "00000000-0000-4000-8000-000000000004",
  absenceRequestId = "00000000-0000-4000-8000-000000000005";
const runtimeIdentity = { kind: "node" as const, instance, pid: 123 },
  binding = { kind: "s3" as const, namespace, location: { bucket: "fictional-owned-private" } },
  revision = { kind: "etag" as const, key, namespace, value: '"actual-original-revision"' },
  returnedAt = new Date("2026-11-13T00:00:00Z");
type Fixture = {
  caller: ReturnedOriginalCaller;
  requests: OriginalPhysicalRequest[];
  key: string;
  namespace: string;
  revision: typeof revision;
  absence: OriginalAbsenceRead;
  absenceRequests: OriginalAbsenceRequest[];
  absenceRequestIds: string[];
  first: { configuration: TransferInventoryConfiguration; entries: TransferInventoryEntry[] };
  confirmed: { configuration: TransferInventoryConfiguration; entries: TransferInventoryEntry[] };
};
function fixture(): Fixture {
  const descriptor = {
      kind: "object.put" as const,
      binding,
      key,
      sha256: "b".repeat(64),
      bytes: 6,
      createOnly: true,
    },
    readDescriptor = { kind: "object.read" as const, binding, key, expectedRevision: revision },
    configuration = { versioning: "disabled" as const, softDeleteSeconds: 0, retentionSeconds: 0 };
  return {
    key,
    namespace,
    revision: { ...revision },
    caller: { id: callerId, runtimeIdentity: { ...runtimeIdentity }, returnedAt },
    requests: [
      {
        id: requestId,
        tokenDigest: "c".repeat(64),
        descriptor,
        descriptorDigest: transferDigest(descriptor),
        callId: callerId,
        runtimeIdentity: { ...runtimeIdentity },
        returnedAt,
      },
    ],
    absence: {
      id: readId,
      kind: "ordinary_recovery_read",
      namespace,
      physicalKey: key,
      state: "returned",
      resultAbsent: returnedAt,
      expectedRevision: { ...revision },
      runtimeIdentity: { ...runtimeIdentity },
      returnedAt,
    },
    absenceRequests: [
      {
        id: absenceRequestId,
        tokenDigest: "d".repeat(64),
        descriptor: readDescriptor,
        descriptorDigest: transferDigest(readDescriptor),
        callId: readId,
        runtimeIdentity: { ...runtimeIdentity },
        returnedAt,
        state: "returned",
      },
    ],
    absenceRequestIds: [absenceRequestId],
    first: { configuration, entries: [] },
    confirmed: { configuration: structuredClone(configuration), entries: [] },
  };
}
describe("original ordinary physical retirement proof", () => {
  it("accepts finished original and pinned absence callers plus two complete agreeing physical inventories without modifying their original evidence", () => {
    const input = fixture(),
      before = structuredClone(input);
    expect(requireOriginalPutRetirementProof(input)).toEqual(revision);
    expect(input).toEqual(before);
  });
  it("refuses a paused original writer despite actual logical404 and empty physical inventory", () => {
    const input = fixture();
    input.caller.returnedAt = null;
    expect(() => requireOriginalPutRetirementProof(input)).toThrow("Every actual original caller");
  });
  it("refuses a missing physical PUT finish despite a finished logical writer", () => {
    const input = fixture();
    input.requests[0]!.returnedAt = null;
    expect(() => requireOriginalPutRetirementProof(input)).toThrow("Every actual original caller");
  });
  it("refuses a missing original request as historical birth or stop proof", () => {
    const input = fixture();
    input.requests = [];
    expect(() => requireOriginalPutRetirementProof(input)).toThrow("Every actual original caller");
  });
  it("refuses a second original mutation hidden behind a single logical finish", () => {
    const input = fixture();
    input.requests.push({ ...input.requests[0]!, id: "00000000-0000-4000-8000-000000000006" });
    expect(() => requireOriginalPutRetirementProof(input)).toThrow(
      "one immutable mutating request",
    );
  });
  it("refuses an absence read from another physical resource or generation", () => {
    for (const change of [
      { namespace: "e".repeat(64) },
      { physicalKey: "other-generation.bin" },
      { expectedRevision: { ...revision, value: '"replacement"' } },
    ]) {
      const input = fixture();
      Object.assign(input.absence, change);
      expect(() => requireOriginalPutRetirementProof(input)).toThrow(
        "exact original provider revision",
      );
    }
  });
  it("refuses an unfinished or unknown actual pinned read even after a reported404", () => {
    for (const change of [{ returnedAt: null }, { state: "unknown" }, { resultAbsent: null }]) {
      const input = fixture();
      Object.assign(input.absence, change);
      expect(() => requireOriginalPutRetirementProof(input)).toThrow("fresh finished read");
    }
  });
  it("refuses an unpinned metadata request and an assertion without physical absence facts", () => {
    const input = fixture();
    delete input.absenceRequests[0]!.descriptor.expectedRevision;
    input.absenceRequests[0]!.descriptorDigest = transferDigest(
      input.absenceRequests[0]!.descriptor,
    );
    expect(() => requireOriginalPutRetirementProof(input)).toThrow(
      "actual pinned absence subrequests",
    );
    const other = fixture();
    other.absenceRequestIds = [];
    expect(() => requireOriginalPutRetirementProof(other)).toThrow(
      "authentic provider absence fact",
    );
  });
  it("refuses a physical absence request that still lacks its own actual finish", () => {
    const input = fixture();
    input.absenceRequests[0]!.returnedAt = null;
    expect(() => requireOriginalPutRetirementProof(input)).toThrow(
      "actual pinned absence subrequests",
    );
  });
  it("refuses corrupted original admission and absence descriptors without repairing them from current observations", () => {
    for (const original of [true, false]) {
      const input = fixture();
      (original ? input.requests : input.absenceRequests)[0]!.descriptor.key =
        "changed-current-key";
      expect(() => requireOriginalPutRetirementProof(input)).toThrow();
    }
  });
  for (const kind of ["version", "retained", "session", "delete_marker"] as const)
    it(`refuses logical404 while an original-key ${kind} remains physically retained`, () => {
      const input = fixture(),
        entry: TransferInventoryEntry = {
          kind,
          key,
          bytes: 6,
          current: false,
          ...(kind === "session"
            ? { sessionId: "actual-session-debt" }
            : kind === "delete_marker"
              ? { versionId: "actual-marker" }
              : { revision: { ...revision, versionId: "actual-retained" } }),
        };
      input.first.entries.push(entry);
      input.confirmed.entries.push(structuredClone(entry));
      expect(() => requireOriginalPutRetirementProof(input)).toThrow(
        "physical versions, retained bytes",
      );
    });
  it("refuses policy or physical inventory changes between the complete passes", () => {
    const input = fixture();
    input.confirmed.configuration.softDeleteSeconds = 60;
    expect(() => requireOriginalPutRetirementProof(input)).toThrow("inventories must agree");
  });
  it("leaves unrelated private objects and sessions outside this exact original lineage unchanged", () => {
    const input = fixture(),
      entry: TransferInventoryEntry = {
        kind: "session",
        key: "unrelated/private.bin",
        bytes: 0,
        current: false,
        sessionId: "foreign-session",
      };
    input.first.entries.push(entry);
    input.confirmed.entries.push(structuredClone(entry));
    const before = structuredClone(input);
    expect(requireOriginalPutRetirementProof(input)).toEqual(revision);
    expect(input).toEqual(before);
  });
});

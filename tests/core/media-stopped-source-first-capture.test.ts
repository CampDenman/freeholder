// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Pure immutable projection controls, not a real kernel stop.
import { describe, expect, it } from "vitest";
import { requireCapturedSourceReview } from "@/core/media/transfer/transfer-source-review";
import { originalCapturedSourceRevision } from "@/core/media/transfer/transfer-original-revision";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function source() {
  const revision = {
      kind: "etag" as const,
      key: "private/original.bin",
      namespace: "a".repeat(64),
      value: '"original"',
    },
    proof = {
      format: "freeholder.original-source-review/v1" as const,
      receiptId: uuid(1),
      reservationId: uuid(2),
      namespace: revision.namespace,
      keyDigest: "b".repeat(64),
      runtimeId: uuid(3),
      callId: uuid(4),
      reviewId: uuid(5),
      reviewDigest: "c".repeat(64),
      inventoryId: uuid(6),
      stopDrainId: uuid(7),
      stopProofDigest: "d".repeat(64),
      providerRevisionDigest: transferDigest(revision),
      sha256: "e".repeat(64),
      bytes: 8,
    },
    snapshot = {
      id: uuid(1),
      originalReservationId: uuid(2),
      writerRuntimeId: uuid(3),
      namespace: revision.namespace,
      key: revision.key,
      keyDigest: proof.keyDigest,
      operation: "put",
      state: "accepted",
      deletedAt: null,
      writerFinishedAt: null,
      writerProtocol: "single-put-v1",
      providerRevision: revision,
      providerRevisionDigest: proof.providerRevisionDigest,
      evidenceDigest: proof.reviewDigest,
      sha256: proof.sha256,
      bytes: 8,
      sourceReview: { ...proof, witness: transferDigest(proof) },
    };
  return { revision, proof, snapshot };
}
describe("first-captured affirmative stopped source", () => {
  it("reads the first exact captured revision without inventing an original writer finish", () => {
    const { revision, snapshot } = source(),
      before = structuredClone(snapshot);
    expect(
      originalCapturedSourceRevision(
        [{ originalSnapshot: snapshot, originalSnapshotDigest: transferDigest(snapshot) }],
        revision.key,
      ),
    ).toEqual(revision);
    expect(snapshot).toEqual(before);
    expect(snapshot.writerFinishedAt).toBeNull();
  });
  it("refuses an old NULL-finish capture lacking its own original review even when a current proof exists elsewhere", () => {
    const { snapshot } = source();
    const { sourceReview, ...old } = snapshot;
    expect(sourceReview.reviewId).toBeTruthy();
    expect(() =>
      originalCapturedSourceRevision(
        [{ originalSnapshot: old, originalSnapshotDigest: transferDigest(old) }],
        snapshot.key,
      ),
    ).toThrow("first source capture");
  });
  it("refuses rebinding original receipt, reservation, namespace, runtime, body or review evidence", () => {
    for (const field of [
      "id",
      "originalReservationId",
      "namespace",
      "keyDigest",
      "writerRuntimeId",
      "providerRevisionDigest",
      "evidenceDigest",
      "sha256",
      "bytes",
    ]) {
      const { snapshot } = source(),
        changed: Record<string, unknown> = {
          ...snapshot,
          [field]: field === "bytes" ? 9 : "f".repeat(64),
        };
      expect(() => requireCapturedSourceReview(snapshot.sourceReview, changed)).toThrow(
        "another original",
      );
    }
  });
  it("refuses a digest-valid projection without a genuine separately retained stop identity", () => {
    const { snapshot, proof } = source();
    for (const field of ["stopDrainId", "stopProofDigest"]) {
      const changed = { ...proof, [field]: null };
      expect(() =>
        requireCapturedSourceReview({ ...changed, witness: transferDigest(changed) }, snapshot),
      ).toThrow("executor proof");
    }
  });
  it("refuses editing the immutable capture or its projected witness", () => {
    const { snapshot } = source();
    expect(() =>
      originalCapturedSourceRevision(
        [
          {
            originalSnapshot: { ...snapshot, bytes: 9 },
            originalSnapshotDigest: transferDigest(snapshot),
          },
        ],
        snapshot.key,
      ),
    ).toThrow("intact original");
    expect(() =>
      requireCapturedSourceReview({ ...snapshot.sourceReview, witness: "f".repeat(64) }, snapshot),
    ).toThrow("another original");
  });
});

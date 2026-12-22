// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Actual HTTP metadata implementation, fictional responses;
// metadata alone proves no original body, ACK, FIN, absence of all bytes or stop.
import { describe, expect, it, vi } from "vitest";
import { createS3TransferProtocol } from "../../scripts/media-transfer-protocol.mjs";
import type {
  TransferRequestDescriptor,
  TransferRequestObservation,
  TransferRequestObserver,
} from "../../scripts/media-transfer.mjs";
const namespace = "a".repeat(64),
  key = "original/file.pdf",
  revision = {
    kind: "etag" as const,
    key,
    namespace,
    value: '"original"',
    versionId: "original-version",
  },
  id = "00000000-0000-4000-8000-000000000001",
  token = "fictional-private-original-create-server-token";
function harness(response: Response) {
  const descriptors: TransferRequestDescriptor[] = [],
    facts: TransferRequestObservation[] = [],
    fetcher: typeof globalThis.fetch = async () => response,
    fetch = vi.fn(fetcher),
    observer: TransferRequestObserver = async (descriptor, work) => {
      descriptors.push(descriptor);
      return work(async (fact) => {
        facts.push(fact);
      });
    },
    store = createS3TransferProtocol({
      client: { fetch },
      url: (k) => `https://fictional.invalid/owned/${k}`,
      binding: { kind: "s3", namespace, location: { bucket: "owned" } },
      observer,
    });
  if (!store.metadataVersioned) throw Error("Actual metadata reader required");
  return { descriptors, facts, fetch, read: store.metadataVersioned.bind(store) };
}
const headers = () => ({
  etag: revision.value,
  "x-amz-version-id": revision.versionId,
  "content-length": "6",
  "content-type": "application/pdf",
  "x-amz-meta-freeholder-original-request": id,
  "x-amz-meta-freeholder-original-token": token,
});
describe("actual original pinned storage metadata wire", () => {
  it("retains the actual discovered revision/CREATE nonce with an explicit HEAD, never a fabricated body or ACK", async () => {
    const h = harness(new Response(null, { headers: headers() })),
      result = await h.read(key);
    expect(result?.revision).toEqual(revision);
    expect(result?.requestProof?.id).toBe(id);
    expect(result?.bytes).toBe(6);
    expect(h.descriptors[0]).toMatchObject({ kind: "object.metadata", key });
    expect(h.fetch.mock.calls[0]?.[1]?.method).toBe("HEAD");
    expect(h.fetch.mock.calls[0]?.[1]?.redirect).toBe("error");
    expect(h.facts.some((f) => f.stage === "body" || f.stage === "accepted")).toBe(false);
  });
  it("pins an existing exact original version/condition when supplied", async () => {
    const h = harness(new Response(null, { headers: headers() }));
    expect((await h.read(key, revision))?.revision).toEqual(revision);
    const input: unknown = h.fetch.mock.calls[0]?.[0];
    if (!(input instanceof URL)) throw Error("Actual metadata protocol must pass a URL");
    expect(input.searchParams.get("versionId")).toBe(revision.versionId);
    expect(new Headers(h.fetch.mock.calls[0]?.[1]?.headers).get("if-match")).toBe(revision.value);
  });
  it("refuses a different actual version before retaining matching metadata", async () => {
    const h = harness(
      new Response(null, { headers: { ...headers(), "x-amz-version-id": "later" } }),
    );
    await expect(h.read(key, revision)).rejects.toThrow();
    expect(h.facts.some((f) => f.stage === "metadata")).toBe(false);
  });
  it("retains a current404 only as an observation, without original completion or terminal inference", async () => {
    const h = harness(new Response(null, { status: 404 }));
    expect(await h.read(key)).toBeUndefined();
    expect(h.facts).toContainEqual({ stage: "absence", status: 404 });
    expect(h.facts.some((f) => f.stage === "metadata" || f.stage === "accepted")).toBe(false);
  });
  it("refuses malformed/missing byte metadata rather than guessing the file reservation", async () => {
    for (const length of ["-1", "9007199254740992", ""]) {
      const h = harness(
        new Response(null, { headers: { ...headers(), "content-length": length } }),
      );
      await expect(h.read(key)).rejects.toThrow();
      expect(h.facts.some((f) => f.stage === "metadata")).toBe(false);
    }
  });
  it("does not invent a CREATE nonce for an object without original request metadata", async () => {
    const h = harness(
      new Response(null, {
        headers: {
          etag: revision.value,
          "x-amz-version-id": revision.versionId,
          "content-length": "6",
        },
      }),
    );
    expect((await h.read(key))?.requestProof).toBeUndefined();
  });
});

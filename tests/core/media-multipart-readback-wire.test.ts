// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Actual wire/stream implementation, fictional provider;
// no real authorization, account, original writer FIN or terminal acceptance.
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createS3TransferProtocol } from "../../scripts/media-transfer-protocol.mjs";
import type {
  TransferRequestDescriptor,
  TransferRequestObservation,
  TransferRequestObserver,
} from "../../scripts/media-transfer.mjs";
const namespace = "a".repeat(64),
  key = "original/stored.bin",
  revision = { kind: "etag" as const, namespace, key, value: '"original"', versionId: "version-1" },
  id = "00000000-0000-4000-8000-000000000001",
  token = "fictional-private-original-create-request-token",
  body = new TextEncoder().encode("original"),
  manifest = [
    {
      partNumber: 1,
      etag: '"actual-browser-receipt"',
      bytes: body.length,
      checksumSha256: createHash("sha256").update(body).digest("base64"),
    },
  ],
  partsDigest = createHash("sha256").update(JSON.stringify(manifest)).digest("hex");
const headers = () => ({
  etag: revision.value,
  "x-amz-version-id": revision.versionId,
  "x-amz-meta-freeholder-original-request": id,
  "x-amz-meta-freeholder-original-token": token,
});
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
  if (!store.readDigestVersioned) throw Error("Actual bounded S3 reader required");
  return { fetch, facts, descriptors, read: store.readDigestVersioned.bind(store) };
}
describe("actual pinned multipart full-part readback wire", () => {
  it("retains whole SHA and exact original part digest after every actual chunk, with original CREATE nonce and pinned revision", async () => {
    const response = new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(body.subarray(0, 3));
            controller.enqueue(body.subarray(3));
            controller.close();
          },
        }),
        { headers: headers() },
      ),
      h = harness(response),
      result = await h.read(key, revision, body.length, manifest);
    expect(result?.partsDigest).toBe(partsDigest);
    expect(result?.sha256).toBe(createHash("sha256").update(body).digest("hex"));
    expect(result?.bytes).toBe(body.length);
    expect(result?.requestProof?.id).toBe(id);
    expect(h.descriptors[0]).toMatchObject({
      kind: "object.read",
      key,
      expectedRevision: revision,
      bytes: body.length,
      partsDigest,
    });
    expect(h.facts.find((f) => f.stage === "body")).toMatchObject({
      partsDigest,
      bytes: body.length,
    });
    const input: unknown = h.fetch.mock.calls[0]?.[0];
    let url: string;
    if (typeof input === "string") url = input;
    else if (input instanceof URL) url = input.href;
    else if (input instanceof Request) url = input.url;
    else throw Error("Actual request URL required");
    expect(new URL(url).searchParams.get("versionId")).toBe(revision.versionId);
    expect(new Headers(h.fetch.mock.calls[0]?.[1]?.headers).get("if-match")).toBe(revision.value);
  });
  it("refuses same-size altered actual bytes despite matching original metadata/ETag and retains no complete-body fact", async () => {
    const h = harness(new Response("changed!", { headers: headers() }));
    await expect(h.read(key, revision, body.length, manifest)).rejects.toThrow(
      "original declared multipart file",
    );
    expect(h.facts.some((f) => f.stage === "metadata")).toBe(true);
    expect(h.facts.some((f) => f.stage === "body")).toBe(false);
  });
  it("refuses truncated actual bytes even when Content-Length asserts the original expected size", async () => {
    const h = harness(
      new Response(body.subarray(0, 3), {
        headers: { ...headers(), "content-length": String(body.length) },
      }),
    );
    await expect(h.read(key, revision, body.length, manifest)).rejects.toThrow();
    expect(h.facts.some((f) => f.stage === "body")).toBe(false);
  });
  it("cancels an excessive stream and never certifies original parts", async () => {
    let cancelled = false;
    const h = harness(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(body.length + 1));
          },
          cancel() {
            cancelled = true;
          },
        }),
        { headers: headers() },
      ),
    );
    await expect(h.read(key, revision, body.length, manifest)).rejects.toThrow();
    expect(cancelled).toBe(true);
    expect(h.facts.some((f) => f.stage === "body")).toBe(false);
  });
  it("keeps a genuine absent original version as absence without inferred part or terminal proof", async () => {
    const h = harness(new Response(null, { status: 404 }));
    expect(await h.read(key, revision, body.length, manifest)).toBeUndefined();
    expect(h.facts).toContainEqual({ stage: "absence", status: 404 });
    expect(h.facts.some((f) => f.stage === "body" || f.partsDigest)).toBe(false);
  });
  it("refuses invalid/missing original part checksum before a request while legacy three-argument full reads remain explicit", async () => {
    const h = harness(new Response(body, { headers: headers() }));
    await expect(
      h.read(key, revision, body.length, [{ partNumber: 1, etag: '"legacy"', bytes: body.length }]),
    ).rejects.toThrow();
    expect(h.fetch).not.toHaveBeenCalled();
    const legacy = harness(new Response(body, { headers: headers() })),
      actual = await legacy.read(key, revision, body.length);
    expect(actual?.sha256).toBe(createHash("sha256").update(body).digest("hex"));
    expect(actual?.partsDigest).toBeUndefined();
    expect(legacy.descriptors[0]?.partsDigest).toBeUndefined();
  });
});

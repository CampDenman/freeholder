// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Fictional provider wire controls, no account/auth claim.
import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { createS3TransferProtocol } from "../../scripts/media-transfer-protocol.mjs";
import type {
  TransferRequestDescriptor,
  TransferRequestObservation,
  TransferRequestObserver,
} from "../../scripts/media-transfer.mjs";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const namespace = "a".repeat(64),
  key = "original/assembled.bin",
  id = "00000000-0000-4000-8000-000000000001",
  token = "fictional-owned-original-create-server-token",
  revision = {
    kind: "etag" as const,
    key,
    namespace,
    value: '"original-completed"',
    versionId: "original-version",
  };
function harness(response: Response) {
  const descriptors: TransferRequestDescriptor[] = [],
    facts: TransferRequestObservation[] = [],
    fetcher: typeof globalThis.fetch = async () => response,
    fetch = vi.fn(fetcher),
    observer: TransferRequestObserver = async (descriptor, operation) => {
      descriptors.push(descriptor);
      return operation(async (fact) => {
        facts.push(fact);
      });
    },
    store = createS3TransferProtocol({
      client: { fetch },
      url: (value) => `https://fictional.invalid/owned/${value}`,
      binding: { kind: "s3", namespace, location: { bucket: "owned" } },
      observer,
    });
  if (!store.readDigestVersioned)
    throw Error("The actual original S3 reader must expose bounded full-body hashing");
  return { fetch, facts, descriptors, read: store.readDigestVersioned.bind(store) };
}
const headers = () => ({
  etag: revision.value,
  "x-amz-version-id": revision.versionId,
  "x-amz-meta-freeholder-original-request": id,
  "x-amz-meta-freeholder-original-token": token,
  "content-type": "application/octet-stream",
});
describe("bounded complete original pinned body wire evidence", () => {
  it("hashes every actual chunk at the exact completed version and retains the CREATE nonce, without returning another full body buffer", async () => {
    const chunks = [new TextEncoder().encode("first"), new TextEncoder().encode("second")],
      response = new Response(
        new ReadableStream({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(chunk);
            controller.close();
          },
        }),
        { headers: headers() },
      ),
      h = harness(response),
      result = await h.read(key, revision, 11);
    expect(result).toEqual({
      sha256: createHash("sha256").update("firstsecond").digest("hex"),
      bytes: 11,
      contentType: "application/octet-stream",
      revision,
      requestProof: { id, tokenDigest: transferDigest(token) },
    });
    expect(result).not.toHaveProperty("body");
    expect(h.descriptors).toEqual([
      {
        kind: "object.read",
        key,
        binding: { kind: "s3", namespace, location: { bucket: "owned" } },
        expectedRevision: revision,
        bytes: 11,
      },
    ]);
    const request = h.fetch.mock.calls[0],
      input = request?.[0];
    if (typeof input !== "string" && !(input instanceof URL) && !(input instanceof Request))
      throw Error("The actual pinned body request must retain its URL.");
    const actualUrl =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    expect(new URL(actualUrl).searchParams.get("versionId")).toBe(revision.versionId);
    expect(new Headers(request?.[1]?.headers).get("if-match")).toBe(revision.value);
    expect(request?.[1]?.redirect).toBe("error");
  });
  it("counts complete actual bytes rather than trusting the provider's declared content length", async () => {
    const h = harness(new Response("actual", { headers: { ...headers(), "content-length": "1" } }));
    expect((await h.read(key, revision, 6))?.bytes).toBe(6);
    expect(h.facts.find((fact) => fact.stage === "body")?.bytes).toBe(6);
  });
  it("cancels an oversized actual stream and never emits full-body proof", async () => {
    let cancelled = false;
    const h = harness(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("oversized"));
          },
          cancel() {
            cancelled = true;
          },
        }),
        { headers: headers() },
      ),
    );
    await expect(h.read(key, revision, 3)).rejects.toThrow();
    expect(cancelled).toBe(true);
    expect(h.facts.some((fact) => fact.stage === "body")).toBe(false);
  });
  it("retains actual metadata but refuses an interrupted body rather than certifying a partial digest", async () => {
    const h = harness(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(Error("Actual fictional interrupted body"));
          },
        }),
        { headers: headers() },
      ),
    );
    await expect(h.read(key, revision, 6)).rejects.toThrow("interrupted body");
    expect(h.facts.some((fact) => fact.stage === "metadata")).toBe(true);
    expect(h.facts.some((fact) => fact.stage === "body")).toBe(false);
  });
  it("refuses another actual provider revision before recording a matching original body", async () => {
    const h = harness(
      new Response("actual", { headers: { ...headers(), "x-amz-version-id": "later-version" } }),
    );
    await expect(h.read(key, revision, 6)).rejects.toThrow();
    expect(h.facts.some((fact) => fact.stage === "body")).toBe(false);
  });
  it("does not invent an original request proof when the completed provider object lacks original CREATE metadata", async () => {
    const h = harness(
      new Response("actual", {
        headers: { etag: revision.value, "x-amz-version-id": revision.versionId },
      }),
    );
    expect((await h.read(key, revision, 6))?.requestProof).toBeUndefined();
  });
  it("keeps a real404 as an absence observation with no body/terminal proof", async () => {
    const h = harness(new Response(null, { status: 404 }));
    expect(await h.read(key, revision, 6)).toBeUndefined();
    expect(h.facts).toContainEqual({ stage: "absence", status: 404 });
    expect(h.facts.some((fact) => fact.stage === "body" || fact.stage === "accepted")).toBe(false);
  });
});

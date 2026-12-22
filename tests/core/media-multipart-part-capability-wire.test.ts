// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Actual aws4fetch crypto with fictional owned keys only.
// This protocol observer is not genuine app authorization/provider acceptance.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AwsClient } from "aws4fetch";
import { createHash } from "node:crypto";
import { createS3MultipartPartIssuer } from "../../scripts/media-part-capability.mjs";
import type {
  TransferRequestDescriptor,
  TransferRequestObservation,
  TransferRequestObserver,
} from "../../scripts/media-transfer.mjs";
import { transferDigest } from "@/core/media/transfer/transfer-proof";
const now = Date.parse("2026-11-13T12:00:00.000Z"),
  namespace = "a".repeat(64),
  key = "original/body.bin",
  uploadId = "exact-original-session",
  id = "00000000-0000-4000-8000-000000000001",
  token = "fictional-server-held-original-signer-token",
  sha256 = createHash("sha256").update("actual").digest("hex"),
  binding = { kind: "s3" as const, namespace, location: { bucket: "fictional-owned" } },
  url = (key: string) => `https://fictional.invalid/fictional-owned/${key}`;
const input = () => ({
  key,
  uploadId,
  partNumber: 1,
  sha256,
  bytes: 6,
  expiresAt: new Date(now + 300000).toISOString(),
});
function harness(
  options: {
    identity?: boolean;
    failRetain?: boolean;
    sign?: typeof AwsClient.prototype.sign;
  } = {},
) {
  const facts: TransferRequestObservation[] = [],
    descriptors: TransferRequestDescriptor[] = [],
    client = new AwsClient({
      accessKeyId: "fictional-owned-key",
      secretAccessKey: "fictional-owned-secret",
      service: "s3",
      region: "fictional",
      retries: 0,
    }),
    sign = vi.fn(options.sign ?? client.sign.bind(client)),
    observer: TransferRequestObserver = async (descriptor, operation) => {
      descriptors.push(descriptor);
      return operation(
        async (fact) => {
          facts.push(fact);
          if (options.failRetain) throw Error("Actual fictional retention failure");
        },
        options.identity === false ? undefined : { id, token },
      );
    };
  return {
    facts,
    descriptors,
    sign,
    issue: createS3MultipartPartIssuer({ client: { sign }, binding, url, observer }),
  };
}
describe("original exact multipart local capability wire contract", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  it("uses actual SigV4 allHeaders to bind exact session/part/content length/checksum/body SHA and public original nonce", async () => {
    const h = harness(),
      result = await h.issue(input()),
      actual = new URL(result.url);
    expect(actual.searchParams.get("uploadId")).toBe(uploadId);
    expect(actual.searchParams.get("partNumber")).toBe("1");
    expect(actual.searchParams.get("X-Amz-SignedHeaders")).toBe(
      "content-length;host;x-amz-checksum-sha256;x-amz-content-sha256;x-freeholder-original-part-id",
    );
    expect(result.headers).toEqual({
      "x-amz-checksum-sha256": Buffer.from(sha256, "hex").toString("base64"),
      "x-amz-content-sha256": sha256,
      "x-freeholder-original-part-id": id,
    });
    expect(h.sign.mock.calls[0]?.[1]?.aws?.allHeaders).toBe(true);
    expect(new Headers(h.sign.mock.calls[0]?.[1]?.headers).get("content-length")).toBe("6");
    expect(h.descriptors).toEqual([{ kind: "multipart.sign", binding, ...input() }]);
  });
  it("retains the actual mint proof with exact physical nonce and body fields, never a provider ACK or uploaded-body observation", async () => {
    const h = harness(),
      result = await h.issue(input());
    expect(result.capabilityDigest).toBe(transferDigest(result.proof));
    expect(result.proof.urlDigest).toBe(createHash("sha256").update(result.url).digest("hex"));
    expect(result.proof.headersDigest).toBe(transferDigest(result.headers));
    expect(result.proof.uploadIdDigest).toBe(transferDigest(uploadId));
    expect(h.facts).toEqual([
      {
        stage: "capability",
        status: null,
        uploadId,
        sha256,
        bytes: 6,
        expiresAt: result.expiresAt,
        detailDigest: result.capabilityDigest,
        capabilityProof: result.proof,
        requestProof: { id, tokenDigest: transferDigest(token) },
      },
    ]);
    expect(
      h.facts.some(
        (fact) => fact.stage === "accepted" || fact.stage === "body" || fact.stage === "absence",
      ),
    ).toBe(false);
  });
  it("retains only URL/header digests and the public nonce, never the raw server-held token in the response or durable fact", async () => {
    const h = harness(),
      result = await h.issue(input());
    expect(JSON.stringify(result)).not.toContain(token);
    expect(JSON.stringify(h.facts)).not.toContain(token);
    expect(result.proof).not.toHaveProperty("url");
    expect(result.proof).not.toHaveProperty("retiredAt");
  });
  it("bounds the actual signed deadline and makes no provider network call", async () => {
    const network = vi
        .spyOn(globalThis, "fetch")
        .mockRejectedValue(Error("No provider I/O permitted")),
      h = harness(),
      result = await h.issue(input());
    expect(result.expiresAt).toBe(new Date(now + 300000).toISOString());
    expect(new URL(result.url).searchParams.get("X-Amz-Expires")).toBe("300");
    expect(network).not.toHaveBeenCalled();
  });
  it("refuses missing original server-held request identity before invoking the actual SDK signer", async () => {
    const h = harness({ identity: false });
    await expect(h.issue(input())).rejects.toThrow("authority is incomplete");
    expect(h.sign).not.toHaveBeenCalled();
    expect(h.facts).toEqual([]);
  });
  it("refuses expired/excess deadlines and invalid checksum/size/key/session declarations without minting", async () => {
    for (const value of [
      { ...input(), expiresAt: new Date(now).toISOString() },
      { ...input(), expiresAt: new Date(now + 301000).toISOString() },
      { ...input(), sha256: "A".repeat(64) },
      { ...input(), bytes: 0 },
      { ...input(), bytes: 8 * 1024 * 1024 + 1 },
      { ...input(), key: "../other.bin" },
      { ...input(), uploadId: "bad\u0000session" },
    ]) {
      const h = harness();
      await expect(h.issue(value)).rejects.toThrow();
      expect(h.sign).not.toHaveBeenCalled();
      expect(h.facts).toEqual([]);
    }
  });
  it("refuses an actual signer returning another original key, session, part or host", async () => {
    for (const alter of [
      (u: URL) => {
        u.pathname = "/fictional-owned/other.bin";
      },
      (u: URL) => {
        u.searchParams.set("uploadId", "other-session");
      },
      (u: URL) => {
        u.searchParams.set("partNumber", "2");
      },
      (u: URL) => {
        u.hostname = "another.invalid";
      },
    ]) {
      const client = new AwsClient({
          accessKeyId: "fictional",
          secretAccessKey: "fictional",
          service: "s3",
          region: "fictional",
        }),
        h = harness({
          sign: async (request, init) => {
            const signed = await client.sign(request, init),
              changed = new URL(signed.url);
            alter(changed);
            return new Request(changed, { method: signed.method, headers: signed.headers });
          },
        });
      await expect(h.issue(input())).rejects.toThrow();
      expect(h.facts).toEqual([]);
      expect(h.sign).toHaveBeenCalledTimes(1);
    }
  });
  it("refuses a valid-looking old signature that omitted the size/checksum/nonce signed headers", async () => {
    const client = new AwsClient({
        accessKeyId: "fictional",
        secretAccessKey: "fictional",
        service: "s3",
        region: "fictional",
      }),
      h = harness({
        sign: async (request, init) =>
          client.sign(request, { ...init, headers: {}, aws: { ...init?.aws, allHeaders: false } }),
      });
    await expect(h.issue(input())).rejects.toThrow();
    expect(h.facts).toEqual([]);
  });
  it("refuses changed returned headers rather than representing another body as the original part", async () => {
    const client = new AwsClient({
        accessKeyId: "fictional",
        secretAccessKey: "fictional",
        service: "s3",
        region: "fictional",
      }),
      h = harness({
        sign: async (request, init) => {
          const signed = await client.sign(request, init),
            changed = new Headers(signed.headers);
          changed.set(
            "x-amz-checksum-sha256",
            Buffer.from("f".repeat(64), "hex").toString("base64"),
          );
          return new Request(signed.url, { method: signed.method, headers: changed });
        },
      });
    await expect(h.issue(input())).rejects.toThrow();
    expect(h.facts).toEqual([]);
  });
  it("retains the exact actual mint observation before a retention callback fails, without retrying the local mint", async () => {
    const h = harness({ failRetain: true });
    await expect(h.issue(input())).rejects.toThrow("retention failure");
    expect(h.facts).toHaveLength(1);
    expect(h.facts[0]?.stage).toBe("capability");
    expect(h.sign).toHaveBeenCalledTimes(1);
  });
});

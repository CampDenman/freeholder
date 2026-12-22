// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Actual protocol requests to provider-shaped responses;
// synthetic observer/keys confer no real service/account/terminal acceptance.
import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createS3MultipartProtocol } from "../../scripts/media-multipart-protocol.mjs";
import type {
  TransferRequestDescriptor,
  TransferRequestObservation,
  TransferRequestObserver,
} from "../../scripts/media-transfer.mjs";
const key = "original/parts.bin",
  uploadId = "original-upload",
  namespace = "a".repeat(64),
  checksum = Buffer.alloc(32, 1).toString("base64"),
  expected = [
    { partNumber: 1, etag: '"first"', bytes: 8388608, checksumSha256: checksum },
    { partNumber: 2, etag: '"last"', bytes: 3, checksumSha256: checksum },
  ];
const escape = (s: string) => s.replaceAll('"', "&quot;");
function page(parts: typeof expected, next?: string) {
  return `<ListPartsResult><Bucket>source</Bucket><Key>${key}</Key><UploadId>${uploadId}</UploadId><IsTruncated>${next ? "true" : "false"}</IsTruncated>${next ? `<NextPartNumberMarker>${next}</NextPartNumberMarker>` : ""}${parts.map((part) => `<Part><PartNumber>${part.partNumber}</PartNumber><ETag>${escape(part.etag)}</ETag><Size>${part.bytes}</Size><ChecksumSHA256>${part.checksumSha256}</ChecksumSHA256></Part>`).join("")}</ListPartsResult>`;
}
function harness(replies: Response[]) {
  const records: Array<{
      id: string;
      descriptor: TransferRequestDescriptor;
      facts: TransferRequestObservation[];
      returned: boolean;
    }> = [],
    fetch = vi.fn(
      async (_input: RequestInfo | URL | { toString(): string }, _init?: RequestInit) => {
        const reply = replies.shift();
        if (!reply) throw Error("Unexpected provider request");
        return reply;
      },
    ),
    observer: TransferRequestObserver = async (descriptor, work) => {
      const record = {
        id: randomUUID(),
        descriptor,
        facts: [] as TransferRequestObservation[],
        returned: false,
      };
      records.push(record);
      const result = await work(
        async (fact) => {
          record.facts.push(fact);
        },
        { id: record.id, token: "fictional-original-server-held-physical-token" },
      );
      record.returned = true;
      return result;
    };
  return {
    records,
    fetch,
    store: createS3MultipartProtocol({
      client: { fetch },
      binding: { kind: "s3", namespace, location: { bucket: "source" } },
      url: (k) => `https://fictional.invalid/source/${k}`,
      observer,
      retainXmlEvidence: true,
      requirePartChecksums: true,
    }),
  };
}
const verified = (h: ReturnType<typeof harness>) =>
  h.records.flatMap((row) => row.facts).filter((f) => f.stage === "parts_verified");
describe("actual checksum-bound multipart part verification wire", () => {
  it("retains complete actual page identities only after every exact part checksum, byte size and browser receipt matches", async () => {
    const h = harness([
      new Response(page(expected.slice(0, 1), "1")),
      new Response(page(expected.slice(1))),
    ]);
    expect(await h.store.inspect(key, uploadId, expected)).toEqual({
      state: "open",
      parts: expected,
    });
    expect(h.records).toHaveLength(2);
    expect(h.records.every((row) => row.returned)).toBe(true);
    expect(verified(h)).toEqual([
      {
        stage: "parts_verified",
        status: 200,
        count: 2,
        uploadId,
        detailDigest: createHash("sha256").update(JSON.stringify(expected)).digest("hex"),
        partPageIds: h.records.map((row) => row.id),
      },
    ]);
    expect(h.records[0]?.facts.some((f) => f.stage === "response_body")).toBe(true);
    expect(h.records[0]?.facts.some((f) => f.stage === "parts_verified")).toBe(false);
    expect(h.records[1]?.descriptor.cursor).toEqual({ partNumber: "1" });
  });
  it("refuses another checksum with identical ETag, size and original session", async () => {
    const h = harness([
      new Response(
        page([
          { ...expected[0]!, checksumSha256: Buffer.alloc(32, 2).toString("base64") },
          expected[1]!,
        ]),
      ),
    ]);
    await expect(h.store.inspect(key, uploadId, expected)).rejects.toThrow("declared manifest");
    expect(verified(h)).toEqual([]);
  });
  it("refuses another byte size even when checksum and ETag match", async () => {
    const h = harness([new Response(page([{ ...expected[0]!, bytes: 1 }, expected[1]!]))]);
    await expect(h.store.inspect(key, uploadId, expected)).rejects.toThrow();
    expect(verified(h)).toEqual([]);
  });
  it("refuses a provider replacement ETag instead of adopting the listing as a new manifest", async () => {
    const h = harness([
      new Response(page([{ ...expected[0]!, etag: '"replacement"' }, expected[1]!])),
    ]);
    await expect(h.store.inspect(key, uploadId, expected)).rejects.toThrow();
    expect(verified(h)).toEqual([]);
  });
  it("refuses an incomplete final page and an extra unissued part", async () => {
    for (const parts of [expected.slice(0, 1), [...expected, { ...expected[1]!, partNumber: 3 }]]) {
      const h = harness([new Response(page(parts))]);
      await expect(h.store.inspect(key, uploadId, expected)).rejects.toThrow();
      expect(verified(h)).toEqual([]);
    }
  });
  it("refuses missing provider SHA256 and noncanonical base64 instead of falling back to ETag", async () => {
    for (const xml of [
      page(expected).replace(/<ChecksumSHA256>[^<]*<\/ChecksumSHA256>/g, ""),
      page(expected).replaceAll(checksum, "not-a-checksum"),
    ]) {
      const h = harness([new Response(xml)]);
      await expect(h.store.inspect(key, uploadId, expected)).rejects.toThrow();
      expect(verified(h)).toEqual([]);
    }
  });
  it("does not certify the first successful page after a later provider error", async () => {
    const h = harness([
      new Response(page(expected.slice(0, 1), "1")),
      new Response("<Error><Code>InternalError</Code></Error>"),
    ]);
    await expect(h.store.inspect(key, uploadId, expected)).rejects.toThrow();
    expect(h.records[0]?.returned).toBe(true);
    expect(verified(h)).toEqual([]);
  });
  it("keeps NoSuchUpload as absence and never invents completed parts or authority consumption", async () => {
    const h = harness([new Response("<Error><Code>NoSuchUpload</Code></Error>", { status: 404 })]);
    expect(await h.store.inspect(key, uploadId, expected)).toEqual({ state: "absent" });
    expect(verified(h)).toEqual([]);
    expect(h.records[0]?.facts).toContainEqual({ stage: "absence", status: 404, uploadId });
  });
  it("records explicit original CREATE checksum configuration and sends the same actual headers", async () => {
    const h = harness([
      new Response(
        `<InitiateMultipartUploadResult><Key>${key}</Key><UploadId>${uploadId}</UploadId></InitiateMultipartUploadResult>`,
      ),
    ]);
    await h.store.create(key, "application/octet-stream");
    expect(h.records[0]?.descriptor).toMatchObject({
      kind: "multipart.create",
      checksumAlgorithm: "SHA256",
      checksumType: "COMPOSITE",
    });
    expect(h.fetch.mock.calls[0]?.[1]?.headers).toMatchObject({
      "x-amz-checksum-algorithm": "SHA256",
      "x-amz-checksum-type": "COMPOSITE",
    });
  });
  it("sends exact checksum-bearing COMPLETE XML with the immutable canonical manifest digest and create-only condition", async () => {
    const h = harness([
      new Response(
        `<CompleteMultipartUploadResult><Key>${key}</Key><ETag>&quot;object&quot;</ETag></CompleteMultipartUploadResult>`,
      ),
      new Response(null, { headers: { etag: '"object"', "content-length": "8388611" } }),
    ]);
    await h.store.complete(key, uploadId, expected);
    expect(h.records[0]?.descriptor.partsDigest).toBe(
      createHash("sha256").update(JSON.stringify(expected)).digest("hex"),
    );
    expect(h.fetch.mock.calls[0]?.[1]?.body).toBe(
      `<CompleteMultipartUpload>${expected.map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${escape(p.etag)}</ETag><ChecksumSHA256>${p.checksumSha256}</ChecksumSHA256></Part>`).join("")}</CompleteMultipartUpload>`,
    );
    expect(h.fetch.mock.calls[0]?.[1]?.headers).toMatchObject({
      "if-none-match": "*",
      "x-amz-checksum-type": "COMPOSITE",
    });
    expect(verified(h)).toEqual([]);
  });
  it("refuses unchecksummed COMPLETE before any provider request", async () => {
    const h = harness([]);
    await expect(
      h.store.complete(key, uploadId, [{ partNumber: 1, etag: '"legacy"' }]),
    ).rejects.toThrow();
    expect(h.fetch).not.toHaveBeenCalled();
    expect(h.records).toEqual([]);
  });
  it("does not certify a status listing that has no original COMPLETE intent", async () => {
    const h = harness([new Response(page(expected))]);
    expect(await h.store.inspect(key, uploadId)).toEqual({ state: "open", parts: expected });
    expect(verified(h)).toEqual([]);
    expect(h.records[0]?.descriptor.partsDigest).toBeUndefined();
  });
});

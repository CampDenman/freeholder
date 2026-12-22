// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// PREPARED / UNRUN. Protocol-only fixtures: no real auth, account or terminal
// multipart-storage/caller-consumption acceptance is claimed by these tests.
import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { createS3MultipartProtocol } from "../../scripts/media-multipart-protocol.mjs";
import { parseOriginalStorageXml } from "../../scripts/media-storage-xml.mjs";
import type {
  TransferRequestDescriptor,
  TransferRequestObservation,
  TransferRequestObserver,
} from "../../scripts/media-transfer.mjs";
const namespace = "a".repeat(64),
  key = "original/part.bin",
  uploadId = "original-session",
  parts = [{ partNumber: 1, etag: '"original-part"' }];
function harness(replies: Response[]) {
  const facts: TransferRequestObservation[] = [],
    descriptors: TransferRequestDescriptor[] = [],
    fetch = vi.fn(
      async (_input: RequestInfo | URL | { toString(): string }, _init?: RequestInit) => {
        const response = replies.shift();
        if (!response) throw Error("Unexpected physical request");
        return response;
      },
    ),
    observer: TransferRequestObserver = async (descriptor, operation) => {
      descriptors.push(descriptor);
      return operation(
        async (fact) => {
          facts.push(fact);
        },
        {
          id: "00000000-0000-4000-8000-000000000001",
          token: "fictional-server-held-multipart-original-token",
        },
      );
    };
  return {
    facts,
    fetch,
    descriptors,
    store: createS3MultipartProtocol({
      client: { fetch },
      binding: { kind: "s3", namespace, location: { bucket: "fictional-owned" } },
      url: (value) => `https://fixture.invalid/fictional-owned/${value}`,
      observer,
      retainXmlEvidence: true,
    }),
  };
}
const complete = (inner = `<Key>${key}</Key><ETag>"original-object"</ETag>`) =>
  `<CompleteMultipartUploadResult>${inner}</CompleteMultipartUploadResult>`;
const metadata = () =>
  new Response(null, {
    headers: {
      etag: '"original-object"',
      "content-length": "6",
      "content-type": "application/octet-stream",
    },
  });
describe("whole original multipart response documents", () => {
  it("retains exact full wire digest before accepting a COMPLETE body with real keep-alive whitespace", async () => {
    const wire = ` \r\n\t<?xml version="1.0"?>${complete()}`,
      h = harness([new Response(wire), metadata()]);
    expect(await h.store.complete(key, uploadId, parts)).toMatchObject({ key, bytes: 6 });
    expect(h.facts).toContainEqual({
      stage: "response_body",
      status: 200,
      detailDigest: createHash("sha256").update(wire).digest("hex"),
      bytes: Buffer.byteLength(wire),
    });
    expect(h.fetch).toHaveBeenCalledTimes(2);
    expect(h.fetch.mock.calls.every(([, init]) => init?.redirect === "error")).toBe(true);
  });
  it("refuses two roots including a success-looking prefix and later HTTP200 Error without accepting or issuing a metadata request", async () => {
    const h = harness([new Response(complete() + "<Error><Code>InternalError</Code></Error>")]);
    await expect(h.store.complete(key, uploadId, parts)).rejects.toThrow();
    expect(h.facts.some((f) => f.stage === "accepted")).toBe(false);
    expect(h.fetch).toHaveBeenCalledTimes(1);
    expect(h.facts.filter((f) => f.stage === "response_body")).toHaveLength(1);
  });
  it("refuses a nested or namespaced Error despite a success root and matching key/ETag", async () => {
    for (const error of [
      "<Error><Code>InternalError</Code></Error>",
      '<s3:Error xmlns:s3="http://s3.amazonaws.com/doc/2006-03-01/"><s3:Code>InternalError</s3:Code></s3:Error>',
    ]) {
      const h = harness([
        new Response(complete(`<Key>${key}</Key><ETag>"original-object"</ETag>${error}`)),
      ]);
      await expect(h.store.complete(key, uploadId, parts)).rejects.toThrow("complete failed");
      expect(h.facts.some((f) => f.stage === "accepted")).toBe(false);
      expect(h.fetch).toHaveBeenCalledTimes(1);
    }
  });
  it("refuses duplicate key/revision fields instead of choosing a convenient first scalar", async () => {
    for (const inner of [
      `<Key>${key}</Key><Key>other.bin</Key><ETag>"original-object"</ETag>`,
      `<Key>${key}</Key><ETag>"original-object"</ETag><ETag>"later"</ETag>`,
    ]) {
      const h = harness([new Response(complete(inner))]);
      await expect(h.store.complete(key, uploadId, parts)).rejects.toThrow();
      expect(h.facts.some((f) => f.stage === "accepted")).toBe(false);
      expect(h.fetch).toHaveBeenCalledTimes(1);
    }
  });
  it("refuses a wrapper that merely contains a matching success substring", async () => {
    const h = harness([new Response(`<Envelope>${complete()}</Envelope>`)]);
    await expect(h.store.complete(key, uploadId, parts)).rejects.toThrow("complete failed");
    expect(h.facts.some((f) => f.stage === "accepted")).toBe(false);
  });
  it("refuses DTD/entity expansion or malformed trailing bytes without provider acceptance", async () => {
    for (const wire of [
      `<!DOCTYPE CompleteMultipartUploadResult [<!ENTITY x "${key}">]>${complete('<Key>&x;</Key><ETag>"original-object"</ETag>')}`,
      complete() + "incomplete-trailer",
      complete('<Key>&undefined;</Key><ETag>"original-object"</ETag>'),
    ]) {
      const h = harness([new Response(wire)]);
      await expect(h.store.complete(key, uploadId, parts)).rejects.toThrow();
      expect(h.facts.some((f) => f.stage === "accepted")).toBe(false);
    }
  });
  it("decodes XML entities exactly once, including legitimate numeric references and literal entity-shaped key text", () => {
    expect(parseOriginalStorageXml("<Root><Key>first&#47;literal&amp;amp;</Key></Root>")).toEqual({
      Root: { Key: "first/literal&amp;" },
    });
  });
  it("preserves escaped numeric-reference text while decoding actual hexadecimal and decimal references only once", () => {
    expect(
      parseOriginalStorageXml("<Root><Key>first&#x2f;literal&amp;#47;&amp;nbsp;</Key></Root>"),
    ).toEqual({ Root: { Key: "first/literal&#47;&nbsp;" } });
  });
  it("refuses an explicitly different original bucket even with matching key", async () => {
    const h = harness([
      new Response(
        complete(
          `<Bucket>another-original-resource</Bucket><Key>${key}</Key><ETag>"original-object"</ETag>`,
        ),
      ),
    ]);
    await expect(h.store.complete(key, uploadId, parts)).rejects.toThrow("context mismatch");
    expect(h.facts.some((f) => f.stage === "accepted")).toBe(false);
  });
  it("retains the whole failed original CREATE response before the callback fails without replaying CREATE", async () => {
    const wire = `<InitiateMultipartUploadResult><Bucket>fictional-owned</Bucket><Key>${key}</Key><UploadId>${uploadId}</UploadId></InitiateMultipartUploadResult>`,
      h = harness([new Response(wire)]);
    await expect(
      h.store.create(key, "application/octet-stream", async () => {
        throw Error("Actual local callback failure");
      }),
    ).rejects.toThrow("callback failure");
    expect(
      h.facts.some(
        (f) =>
          f.stage === "response_body" &&
          f.detailDigest === createHash("sha256").update(wire).digest("hex"),
      ),
    ).toBe(true);
    expect(h.facts).toContainEqual({ stage: "session", status: 200, uploadId });
    expect(h.fetch).toHaveBeenCalledTimes(1);
  });
  it("refuses an HTTP200 ABORT Error before recording a successful original acknowledgement", async () => {
    const h = harness([new Response("<Error><Code>InternalError</Code></Error>")]);
    await expect(h.store.abort(key, uploadId)).rejects.toThrow("abort failed");
    expect(h.facts.some((f) => f.stage === "accepted")).toBe(false);
  });
  it("records NoSuchUpload as an absence observation, never as an actual ABORT acknowledgement or byte-retirement proof", async () => {
    const h = harness([new Response("<Error><Code>NoSuchUpload</Code></Error>", { status: 404 })]),
      accepted = vi.fn();
    await h.store.abort(key, uploadId, accepted);
    expect(h.facts).toContainEqual({ stage: "absence", status: 404, uploadId });
    expect(h.facts.some((f) => f.stage === "accepted")).toBe(false);
    expect(accepted).not.toHaveBeenCalled();
  });
  it("rejects oversized or invalid UTF8 complete documents without acceptance", async () => {
    for (const response of [
      new Response(" ".repeat(2 * 1024 * 1024) + complete()),
      new Response(new Uint8Array([0xff, 0xfe, 0xfd])),
    ]) {
      const h = harness([response]);
      await expect(h.store.complete(key, uploadId, parts)).rejects.toThrow();
      expect(h.facts.some((f) => f.stage === "accepted")).toBe(false);
    }
  });
});

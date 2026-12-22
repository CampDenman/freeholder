// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Qualified on the migration-0098 runtime with the actual shared service and
// configured S3 signer, fictional private TCP provider. No mocked
// authorization/context or fixture capability.
//
// This file used to assert the pre-0098 refusal, where the durable per-part
// capability was simply ABSENT. Migration 0098 installs it, so that premise is
// now structurally impossible here and the current-runtime successor for a
// DECLARED part lives in media-multipart-part-issuance-lifecycle.test.ts. What
// is re-aimed and kept below is the containment layer that successor never
// exercises: an intact created/uploading open provider session, with the
// complete request/part capabilities installed, still confers NO part-signing
// authority on its own.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { ready } from "@/core/runtime";
import { stopJobs } from "@/core/jobs";
import { resetEnvForTests } from "@/core/env";
import { resetStorageForTests } from "@/adapters/storage";
import { beginUpload, signUploadParts } from "@/core/media/service";
import { mediaObjects, mediaUploads } from "@/core/media/schema";
import { mediaMultipartOperations, mediaMultipartResources } from "@/core/media/multipart/multipart-schema";
import { originalMultipart } from "@/core/media/multipart/multipart-operations";
import { allowMediaReceiptWrites } from "@/core/media/writes/write-ledger";
import { closeDb, failure, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";
async function actualOpenSessionProvider() {
  const sessions = new Map<string, string>(),
    calls: Array<{ method: string; pathname: string }> = [];
  const server = createServer((req, res) => {
    void (async () => {
      for await (const chunk of req) {
        if (!(typeof chunk === "string" || chunk instanceof Uint8Array))
          throw Error("Synthetic provider received non-byte request data.");
      }
      const url = new URL(req.url ?? "/", "http://fixture.invalid");
      calls.push({ method: req.method ?? "GET", pathname: url.pathname });
      const xml = (body: string) =>
        res.writeHead(200, { "content-type": "application/xml" }).end(body);
      if (req.method === "GET" && url.pathname === "/media") {
        if (url.searchParams.has("versioning")) {
          xml("<VersioningConfiguration/>");
          return;
        }
        if (url.searchParams.has("versions")) {
          xml(
            "<ListVersionsResult><Name>media</Name><EncodingType>url</EncodingType><IsTruncated>false</IsTruncated></ListVersionsResult>",
          );
          return;
        }
        if (url.searchParams.has("list-type")) {
          xml(
            "<ListBucketResult><Name>media</Name><EncodingType>url</EncodingType><KeyCount>0</KeyCount><IsTruncated>false</IsTruncated></ListBucketResult>",
          );
          return;
        }
        if (url.searchParams.has("uploads")) {
          xml(
            "<ListMultipartUploadsResult><Bucket>media</Bucket><EncodingType>url</EncodingType><IsTruncated>false</IsTruncated></ListMultipartUploadsResult>",
          );
          return;
        }
      }
      if (req.method === "POST" && url.searchParams.has("uploads")) {
        const id = randomUUID(),
          key = decodeURIComponent(url.pathname.slice("/media/".length));
        sessions.set(id, url.pathname);
        xml(
          `<InitiateMultipartUploadResult><Bucket>media</Bucket><Key>${key}</Key><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`,
        );
        return;
      }
      res.writeHead(405).end();
    })().catch((error: unknown) =>
      res.destroy(error instanceof Error ? error : new Error("Synthetic provider failed.")),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Synthetic provider did not bind TCP.");
  return {
    endpoint: `http://127.0.0.1:${address.port}`,
    sessions,
    calls,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
describe.runIf(hasDatabase)(
  "C1.12/C11.08 shared part-signing durable-authority containment",
  () => {
    let provider: Awaited<ReturnType<typeof actualOpenSessionProvider>>;
    beforeAll(async () => {
      await ready();
      await stopJobs();
      const [capability] = await db().execute<{ present: boolean }>(
        sql`select to_regprocedure('freeholder_media_transfer_request_capability_v1()') is not null and to_regprocedure('freeholder_media_original_part_capability_v1()') is not null as present`,
      );
      if (capability?.present !== true)
        throw Error(
          "Prepared part-signing containment requires both genuinely completed capabilities; no fixture function may supply them.",
        );
    }, 60000);
    beforeEach(async () => {
      await truncateSpine();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "part-authority-owner@example.test", role: "owner" });
      provider = await actualOpenSessionProvider();
      for (const [name, value] of Object.entries({
        NODE_ENV: "test",
        FREEHOLDER_STORAGE: "s3",
        S3_ENDPOINT: provider.endpoint,
        S3_REGION: "fixture",
        S3_BUCKET: "media",
        S3_ACCESS_KEY_ID: "fictional-key",
        S3_SECRET_ACCESS_KEY: "fictional-secret",
        S3_PUBLIC: "false",
        FREEHOLDER_STORAGE_QUOTA_BYTES: "",
        FREEHOLDER_STORAGE_QUOTA_INITIALIZE_EMPTY: "false",
        MALWARE_SCANNER: "none",
      }))
        vi.stubEnv(name, value);
      resetEnvForTests();
      resetStorageForTests();
    });
    afterEach(async () => {
      vi.restoreAllMocks();
      await provider?.close();
      vi.unstubAllEnvs();
      resetEnvForTests();
      resetStorageForTests();
    });
    afterAll(closeDb);
    for (const state of ["created", "uploading"] as const)
      it(`refuses actual signer issuance for an intact ${state} open provider session with no verified complete original file declaration`, async () => {
        // The durable part capability is installed, yet it only answers inside the
        // current compiled issuer's own transaction: an ordinary transaction is not
        // eligible and reads "unavailable", never the authority tag.
        const [capability] = await db().execute<{
          part: string | null;
          eligible: boolean;
          answer: string;
        }>(
          sql`select to_regprocedure('freeholder_media_original_part_capability_v1()')::text as part,freeholder_media_original_part_runtime_eligible() as eligible,freeholder_media_original_part_capability_v1() as answer`,
        );
        expect(capability?.part).not.toBeNull();
        expect(capability?.eligible).toBe(false);
        expect(capability?.answer).toBe("unavailable");
        const upload = await beginUpload.call(
          { filename: "original.pdf", contentType: "application/pdf", bytes: 9 },
          OWNER,
        );
        expect(upload.strategy).toBe("direct_multipart");
        const captured = await originalMultipart(upload.id);
        expect(captured.resource.state).toBe("open");
        expect(captured.resource.providerUploadId).toBeTruthy();
        expect(provider.sessions.get(captured.resource.providerUploadId!)).toContain(
          captured.resource.key,
        );
        // Only metadata selects the already-uploading legacy branch. The actual
        // CREATE/session/receipt above is genuine; no physical part or finish is
        // invented and no capability/authorizer is enabled by this fixture.
        if (state === "uploading")
          await db().transaction(async (tx) => {
            await allowMediaReceiptWrites(tx);
            await tx
              .update(mediaUploads)
              .set({ state: "uploading" })
              .where(eq(mediaUploads.id, upload.id));
          });
        const multipart = captured.store.directMultipart;
        if (!multipart) throw Error("Actual configured private S3 signer is missing.");
        const signer = vi.spyOn(multipart, "signPart");
        expect((await originalMultipart(upload.id)).store.directMultipart).toBe(multipart);
        const before = {
            uploads: await db().select().from(mediaUploads),
            objects: await db().select().from(mediaObjects),
            resources: await db().select().from(mediaMultipartResources),
            operations: await db().select().from(mediaMultipartOperations),
          },
          callsBefore = structuredClone(provider.calls),
          sessionsBefore = [...provider.sessions];
        const denied = await failure(
          signUploadParts.call({ id: upload.id, partNumbers: [1] }, OWNER),
        );
        expect(denied.code).toBe("conflict");
        expect(denied.message).toContain(
          "Select and verify the same complete original file before requesting upload links.",
        );
        expect(signer).not.toHaveBeenCalled();
        expect(await db().select().from(mediaUploads)).toEqual(before.uploads);
        expect(await db().select().from(mediaObjects)).toEqual(before.objects);
        expect(await db().select().from(mediaMultipartResources)).toEqual(before.resources);
        expect(await db().select().from(mediaMultipartOperations)).toEqual(before.operations);
        expect(provider.calls).toEqual(callsBefore);
        expect([...provider.sessions]).toEqual(sessionsBefore);
        expect((await db().select().from(mediaMultipartResources))[0]?.retiredAt).toBeNull();
      }, 60000);
  },
);

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// End-to-end Phase 2 + Phase 3 foundation tests for FindMeStill private messaging:
// encrypted voice notes & file attachments, zero-knowledge Recovery Vault v1,
// opt-in content-free reply email nudges, shared desk thread assignment,
// Discovery v1.1 governance + operational locator publication, opt-in booking offer cards,
// and always-relayed LiveKit E2EE call seats with opaque room/seat identifiers.
import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { users } from "@/core/auth/schema";
import { closeDb, db } from "@/core/db";
import { resetEnvForTests } from "@/core/env";
import {
  base64ToBase64Url,
  base64UrlToBase64,
  deriveContactId,
  encodeBase64Url,
  padEnvelopePayload,
  randomOpaqueToken,
  signDeskDeviceAuthorization,
} from "@/core/findmestill/desk-authority";
import {
  selectDiscoveryV11,
  signGovernanceEvent,
  signLocatorRecord,
} from "@/core/findmestill/discovery-v1.1";
import {
  decodeStructuredCard,
  encodeStructuredCard,
} from "@/core/findmestill/message-payload";
import {
  listFindMeStillDeskThreads,
  registerFindMeStillDeskDevice,
  submitFindMeStillMailboxEnvelope,
} from "@/core/findmestill/messaging";
import {
  assignFindMeStillDeskThread,
  downloadFindMeStillAttachment,
  findMeStillV11PublicationUrl,
  listFindMeStillBookingOffers,
  publishFindMeStillDeskV11,
  purgeExpiredFindMeStillAttachments,
  setFindMeStillDeskBookingCards,
} from "@/core/findmestill/phase2";
import {
  exportRecoveryVault,
  importRecoveryVault,
} from "@/core/findmestill/recovery-vault";
import {
  findMeStillEncryptedAttachments,
  findMeStillGuestThreads,
} from "@/core/findmestill/schema";
import {
  findMeStillPublicationUrl,
  publishFindMeStillDesk,
  setFindMeStillDeskGrant,
} from "@/core/findmestill/service";
import { decryptMailOutbox } from "@/core/mail/outbox-crypto";
import { mailDeliveries, mailOutbox } from "@/core/mail/schema";
import { ready } from "@/core/runtime";
import { createCalendar } from "@/core/scheduling/service";
import "@/modules/members/e2ee/server-init";
import { openMls } from "@/modules/members/e2ee/crypto";
import {
  b64,
  openFile,
  openPayload,
  sealFile,
  sealPayload,
  unb64,
  type SealedFile,
} from "@/modules/members/e2ee/wire";
import { liveKit, setSfuForTests } from "@/modules/members/sfu";
import { GET as getBundleRoute } from "../../app/api/findmestill/desk/[identity]/bundle/route";
import { POST as postIntakeRoute } from "../../app/api/findmestill/desk/[identity]/intake/route";
import { GET as getV11Route } from "../../app/api/findmestill/discovery-v1.1/[identity]/route";
import { POST as postAttachmentRoute } from "../../app/api/findmestill/mailbox/attachments/route";
import { GET as getAttachmentRoute } from "../../app/api/findmestill/mailbox/attachments/[id]/route";
import { POST as postCallSeatRoute } from "../../app/api/findmestill/mailbox/call-seat/route";
import { POST as postNudgeRoute } from "../../app/api/findmestill/mailbox/nudge/route";
import {
  DELETE as deleteVaultRoute,
  GET as getVaultRoute,
  PUT as putVaultRoute,
} from "../../app/api/findmestill/vault/route";
import { CUSTOMER, failure, hasDatabase, OWNER, STAFF, truncateSpine } from "../helpers/spine";

interface NativeGroup {
  state: string;
  epoch: number;
  devices?: { userId: string; deviceId: string; signatureKey: string }[];
  message?: string;
  payload?: string;
  sender?: string;
  pending?: { commit: string; welcome?: string; fromEpoch: number };
}

async function generateOfflineRoot() {
  const pair = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as { x: string };
  const publicJwk = { crv: "Ed25519" as const, kty: "OKP" as const, x: jwk.x };
  const identity = await deriveContactId(publicJwk);
  return { privateKey: pair.privateKey, publicJwk, identity };
}

async function issueV01Card(
  root: Awaited<ReturnType<typeof generateOfflineRoot>>,
  primaryUrl: string,
  now: number,
) {
  const enc = new TextEncoder();
  const header = encodeBase64Url(enc.encode('{"alg":"Ed25519","typ":"findmestill-card-v0.1"}'));
  const payload = encodeBase64Url(
    enc.encode(
      JSON.stringify([
        "findmestill-card-v0.1",
        root.identity,
        root.publicJwk.x,
        1,
        null,
        now - 60,
        now + 365 * 86_400,
        primaryUrl,
        [],
      ]),
    ),
  );
  const input = `${header}.${payload}`;
  const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", root.privateKey, enc.encode(input)));
  return JSON.stringify([`${input}.${encodeBase64Url(sig)}`]);
}

async function createMlsDevice(userId: string) {
  const keys = await openMls<{ privateKey: string; publicKey: string }>({ op: "generateKeys" });
  const deviceId = randomUUID();
  const identity = {
    userId,
    deviceId,
    privateKey: keys.privateKey,
    publicKey: keys.publicKey,
  };
  const kp = await openMls<{ publicPackage: string; state: string }>({
    op: "makeKeyPackage",
    identity,
    lastResort: false,
  });
  const lastResort = await openMls<{ publicPackage: string; state: string }>({
    op: "makeKeyPackage",
    identity,
    lastResort: true,
  });
  return {
    deviceId,
    identity,
    signatureKeyB64Url: base64ToBase64Url(keys.publicKey),
    kp: { id: randomUUID(), publicPackage: kp.publicPackage, state: kp.state },
    lastResort: { id: randomUUID(), publicPackage: lastResort.publicPackage, state: lastResort.state },
  };
}

const steppedOwner = { ...OWNER, stepUpAt: Date.now() };

describe.runIf(hasDatabase)("FindMeStill Phase 2 + Phase 3 foundations", () => {
  beforeEach(async () => {
    vi.stubEnv("APP_URL", "https://app.example.test");
    resetEnvForTests();
    await ready();
    await truncateSpine();
    await db().insert(users).values([
      { id: OWNER.userId, email: "owner@example.test", role: "owner" },
      { id: STAFF.userId, email: "staff@example.test", role: "staff" },
      { id: CUSTOMER.userId, email: "customer@example.test", role: "customer" },
    ]);
  }, 60_000);

  afterEach(() => {
    setSfuForTests(undefined);
    vi.unstubAllEnvs();
    resetEnvForTests();
  });

  afterAll(async () => {
    await closeDb();
  });

  async function setupDeskAndGuestThread() {
    const now = Math.floor(Date.now() / 1_000);
    const root = await generateOfflineRoot();
    const doc = await issueV01Card(root, findMeStillPublicationUrl(root.identity), now);
    await publishFindMeStillDesk.call({ identity: root.identity, document: doc }, steppedOwner);
    await setFindMeStillDeskGrant.call({ identity: root.identity, userId: OWNER.userId, grant: { expiresAt: null } }, steppedOwner);
    await setFindMeStillDeskGrant.call({ identity: root.identity, userId: STAFF.userId, grant: { expiresAt: null } }, steppedOwner);

    const staffDev = await createMlsDevice(OWNER.userId);
    const authJws = await signDeskDeviceAuthorization({
      privateKey: root.privateKey,
      publicJwk: root.publicJwk,
      deviceId: staffDev.deviceId,
      memberId: OWNER.userId,
      devicePublicKey: staffDev.signatureKeyB64Url,
      scopes: ["desk.call", "desk.message"],
      issuedAt: now - 10,
      expiresAt: now + 90 * 86_400,
    });
    await registerFindMeStillDeskDevice.call(
      {
        identity: root.identity,
        deviceId: staffDev.deviceId,
        label: "Front Desk Browser",
        signatureKey: staffDev.signatureKeyB64Url,
        authorizationJws: authJws,
        keyPackages: [{ id: staffDev.kp.id, keyPackage: staffDev.kp.publicPackage }],
        lastResort: { id: staffDev.lastResort.id, keyPackage: staffDev.lastResort.publicPackage },
      },
      OWNER,
    );

    const bundleRes = await getBundleRoute(
      new Request(`https://app.example.test/api/findmestill/desk/${root.identity}/bundle`),
      { params: Promise.resolve({ identity: root.identity }) },
    );
    expect(bundleRes.status).toBe(200);
    const bundle = (await bundleRes.json()) as {
      devices: { deviceId: string; userId: string; signatureKey: string; keyPackage: string }[];
    };
    const deskDevice = bundle.devices[0]!;

    const guestKeys = await openMls<{ privateKey: string; publicKey: string }>({ op: "generateKeys" });
    const guestUserId = randomUUID();
    const guestDeviceId = randomUUID();
    const threadId = randomUUID();
    const directory = [
      { userId: guestUserId, deviceId: guestDeviceId, signatureKey: guestKeys.publicKey },
      { userId: deskDevice.userId, deviceId: deskDevice.deviceId, signatureKey: base64UrlToBase64(deskDevice.signatureKey) },
    ];
    const guestCtx = {
      groupId: threadId,
      identity: { userId: guestUserId, deviceId: guestDeviceId, privateKey: guestKeys.privateKey, publicKey: guestKeys.publicKey },
      directory,
      entitled: directory.map((d) => d.deviceId),
      serverEpoch: 0,
    };

    const created = await openMls<NativeGroup>({ op: "create", context: guestCtx });
    const committed = await openMls<NativeGroup>({
      op: "commit",
      context: guestCtx,
      state: created.state,
      add: [deskDevice.keyPackage],
      remove: [],
    });
    const accepted = await openMls<NativeGroup>({
      op: "acceptPending",
      context: { ...guestCtx, serverEpoch: 1 },
      state: committed.state,
      commit: committed.pending!.commit,
    });
    const sealed = await sealPayload(threadId, "Hello desk", {
      deviceId: guestDeviceId,
      signKey: unb64(guestKeys.privateKey),
    });
    const encrypted = await openMls<NativeGroup>({
      op: "encrypt",
      context: { ...guestCtx, serverEpoch: accepted.epoch },
      state: accepted.state,
      message: b64(sealed.bytes),
    });

    const intakeRes = await postIntakeRoute(
      new Request(`https://app.example.test/api/findmestill/desk/${root.identity}/intake`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId,
          welcomeClientMessageId: `w-${randomUUID()}`,
          welcomePaddedCiphertext: encodeBase64Url(padEnvelopePayload(unb64(committed.pending!.welcome!))),
          initialClientMessageId: `m-${randomUUID()}`,
          initialPaddedCiphertext: encodeBase64Url(padEnvelopePayload(unb64(encrypted.message!))),
          mlsEpoch: encrypted.epoch,
        }),
      }),
      { params: Promise.resolve({ identity: root.identity }) },
    );
    expect(intakeRes.status).toBe(201);
    const intake = (await intakeRes.json()) as {
      threadId: string;
      guestWriteCapability: string;
      guestReadCapability: string;
    };

    const staffJoined = await openMls<NativeGroup>({
      op: "join",
      context: {
        groupId: threadId,
        identity: staffDev.identity,
        directory: [{ userId: OWNER.userId, deviceId: staffDev.deviceId, signatureKey: staffDev.identity.publicKey }],
        entitled: [staffDev.deviceId],
        serverEpoch: 1,
      },
      state: staffDev.kp.state,
      welcome: committed.pending!.welcome!,
    });

    return {
      now,
      root,
      threadId: intake.threadId,
      guestWriteCap: intake.guestWriteCapability,
      guestReadCap: intake.guestReadCapability,
      guestDeviceId,
      guestKeys,
      guestState: encrypted.state,
      guestEpoch: encrypted.epoch,
      guestCtx,
      staffDev,
      staffState: staffJoined.state,
      staffEpoch: staffJoined.epoch,
      staffDevices: staffJoined.devices ?? [],
    };
  }

  it("blocks cold-intake attachments, unlocks encrypted voice notes after desk reply, and purges expired blobs", async () => {
    const setup = await setupDeskAndGuestThread();
    const voiceBytes = new TextEncoder().encode("OGG-VOICE-NOTE-SECRET-AUDIO-FRAME-42");
    const sealedAudio = await sealFile(voiceBytes);
    const audioSha = createHash("sha256").update(sealedAudio.ciphertext).digest("hex");

    // 1. Cold-intake guest attachment upload MUST be refused before the desk replies.
    const blockedRes = await postAttachmentRoute(
      new Request("https://app.example.test/api/findmestill/mailbox/attachments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${setup.guestWriteCap}`,
        },
        body: JSON.stringify({
          threadId: setup.threadId,
          ciphertextB64: b64(sealedAudio.ciphertext),
          sha256: audioSha,
        }),
      }),
    );
    expect(blockedRes.status).toBe(401);

    // 2. Staff replies -> unlocks attachments on the thread.
    const staffSealed = await sealPayload(setup.threadId, "Welcome! Feel free to send a voice note.", {
      deviceId: setup.staffDev.deviceId,
      signKey: unb64(setup.staffDev.identity.privateKey),
    });
    const staffEnc = await openMls<NativeGroup>({
      op: "encrypt",
      context: {
        groupId: setup.threadId,
        identity: setup.staffDev.identity,
        directory: setup.staffDevices,
        entitled: setup.staffDevices.map((d) => d.deviceId),
        serverEpoch: setup.staffEpoch,
      },
      state: setup.staffState,
      message: b64(staffSealed.bytes),
    });
    await submitFindMeStillMailboxEnvelope.call(
      {
        threadId: setup.threadId,
        clientMessageId: `reply-${randomUUID()}`,
        kind: "application",
        mlsEpoch: staffEnc.epoch,
        paddedCiphertext: encodeBase64Url(padEnvelopePayload(unb64(staffEnc.message!))),
      },
      OWNER,
    );

    // 3. Mismatched SHA-256 digest is rejected (400).
    const badDigestRes = await postAttachmentRoute(
      new Request("https://app.example.test/api/findmestill/mailbox/attachments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${setup.guestWriteCap}`,
        },
        body: JSON.stringify({
          threadId: setup.threadId,
          ciphertextB64: b64(sealedAudio.ciphertext),
          sha256: "0".repeat(64),
        }),
      }),
    );
    expect(badDigestRes.status).toBe(400);

    // 4. Valid post-reply encrypted voice note upload succeeds.
    const uploadRes = await postAttachmentRoute(
      new Request("https://app.example.test/api/findmestill/mailbox/attachments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${setup.guestWriteCap}`,
        },
        body: JSON.stringify({
          threadId: setup.threadId,
          ciphertextB64: b64(sealedAudio.ciphertext),
          sha256: audioSha,
        }),
      }),
    );
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { attachmentId: string; sha256: string; byteSize: number };
    expect(uploaded.sha256).toBe(audioSha);

    // Server DB row never contains plaintext audio bytes.
    const [dbRow] = await db()
      .select()
      .from(findMeStillEncryptedAttachments)
      .where(eq(findMeStillEncryptedAttachments.id, uploaded.attachmentId));
    expect(dbRow).toBeDefined();
    expect(dbRow!.ciphertextB64).not.toContain("SECRET-AUDIO-FRAME");

    // 5. Guest embeds SealedFile metadata inside MLS payload and staff decrypts voice note end-to-end.
    const fileRef: SealedFile = {
      blob: uploaded.attachmentId,
      key: sealedAudio.key,
      iv: sealedAudio.iv,
      name: "voice-note.webm",
      type: "audio/webm",
      size: voiceBytes.length,
      alt: "Voice note",
    };
    const msgPayload = await sealPayload(
      setup.threadId,
      "Here is my voice note",
      { deviceId: setup.guestDeviceId, signKey: unb64(setup.guestKeys.privateKey) },
      [fileRef],
    );
    const opened = await openPayload(setup.threadId, msgPayload.bytes, {
      deviceId: setup.guestDeviceId,
      signatureKey: unb64(setup.guestKeys.publicKey),
    });
    expect(opened?.files?.[0]?.blob).toBe(uploaded.attachmentId);

    const downloaded = await downloadFindMeStillAttachment.call(
      { attachmentId: uploaded.attachmentId, threadId: setup.threadId },
      OWNER,
    );
    const decryptedBytes = await openFile(unb64(downloaded.ciphertextB64), opened!.files![0]!);
    expect(new TextDecoder().decode(decryptedBytes)).toBe("OGG-VOICE-NOTE-SECRET-AUDIO-FRAME-42");

    // Guest read capability also downloads via HTTP route.
    const dlHttp = await getAttachmentRoute(
      new Request(
        `https://app.example.test/api/findmestill/mailbox/attachments/${uploaded.attachmentId}?threadId=${setup.threadId}`,
        { headers: { Authorization: `Bearer ${setup.guestReadCap}` } },
      ),
      { params: Promise.resolve({ id: uploaded.attachmentId }) },
    );
    expect(dlHttp.status).toBe(200);

    // 6. Expired attachments are refused on download and deleted by purge.
    await db()
      .update(findMeStillEncryptedAttachments)
      .set({ expiresAt: new Date(Date.now() - 10_000) })
      .where(eq(findMeStillEncryptedAttachments.id, uploaded.attachmentId));

    const expiredErr = await failure(
      downloadFindMeStillAttachment.call({ attachmentId: uploaded.attachmentId, threadId: setup.threadId }, OWNER),
    );
    expect(expiredErr.code).toBe("not_found");

    const purged = await purgeExpiredFindMeStillAttachments.call({}, OWNER);
    expect(purged.deleted).toBe(1);
  });

  it("stores, retrieves, and deletes zero-knowledge Recovery Vault v1 blobs with recovery code and Passkey PRF", async () => {
    const root = await generateOfflineRoot();
    const vaultToken = randomOpaqueToken();

    // Reject plaintext / non-vault uploads.
    const badPut = await putVaultRoute(
      new Request("https://app.example.test/api/findmestill/vault", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${vaultToken}` },
        body: JSON.stringify({ ciphertextB64: b64(new TextEncoder().encode("plaintext-not-a-vault")) }),
      }),
    );
    expect(badPut.status).toBe(400);

    // Export with recovery code + historyPolicy: "30d".
    const exported = await exportRecoveryVault({
      v: 1,
      createdAt: Math.floor(Date.now() / 1_000),
      historyPolicy: "30d",
      pins: [[root.identity, "jws.pin.value"]],
      threads: [{ threadId: "t-1", identity: root.identity }],
      history: [{ threadId: "t-1", id: "m-1", sender: "guest", body: "Private backup message", createdAt: new Date().toISOString() }],
    });
    expect(exported.code).toMatch(/^fmsvault1-/);

    const put1 = await putVaultRoute(
      new Request("https://app.example.test/api/findmestill/vault", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${vaultToken}` },
        body: JSON.stringify({ ciphertextB64: b64(exported.file) }),
      }),
    );
    expect(put1.status).toBe(200);
    expect(((await put1.json()) as { version: number }).version).toBe(1);

    // Wrong token fails closed with 401.
    const wrongGet = await getVaultRoute(
      new Request("https://app.example.test/api/findmestill/vault", {
        headers: { Authorization: `Bearer ${randomOpaqueToken()}` },
      }),
    );
    expect(wrongGet.status).toBe(401);

    // Valid token downloads and decrypts identically.
    const okGet = await getVaultRoute(
      new Request("https://app.example.test/api/findmestill/vault", {
        headers: { Authorization: `Bearer ${vaultToken}` },
      }),
    );
    expect(okGet.status).toBe(200);
    const fetched = (await okGet.json()) as { ciphertextB64: string };
    const restored = await importRecoveryVault(unb64(fetched.ciphertextB64), { code: exported.code! });
    expect(restored.history[0]?.body).toBe("Private backup message");

    // Passkey PRF 32-byte mode + version increment on update.
    const prf = crypto.getRandomValues(new Uint8Array(32));
    const prfExport = await exportRecoveryVault(
      {
        v: 1,
        createdAt: Math.floor(Date.now() / 1_000),
        historyPolicy: "none",
        pins: [[root.identity, "jws.pin.value"]],
        threads: [{ threadId: "t-1", identity: root.identity, excludeHistory: true }],
        history: [],
      },
      { prfOutput: prf },
    );
    expect(prfExport.code).toBeNull();

    const put2 = await putVaultRoute(
      new Request("https://app.example.test/api/findmestill/vault", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${vaultToken}` },
        body: JSON.stringify({ ciphertextB64: b64(prfExport.file) }),
      }),
    );
    expect(put2.status).toBe(200);
    expect(((await put2.json()) as { version: number }).version).toBe(2);

    const prfRestored = await importRecoveryVault(prfExport.file, { prfOutput: prf });
    expect(prfRestored.historyPolicy).toBe("none");

    // Delete removes vault permanently.
    const delRes = await deleteVaultRoute(
      new Request("https://app.example.test/api/findmestill/vault", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${vaultToken}` },
      }),
    );
    expect(delRes.status).toBe(200);

    const afterDel = await getVaultRoute(
      new Request("https://app.example.test/api/findmestill/vault", {
        headers: { Authorization: `Bearer ${vaultToken}` },
      }),
    );
    expect(afterDel.status).toBe(401);
  });

  it("sends strictly content-free reply email nudges on opt-in and wipes email immediately on opt-out", async () => {
    const setup = await setupDeskAndGuestThread();

    const enableRes = await postNudgeRoute(
      new Request("https://app.example.test/api/findmestill/mailbox/nudge", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${setup.guestWriteCap}` },
        body: JSON.stringify({ threadId: setup.threadId, enabled: true, email: "guest-alert@example.test" }),
      }),
    );
    expect(enableRes.status).toBe(200);

    const secretReply = "TOP-SECRET-CLIENT-PLAINTEXT-999";
    const staffSealed = await sealPayload(setup.threadId, secretReply, {
      deviceId: setup.staffDev.deviceId,
      signKey: unb64(setup.staffDev.identity.privateKey),
    });
    const staffEnc = await openMls<NativeGroup>({
      op: "encrypt",
      context: {
        groupId: setup.threadId,
        identity: setup.staffDev.identity,
        directory: setup.staffDevices,
        entitled: setup.staffDevices.map((d) => d.deviceId),
        serverEpoch: setup.staffEpoch,
      },
      state: setup.staffState,
      message: b64(staffSealed.bytes),
    });

    await submitFindMeStillMailboxEnvelope.call(
      {
        threadId: setup.threadId,
        clientMessageId: `nudge-reply-1-${randomUUID()}`,
        kind: "application",
        mlsEpoch: staffEnc.epoch,
        paddedCiphertext: encodeBase64Url(padEnvelopePayload(unb64(staffEnc.message!))),
      },
      OWNER,
    );

    const deliveries = await db().select().from(mailDeliveries);
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]!.recipient).toBe("guest-alert@example.test");
    expect(deliveries[0]!.subject).toBe("New private reply waiting");
    expect(deliveries[0]!.subject).not.toContain(secretReply);

    const [outboxRow] = await db()
      .select()
      .from(mailOutbox)
      .where(eq(mailOutbox.deliveryId, deliveries[0]!.id));
    expect(outboxRow).toBeDefined();
    const decryptedBody = decryptMailOutbox(outboxRow!.encryptedMessage, deliveries[0]!.id);
    expect(decryptedBody).toContain(`/message/${setup.root.identity}`);
    expect(decryptedBody).not.toContain(secretReply);

    // Disable nudges -> email is immediately erased from the thread row.
    const disableRes = await postNudgeRoute(
      new Request("https://app.example.test/api/findmestill/mailbox/nudge", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${setup.guestWriteCap}` },
        body: JSON.stringify({ threadId: setup.threadId, enabled: false }),
      }),
    );
    expect(disableRes.status).toBe(200);

    const [threadRow] = await db()
      .select()
      .from(findMeStillGuestThreads)
      .where(eq(findMeStillGuestThreads.id, setup.threadId));
    expect(threadRow!.nudgeEnabled).toBe(false);
    expect(threadRow!.nudgeEmail).toBeNull();
  });

  it("enforces granted-only shared desk thread assignment and opt-in structured booking offer cards", async () => {
    const setup = await setupDeskAndGuestThread();

    // Assign to actively granted teammate succeeds.
    const assigned = await assignFindMeStillDeskThread.call(
      { threadId: setup.threadId, assignedUserId: STAFF.userId },
      OWNER,
    );
    expect(assigned.assignedUserId).toBe(STAFF.userId);

    const listed = await listFindMeStillDeskThreads.call({ identity: setup.root.identity }, STAFF);
    expect(listed[0]?.assignedUserId).toBe(STAFF.userId);

    // Assign to ungranted user fails closed.
    const err = await failure(
      assignFindMeStillDeskThread.call({ threadId: setup.threadId, assignedUserId: CUSTOMER.userId }, OWNER),
    );
    expect(err.code).toBe("permission");

    // Unassign cleanly.
    const cleared = await assignFindMeStillDeskThread.call({ threadId: setup.threadId, assignedUserId: null }, OWNER);
    expect(cleared.assignedUserId).toBeNull();

    // Booking cards default off until explicitly enabled.
    const offersOff = await listFindMeStillBookingOffers.call({ identity: setup.root.identity }, OWNER);
    expect(offersOff).toEqual({ enabled: false, offers: [] });

    await createCalendar.call({ kind: "business", name: "Main Clinic" }, OWNER);
    await setFindMeStillDeskBookingCards.call({ identity: setup.root.identity, enabled: true }, OWNER);
    const offersOn = await listFindMeStillBookingOffers.call({ identity: setup.root.identity }, OWNER);
    expect(offersOn.enabled).toBe(true);
    expect(offersOn.offers.length).toBeGreaterThan(0);

    const encoded = encodeStructuredCard({
      kind: "booking-offer",
      title: offersOn.offers[0]!.title,
      durationMin: offersOn.offers[0]!.durationMin,
      calendarName: offersOn.offers[0]!.calendarName,
      bookingUrl: offersOn.offers[0]!.bookingUrl,
      note: "Pick any afternoon slot",
    });
    const decoded = decodeStructuredCard(encoded);
    expect(decoded?.kind).toBe("booking-offer");
    if (decoded?.kind === "booking-offer") {
      expect(decoded.calendarName).toBe("Main Clinic");
    }
  });

  it("publishes Discovery v1.1 governance + operational locator, enforces move scope and revocation", async () => {
    const setup = await setupDeskAndGuestThread();
    const opKey = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
    const opPubJwk = (await crypto.subtle.exportKey("jwk", opKey.publicKey)) as { x: string };

    const gov1 = await signGovernanceEvent({
      rootPrivateKey: setup.root.privateKey,
      rootPublicJwk: setup.root.publicJwk,
      revision: 1,
      issuedAt: setup.now - 100,
      kind: "genesis",
    });
    const gov2 = await signGovernanceEvent({
      rootPrivateKey: setup.root.privateKey,
      rootPublicJwk: setup.root.publicJwk,
      revision: 2,
      previousJws: gov1,
      issuedAt: setup.now - 90,
      kind: "delegate",
      details: {
        opKey: opPubJwk.x,
        scopes: ["renew", "transport"],
        notBefore: setup.now - 90,
        expiresAt: setup.now + 180 * 86_400,
      },
    });
    const gov2Digest = createHash("sha256").update(gov2).digest("base64url");
    const v11Url = findMeStillV11PublicationUrl(setup.root.identity);

    const loc1 = await signLocatorRecord({
      signingPrivateKey: opKey.privateKey,
      identity: setup.root.identity,
      delegationDigest: gov2Digest,
      sequence: 1,
      issuedAt: setup.now - 60,
      expiresAt: setup.now + 180 * 86_400,
      primary: v11Url,
      endpoints: { mailbox: "https://app.example.test/api/findmestill/mailbox/envelopes" },
    });

    const pub1 = await publishFindMeStillDeskV11.call(
      { identity: setup.root.identity, idChain: [gov1, gov2], locator: loc1 },
      steppedOwner,
    );
    expect(pub1.governanceRevision).toBe(2);
    expect(pub1.locatorSequence).toBe(1);

    // Public HTTP route serves published Discovery v1.1 bundle.
    const httpRes = await getV11Route(
      new Request(v11Url),
      { params: Promise.resolve({ identity: setup.root.identity }) },
    );
    expect(httpRes.status).toBe(200);
    const httpBody = (await httpRes.json()) as { idChain: string[]; locator: string; locatorSequence: number };
    expect(httpBody.locatorSequence).toBe(1);

    // Operational key renews to sequence 2 cleanly without touching offline root key.
    const loc2 = await signLocatorRecord({
      signingPrivateKey: opKey.privateKey,
      identity: setup.root.identity,
      delegationDigest: gov2Digest,
      sequence: 2,
      issuedAt: setup.now - 30,
      expiresAt: setup.now + 200 * 86_400,
      primary: v11Url,
    });
    const pub2 = await publishFindMeStillDeskV11.call(
      { identity: setup.root.identity, idChain: [gov1, gov2], locator: loc2 },
      steppedOwner,
    );
    expect(pub2.locatorSequence).toBe(2);

    // Operational key WITHOUT "move" scope cannot migrate primary URL.
    const badMoveLoc = await signLocatorRecord({
      signingPrivateKey: opKey.privateKey,
      identity: setup.root.identity,
      delegationDigest: gov2Digest,
      sequence: 3,
      issuedAt: setup.now - 10,
      expiresAt: setup.now + 200 * 86_400,
      primary: "https://hijacked.example.test/v11",
    });
    await expect(
      selectDiscoveryV11(
        setup.root.identity,
        [{ idChain: [gov1, gov2], locator: badMoveLoc }],
        { pin: { idHeadJws: gov2, locJws: loc2 }, now: setup.now },
      ),
    ).rejects.toThrow("unauthorized_move");

    // Revoking the operational key immediately invalidates new locators signed by it.
    const gov3 = await signGovernanceEvent({
      rootPrivateKey: setup.root.privateKey,
      rootPublicJwk: setup.root.publicJwk,
      revision: 3,
      previousJws: gov2,
      issuedAt: setup.now - 5,
      kind: "revoke",
      details: { delegationDigest: gov2Digest },
    });
    const revokedLoc = await signLocatorRecord({
      signingPrivateKey: opKey.privateKey,
      identity: setup.root.identity,
      delegationDigest: gov2Digest,
      sequence: 3,
      issuedAt: setup.now - 4,
      expiresAt: setup.now + 200 * 86_400,
      primary: v11Url,
    });
    const revokedErr = await failure(
      publishFindMeStillDeskV11.call(
        { identity: setup.root.identity, idChain: [gov1, gov2, gov3], locator: revokedLoc },
        steppedOwner,
      ),
    );
    expect(revokedErr.code).toBe("validation");
  });

  it("issues always-relayed LiveKit E2EE call seats with opaque room/seat IDs and empty display names", async () => {
    const setup = await setupDeskAndGuestThread();
    setSfuForTests(liveKit("wss://relay.example.test", "lk-api-key", "lk-api-secret-value"));

    // Cold-intake guest cannot start a call before desk replies.
    const coldCall = await postCallSeatRoute(
      new Request("https://app.example.test/api/findmestill/mailbox/call-seat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${setup.guestWriteCap}` },
        body: JSON.stringify({ threadId: setup.threadId }),
      }),
    );
    expect(coldCall.status).toBe(401);

    // Desk replies -> call seat unlocks for both staff and guest.
    const staffSealed = await sealPayload(setup.threadId, "Ready for a quick voice call.", {
      deviceId: setup.staffDev.deviceId,
      signKey: unb64(setup.staffDev.identity.privateKey),
    });
    const staffEnc = await openMls<NativeGroup>({
      op: "encrypt",
      context: {
        groupId: setup.threadId,
        identity: setup.staffDev.identity,
        directory: setup.staffDevices,
        entitled: setup.staffDevices.map((d) => d.deviceId),
        serverEpoch: setup.staffEpoch,
      },
      state: setup.staffState,
      message: b64(staffSealed.bytes),
    });
    await submitFindMeStillMailboxEnvelope.call(
      {
        threadId: setup.threadId,
        clientMessageId: `call-unlock-${randomUUID()}`,
        kind: "application",
        mlsEpoch: staffEnc.epoch,
        paddedCiphertext: encodeBase64Url(padEnvelopePayload(unb64(staffEnc.message!))),
      },
      OWNER,
    );

    const seatRes = await postCallSeatRoute(
      new Request("https://app.example.test/api/findmestill/mailbox/call-seat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${setup.guestWriteCap}` },
        body: JSON.stringify({ threadId: setup.threadId }),
      }),
    );
    expect(seatRes.status).toBe(200);
    const seat = (await seatRes.json()) as {
      url: string;
      token: string;
      room: string;
      seatIdentity: string;
      ttlSeconds: number;
      relayOnly: boolean;
      e2eeRequired: boolean;
    };
    expect(seat.url).toBe("wss://relay.example.test");
    expect(seat.relayOnly).toBe(true);
    expect(seat.e2eeRequired).toBe(true);
    expect(seat.room).toMatch(/^fms-call-/);
    expect(seat.room).not.toContain(setup.threadId);
    expect(seat.seatIdentity).toMatch(/^seat-/);

    // Decode LiveKit JWT claims and verify zero PII / zero display name / zero userId:deviceId.
    const [, claimsB64] = seat.token.split(".");
    const claims = JSON.parse(Buffer.from(claimsB64!, "base64url").toString("utf8")) as {
      sub: string;
      name: string;
      video: { room: string; canPublishData: boolean; canUpdateOwnMetadata: boolean };
    };
    expect(claims.sub).toBe(seat.seatIdentity);
    expect(claims.name).toBe("");
    expect(claims.video.room).toBe(seat.room);
    expect(claims.video.canPublishData).toBe(false);
    expect(claims.video.canUpdateOwnMetadata).toBe(false);

    // No SFU configured fails honestly with 409.
    setSfuForTests(null);
    const noSfu = await postCallSeatRoute(
      new Request("https://app.example.test/api/findmestill/mailbox/call-seat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${setup.guestWriteCap}` },
        body: JSON.stringify({ threadId: setup.threadId }),
      }),
    );
    expect(noSfu.status).toBe(409);
  });
});

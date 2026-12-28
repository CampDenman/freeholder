// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// End-to-end Phase 1 verification for FindMeStill guest-to-desk private messaging
// (`fms-delivery-v0.1` + `findmestill-desk-device-v0.1`) using real PostgreSQL + real OpenMLS WASM.
import { createHash, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { users } from "@/core/auth/schema";
import { closeDb, db } from "@/core/db";
import { env, resetEnvForTests } from "@/core/env";
import {
  base64ToBase64Url,
  base64UrlToBase64,
  decodeBase64Url,
  deriveContactId,
  encodeBase64Url,
  ENVELOPE_BUCKETS,
  padEnvelopePayload,
  signDeskDeviceAuthorization,
  unpadEnvelopePayload,
  verifyDeskDeviceAuthorization,
} from "@/core/findmestill/desk-authority";
import { checkFindMeStillDiscovery } from "@/core/findmestill/discovery";
import {
  ackFindMeStillMailboxEnvelopes,
  claimFindMeStillDeskBundle,
  listFindMeStillDeskThreads,
  type openFindMeStillGuestThread,
  pollFindMeStillMailbox,
  purgeExpiredFindMeStillEnvelopes,
  registerFindMeStillDeskDevice,
  revokeFindMeStillDeskDevice,
  setFindMeStillGuestThreadStatus,
  submitFindMeStillMailboxEnvelope,
} from "@/core/findmestill/messaging";
import {
  findMeStillGuestThreads,
  findMeStillMailboxEnvelopes,
} from "@/core/findmestill/schema";
import {
  findMeStillPublicationUrl,
  publishFindMeStillDesk,
  setFindMeStillDeskGrant,
} from "@/core/findmestill/service";
import { ready } from "@/core/runtime";
import "@/modules/members/e2ee/server-init";
import { openMls } from "@/modules/members/e2ee/crypto";
import {
  b64,
  frankTag,
  openPayload,
  sameTag,
  sealPayload,
  unb64,
} from "@/modules/members/e2ee/wire";
import { GET as getBundleRoute } from "../../app/api/findmestill/desk/[identity]/bundle/route";
import { POST as postIntakeRoute } from "../../app/api/findmestill/desk/[identity]/intake/route";
import {
  GET as getEnvelopesRoute,
  POST as postEnvelopesRoute,
} from "../../app/api/findmestill/mailbox/envelopes/route";
import { POST as postAckRoute } from "../../app/api/findmestill/mailbox/ack/route";
import { CUSTOMER, failure, hasDatabase, OWNER, STAFF, truncateSpine } from "../helpers/spine";

interface NativeGroup {
  state: string;
  epoch: number;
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

async function issueDiscoveryChain(
  root: Awaited<ReturnType<typeof generateOfflineRoot>>,
  primaryUrl: string,
  now: number,
  nextPrimaryUrl?: string,
) {
  const enc = new TextEncoder();
  const header = encodeBase64Url(enc.encode('{"alg":"Ed25519","typ":"findmestill-card-v0.1"}'));
  const signCard = async (revision: number, prev: string | null, url: string) => {
    const payload = encodeBase64Url(
      enc.encode(
        JSON.stringify([
          "findmestill-card-v0.1",
          root.identity,
          root.publicJwk.x,
          revision,
          prev,
          now - 60,
          now + 365 * 86_400,
          url,
          [],
        ]),
      ),
    );
    const input = `${header}.${payload}`;
    const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", root.privateKey, enc.encode(input)));
    return `${input}.${encodeBase64Url(sig)}`;
  };
  const rev1 = await signCard(1, null, primaryUrl);
  const rev1Digest = createHash("sha256").update(rev1).digest("base64url");
  const rev2 = nextPrimaryUrl ? await signCard(2, rev1Digest, nextPrimaryUrl) : null;
  return {
    initialDocument: JSON.stringify([rev1]),
    movedDocument: rev2 ? JSON.stringify([rev1, rev2]) : null,
  };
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
  const kp1 = await openMls<{ publicPackage: string; state: string }>({
    op: "makeKeyPackage",
    identity,
    lastResort: false,
  });
  const kpLast = await openMls<{ publicPackage: string; state: string }>({
    op: "makeKeyPackage",
    identity,
    lastResort: true,
  });
  return {
    userId,
    deviceId,
    privateKeyB64: keys.privateKey,
    publicKeyB64: keys.publicKey,
    signatureKeyB64Url: base64ToBase64Url(keys.publicKey),
    identity,
    keyPackages: [{ id: randomUUID(), keyPackage: kp1.publicPackage, privateState: kp1.state }],
    lastResort: { id: randomUUID(), keyPackage: kpLast.publicPackage, privateState: kpLast.state },
  };
}

async function seedUsers() {
  await db().insert(users).values([
    { id: OWNER.userId, email: "owner-fms@example.test", role: "owner" },
    { id: STAFF.userId, email: "staff-fms@example.test", role: "staff" },
    { id: CUSTOMER.userId, email: "other-fms@example.test", role: "customer" },
  ]);
}

describe.runIf(hasDatabase)("FindMeStill Phase 1 guest-to-desk private messaging", () => {
  beforeEach(async () => {
    vi.stubEnv("APP_URL", "https://app.example.test");
    resetEnvForTests();
    await ready();
    await truncateSpine();
    await seedUsers();
  }, 60_000);
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvForTests();
  });
  afterAll(closeDb);

  it("enforces root-signed desk device authorization and proves full guest <-> desk E2EE loop, idempotency, revocation, blocking, domain move, and retention purge", async () => {
    const now = Math.floor(Date.now() / 1_000);
    const root = await generateOfflineRoot();
    const rogueRoot = await generateOfflineRoot();
    const pubUrl = findMeStillPublicationUrl(root.identity);
    const movedUrl = `https://moved.example/api/findmestill/discovery/${root.identity}`;
    const chains = await issueDiscoveryChain(root, pubUrl, now, movedUrl);

    // 1. Publish 366-day Discovery v0.1 desk card and grant OWNER + STAFF desk access.
    await publishFindMeStillDesk.call({ identity: root.identity, document: chains.initialDocument }, OWNER);
    await setFindMeStillDeskGrant.call({ identity: root.identity, userId: OWNER.userId, grant: { expiresAt: null } }, OWNER);
    await setFindMeStillDeskGrant.call({ identity: root.identity, userId: STAFF.userId, grant: { expiresAt: null } }, OWNER);

    const ownerDev = await createMlsDevice(OWNER.userId);
    const staffDev = await createMlsDevice(STAFF.userId);

    // Reject forged device authorization signed by a rogue root key.
    const forgedAuth = await signDeskDeviceAuthorization({
      privateKey: rogueRoot.privateKey,
      publicJwk: rogueRoot.publicJwk,
      deviceId: ownerDev.deviceId,
      memberId: OWNER.userId,
      devicePublicKey: ownerDev.signatureKeyB64Url,
      issuedAt: now - 60,
      expiresAt: now + 86_400 * 90,
    });
    expect(
      (await failure(registerFindMeStillDeskDevice.call({
        identity: root.identity,
        deviceId: ownerDev.deviceId,
        label: "Forged Laptop",
        signatureKey: ownerDev.signatureKeyB64Url,
        authorizationJws: forgedAuth,
        keyPackages: ownerDev.keyPackages.map(({ id, keyPackage }) => ({ id, keyPackage })),
        lastResort: { id: ownerDev.lastResort.id, keyPackage: ownerDev.lastResort.keyPackage },
      }, OWNER))).code,
    ).toBe("validation");

    // Reject ungranted user trying to register a device on this desk.
    const ownerAuth = await signDeskDeviceAuthorization({
      privateKey: root.privateKey,
      publicJwk: root.publicJwk,
      deviceId: ownerDev.deviceId,
      memberId: OWNER.userId,
      devicePublicKey: ownerDev.signatureKeyB64Url,
      issuedAt: now - 60,
      expiresAt: now + 86_400 * 90,
    });
    const staffAuth = await signDeskDeviceAuthorization({
      privateKey: root.privateKey,
      publicJwk: root.publicJwk,
      deviceId: staffDev.deviceId,
      memberId: STAFF.userId,
      devicePublicKey: staffDev.signatureKeyB64Url,
      issuedAt: now - 60,
      expiresAt: now + 86_400 * 90,
    });
    expect(
      (await failure(registerFindMeStillDeskDevice.call({
        identity: root.identity,
        deviceId: ownerDev.deviceId,
        label: "Unauthorized",
        signatureKey: ownerDev.signatureKeyB64Url,
        authorizationJws: ownerAuth,
        keyPackages: ownerDev.keyPackages.map(({ id, keyPackage }) => ({ id, keyPackage })),
        lastResort: { id: ownerDev.lastResort.id, keyPackage: ownerDev.lastResort.keyPackage },
      }, CUSTOMER))).code,
    ).toBe("permission");

    // Register both legitimately root-authorized desk devices.
    await registerFindMeStillDeskDevice.call({
      identity: root.identity,
      deviceId: ownerDev.deviceId,
      label: "Owner Desk Browser",
      signatureKey: ownerDev.signatureKeyB64Url,
      authorizationJws: ownerAuth,
      keyPackages: ownerDev.keyPackages.map(({ id, keyPackage }) => ({ id, keyPackage })),
      lastResort: { id: ownerDev.lastResort.id, keyPackage: ownerDev.lastResort.keyPackage },
    }, OWNER);
    await registerFindMeStillDeskDevice.call({
      identity: root.identity,
      deviceId: staffDev.deviceId,
      label: "Staff Desk Browser",
      signatureKey: staffDev.signatureKeyB64Url,
      authorizationJws: staffAuth,
      keyPackages: staffDev.keyPackages.map(({ id, keyPackage }) => ({ id, keyPackage })),
      lastResort: { id: staffDev.lastResort.id, keyPackage: staffDev.lastResort.keyPackage },
    }, STAFF);

    // 2. Unauthenticated guest fetches public bundle via HTTP route and verifies Discovery + Desk Device JWSs.
    const bundleResp = await getBundleRoute(
      new Request(`${env().APP_URL}/api/findmestill/desk/${root.identity}/bundle`),
      { params: Promise.resolve({ identity: root.identity }) },
    );
    expect(bundleResp.status).toBe(200);
    const bundle = (await bundleResp.json()) as NonNullable<Awaited<ReturnType<typeof claimFindMeStillDeskBundle.call>>>;
    expect(bundle.devices).toHaveLength(2);

    const pinned = checkFindMeStillDiscovery([Buffer.from(bundle.discoveryDocument)], {
      contactId: root.identity,
      now,
    }).card;
    expect(pinned.revision).toBe(1);

    for (const dev of bundle.devices) {
      const verified = await verifyDeskDeviceAuthorization(dev.authorizationJws, root.identity, now, {
        requiredScope: "desk.message",
      });
      expect(verified.deviceId).toBe(dev.deviceId);
      expect(verified.memberId).toBe(dev.userId);
      expect(verified.devicePublicKey).toBe(dev.signatureKey);
    }

    // 3. Guest creates ephemeral browser identity (zero account, zero email, zero phone),
    // creates OpenMLS group, adds both verified desk devices, encrypts + pads message #1, and posts via HTTP /intake.
    const guestDev = await createMlsDevice(randomUUID());
    const threadId = randomUUID();
    const fullDirectory = [
      { userId: guestDev.userId, deviceId: guestDev.deviceId, signatureKey: guestDev.publicKeyB64 },
      ...bundle.devices.map((d) => ({
        userId: d.userId,
        deviceId: d.deviceId,
        signatureKey: base64UrlToBase64(d.signatureKey),
      })),
    ];
    const guestCtx = (epoch: number) => ({
      groupId: threadId,
      identity: guestDev.identity,
      directory: fullDirectory,
      entitled: fullDirectory.map((d) => d.deviceId),
      serverEpoch: epoch,
    });

    const created = await openMls<NativeGroup>({ op: "create", context: guestCtx(0) });
    const committed = await openMls<NativeGroup>({
      op: "commit",
      context: guestCtx(0),
      state: created.state,
      add: bundle.devices.map((d) => d.keyPackage),
      remove: [],
    });
    const guestAfterJoin = await openMls<NativeGroup>({
      op: "acceptPending",
      context: guestCtx(1),
      state: committed.state,
      commit: committed.pending!.commit,
    });

    const guestText1 = "Can I bring my dog next weekend?";
    const sealed1 = await sealPayload(threadId, guestText1, {
      deviceId: guestDev.deviceId,
      signKey: unb64(guestDev.privateKeyB64),
    });
    const frank1 = await frankTag(unb64(sealed1.fk), threadId, guestDev.userId, guestText1);
    const enc1 = await openMls<NativeGroup>({
      op: "encrypt",
      context: guestCtx(guestAfterJoin.epoch),
      state: guestAfterJoin.state,
      message: b64(sealed1.bytes),
    });
    let guestState = enc1.state;
    let guestEpoch = enc1.epoch;

    const welcomePadded = encodeBase64Url(padEnvelopePayload(unb64(committed.pending!.welcome!)));
    const msg1Padded = encodeBase64Url(padEnvelopePayload(unb64(enc1.message!)));

    const intakeResp = await postIntakeRoute(
      new Request(`${env().APP_URL}/api/findmestill/desk/${root.identity}/intake`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          threadId,
          welcomeClientMessageId: "guest-welcome-1",
          welcomePaddedCiphertext: welcomePadded,
          initialClientMessageId: "guest-msg-1",
          initialPaddedCiphertext: msg1Padded,
          initialFrankTag: frank1,
          mlsEpoch: guestEpoch,
        }),
      }),
      { params: Promise.resolve({ identity: root.identity }) },
    );
    expect(intakeResp.status).toBe(201);
    const intake = (await intakeResp.json()) as Awaited<ReturnType<typeof openFindMeStillGuestThread.call>>;
    expect(intake.state).toBe("sent");
    expect(intake.welcomeSeq).toBe(1);
    expect(intake.messageSeq).toBe(2);

    // 4. Raw PostgreSQL audit: zero plaintext, zero capabilities in plaintext, zero fms1- in queues, canonical buckets.
    const [dbThread] = await db()
      .select()
      .from(findMeStillGuestThreads)
      .where(eq(findMeStillGuestThreads.id, threadId));
    expect(dbThread).toBeDefined();
    expect(dbThread!.deskQueueId).not.toContain("fms1-");
    expect(dbThread!.guestQueueId).not.toContain("fms1-");
    expect(dbThread!.guestWriteCapHash).not.toBe(intake.guestWriteCapability);
    expect(dbThread!.guestReadCapHash).not.toBe(intake.guestReadCapability);

    const dbEnvelopes = await db()
      .select()
      .from(findMeStillMailboxEnvelopes)
      .where(eq(findMeStillMailboxEnvelopes.threadId, threadId));
    expect(dbEnvelopes).toHaveLength(2);
    for (const row of dbEnvelopes) {
      expect(row.paddedCiphertext).not.toContain("dog");
      expect(row.paddedCiphertext).not.toContain("weekend");
      const raw = decodeBase64Url(row.paddedCiphertext, 90_000);
      expect((ENVELOPE_BUCKETS as readonly number[]).includes(raw.length)).toBe(true);
    }

    // 5. Idempotent retry and conflicting clientMessageId check via HTTP route with Bearer capability.
    const guestText2 = "Also, is early check-in possible?";
    const sealed2 = await sealPayload(threadId, guestText2, {
      deviceId: guestDev.deviceId,
      signKey: unb64(guestDev.privateKeyB64),
    });
    const enc2 = await openMls<NativeGroup>({
      op: "encrypt",
      context: guestCtx(guestEpoch),
      state: guestState,
      message: b64(sealed2.bytes),
    });
    guestState = enc2.state;
    const msg2Padded = encodeBase64Url(padEnvelopePayload(unb64(enc2.message!)));

    const firstDrop = await postEnvelopesRoute(
      new Request(`${env().APP_URL}/api/findmestill/mailbox/envelopes`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${intake.guestWriteCapability}`,
        },
        body: JSON.stringify({
          threadId,
          clientMessageId: "guest-msg-2",
          kind: "application",
          mlsEpoch: guestEpoch,
          paddedCiphertext: msg2Padded,
        }),
      }),
    );
    expect(firstDrop.status).toBe(201);
    const firstReceipt = (await firstDrop.json()) as { seq: number; deduplicated: boolean };
    expect(firstReceipt).toMatchObject({ seq: 3, deduplicated: false });

    // Exact replay must deduplicate without inserting another row.
    const replayDrop = await postEnvelopesRoute(
      new Request(`${env().APP_URL}/api/findmestill/mailbox/envelopes`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${intake.guestWriteCapability}`,
        },
        body: JSON.stringify({
          threadId,
          clientMessageId: "guest-msg-2",
          kind: "application",
          mlsEpoch: guestEpoch,
          paddedCiphertext: msg2Padded,
        }),
      }),
    );
    expect(replayDrop.status).toBe(200);
    expect((await replayDrop.json()) as { seq: number; deduplicated: boolean }).toMatchObject({
      seq: 3,
      deduplicated: true,
    });

    // Conflicting reuse of clientMessageId with different bytes must return 409 Conflict.
    const conflictDrop = await postEnvelopesRoute(
      new Request(`${env().APP_URL}/api/findmestill/mailbox/envelopes`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${intake.guestWriteCapability}`,
        },
        body: JSON.stringify({
          threadId,
          clientMessageId: "guest-msg-2",
          kind: "application",
          mlsEpoch: guestEpoch,
          paddedCiphertext: msg1Padded,
        }),
      }),
    );
    expect(conflictDrop.status).toBe(409);

    // 6. Both OWNER and STAFF devices pull mailbox, join via Welcome, decrypt guest messages, verify franking, and ACK.
    const deskThreads = await listFindMeStillDeskThreads.call({ identity: root.identity }, OWNER);
    expect(deskThreads).toHaveLength(1);
    expect(deskThreads[0]!.unackedCount).toBe(3);

    const ownerPoll = await pollFindMeStillMailbox.call({ threadId, after: 0 }, OWNER);
    expect(ownerPoll.envelopes).toHaveLength(3);

    const ownerCtx = (epoch: number, entitled = fullDirectory.map((d) => d.deviceId)) => ({
      groupId: threadId,
      identity: ownerDev.identity,
      directory: fullDirectory,
      entitled,
      serverEpoch: epoch,
    });
    const staffCtx = (epoch: number, entitled = fullDirectory.map((d) => d.deviceId)) => ({
      groupId: threadId,
      identity: staffDev.identity,
      directory: fullDirectory,
      entitled,
      serverEpoch: epoch,
    });

    const welcomeRaw = b64(unpadEnvelopePayload(decodeBase64Url(ownerPoll.envelopes[0]!.paddedCiphertext, 90_000)));
    let ownerState = (await openMls<NativeGroup>({
      op: "join",
      context: ownerCtx(1),
      state: ownerDev.keyPackages[0]!.privateState,
      welcome: welcomeRaw,
    })).state;
    let staffState = (await openMls<NativeGroup>({
      op: "join",
      context: staffCtx(1),
      state: staffDev.keyPackages[0]!.privateState,
      welcome: welcomeRaw,
    })).state;

    // Owner decrypts message #1 and verifies franking tag!
    const msg1Raw = b64(unpadEnvelopePayload(decodeBase64Url(ownerPoll.envelopes[1]!.paddedCiphertext, 90_000)));
    const dec1 = await openMls<NativeGroup>({
      op: "process",
      context: ownerCtx(1),
      state: ownerState,
      message: msg1Raw,
    });
    ownerState = dec1.state;
    const opened1 = await openPayload(threadId, unb64(dec1.payload!), {
      deviceId: guestDev.deviceId,
      signatureKey: unb64(guestDev.publicKeyB64),
    });
    expect(opened1?.body).toBe(guestText1);
    const recomputedFrank = await frankTag(unb64(opened1!.fk), threadId, guestDev.userId, opened1!.body);
    expect(sameTag(recomputedFrank, ownerPoll.envelopes[1]!.frankTag!)).toBe(true);

    // Owner processes message #2 too.
    const msg2Raw = b64(unpadEnvelopePayload(decodeBase64Url(ownerPoll.envelopes[2]!.paddedCiphertext, 90_000)));
    const dec2 = await openMls<NativeGroup>({
      op: "process",
      context: ownerCtx(1),
      state: ownerState,
      message: msg2Raw,
    });
    ownerState = dec2.state;
    const opened2 = await openPayload(threadId, unb64(dec2.payload!), {
      deviceId: guestDev.deviceId,
      signatureKey: unb64(guestDev.publicKeyB64),
    });
    expect(opened2?.body).toBe(guestText2);

    // Staff also advances through messages #1 and #2 before revocation.
    staffState = (await openMls<NativeGroup>({ op: "process", context: staffCtx(1), state: staffState, message: msg1Raw })).state;
    staffState = (await openMls<NativeGroup>({ op: "process", context: staffCtx(1), state: staffState, message: msg2Raw })).state;

    // Owner ACKs receipt -> transitions sender receipt from sent to delivered.
    const ackRes = await ackFindMeStillMailboxEnvelopes.call({ threadId, seqs: [1, 2, 3] }, OWNER);
    expect(ackRes.ackedCount).toBe(3);

    // Owner replies encrypted to guestQueueId.
    const replyText = "Yes, dogs are welcome!";
    const sealedReply = await sealPayload(threadId, replyText, {
      deviceId: ownerDev.deviceId,
      signKey: unb64(ownerDev.privateKeyB64),
    });
    const encReply = await openMls<NativeGroup>({
      op: "encrypt",
      context: ownerCtx(1),
      state: ownerState,
      message: b64(sealedReply.bytes),
    });
    ownerState = encReply.state;
    const replyReceipt = await submitFindMeStillMailboxEnvelope.call({
      threadId,
      clientMessageId: "owner-reply-1",
      kind: "application",
      mlsEpoch: 1,
      paddedCiphertext: encodeBase64Url(padEnvelopePayload(unb64(encReply.message!))),
    }, OWNER);
    expect(replyReceipt.seq).toBe(4);

    // 7. Guest returns and polls via HTTP with guestReadCapability (wrong capability must fail closed 401!).
    const wrongPoll = await getEnvelopesRoute(
      new Request(`${env().APP_URL}/api/findmestill/mailbox/envelopes?threadId=${threadId}&after=0`, {
        headers: { authorization: `Bearer ${intake.guestWriteCapability}` },
      }),
    );
    expect(wrongPoll.status).toBe(401);

    const guestPollResp = await getEnvelopesRoute(
      new Request(`${env().APP_URL}/api/findmestill/mailbox/envelopes?threadId=${threadId}&after=0`, {
        headers: { authorization: `Bearer ${intake.guestReadCapability}` },
      }),
    );
    expect(guestPollResp.status).toBe(200);
    const guestPoll = (await guestPollResp.json()) as Awaited<ReturnType<typeof pollFindMeStillMailbox.call>>;
    expect(guestPoll.envelopes).toHaveLength(1);
    const replyRaw = b64(unpadEnvelopePayload(decodeBase64Url(guestPoll.envelopes[0]!.paddedCiphertext, 90_000)));
    const decReply = await openMls<NativeGroup>({
      op: "process",
      context: guestCtx(1),
      state: guestState,
      message: replyRaw,
    });
    guestState = decReply.state;
    const openedReply = await openPayload(threadId, unb64(decReply.payload!), {
      deviceId: ownerDev.deviceId,
      signatureKey: unb64(ownerDev.publicKeyB64),
    });
    expect(openedReply?.body).toBe(replyText);

    const guestAckResp = await postAckRoute(
      new Request(`${env().APP_URL}/api/findmestill/mailbox/ack`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${intake.guestReadCapability}`,
        },
        body: JSON.stringify({ threadId, seqs: [4] }),
      }),
    );
    expect(guestAckResp.status).toBe(200);

    // 8. Revoke departing staff device (`staffDev`), prove `/bundle` drops it immediately,
    // enforce epoch CAS on MLS removal commit, and prove revoked `staffDev` CANNOT decrypt subsequent messages!
    await revokeFindMeStillDeskDevice.call({ identity: root.identity, deviceId: staffDev.deviceId }, OWNER);
    const postRevokeBundle = await claimFindMeStillDeskBundle.call({ identity: root.identity }, { kind: "anonymous" });
    expect(postRevokeBundle?.devices.map((d) => d.deviceId)).toEqual([ownerDev.deviceId]);

    const remainingEntitled = [guestDev.deviceId, ownerDev.deviceId];
    const removeCommit = await openMls<NativeGroup>({
      op: "commit",
      context: ownerCtx(1, remainingEntitled),
      state: ownerState,
      add: [],
      remove: [staffDev.deviceId],
    });
    const commitPadded = encodeBase64Url(padEnvelopePayload(unb64(removeCommit.pending!.commit)));

    // Stale expectedEpoch must fail closed with conflict!
    expect(
      (await failure(submitFindMeStillMailboxEnvelope.call({
        threadId,
        clientMessageId: "remove-staff-stale",
        kind: "commit",
        mlsEpoch: 1,
        expectedEpoch: 99,
        paddedCiphertext: commitPadded,
      }, OWNER))).code,
    ).toBe("conflict");

    // Exact expectedEpoch = 1 advances epoch to 2 atomically.
    const commitReceipt = await submitFindMeStillMailboxEnvelope.call({
      threadId,
      clientMessageId: "remove-staff-1",
      kind: "commit",
      mlsEpoch: 1,
      expectedEpoch: 1,
      paddedCiphertext: commitPadded,
    }, OWNER);
    expect(commitReceipt.mlsEpoch).toBe(2);

    ownerState = (await openMls<NativeGroup>({
      op: "acceptPending",
      context: ownerCtx(2, remainingEntitled),
      state: removeCommit.state,
      commit: removeCommit.pending!.commit,
    })).state;

    // Guest polls and receives the shared commit (seq 5), advancing to epoch 2.
    const guestPostCommitPoll = await pollFindMeStillMailbox.call({
      threadId,
      capability: intake.guestReadCapability,
      after: 4,
    }, { kind: "anonymous" });
    expect(guestPostCommitPoll.envelopes.map((e) => e.kind)).toEqual(["commit"]);
    const commitRaw = b64(unpadEnvelopePayload(decodeBase64Url(guestPostCommitPoll.envelopes[0]!.paddedCiphertext, 90_000)));
    const guestAdvanced = await openMls<NativeGroup>({
      op: "process",
      context: { ...guestCtx(2), entitled: remainingEntitled },
      state: guestState,
      message: commitRaw,
    });
    guestState = guestAdvanced.state;
    guestEpoch = guestAdvanced.epoch;
    expect(guestEpoch).toBe(2);

    // Guest sends a sensitive message AFTER staffDev was removed.
    const secretAfterRevoke = "Credit card hold approved for cabin #4.";
    const sealedPost = await sealPayload(threadId, secretAfterRevoke, {
      deviceId: guestDev.deviceId,
      signKey: unb64(guestDev.privateKeyB64),
    });
    const encPost = await openMls<NativeGroup>({
      op: "encrypt",
      context: { ...guestCtx(2), entitled: remainingEntitled },
      state: guestState,
      message: b64(sealedPost.bytes),
    });
    const postRevokeCipherRaw = encPost.message!;

    // Remaining OWNER device decrypts cleanly.
    const ownerDecPost = await openMls<NativeGroup>({
      op: "process",
      context: ownerCtx(2, remainingEntitled),
      state: ownerState,
      message: postRevokeCipherRaw,
    });
    const openedPost = await openPayload(threadId, unb64(ownerDecPost.payload!), {
      deviceId: guestDev.deviceId,
      signatureKey: unb64(guestDev.publicKeyB64),
    });
    expect(openedPost?.body).toBe(secretAfterRevoke);

    // Revoked STAFF device MUST FAIL to decrypt the epoch-2 message!
    await expect(
      openMls<NativeGroup>({
        op: "process",
        context: staffCtx(2, remainingEntitled),
        state: staffState,
        message: postRevokeCipherRaw,
      }),
    ).rejects.toThrow();

    // 9. Signed domain move: desk signs revision 2 moving to movedUrl, guest verifies continuity against its rev-1 pin.
    const movedCard = checkFindMeStillDiscovery([Buffer.from(chains.movedDocument!)], {
      contactId: root.identity,
      pinnedJws: pinned.compactJws,
      now,
    }).card;
    expect(movedCard.revision).toBe(2);
    expect(movedCard.primaryCardUrl).toBe(movedUrl);

    // 10. Blocking cuts off guest capabilities immediately, and retention purge cleans expired/acked rows.
    await setFindMeStillGuestThreadStatus.call({ threadId, status: "blocked" }, OWNER);
    expect(
      (await failure(pollFindMeStillMailbox.call({
        threadId,
        capability: intake.guestReadCapability,
        after: 0,
      }, { kind: "anonymous" }))).code,
    ).toBe("permission");

    // Backdate envelope 1..4 acked_at so purge removes acknowledged envelopes past grace window while keeping seq 5.
    await db().execute(sql`UPDATE findmestill_mailbox_envelopes SET acked_at = now() - interval '80 hours' WHERE seq <= 4`);
    const purged = await purgeExpiredFindMeStillEnvelopes.call({ ackGraceHours: 72 }, OWNER);
    expect(purged.deleted).toBe(4);
    const remainingRows = await db()
      .select({ seq: findMeStillMailboxEnvelopes.seq })
      .from(findMeStillMailboxEnvelopes)
      .where(eq(findMeStillMailboxEnvelopes.threadId, threadId));
    expect(remainingRows).toEqual([{ seq: 5 }]);
  }, 60_000);
});

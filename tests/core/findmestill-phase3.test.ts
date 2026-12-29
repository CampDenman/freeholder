// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Phase 3 verification: Oblivious HTTP (`findmestill-ohttp-v1`) IP-blinding gateway,
// strict non-allowlisted path refusal, remote service-provider call relay delegation,
// and in-MLS encrypted call-invite cards.
import { randomUUID } from "node:crypto";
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
  signDeskDeviceAuthorization,
} from "@/core/findmestill/desk-authority";
import {
  decodeStructuredCard,
  encodeStructuredCard,
} from "@/core/findmestill/message-payload";
import {
  registerFindMeStillDeskDevice,
  submitFindMeStillMailboxEnvelope,
} from "@/core/findmestill/messaging";
import {
  decapsulateOhttpResponse,
  encapsulateOhttpRequest,
  OHTTP_REQUEST_MEDIA_TYPE,
  OHTTP_RESPONSE_MEDIA_TYPE,
  type OhttpKeyConfig,
} from "@/core/findmestill/ohttp";
import { issueFindMeStillPrivateCallSeat } from "@/core/findmestill/phase2";
import {
  findMeStillPublicationUrl,
  publishFindMeStillDesk,
  setFindMeStillDeskGrant,
} from "@/core/findmestill/service";
import { ready } from "@/core/runtime";
import "@/modules/members/e2ee/server-init";
import { openMls } from "@/modules/members/e2ee/crypto";
import { b64, sealPayload, unb64 } from "@/modules/members/e2ee/wire";
import { setSfuForTests } from "@/modules/members/sfu";
import { GET as getBundleRoute } from "../../app/api/findmestill/desk/[identity]/bundle/route";
import { POST as postIntakeRoute } from "../../app/api/findmestill/desk/[identity]/intake/route";
import { GET as getOhttpConfigRoute } from "../../app/api/findmestill/ohttp/config/route";
import { POST as postOhttpGatewayRoute } from "../../app/api/findmestill/ohttp/gateway/route";
import { hasDatabase, OWNER, truncateSpine } from "../helpers/spine";

interface NativeGroup {
  state: string;
  epoch: number;
  devices?: { userId: string; deviceId: string; signatureKey: string }[];
  message?: string;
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

const steppedOwner = { ...OWNER, stepUpAt: Date.now() };

describe.runIf(hasDatabase)("FindMeStill Phase 3: OHTTP gateway, external call relay, and call-invite cards", () => {
  beforeEach(async () => {
    vi.stubEnv("APP_URL", "https://app.example.test");
    resetEnvForTests();
    await ready();
    await truncateSpine();
    await db().insert(users).values([
      { id: OWNER.userId, email: "owner-p3@example.test", role: "owner" },
    ]);
  }, 60_000);

  afterEach(() => {
    setSfuForTests(undefined);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetEnvForTests();
  });

  afterAll(closeDb);

  it("encapsulates and dispatches allowlisted FindMeStill routes through OHTTP while refusing non-FindMeStill paths", async () => {
    vi.stubEnv("FINDMESTILL_OHTTP_RELAY_URL", "https://paradisemodern.com/api/findmestill/ohttp/relay");
    resetEnvForTests();

    const now = Math.floor(Date.now() / 1_000);
    const root = await generateOfflineRoot();
    const doc = await issueV01Card(root, findMeStillPublicationUrl(root.identity), now);
    await publishFindMeStillDesk.call({ identity: root.identity, document: doc }, steppedOwner);

    // 1. Fetch public OHTTP gateway key configuration.
    const cfgRes = await getOhttpConfigRoute();
    expect(cfgRes.status).toBe(200);
    const cfg = (await cfgRes.json()) as {
      keyConfig: OhttpKeyConfig;
      gatewayUrl: string;
      relayUrl: string | null;
    };
    expect(cfg.keyConfig.profile).toBe("findmestill-ohttp-v1");
    expect(cfg.gatewayUrl).toBe("https://app.example.test/api/findmestill/ohttp/gateway");
    expect(cfg.relayUrl).toBe("https://paradisemodern.com/api/findmestill/ohttp/relay");

    // 2. Send an encapsulated GET to an allowlisted FindMeStill discovery route.
    const req1 = await encapsulateOhttpRequest(cfg.keyConfig, {
      method: "GET",
      path: `/api/findmestill/desk/${root.identity}/bundle`,
    });
    const gwRes1 = await postOhttpGatewayRoute(
      new Request(cfg.gatewayUrl, {
        method: "POST",
        headers: { "Content-Type": OHTTP_REQUEST_MEDIA_TYPE },
        body: req1.encapsulatedRequest as BodyInit,
      }),
    );
    expect(gwRes1.status).toBe(200);
    expect(gwRes1.headers.get("content-type")).toBe(OHTTP_RESPONSE_MEDIA_TYPE);
    const inner1 = await decapsulateOhttpResponse(
      req1.clientContext,
      new Uint8Array(await gwRes1.arrayBuffer()),
    );
    expect(inner1.status).toBe(200);
    const parsedBundle = JSON.parse(new TextDecoder().decode(inner1.body)) as { identity: string };
    expect(parsedBundle.identity).toBe(root.identity);

    // 3. Non-allowlisted admin/auth paths MUST be refused inside OHTTP with 403.
    const reqForbidden = await encapsulateOhttpRequest(cfg.keyConfig, {
      method: "GET",
      path: "/api/admin/settings",
    });
    const gwForbidden = await postOhttpGatewayRoute(
      new Request(cfg.gatewayUrl, {
        method: "POST",
        headers: { "Content-Type": OHTTP_REQUEST_MEDIA_TYPE },
        body: reqForbidden.encapsulatedRequest as BodyInit,
      }),
    );
    expect(gwForbidden.status).toBe(200);
    const innerForbidden = await decapsulateOhttpResponse(
      reqForbidden.clientContext,
      new Uint8Array(await gwForbidden.arrayBuffer()),
    );
    expect(innerForbidden.status).toBe(403);

    // 4. Tampered OHTTP packet fails closed with HTTP 400.
    const tampered = new Uint8Array(req1.encapsulatedRequest);
    tampered[tampered.length - 1]! ^= 0xff;
    const badRes = await postOhttpGatewayRoute(
      new Request(cfg.gatewayUrl, {
        method: "POST",
        headers: { "Content-Type": OHTTP_REQUEST_MEDIA_TYPE },
        body: tampered as BodyInit,
      }),
    );
    expect(badRes.status).toBe(400);
  });

  it("delegates always-relayed LiveKit E2EE call seats to a configured external service provider (such as Paradise Modern)", async () => {
    const now = Math.floor(Date.now() / 1_000);
    const root = await generateOfflineRoot();
    const doc = await issueV01Card(root, findMeStillPublicationUrl(root.identity), now);
    await publishFindMeStillDesk.call({ identity: root.identity, document: doc }, steppedOwner);
    await setFindMeStillDeskGrant.call({ identity: root.identity, userId: OWNER.userId, grant: { expiresAt: null } }, steppedOwner);

    const staffKeys = await openMls<{ privateKey: string; publicKey: string }>({ op: "generateKeys" });
    const staffDevId = randomUUID();
    const staffIdentity = { userId: OWNER.userId, deviceId: staffDevId, privateKey: staffKeys.privateKey, publicKey: staffKeys.publicKey };
    const kp = await openMls<{ publicPackage: string; state: string }>({ op: "makeKeyPackage", identity: staffIdentity, lastResort: false });
    const last = await openMls<{ publicPackage: string; state: string }>({ op: "makeKeyPackage", identity: staffIdentity, lastResort: true });
    const pubB64Url = base64ToBase64Url(staffKeys.publicKey);
    const authJws = await signDeskDeviceAuthorization({
      privateKey: root.privateKey,
      publicJwk: root.publicJwk,
      deviceId: staffDevId,
      memberId: OWNER.userId,
      devicePublicKey: pubB64Url,
      scopes: ["desk.call", "desk.message"],
      issuedAt: now - 10,
      expiresAt: now + 90 * 86_400,
    });
    await registerFindMeStillDeskDevice.call(
      {
        identity: root.identity,
        deviceId: staffDevId,
        label: "Staff Desk",
        signatureKey: pubB64Url,
        authorizationJws: authJws,
        keyPackages: [{ id: randomUUID(), keyPackage: kp.publicPackage }],
        lastResort: { id: randomUUID(), keyPackage: last.publicPackage },
      },
      OWNER,
    );

    const bundleRes = await getBundleRoute(
      new Request(`https://app.example.test/api/findmestill/desk/${root.identity}/bundle`),
      { params: Promise.resolve({ identity: root.identity }) },
    );
    const bundle = (await bundleRes.json()) as {
      devices: { deviceId: string; userId: string; signatureKey: string; keyPackage: string }[];
    };
    const deskDev = bundle.devices[0]!;

    const guestKeys = await openMls<{ privateKey: string; publicKey: string }>({ op: "generateKeys" });
    const guestUserId = randomUUID();
    const guestDeviceId = randomUUID();
    const threadId = randomUUID();
    const directory = [
      { userId: guestUserId, deviceId: guestDeviceId, signatureKey: guestKeys.publicKey },
      { userId: deskDev.userId, deviceId: deskDev.deviceId, signatureKey: base64UrlToBase64(deskDev.signatureKey) },
    ];
    const guestCtx = {
      groupId: threadId,
      identity: { userId: guestUserId, deviceId: guestDeviceId, privateKey: guestKeys.privateKey, publicKey: guestKeys.publicKey },
      directory,
      entitled: directory.map((d) => d.deviceId),
      serverEpoch: 0,
    };
    const created = await openMls<NativeGroup>({ op: "create", context: guestCtx });
    const committed = await openMls<NativeGroup>({ op: "commit", context: guestCtx, state: created.state, add: [deskDev.keyPackage], remove: [] });
    const accepted = await openMls<NativeGroup>({ op: "acceptPending", context: { ...guestCtx, serverEpoch: 1 }, state: committed.state, commit: committed.pending!.commit });
    const sealed = await sealPayload(threadId, "Hi", { deviceId: guestDeviceId, signKey: unb64(guestKeys.privateKey) });
    const encrypted = await openMls<NativeGroup>({ op: "encrypt", context: { ...guestCtx, serverEpoch: accepted.epoch }, state: accepted.state, message: b64(sealed.bytes) });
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
    const intake = (await intakeRes.json()) as { threadId: string; guestWriteCapability: string };

    // Staff joins and sends a structured call-invite card inside MLS.
    const joined = await openMls<NativeGroup>({
      op: "join",
      context: { groupId: threadId, identity: staffIdentity, directory: [{ userId: OWNER.userId, deviceId: staffDevId, signatureKey: staffKeys.publicKey }], entitled: [staffDevId], serverEpoch: 1 },
      state: kp.state,
      welcome: committed.pending!.welcome!,
    });
    const inviteText = encodeStructuredCard({
      kind: "call-invite",
      room: "fms-call-opaque-room-token-1234567890",
      mediaKey: b64(crypto.getRandomValues(new Uint8Array(32))),
      generation: 1,
      media: "video",
    });
    const decodedInvite = decodeStructuredCard(inviteText);
    expect(decodedInvite?.kind).toBe("call-invite");
    if (decodedInvite?.kind === "call-invite") {
      expect(decodedInvite.media).toBe("video");
    }

    const staffSealed = await sealPayload(threadId, inviteText, { deviceId: staffDevId, signKey: unb64(staffKeys.privateKey) });
    const staffEnc = await openMls<NativeGroup>({
      op: "encrypt",
      context: { groupId: threadId, identity: staffIdentity, directory: joined.devices ?? [], entitled: (joined.devices ?? []).map((d) => d.deviceId), serverEpoch: joined.epoch },
      state: joined.state,
      message: b64(staffSealed.bytes),
    });
    await submitFindMeStillMailboxEnvelope.call(
      {
        threadId,
        clientMessageId: `inv-${randomUUID()}`,
        kind: "application",
        mlsEpoch: staffEnc.epoch,
        paddedCiphertext: encodeBase64Url(padEnvelopePayload(unb64(staffEnc.message!))),
      },
      OWNER,
    );

    // Local SFU is unset; delegate via FINDMESTILL_CALL_RELAY_URL (Paradise Modern provider).
    setSfuForTests(null);
    vi.stubEnv("FINDMESTILL_CALL_RELAY_URL", "https://paradisemodern.com/api/findmestill/calls/seat");
    vi.stubEnv("FINDMESTILL_CALL_RELAY_KEY", "pm_live_test_site_key");
    resetEnvForTests();

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ url: "wss://livekit.comms.paradisemodern.com", token: "mock.pm.jwt" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const seat = await issueFindMeStillPrivateCallSeat.call(
      { threadId, capability: intake.guestWriteCapability, room: "fms-call-opaque-room-token-1234567890" },
      { kind: "anonymous" },
    );
    expect(seat.url).toBe("wss://livekit.comms.paradisemodern.com");
    expect(seat.token).toBe("mock.pm.jwt");
    expect(seat.relayOnly).toBe(true);
    expect(seat.e2eeRequired).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchSpy.mock.calls[0]!;
    expect(calledUrl).toBe("https://paradisemodern.com/api/findmestill/calls/seat");
    expect((init?.headers as Record<string, string>)["x-api-key"]).toBe("pm_live_test_site_key");
  });
});

// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  base64ToBase64Url,
  decodeBase64Url,
  encodeBase64Url,
  padEnvelopePayload,
  unpadEnvelopePayload,
} from "@/core/findmestill/desk-authority";
import {
  decodeStructuredCard,
  encodeStructuredCard,
  type PrivateCallInviteCard,
} from "@/core/findmestill/message-payload";
import { browserCsrfHeaders } from "@/core/http/csrf-client";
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
import { Button, Card, CardBody, CardHeader, Field, Input, Select } from "@/ui/primitives";
import {
  PrivateCallPanel,
  type ActivePrivateCall,
  type PrivateCallLabels,
} from "../../../(public)/message/[identity]/PrivateCallPanel";

export interface StaffPrivateInboxLabels {
  title: string;
  subtitle: string;
  generateDevice: string;
  deviceReady: string;
  deviceNotRegistered: string;
  deviceIdLabel: string;
  memberIdLabel: string;
  publicKeyLabel: string;
  deviceLabelField: string;
  authorizationLabel: string;
  authorizationHint: string;
  activateDevice: string;
  revokeDevice: string;
  refreshThreads: string;
  noThreads: string;
  threadPrefix: string;
  unreadLabel: string;
  guestSender: string;
  staffSender: string;
  replyPlaceholder: string;
  sendReply: string;
  blockThread: string;
  blockedBadge: string;
  actionFailed: string;
  assignedLabel: string;
  unassignedOption: string;
  attachFile: string;
  loadAttachment: string;
  downloadAttachment: string;
  bookingCardsToggle: string;
  bookingCardsEnabled: string;
  bookingCardsDisabled: string;
  sendBookingOffer: string;
  bookingOfferHeading: string;
  startVoiceCall: string;
  startVideoCall: string;
  callInviteHeading: string;
  joinCall: string;
  call: PrivateCallLabels;
}

interface StoredKeyPackage {
  id: string;
  publicPackage: string;
  privateState: string;
  lastResort: boolean;
}

interface StoredStaffDevice {
  version: 1;
  identity: string;
  userId: string;
  deviceId: string;
  label: string;
  privateKeyB64: string;
  publicKeyB64: string;
  signatureKeyB64Url: string;
  registered: boolean;
  keyPackages: StoredKeyPackage[];
  lastResort: StoredKeyPackage;
}

interface ThreadSummary {
  threadId: string;
  mlsEpoch: number;
  status: "open" | "blocked" | "closed";
  assignedUserId: string | null;
  deskRepliedAt: string | null;
  nudgeEnabled: boolean;
  lastSeq: number;
  unackedCount: number;
  updatedAt: string;
}

interface DecryptedMessage {
  seq: number;
  sender: "guest" | "staff";
  body: string;
  files?: SealedFile[];
  createdAt: string;
}

interface DeviceEntry {
  userId: string;
  deviceId: string;
  signatureKey: string;
}

interface NativeGroup {
  state: string;
  epoch: number;
  devices: DeviceEntry[];
  payload?: string | null;
  sender?: string;
  message?: string;
}

interface ThreadCryptoState {
  threadId: string;
  mlsState: string;
  mlsEpoch: number;
  devices: DeviceEntry[];
  cursor: number;
  messages: DecryptedMessage[];
}

interface BookingOfferOption {
  title: string;
  durationMin: number;
  calendarName: string;
  bookingUrl: string;
}

const MAX_RAW_ATTACHMENT_BYTES = 6 * 1024 * 1024;

function deviceStorageKey(identity: string, userId: string): string {
  return `findmestill:staff-device:v1:${identity}:${userId}`;
}

function threadStorageKey(identity: string, userId: string, threadId: string): string {
  return `findmestill:staff-thread:v1:${identity}:${userId}:${threadId}`;
}

async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function StaffPrivateInbox({
  identity,
  userId,
  canManage,
  initialBookingCardsEnabled,
  grantedTeammates,
  labels,
}: {
  identity: string;
  userId: string;
  canManage: boolean;
  initialBookingCardsEnabled: boolean;
  grantedTeammates: { userId: string; email: string }[];
  labels: StaffPrivateInboxLabels;
}) {
  const [device, setDevice] = useState<StoredStaffDevice | null>(null);
  const [deviceLabel, setDeviceLabel] = useState("Desk browser");
  const [authJws, setAuthJws] = useState("");
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [activeState, setActiveState] = useState<ThreadCryptoState | null>(null);
  const [replyText, setReplyText] = useState("");
  const [pendingFile, setPendingFile] = useState<{ name: string; type: string; bytes: Uint8Array } | null>(null);
  const [decryptedUrls, setDecryptedUrls] = useState<Record<string, { url: string; type: string; name: string }>>({});
  const [bookingCardsOn, setBookingCardsOn] = useState(initialBookingCardsEnabled);
  const [bookingOffers, setBookingOffers] = useState<BookingOfferOption[]>([]);
  const [activeCall, setActiveCall] = useState<ActivePrivateCall | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urlsRef = useRef<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(deviceStorageKey(identity, userId));
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        const candidate = parsed as Partial<StoredStaffDevice>;
        if (candidate?.version === 1 && candidate.identity === identity && candidate.userId === userId) {
          const full = candidate as StoredStaffDevice;
          setDevice(full);
          setDeviceLabel(full.label);
        }
      }
    } catch {
      // Ignore corrupt browser storage.
    }
    return () => {
      for (const u of urlsRef.current) URL.revokeObjectURL(u);
    };
  }, [identity, userId]);

  const refreshThreads = useCallback(async () => {
    try {
      const res = await fetch(`/api/findmestill/desk/${encodeURIComponent(identity)}/threads`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { threads: ThreadSummary[] };
      setThreads(data.threads);
    } catch {
      // Ignore transient network errors.
    }
  }, [identity]);

  const refreshBookingOffers = useCallback(async () => {
    try {
      const res = await fetch(`/api/findmestill/desk/${encodeURIComponent(identity)}/booking-offers`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { enabled: boolean; offers: BookingOfferOption[] };
      setBookingCardsOn(data.enabled);
      setBookingOffers(data.offers);
    } catch {
      // Ignore transient errors.
    }
  }, [identity]);

  useEffect(() => {
    void refreshThreads();
    void refreshBookingOffers();
  }, [refreshThreads, refreshBookingOffers]);

  async function handleGenerateDevice() {
    setBusy(true);
    setError(null);
    try {
      const keys = await openMls<{ privateKey: string; publicKey: string }>({ op: "generateKeys" });
      const deviceId = crypto.randomUUID();
      const mlsIdentity = {
        userId,
        deviceId,
        privateKey: keys.privateKey,
        publicKey: keys.publicKey,
      };
      const keyPackages: StoredKeyPackage[] = [];
      for (let i = 0; i < 6; i += 1) {
        const kp = await openMls<{ publicPackage: string; state: string }>({
          op: "makeKeyPackage",
          identity: mlsIdentity,
          lastResort: false,
        });
        keyPackages.push({
          id: crypto.randomUUID(),
          publicPackage: kp.publicPackage,
          privateState: kp.state,
          lastResort: false,
        });
      }
      const last = await openMls<{ publicPackage: string; state: string }>({
        op: "makeKeyPackage",
        identity: mlsIdentity,
        lastResort: true,
      });
      const created: StoredStaffDevice = {
        version: 1,
        identity,
        userId,
        deviceId,
        label: deviceLabel.trim() || "Desk browser",
        privateKeyB64: keys.privateKey,
        publicKeyB64: keys.publicKey,
        signatureKeyB64Url: base64ToBase64Url(keys.publicKey),
        registered: false,
        keyPackages,
        lastResort: {
          id: crypto.randomUUID(),
          publicPackage: last.publicPackage,
          privateState: last.state,
          lastResort: true,
        },
      };
      window.localStorage.setItem(deviceStorageKey(identity, userId), JSON.stringify(created));
      setDevice(created);
    } catch {
      setError(labels.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleActivateDevice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!device || !authJws.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const label = deviceLabel.trim() || "Desk browser";
      const res = await fetch(`/api/findmestill/desk/${encodeURIComponent(identity)}/devices`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...browserCsrfHeaders(),
        },
        body: JSON.stringify({
          deviceId: device.deviceId,
          label,
          signatureKey: device.signatureKeyB64Url,
          authorizationJws: authJws.trim(),
          keyPackages: device.keyPackages.map((kp) => ({ id: kp.id, keyPackage: kp.publicPackage })),
          lastResort: { id: device.lastResort.id, keyPackage: device.lastResort.publicPackage },
        }),
      });
      if (!res.ok) {
        setError(labels.actionFailed);
        return;
      }
      const next: StoredStaffDevice = { ...device, label, registered: true };
      window.localStorage.setItem(deviceStorageKey(identity, userId), JSON.stringify(next));
      setDevice(next);
      setAuthJws("");
    } catch {
      setError(labels.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeDevice() {
    if (!device) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/findmestill/desk/${encodeURIComponent(identity)}/devices`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          ...browserCsrfHeaders(),
        },
        body: JSON.stringify({ deviceId: device.deviceId }),
      });
      if (!res.ok) {
        setError(labels.actionFailed);
        return;
      }
      window.localStorage.removeItem(deviceStorageKey(identity, userId));
      setDevice(null);
      setActiveThreadId(null);
      setActiveState(null);
    } catch {
      setError(labels.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  const openThread = useCallback(async (threadId: string) => {
    if (!device) return;
    setBusy(true);
    setError(null);
    setActiveThreadId(threadId);
    try {
      let local: ThreadCryptoState | null = null;
      try {
        const saved = window.localStorage.getItem(threadStorageKey(identity, userId, threadId));
        if (saved) local = JSON.parse(saved) as ThreadCryptoState;
      } catch {
        local = null;
      }

      const after = local?.cursor ?? 0;
      const res = await fetch(
        `/api/findmestill/mailbox/envelopes?threadId=${encodeURIComponent(threadId)}&after=${after}`,
        { cache: "no-store" },
      );
      if (!res.ok) {
        setError(labels.actionFailed);
        return;
      }
      const data = (await res.json()) as {
        mlsEpoch: number;
        envelopes: {
          seq: number;
          kind: "welcome" | "commit" | "application" | "ack";
          mlsEpoch: number;
          paddedCiphertext: string;
          createdAt: string;
        }[];
      };

      const selfIdentity = {
        userId: device.userId,
        deviceId: device.deviceId,
        privateKey: device.privateKeyB64,
        publicKey: device.publicKeyB64,
      };
      let mlsState = local?.mlsState ?? "";
      let mlsEpoch = local?.mlsEpoch ?? 0;
      let devices = local?.devices ?? [
        { userId: device.userId, deviceId: device.deviceId, signatureKey: device.publicKeyB64 },
      ];
      let cursor = after;
      const messages = local ? [...local.messages] : [];
      const ackSeqs: number[] = [];

      for (const env of data.envelopes) {
        cursor = Math.max(cursor, env.seq);
        const rawB64 = b64(unpadEnvelopePayload(decodeBase64Url(env.paddedCiphertext, 90_000)));
        if (env.kind === "welcome" && !mlsState) {
          const candidates = [...device.keyPackages, device.lastResort];
          for (const kp of candidates) {
            try {
              const joined = await openMls<NativeGroup>({
                op: "join",
                context: {
                  groupId: threadId,
                  identity: selfIdentity,
                  directory: devices,
                  entitled: devices.map((d) => d.deviceId),
                  serverEpoch: env.mlsEpoch,
                },
                state: kp.privateState,
                welcome: rawB64,
              });
              mlsState = joined.state;
              mlsEpoch = joined.epoch;
              devices = joined.devices;
              ackSeqs.push(env.seq);
              break;
            } catch {
              // Try next local KeyPackage state.
            }
          }
          continue;
        }
        if ((env.kind === "application" || env.kind === "commit") && mlsState) {
          try {
            const processed = await openMls<NativeGroup>({
              op: "process",
              context: {
                groupId: threadId,
                identity: selfIdentity,
                directory: devices,
                entitled: devices.map((d) => d.deviceId),
                serverEpoch: data.mlsEpoch,
              },
              state: mlsState,
              message: rawB64,
            });
            mlsState = processed.state;
            mlsEpoch = processed.epoch;
            if (processed.devices.length > 0) devices = processed.devices;
            if (env.kind === "application" && processed.payload) {
              const senderDev = devices.find((d) => `${d.userId}:${d.deviceId}` === processed.sender);
              const opened = senderDev
                ? await openPayload(threadId, unb64(processed.payload), {
                    deviceId: senderDev.deviceId,
                    signatureKey: unb64(senderDev.signatureKey),
                  })
                : null;
              if (opened && !messages.some((m) => m.seq === env.seq)) {
                messages.push({
                  seq: env.seq,
                  sender: senderDev?.deviceId === device.deviceId ? "staff" : "guest",
                  body: opened.body,
                  files: opened.files,
                  createdAt: env.createdAt,
                });
              }
              ackSeqs.push(env.seq);
            }
          } catch {
            // Skip own ciphertext or unreadable frames cleanly.
          }
        }
      }

      if (ackSeqs.length > 0) {
        await fetch("/api/findmestill/mailbox/ack", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...browserCsrfHeaders(),
          },
          body: JSON.stringify({ threadId, seqs: ackSeqs }),
        }).catch(() => undefined);
      }

      if (mlsState) {
        const nextState: ThreadCryptoState = {
          threadId,
          mlsState,
          mlsEpoch,
          devices,
          cursor,
          messages,
        };
        window.localStorage.setItem(threadStorageKey(identity, userId, threadId), JSON.stringify(nextState));
        setActiveState(nextState);
      }
      await refreshThreads();
    } catch {
      setError(labels.actionFailed);
    } finally {
      setBusy(false);
    }
  }, [device, identity, labels.actionFailed, refreshThreads, userId]);

  async function sendEncryptedStaffBody(bodyText: string, fileToSend: { name: string; type: string; bytes: Uint8Array } | null) {
    if (!device || !activeState) return;
    const files: SealedFile[] = [];
    if (fileToSend) {
      const enc = await sealFile(fileToSend.bytes);
      const digest = await sha256HexBytes(enc.ciphertext);
      const upRes = await fetch("/api/findmestill/mailbox/attachments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...browserCsrfHeaders(),
        },
        body: JSON.stringify({
          threadId: activeState.threadId,
          ciphertextB64: b64(enc.ciphertext),
          sha256: digest,
        }),
      });
      if (!upRes.ok) {
        setError(labels.actionFailed);
        return;
      }
      const uploaded = (await upRes.json()) as { attachmentId: string };
      files.push({
        blob: uploaded.attachmentId,
        key: enc.key,
        iv: enc.iv,
        name: fileToSend.name,
        type: fileToSend.type,
        size: fileToSend.bytes.length,
        alt: fileToSend.name,
      });
    }

    const sealed = await sealPayload(
      activeState.threadId,
      bodyText,
      { deviceId: device.deviceId, signKey: unb64(device.privateKeyB64) },
      files,
    );
    const encrypted = await openMls<NativeGroup>({
      op: "encrypt",
      context: {
        groupId: activeState.threadId,
        identity: {
          userId: device.userId,
          deviceId: device.deviceId,
          privateKey: device.privateKeyB64,
          publicKey: device.publicKeyB64,
        },
        directory: activeState.devices,
        entitled: activeState.devices.map((d) => d.deviceId),
        serverEpoch: activeState.mlsEpoch,
      },
      state: activeState.mlsState,
      message: b64(sealed.bytes),
    });
    if (!encrypted.message) {
      setError(labels.actionFailed);
      return;
    }
    const paddedCiphertext = encodeBase64Url(padEnvelopePayload(unb64(encrypted.message)));
    const res = await fetch("/api/findmestill/mailbox/envelopes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...browserCsrfHeaders(),
      },
      body: JSON.stringify({
        threadId: activeState.threadId,
        clientMessageId: crypto.randomUUID(),
        kind: "application",
        mlsEpoch: encrypted.epoch,
        paddedCiphertext,
      }),
    });
    if (!res.ok) {
      setError(labels.actionFailed);
      return;
    }
    const receipt = (await res.json()) as { seq: number };
    const nextState: ThreadCryptoState = {
      ...activeState,
      mlsState: encrypted.state,
      mlsEpoch: encrypted.epoch,
      cursor: Math.max(activeState.cursor, receipt.seq),
      messages: [
        ...activeState.messages,
        {
          seq: receipt.seq,
          sender: "staff",
          body: bodyText,
          files: files.length > 0 ? files : undefined,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    window.localStorage.setItem(
      threadStorageKey(identity, userId, activeState.threadId),
      JSON.stringify(nextState),
    );
    setActiveState(nextState);
    await refreshThreads();
  }

  async function handleSendReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = replyText.trim();
    if (!device || !activeState || (!text && !pendingFile)) return;
    setBusy(true);
    setError(null);
    try {
      await sendEncryptedStaffBody(text, pendingFile);
      setReplyText("");
      setPendingFile(null);
    } catch {
      setError(labels.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendBookingOffer(offer: BookingOfferOption) {
    if (!device || !activeState) return;
    setBusy(true);
    setError(null);
    try {
      const encoded = encodeStructuredCard({
        kind: "booking-offer",
        title: offer.title,
        durationMin: offer.durationMin,
        calendarName: offer.calendarName,
        bookingUrl: offer.bookingUrl,
      });
      await sendEncryptedStaffBody(encoded, null);
    } catch {
      setError(labels.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleBookingCards() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/findmestill/desk/${encodeURIComponent(identity)}/booking-offers`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...browserCsrfHeaders(),
        },
        body: JSON.stringify({ enabled: !bookingCardsOn }),
      });
      if (!res.ok) {
        setError(labels.actionFailed);
        return;
      }
      await refreshBookingOffers();
    } catch {
      setError(labels.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignThread(threadId: string, assignedUserId: string | null) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/findmestill/desk/${encodeURIComponent(identity)}/threads`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...browserCsrfHeaders(),
        },
        body: JSON.stringify({ threadId, assignedUserId }),
      });
      if (!res.ok) {
        setError(labels.actionFailed);
        return;
      }
      await refreshThreads();
    } catch {
      setError(labels.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleDecryptAttachment(file: SealedFile) {
    if (!activeState || decryptedUrls[file.blob]) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/findmestill/mailbox/attachments/${encodeURIComponent(file.blob)}?threadId=${encodeURIComponent(activeState.threadId)}`,
        { cache: "no-store" },
      );
      if (!res.ok) {
        setError(labels.actionFailed);
        return;
      }
      const data = (await res.json()) as { ciphertextB64: string };
      const plain = await openFile(unb64(data.ciphertextB64), file);
      const blob = new Blob([plain as BlobPart], { type: file.type || "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      urlsRef.current.push(url);
      setDecryptedUrls((prev) => ({
        ...prev,
        [file.blob]: { url, type: file.type, name: file.name },
      }));
    } catch {
      setError(labels.actionFailed);
    }
  }

  async function handleStaffFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || file.size === 0 || file.size > MAX_RAW_ATTACHMENT_BYTES) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    setPendingFile({
      name: file.name.slice(0, 120),
      type: file.type || "application/octet-stream",
      bytes,
    });
  }

  async function handleStartStaffCall(media: "voice" | "video") {
    if (!device || !activeState) return;
    setBusy(true);
    setError(null);
    try {
      const seatRes = await fetch("/api/findmestill/mailbox/call-seat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...browserCsrfHeaders() },
        body: JSON.stringify({ threadId: activeState.threadId }),
      });
      if (!seatRes.ok) {
        setError(labels.call.failed);
        return;
      }
      const seat = (await seatRes.json()) as { url: string; token: string; room: string };
      const mediaKey = b64(crypto.getRandomValues(new Uint8Array(32)));
      const encoded = encodeStructuredCard({
        kind: "call-invite",
        room: seat.room,
        mediaKey,
        generation: 1,
        media,
      });
      await sendEncryptedStaffBody(encoded, null);
      setActiveCall({ url: seat.url, token: seat.token, room: seat.room, mediaKey, media });
    } catch {
      setError(labels.call.failed);
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinStaffCall(card: PrivateCallInviteCard) {
    if (!activeState) return;
    setBusy(true);
    setError(null);
    try {
      const seatRes = await fetch("/api/findmestill/mailbox/call-seat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...browserCsrfHeaders() },
        body: JSON.stringify({ threadId: activeState.threadId, room: card.room }),
      });
      if (!seatRes.ok) {
        setError(labels.call.failed);
        return;
      }
      const seat = (await seatRes.json()) as { url: string; token: string; room: string };
      setActiveCall({
        url: seat.url,
        token: seat.token,
        room: seat.room,
        mediaKey: card.mediaKey,
        media: card.media,
      });
    } catch {
      setError(labels.call.failed);
    } finally {
      setBusy(false);
    }
  }

  async function handleBlockThread(threadId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/findmestill/desk/${encodeURIComponent(identity)}/threads`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...browserCsrfHeaders(),
        },
        body: JSON.stringify({ threadId, status: "blocked" }),
      });
      if (!res.ok) {
        setError(labels.actionFailed);
        return;
      }
      await refreshThreads();
    } catch {
      setError(labels.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  const activeSummary = threads.find((t) => t.threadId === activeThreadId) ?? null;

  return (
    <Card>
      <CardHeader title={labels.title} />
      <CardBody>
        <div className="grid gap-5">
          <p className="text-sm text-ink-muted">{labels.subtitle}</p>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}

          {canManage && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rule px-3 py-2 text-xs">
              <span className="text-ink-muted">
                {bookingCardsOn ? labels.bookingCardsEnabled : labels.bookingCardsDisabled}
              </span>
              <Button
                type="button"
                variant="quiet"
                disabled={busy}
                onClick={() => { void handleToggleBookingCards(); }}
              >
                {labels.bookingCardsToggle}
              </Button>
            </div>
          )}

          {!device ? (
            <div>
              <Button type="button" disabled={busy} onClick={() => { void handleGenerateDevice(); }}>
                {labels.generateDevice}
              </Button>
            </div>
          ) : !device.registered ? (
            <form onSubmit={(e) => { void handleActivateDevice(e); }} className="grid gap-3 rounded-lg border border-rule p-4">
              <p className="text-sm font-medium text-ink">{labels.deviceNotRegistered}</p>
              <Field htmlFor="fms-staff-dev-id" label={labels.deviceIdLabel}>
                <Input id="fms-staff-dev-id" dir="ltr" readOnly value={device.deviceId} />
              </Field>
              <Field htmlFor="fms-staff-member-id" label={labels.memberIdLabel}>
                <Input id="fms-staff-member-id" dir="ltr" readOnly value={device.userId} />
              </Field>
              <Field htmlFor="fms-staff-pubkey" label={labels.publicKeyLabel}>
                <Input id="fms-staff-pubkey" dir="ltr" readOnly value={device.signatureKeyB64Url} />
              </Field>
              <Field htmlFor="fms-staff-label" label={labels.deviceLabelField}>
                <Input
                  id="fms-staff-label"
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  maxLength={80}
                  required
                />
              </Field>
              <Field htmlFor="fms-staff-auth" label={labels.authorizationLabel} hint={labels.authorizationHint}>
                <textarea
                  id="fms-staff-auth"
                  dir="ltr"
                  rows={3}
                  maxLength={2048}
                  value={authJws}
                  onChange={(e) => setAuthJws(e.target.value)}
                  required
                  className="w-full rounded-md border border-rule-strong bg-field px-3 py-2 font-mono text-sm text-ink"
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy || !authJws.trim()}>
                  {labels.activateDevice}
                </Button>
              </div>
            </form>
          ) : (
            <div className="grid gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rule bg-surface-muted px-3 py-2 text-sm">
                <span className="text-ink">{labels.deviceReady} ({device.label})</span>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="quiet" disabled={busy} onClick={() => { void refreshThreads(); }}>
                    {labels.refreshThreads}
                  </Button>
                  <Button type="button" variant="quiet" disabled={busy} onClick={() => { void handleRevokeDevice(); }}>
                    {labels.revokeDevice}
                  </Button>
                </div>
              </div>

              {threads.length === 0 ? (
                <p className="text-sm text-ink-muted">{labels.noThreads}</p>
              ) : (
                <div className="grid gap-4 lg:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)]">
                  <ul className="grid gap-2">
                    {threads.map((item) => (
                      <li key={item.threadId}>
                        <button
                          type="button"
                          onClick={() => { void openThread(item.threadId); }}
                          className="w-full rounded-md border border-rule px-3 py-2 text-start text-sm hover:bg-surface-muted"
                        >
                          <span className="block font-mono text-xs text-ink">
                            {labels.threadPrefix} {item.threadId.slice(0, 8)}
                          </span>
                          <span className="mt-0.5 block text-xs text-ink-muted">
                            {item.status === "blocked"
                              ? labels.blockedBadge
                              : `${labels.unreadLabel}: ${item.unackedCount}`}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>

                  {activeThreadId && activeState && (
                    <div className="grid gap-3 rounded-lg border border-rule p-4">
                      {grantedTeammates.length > 0 && activeSummary && (
                        <div className="flex flex-wrap items-center gap-2 border-b border-rule pb-2 text-xs">
                          <label htmlFor="fms-assign-select" className="font-medium text-ink">
                            {labels.assignedLabel}
                          </label>
                          <Select
                            id="fms-assign-select"
                            value={activeSummary.assignedUserId ?? ""}
                            onChange={(e) => {
                              const nextVal = e.target.value || null;
                              void handleAssignThread(activeState.threadId, nextVal);
                            }}
                          >
                            <option value="">{labels.unassignedOption}</option>
                            {grantedTeammates.map((tm) => (
                              <option key={tm.userId} value={tm.userId}>
                                {tm.email}
                              </option>
                            ))}
                          </Select>
                        </div>
                      )}

                      <ul className="grid gap-2">
                        {activeState.messages.map((msg) => {
                          const card = decodeStructuredCard(msg.body);
                          return (
                            <li
                              key={msg.seq}
                              className={
                                msg.sender === "staff"
                                  ? "ms-auto max-w-[85%] rounded-xl bg-accent px-3 py-2 text-sm text-on-accent"
                                  : "me-auto max-w-[85%] rounded-xl border border-rule bg-surface-muted px-3 py-2 text-sm text-ink"
                              }
                            >
                              <p className="text-xs opacity-75">
                                {msg.sender === "staff" ? labels.staffSender : labels.guestSender}
                              </p>
                              {card?.kind === "booking-offer" ? (
                                <div className="mt-1 rounded border border-rule bg-surface p-2 text-xs text-ink">
                                  <p className="font-semibold">{labels.bookingOfferHeading}: {card.title}</p>
                                  <p className="text-ink-muted">{card.calendarName} · {card.durationMin}</p>
                                </div>
                              ) : card?.kind === "call-invite" ? (
                                <div className="mt-1 grid gap-1 rounded border border-rule bg-surface p-2 text-xs text-ink">
                                  <p className="font-semibold">{labels.callInviteHeading}</p>
                                  <div>
                                    <Button
                                      type="button"
                                      variant="quiet"
                                      disabled={busy}
                                      onClick={() => { void handleJoinStaffCall(card); }}
                                    >
                                      {labels.joinCall}
                                    </Button>
                                  </div>
                                </div>
                              ) : (
                                msg.body && <p className="mt-0.5 whitespace-pre-wrap break-words">{msg.body}</p>
                              )}
                              {msg.files && msg.files.length > 0 && (
                                <div className="mt-2 grid gap-1.5">
                                  {msg.files.map((file) => {
                                    const unlocked = decryptedUrls[file.blob];
                                    return (
                                      <div key={file.blob} className="rounded border border-rule bg-surface p-2 text-ink">
                                        {!unlocked ? (
                                          <Button
                                            type="button"
                                            variant="quiet"
                                            onClick={() => { void handleDecryptAttachment(file); }}
                                          >
                                            {labels.loadAttachment}: {file.name}
                                          </Button>
                                        ) : unlocked.type.startsWith("audio/") ? (
                                          <audio controls src={unlocked.url} className="w-full" />
                                        ) : unlocked.type.startsWith("image/") ? (
                                          <img src={unlocked.url} alt={unlocked.name} className="max-h-64 rounded" />
                                        ) : (
                                          <a href={unlocked.url} download={unlocked.name} className="text-xs underline">
                                            {labels.downloadAttachment}: {unlocked.name}
                                          </a>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>

                      {activeCall && (
                        <PrivateCallPanel
                          call={activeCall}
                          labels={labels.call}
                          onLeave={() => setActiveCall(null)}
                        />
                      )}

                      {bookingCardsOn && bookingOffers.length > 0 && (
                        <div className="flex flex-wrap gap-2 border-t border-rule pt-2">
                          {bookingOffers.map((offer) => (
                            <Button
                              key={`${offer.title}-${offer.bookingUrl}`}
                              type="button"
                              variant="quiet"
                              disabled={busy}
                              onClick={() => { void handleSendBookingOffer(offer); }}
                            >
                              {labels.sendBookingOffer}: {offer.title}
                            </Button>
                          ))}
                        </div>
                      )}

                      <form onSubmit={(e) => { void handleSendReply(e); }} className="grid gap-2 pt-2">
                        <textarea
                          aria-label={labels.replyPlaceholder}
                          placeholder={labels.replyPlaceholder}
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          rows={2}
                          maxLength={4000}
                          required={!pendingFile}
                          className="w-full rounded-md border border-rule-strong bg-field px-3 py-2 text-sm text-ink"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Button type="submit" disabled={busy || (replyText.trim().length === 0 && !pendingFile)}>
                              {labels.sendReply}
                            </Button>
                            <label className="cursor-pointer rounded-md border border-rule px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted">
                              {pendingFile ? pendingFile.name : labels.attachFile}
                              <input
                                type="file"
                                accept="image/*,audio/*,application/pdf"
                                className="sr-only"
                                onChange={(e) => { void handleStaffFileSelect(e); }}
                              />
                            </label>
                            <Button
                              type="button"
                              variant="quiet"
                              disabled={busy}
                              onClick={() => { void handleStartStaffCall("voice"); }}
                            >
                              {labels.startVoiceCall}
                            </Button>
                            <Button
                              type="button"
                              variant="quiet"
                              disabled={busy}
                              onClick={() => { void handleStartStaffCall("video"); }}
                            >
                              {labels.startVideoCall}
                            </Button>
                          </div>
                          <Button
                            type="button"
                            variant="quiet"
                            disabled={busy}
                            onClick={() => { void handleBlockThread(activeState.threadId); }}
                          >
                            {labels.blockThread}
                          </Button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

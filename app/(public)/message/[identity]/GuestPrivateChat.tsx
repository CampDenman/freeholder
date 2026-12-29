// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { openMls } from "@/modules/members/e2ee/crypto";
import {
  b64,
  frankTag,
  openFile,
  openPayload,
  sealFile,
  sealPayload,
  unb64,
  type SealedFile,
} from "@/modules/members/e2ee/wire";
import {
  base64UrlToBase64,
  decodeBase64Url,
  encodeBase64Url,
  padEnvelopePayload,
  randomOpaqueToken,
  unpadEnvelopePayload,
  verifyDeskDeviceAuthorization,
} from "@/core/findmestill/desk-authority";
import {
  decodeStructuredCard,
  encodeStructuredCard,
  type PrivateCallInviteCard,
} from "@/core/findmestill/message-payload";
import {
  fetchViaOhttpRelay,
  type OhttpKeyConfig,
} from "@/core/findmestill/ohttp";
import {
  exportRecoveryVault,
  importRecoveryVault,
  type VaultHistoryPolicy,
} from "@/core/findmestill/recovery-vault";
import { Button, Input, Select } from "@/ui/primitives";
import {
  PrivateCallPanel,
  type ActivePrivateCall,
  type PrivateCallLabels,
} from "./PrivateCallPanel";

export interface GuestPrivateChatLabels {
  title: string;
  subtitle: string;
  verifiedBadge: string;
  unavailable: string;
  placeholder: string;
  send: string;
  sending: string;
  sent: string;
  delivered: string;
  failed: string;
  you: string;
  desk: string;
  storageNotice: string;
  copyReturnLink: string;
  copiedReturnLink: string;
  refreshReplies: string;
  emptyPrompt: string;
  verificationFailed: string;
  recordVoice: string;
  stopVoice: string;
  attachFile: string;
  attachmentsLocked: string;
  pendingAttachment: string;
  removeAttachment: string;
  loadAttachment: string;
  downloadAttachment: string;
  bookingOfferHeading: string;
  bookingOfferOpen: string;
  nudgeSummary: string;
  nudgeHint: string;
  nudgeEmailPlaceholder: string;
  nudgeEnable: string;
  nudgeDisable: string;
  nudgeSaved: string;
  vaultSummary: string;
  vaultHint: string;
  vaultHistoryNone: string;
  vaultHistory30d: string;
  vaultHistoryAll: string;
  vaultCreate: string;
  vaultBundleLabel: string;
  vaultRestoreLabel: string;
  vaultRestoreButton: string;
  vaultRestored: string;
  startVoiceCall: string;
  startVideoCall: string;
  callInviteHeading: string;
  joinCall: string;
  ohttpToggle: string;
  ohttpActive: string;
  call: PrivateCallLabels;
}

interface StoredMessage {
  id: string;
  seq?: number;
  sender: "guest" | "desk";
  body: string;
  files?: SealedFile[];
  state: "sending" | "sent" | "delivered" | "failed";
  createdAt: string;
}

interface DirectoryEntry {
  userId: string;
  deviceId: string;
  signatureKey: string;
}

interface PersistedThread {
  version: 1;
  identity: string;
  threadId: string;
  guestUserId: string;
  guestDeviceId: string;
  guestPrivateKeyB64: string;
  guestPublicKeyB64: string;
  guestWriteCapability: string;
  guestReadCapability: string;
  mlsState: string;
  mlsEpoch: number;
  cursor: number;
  directory: DirectoryEntry[];
  messages: StoredMessage[];
}

interface BundleDevice {
  deviceId: string;
  userId: string;
  label: string;
  signatureKey: string;
  authorizationJws: string;
  keyPackageId: string;
  keyPackage: string;
  lastResort: boolean;
}

interface NativeGroupResult {
  state: string;
  epoch: number;
  message?: string;
  payload?: string;
  sender?: string;
  pending?: { commit: string; welcome?: string; fromEpoch: number };
}

interface PendingLocalAttachment {
  name: string;
  type: string;
  bytes: Uint8Array;
}

const MAX_RAW_ATTACHMENT_BYTES = 6 * 1024 * 1024;

function storageKey(identity: string): string {
  return `findmestill:guest-thread:v1:${identity}`;
}

function loadPersistedThread(identity: string): PersistedThread | null {
  if (typeof window === "undefined") return null;
  try {
    const hash = window.location.hash;
    if (hash.startsWith("#fms-thread=")) {
      const encoded = hash.slice("#fms-thread=".length);
      const bytes = decodeBase64Url(encoded, 250_000);
      const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
      const candidate = parsed as Partial<PersistedThread>;
      if (candidate?.version === 1 && candidate.identity === identity && candidate.threadId) {
        const full = candidate as PersistedThread;
        window.localStorage.setItem(storageKey(identity), JSON.stringify(full));
        window.history.replaceState(null, "", window.location.pathname);
        return full;
      }
    }
    const raw = window.localStorage.getItem(storageKey(identity));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const candidate = parsed as Partial<PersistedThread>;
    return candidate?.version === 1 && candidate.identity === identity ? (candidate as PersistedThread) : null;
  } catch {
    return null;
  }
}

function savePersistedThread(thread: PersistedThread): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(thread.identity), JSON.stringify(thread));
  } catch {
    // Storage quota or private mode may reject persistence; in-memory state still works for this tab.
  }
}

async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function GuestPrivateChat({
  identity,
  businessName,
  labels,
}: {
  identity: string;
  businessName: string;
  labels: GuestPrivateChatLabels;
}) {
  const [thread, setThread] = useState<PersistedThread | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [recording, setRecording] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<PendingLocalAttachment | null>(null);
  const [decryptedUrls, setDecryptedUrls] = useState<Record<string, { url: string; type: string; name: string }>>({});
  const [nudgeEmail, setNudgeEmail] = useState("");
  const [nudgeEnabled, setNudgeEnabled] = useState(false);
  const [vaultPolicy, setVaultPolicy] = useState<VaultHistoryPolicy>("30d");
  const [vaultBundleOut, setVaultBundleOut] = useState<string | null>(null);
  const [vaultRestoreInput, setVaultRestoreInput] = useState("");
  const [activeCall, setActiveCall] = useState<ActivePrivateCall | null>(null);
  const [ohttpConfig, setOhttpConfig] = useState<{ keyConfig: OhttpKeyConfig; gatewayUrl: string; relayUrl: string } | null>(null);
  const [useOhttp, setUseOhttp] = useState(false);
  const pollingRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const urlsRef = useRef<string[]>([]);

  useEffect(() => {
    const existing = loadPersistedThread(identity);
    if (existing) setThread(existing);
    void fetch("/api/findmestill/ohttp/config", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ keyConfig?: OhttpKeyConfig; gatewayUrl?: string; relayUrl?: string | null }>) : null))
      .then((cfg) => {
        if (cfg?.keyConfig && cfg.gatewayUrl && cfg.relayUrl) {
          setOhttpConfig({ keyConfig: cfg.keyConfig, gatewayUrl: cfg.gatewayUrl, relayUrl: cfg.relayUrl });
        }
      })
      .catch(() => undefined);
    return () => {
      for (const u of urlsRef.current) URL.revokeObjectURL(u);
    };
  }, [identity]);

  const transportFetch = useCallback(async (
    path: string,
    init: { method: "GET" | "POST" | "PUT" | "DELETE"; headers?: Record<string, string>; body?: string },
  ): Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }> => {
    if (useOhttp && ohttpConfig) {
      const res = await fetchViaOhttpRelay(ohttpConfig.relayUrl, ohttpConfig.gatewayUrl, ohttpConfig.keyConfig, {
        method: init.method,
        path,
        headers: init.headers,
        body: init.body,
      });
      const text = new TextDecoder().decode(res.body);
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        json: () => Promise.resolve(text ? (JSON.parse(text) as unknown) : {}),
      };
    }
    const res = await fetch(path, {
      method: init.method,
      headers: init.headers,
      body: init.body,
      cache: "no-store",
    });
    return {
      ok: res.ok,
      status: res.status,
      json: () => res.json() as Promise<unknown>,
    };
  }, [ohttpConfig, useOhttp]);

  const deskHasReplied = Boolean(thread?.messages.some((m) => m.sender === "desk"));

  const pollReplies = useCallback(async (current: PersistedThread) => {
    if (pollingRef.current) return;
    pollingRef.current = true;
    try {
      const response = await transportFetch(
        `/api/findmestill/mailbox/envelopes?threadId=${encodeURIComponent(current.threadId)}&after=${current.cursor}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${current.guestReadCapability}` },
        },
      );
      if (!response.ok) return;
      const data = (await response.json()) as {
        mlsEpoch: number;
        envelopes: {
          seq: number;
          kind: "welcome" | "commit" | "application" | "ack";
          mlsEpoch: number;
          paddedCiphertext: string;
          ackedAt: string | null;
          createdAt: string;
        }[];
      };
      if (!data.envelopes.length) return;

      let state = current.mlsState;
      let epoch = current.mlsEpoch;
      let cursor = current.cursor;
      const messages = [...current.messages];
      const ackSeqs: number[] = [];

      const context = {
        groupId: current.threadId,
        identity: {
          userId: current.guestUserId,
          deviceId: current.guestDeviceId,
          privateKey: current.guestPrivateKeyB64,
          publicKey: current.guestPublicKeyB64,
        },
        directory: current.directory,
        entitled: current.directory.map((d) => d.deviceId),
        serverEpoch: data.mlsEpoch,
      };

      for (const env of data.envelopes) {
        cursor = Math.max(cursor, env.seq);
        if (env.kind !== "commit" && env.kind !== "application") continue;
        try {
          const rawMls = unpadEnvelopePayload(decodeBase64Url(env.paddedCiphertext, 90_000));
          const processed = await openMls<NativeGroupResult>({
            op: "process",
            context,
            state,
            message: b64(rawMls),
          });
          state = processed.state;
          epoch = processed.epoch;
          if (env.kind === "application" && processed.payload) {
            const sender = current.directory.find(
              (d) => `${d.userId}:${d.deviceId}` === processed.sender,
            );
            const opened = sender
              ? await openPayload(current.threadId, unb64(processed.payload), {
                  deviceId: sender.deviceId,
                  signatureKey: unb64(sender.signatureKey),
                })
              : null;
            if (opened) {
              const msgId = `desk-${env.seq}`;
              if (!messages.some((m) => m.id === msgId)) {
                messages.push({
                  id: msgId,
                  seq: env.seq,
                  sender: "desk",
                  body: opened.body,
                  files: opened.files,
                  state: "delivered",
                  createdAt: env.createdAt,
                });
              }
              ackSeqs.push(env.seq);
            }
          }
        } catch {
          // Ignore unreadable or out-of-order envelopes without breaking state.
        }
      }

      if (ackSeqs.length > 0) {
        await fetch("/api/findmestill/mailbox/ack", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${current.guestReadCapability}`,
          },
          body: JSON.stringify({ threadId: current.threadId, seqs: ackSeqs }),
        }).catch(() => undefined);
      }

      const next: PersistedThread = {
        ...current,
        mlsState: state,
        mlsEpoch: epoch,
        cursor,
        messages,
      };
      savePersistedThread(next);
      setThread(next);
    } finally {
      pollingRef.current = false;
    }
  }, [transportFetch]);

  useEffect(() => {
    if (!thread) return;
    void pollReplies(thread);
    const timer = window.setInterval(() => void pollReplies(thread), 12_000);
    return () => window.clearInterval(timer);
  }, [thread, pollReplies]);

  async function handleToggleVoiceRecording() {
    setError(null);
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(labels.failed);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType });
        void blob.arrayBuffer().then((buf) => {
          const bytes = new Uint8Array(buf);
          if (bytes.length > 0 && bytes.length <= MAX_RAW_ATTACHMENT_BYTES) {
            const ext = mimeType.includes("mp4") ? "m4a" : "webm";
            setPendingAttachment({ name: `voice-note.${ext}`, type: mimeType.split(";")[0] ?? "audio/webm", bytes });
          }
        });
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError(labels.failed);
    }
  }

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size === 0 || file.size > MAX_RAW_ATTACHMENT_BYTES) {
      setError(labels.failed);
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    setPendingAttachment({
      name: file.name.slice(0, 120),
      type: file.type || "application/octet-stream",
      bytes,
    });
  }

  async function handleDecryptAttachment(file: SealedFile) {
    if (!thread) return;
    if (decryptedUrls[file.blob]) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/findmestill/mailbox/attachments/${encodeURIComponent(file.blob)}?threadId=${encodeURIComponent(thread.threadId)}`,
        {
          headers: { Authorization: `Bearer ${thread.guestReadCapability}` },
          cache: "no-store",
        },
      );
      if (!res.ok) {
        setError(labels.failed);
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
      setError(labels.failed);
    }
  }

  async function handleSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if ((!text && !pendingAttachment) || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!thread) {
        if (!text) return;
        const bundleRes = await fetch(`/api/findmestill/desk/${encodeURIComponent(identity)}/bundle`, {
          cache: "no-store",
        });
        if (!bundleRes.ok) {
          setError(labels.unavailable);
          return;
        }
        const bundle = (await bundleRes.json()) as {
          identity: string;
          devices: BundleDevice[];
        };
        const now = Math.floor(Date.now() / 1_000);
        const verifiedDevices: BundleDevice[] = [];
        for (const device of bundle.devices) {
          try {
            const auth = await verifyDeskDeviceAuthorization(device.authorizationJws, identity, now, {
              requiredScope: "desk.message",
            });
            if (
              auth.deviceId === device.deviceId
              && auth.memberId === device.userId
              && auth.devicePublicKey === device.signatureKey
            ) {
              verifiedDevices.push(device);
            }
          } catch {
            // Fail closed: skip any desk device whose root authorization fails verification.
          }
        }
        if (verifiedDevices.length === 0) {
          setError(labels.verificationFailed);
          return;
        }

        const keys = await openMls<{ privateKey: string; publicKey: string }>({ op: "generateKeys" });
        const guestUserId = crypto.randomUUID();
        const guestDeviceId = crypto.randomUUID();
        const threadId = crypto.randomUUID();
        const directory: DirectoryEntry[] = [
          { userId: guestUserId, deviceId: guestDeviceId, signatureKey: keys.publicKey },
          ...verifiedDevices.map((d) => ({
            userId: d.userId,
            deviceId: d.deviceId,
            signatureKey: base64UrlToBase64(d.signatureKey),
          })),
        ];
        const context = {
          groupId: threadId,
          identity: {
            userId: guestUserId,
            deviceId: guestDeviceId,
            privateKey: keys.privateKey,
            publicKey: keys.publicKey,
          },
          directory,
          entitled: directory.map((d) => d.deviceId),
          serverEpoch: 0,
        };

        const created = await openMls<NativeGroupResult>({ op: "create", context });
        const committed = await openMls<NativeGroupResult>({
          op: "commit",
          context,
          state: created.state,
          add: verifiedDevices.map((d) => d.keyPackage),
          remove: [],
        });
        if (!committed.pending?.welcome) {
          setError(labels.failed);
          return;
        }
        const accepted = await openMls<NativeGroupResult>({
          op: "acceptPending",
          context: { ...context, serverEpoch: 1 },
          state: committed.state,
          commit: committed.pending.commit,
        });

        const sealed = await sealPayload(threadId, text, {
          deviceId: guestDeviceId,
          signKey: unb64(keys.privateKey),
        });
        const fTag = await frankTag(unb64(sealed.fk), threadId, guestUserId, text);
        const encrypted = await openMls<NativeGroupResult>({
          op: "encrypt",
          context: { ...context, serverEpoch: accepted.epoch },
          state: accepted.state,
          message: b64(sealed.bytes),
        });
        if (!encrypted.message) {
          setError(labels.failed);
          return;
        }

        const welcomePadded = encodeBase64Url(padEnvelopePayload(unb64(committed.pending.welcome)));
        const messagePadded = encodeBase64Url(padEnvelopePayload(unb64(encrypted.message)));
        const clientMessageId = crypto.randomUUID();

        const intakeRes = await fetch(`/api/findmestill/desk/${encodeURIComponent(identity)}/intake`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            threadId,
            welcomeClientMessageId: `welcome-${clientMessageId}`,
            welcomePaddedCiphertext: welcomePadded,
            initialClientMessageId: clientMessageId,
            initialPaddedCiphertext: messagePadded,
            initialFrankTag: fTag,
            mlsEpoch: encrypted.epoch,
          }),
        });
        if (!intakeRes.ok) {
          setError(labels.failed);
          return;
        }
        const intake = (await intakeRes.json()) as {
          threadId: string;
          guestWriteCapability: string;
          guestReadCapability: string;
          messageSeq: number;
        };

        const persisted: PersistedThread = {
          version: 1,
          identity,
          threadId: intake.threadId,
          guestUserId,
          guestDeviceId,
          guestPrivateKeyB64: keys.privateKey,
          guestPublicKeyB64: keys.publicKey,
          guestWriteCapability: intake.guestWriteCapability,
          guestReadCapability: intake.guestReadCapability,
          mlsState: encrypted.state,
          mlsEpoch: encrypted.epoch,
          cursor: 0,
          directory,
          messages: [
            {
              id: clientMessageId,
              seq: intake.messageSeq,
              sender: "guest",
              body: text,
              state: "sent",
              createdAt: new Date().toISOString(),
            },
          ],
        };
        savePersistedThread(persisted);
        setThread(persisted);
        setDraft("");
      } else {
        const files: SealedFile[] = [];
        if (pendingAttachment) {
          const enc = await sealFile(pendingAttachment.bytes);
          const digest = await sha256HexBytes(enc.ciphertext);
          const upRes = await fetch("/api/findmestill/mailbox/attachments", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${thread.guestWriteCapability}`,
            },
            body: JSON.stringify({
              threadId: thread.threadId,
              ciphertextB64: b64(enc.ciphertext),
              sha256: digest,
            }),
          });
          if (!upRes.ok) {
            setError(labels.attachmentsLocked);
            return;
          }
          const uploaded = (await upRes.json()) as { attachmentId: string };
          files.push({
            blob: uploaded.attachmentId,
            key: enc.key,
            iv: enc.iv,
            name: pendingAttachment.name,
            type: pendingAttachment.type,
            size: pendingAttachment.bytes.length,
            alt: pendingAttachment.name,
          });
        }

        const context = {
          groupId: thread.threadId,
          identity: {
            userId: thread.guestUserId,
            deviceId: thread.guestDeviceId,
            privateKey: thread.guestPrivateKeyB64,
            publicKey: thread.guestPublicKeyB64,
          },
          directory: thread.directory,
          entitled: thread.directory.map((d) => d.deviceId),
          serverEpoch: thread.mlsEpoch,
        };
        const sealed = await sealPayload(
          thread.threadId,
          text,
          { deviceId: thread.guestDeviceId, signKey: unb64(thread.guestPrivateKeyB64) },
          files,
        );
        const fTag = await frankTag(unb64(sealed.fk), thread.threadId, thread.guestUserId, text);
        const encrypted = await openMls<NativeGroupResult>({
          op: "encrypt",
          context,
          state: thread.mlsState,
          message: b64(sealed.bytes),
        });
        if (!encrypted.message) {
          setError(labels.failed);
          return;
        }
        const clientMessageId = crypto.randomUUID();
        const paddedCiphertext = encodeBase64Url(padEnvelopePayload(unb64(encrypted.message)));
        const res = await fetch("/api/findmestill/mailbox/envelopes", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${thread.guestWriteCapability}`,
          },
          body: JSON.stringify({
            threadId: thread.threadId,
            clientMessageId,
            kind: "application",
            mlsEpoch: encrypted.epoch,
            paddedCiphertext,
            frankTag: fTag,
          }),
        });
        if (!res.ok) {
          setError(labels.failed);
          return;
        }
        const receipt = (await res.json()) as { seq: number; state: "sent" | "delivered" };
        const next: PersistedThread = {
          ...thread,
          mlsState: encrypted.state,
          mlsEpoch: encrypted.epoch,
          messages: [
            ...thread.messages,
            {
              id: clientMessageId,
              seq: receipt.seq,
              sender: "guest",
              body: text,
              files: files.length > 0 ? files : undefined,
              state: receipt.state,
              createdAt: new Date().toISOString(),
            },
          ],
        };
        savePersistedThread(next);
        setThread(next);
        setDraft("");
        setPendingAttachment(null);
      }
    } catch {
      setError(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNudge(enabled: boolean) {
    if (!thread) return;
    setBusy(true);
    setError(null);
    setStatusNotice(null);
    try {
      const res = await fetch("/api/findmestill/mailbox/nudge", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${thread.guestWriteCapability}`,
        },
        body: JSON.stringify({
          threadId: thread.threadId,
          enabled,
          ...(enabled ? { email: nudgeEmail.trim() } : { email: null }),
        }),
      });
      if (!res.ok) {
        setError(labels.failed);
        return;
      }
      setNudgeEnabled(enabled);
      if (!enabled) setNudgeEmail("");
      setStatusNotice(labels.nudgeSaved);
    } catch {
      setError(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateVaultBackup() {
    if (!thread) return;
    setBusy(true);
    setError(null);
    try {
      const cutoff = Date.now() - 30 * 86_400_000;
      const history = vaultPolicy === "none"
        ? []
        : thread.messages
            .filter((m) => vaultPolicy === "all" || Date.parse(m.createdAt) >= cutoff)
            .map((m) => ({
              threadId: thread.threadId,
              id: m.id,
              seq: m.seq,
              sender: m.sender,
              body: m.body,
              createdAt: m.createdAt,
            }));

      const { file, code } = await exportRecoveryVault({
        v: 1,
        createdAt: Math.floor(Date.now() / 1_000),
        historyPolicy: vaultPolicy,
        pins: [],
        threads: [
          {
            threadId: thread.threadId,
            identity: thread.identity,
            guestUserId: thread.guestUserId,
            guestDeviceId: thread.guestDeviceId,
            guestPrivateKeyB64: thread.guestPrivateKeyB64,
            guestPublicKeyB64: thread.guestPublicKeyB64,
            guestWriteCapability: thread.guestWriteCapability,
            guestReadCapability: thread.guestReadCapability,
            mlsState: thread.mlsState,
            mlsEpoch: thread.mlsEpoch,
            cursor: thread.cursor,
            directory: thread.directory,
          },
        ],
        history,
      });

      const vaultToken = randomOpaqueToken();
      const putRes = await fetch("/api/findmestill/vault", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${vaultToken}`,
        },
        body: JSON.stringify({ ciphertextB64: b64(file) }),
      });
      if (!putRes.ok || !code) {
        setError(labels.failed);
        return;
      }
      setVaultBundleOut(`${vaultToken}.${code}`);
    } catch {
      setError(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreVault() {
    const raw = vaultRestoreInput.trim();
    const dot = raw.indexOf(".");
    if (dot <= 0) {
      setError(labels.failed);
      return;
    }
    const vaultToken = raw.slice(0, dot);
    const code = raw.slice(dot + 1);
    setBusy(true);
    setError(null);
    setStatusNotice(null);
    try {
      const res = await fetch("/api/findmestill/vault", {
        headers: { Authorization: `Bearer ${vaultToken}` },
        cache: "no-store",
      });
      if (!res.ok) {
        setError(labels.failed);
        return;
      }
      const data = (await res.json()) as { ciphertextB64: string };
      const payload = await importRecoveryVault(unb64(data.ciphertextB64), { code });
      const saved = payload.threads.find((t) => t.identity === identity);
      if (
        !saved
        || !saved.guestUserId
        || !saved.guestDeviceId
        || !saved.guestPrivateKeyB64
        || !saved.guestPublicKeyB64
        || !saved.guestWriteCapability
        || !saved.guestReadCapability
        || !saved.mlsState
      ) {
        setError(labels.failed);
        return;
      }
      const restored: PersistedThread = {
        version: 1,
        identity,
        threadId: saved.threadId,
        guestUserId: saved.guestUserId,
        guestDeviceId: saved.guestDeviceId,
        guestPrivateKeyB64: saved.guestPrivateKeyB64,
        guestPublicKeyB64: saved.guestPublicKeyB64,
        guestWriteCapability: saved.guestWriteCapability,
        guestReadCapability: saved.guestReadCapability,
        mlsState: saved.mlsState,
        mlsEpoch: saved.mlsEpoch ?? 1,
        cursor: saved.cursor ?? 0,
        directory: saved.directory ?? [],
        messages: payload.history
          .filter((h) => h.threadId === saved.threadId)
          .map((h) => ({
            id: h.id,
            seq: h.seq,
            sender: h.sender,
            body: h.body,
            state: "delivered" as const,
            createdAt: h.createdAt,
          })),
      };
      savePersistedThread(restored);
      setThread(restored);
      setVaultRestoreInput("");
      setStatusNotice(labels.vaultRestored);
    } catch {
      setError(labels.failed);
    } finally {
      setBusy(false);
    }
  }

  async function handleStartCall(media: "voice" | "video") {
    if (!thread || busy) return;
    setBusy(true);
    setError(null);
    try {
      const seatRes = await transportFetch("/api/findmestill/mailbox/call-seat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${thread.guestWriteCapability}`,
        },
        body: JSON.stringify({ threadId: thread.threadId }),
      });
      if (!seatRes.ok) {
        setError(labels.call.failed);
        return;
      }
      const seat = (await seatRes.json()) as { url: string; token: string; room: string };
      const mediaKey = b64(crypto.getRandomValues(new Uint8Array(32)));
      const inviteBody = encodeStructuredCard({
        kind: "call-invite",
        room: seat.room,
        mediaKey,
        generation: 1,
        media,
      });

      const sealed = await sealPayload(thread.threadId, inviteBody, {
        deviceId: thread.guestDeviceId,
        signKey: unb64(thread.guestPrivateKeyB64),
      });
      const encrypted = await openMls<NativeGroupResult>({
        op: "encrypt",
        context: {
          groupId: thread.threadId,
          identity: {
            userId: thread.guestUserId,
            deviceId: thread.guestDeviceId,
            privateKey: thread.guestPrivateKeyB64,
            publicKey: thread.guestPublicKeyB64,
          },
          directory: thread.directory,
          entitled: thread.directory.map((d) => d.deviceId),
          serverEpoch: thread.mlsEpoch,
        },
        state: thread.mlsState,
        message: b64(sealed.bytes),
      });
      if (!encrypted.message) {
        setError(labels.call.failed);
        return;
      }
      const clientMessageId = crypto.randomUUID();
      const sendRes = await transportFetch("/api/findmestill/mailbox/envelopes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${thread.guestWriteCapability}`,
        },
        body: JSON.stringify({
          threadId: thread.threadId,
          clientMessageId,
          kind: "application",
          mlsEpoch: encrypted.epoch,
          paddedCiphertext: encodeBase64Url(padEnvelopePayload(unb64(encrypted.message))),
        }),
      });
      if (!sendRes.ok) {
        setError(labels.call.failed);
        return;
      }
      const receipt = (await sendRes.json()) as { seq: number; state: "sent" | "delivered" };
      const next: PersistedThread = {
        ...thread,
        mlsState: encrypted.state,
        mlsEpoch: encrypted.epoch,
        messages: [
          ...thread.messages,
          {
            id: clientMessageId,
            seq: receipt.seq,
            sender: "guest",
            body: inviteBody,
            state: receipt.state,
            createdAt: new Date().toISOString(),
          },
        ],
      };
      savePersistedThread(next);
      setThread(next);
      setActiveCall({ url: seat.url, token: seat.token, room: seat.room, mediaKey, media });
    } catch {
      setError(labels.call.failed);
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinCallInvite(card: PrivateCallInviteCard) {
    if (!thread || busy) return;
    setBusy(true);
    setError(null);
    try {
      const seatRes = await transportFetch("/api/findmestill/mailbox/call-seat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${thread.guestWriteCapability}`,
        },
        body: JSON.stringify({ threadId: thread.threadId, room: card.room }),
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

  async function handleCopyReturnLink() {
    if (!thread || typeof window === "undefined") return;
    const payload = encodeBase64Url(new TextEncoder().encode(JSON.stringify(thread)));
    const url = `${window.location.origin}${window.location.pathname}#fms-thread=${payload}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3_000);
    } catch {
      setCopied(false);
    }
  }

  const stateLabel = (state: StoredMessage["state"]) => {
    if (state === "delivered") return labels.delivered;
    if (state === "sent") return labels.sent;
    if (state === "sending") return labels.sending;
    return labels.failed;
  };

  return (
    <section className="mx-auto grid max-w-2xl gap-5 py-8 px-4">
      <header className="grid gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-ink">{labels.title}</h1>
          <span className="rounded-full border border-rule bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-ink">
            {labels.verifiedBadge}
          </span>
          {useOhttp && ohttpConfig && (
            <span className="rounded-full border border-accent bg-surface px-2.5 py-0.5 text-xs font-medium text-ink">
              {labels.ohttpActive}
            </span>
          )}
        </div>
        <p className="text-sm text-ink-muted">{labels.subtitle}</p>
        {ohttpConfig && (
          <label className="mt-1 inline-flex items-center gap-2 text-xs text-ink-muted">
            <input
              type="checkbox"
              checked={useOhttp}
              onChange={(e) => setUseOhttp(e.target.checked)}
            />
            <span>{labels.ohttpToggle}</span>
          </label>
        )}
      </header>

      {activeCall && (
        <PrivateCallPanel
          call={activeCall}
          labels={labels.call}
          onLeave={() => setActiveCall(null)}
        />
      )}

      <div className="grid gap-3 rounded-xl border border-rule bg-surface p-5">
        {!thread || thread.messages.length === 0 ? (
          <p className="text-sm text-ink-muted">{labels.emptyPrompt}</p>
        ) : (
          <ul className="grid gap-3">
            {thread.messages.map((msg) => {
              const card = decodeStructuredCard(msg.body);
              return (
                <li
                  key={msg.id}
                  className={
                    msg.sender === "guest"
                      ? "ms-auto max-w-[85%] rounded-xl bg-accent px-4 py-2.5 text-sm text-on-accent"
                      : "me-auto max-w-[85%] rounded-xl border border-rule bg-surface-muted px-4 py-2.5 text-sm text-ink"
                  }
                >
                  <p className="text-xs opacity-75">
                    {msg.sender === "guest" ? labels.you : businessName}
                  </p>
                  {card?.kind === "booking-offer" ? (
                    <div className="mt-1 grid gap-1 rounded-lg border border-rule bg-surface p-3 text-ink">
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        {labels.bookingOfferHeading}
                      </p>
                      <p className="font-semibold">{card.title}</p>
                      <p className="text-xs text-ink-muted">
                        {card.calendarName} · {card.durationMin}
                      </p>
                      {card.note && <p className="text-xs">{card.note}</p>}
                      <a
                        href={card.bookingUrl}
                        rel="noopener noreferrer"
                        target="_blank"
                        className="mt-1 inline-block text-xs font-medium underline"
                      >
                        {labels.bookingOfferOpen}
                      </a>
                    </div>
                  ) : card?.kind === "call-invite" ? (
                    <div className="mt-1 grid gap-1.5 rounded-lg border border-rule bg-surface p-3 text-ink">
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        {labels.callInviteHeading}
                      </p>
                      <div>
                        <Button
                          type="button"
                          variant="quiet"
                          disabled={busy}
                          onClick={() => { void handleJoinCallInvite(card); }}
                        >
                          {labels.joinCall}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    msg.body && <p className="mt-0.5 whitespace-pre-wrap break-words">{msg.body}</p>
                  )}
                  {msg.files && msg.files.length > 0 && (
                    <div className="mt-2 grid gap-2">
                      {msg.files.map((file) => {
                        const unlocked = decryptedUrls[file.blob];
                        return (
                          <div key={file.blob} className="rounded-md border border-rule bg-surface p-2 text-ink">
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
                  {msg.sender === "guest" && (
                    <p className="mt-1 text-end text-[11px] opacity-80">{stateLabel(msg.state)}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {statusNotice && (
          <p role="status" className="text-sm text-ink">
            {statusNotice}
          </p>
        )}

        <form onSubmit={(event) => { void handleSend(event); }} className="grid gap-3 pt-2">
          <textarea
            aria-label={labels.placeholder}
            placeholder={labels.placeholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            maxLength={4000}
            required={!pendingAttachment}
            className="w-full rounded-md border border-rule-strong bg-field px-3 py-2 text-base text-ink"
          />

          {pendingAttachment && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rule bg-surface-muted px-3 py-1.5 text-xs text-ink">
              <span>
                {labels.pendingAttachment}: {pendingAttachment.name}
              </span>
              <Button type="button" variant="quiet" onClick={() => setPendingAttachment(null)}>
                {labels.removeAttachment}
              </Button>
            </div>
          )}

          {thread && (
            <div className="flex flex-wrap items-center gap-2">
              {deskHasReplied ? (
                <>
                  <Button
                    type="button"
                    variant="quiet"
                    disabled={busy}
                    onClick={() => { void handleToggleVoiceRecording(); }}
                  >
                    {recording ? labels.stopVoice : labels.recordVoice}
                  </Button>
                  <label className="cursor-pointer rounded-md border border-rule px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted">
                    {labels.attachFile}
                    <input
                      type="file"
                      accept="image/*,audio/*,application/pdf"
                      className="sr-only"
                      onChange={(e) => { void handleFileSelect(e); }}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="quiet"
                    disabled={busy}
                    onClick={() => { void handleStartCall("voice"); }}
                  >
                    {labels.startVoiceCall}
                  </Button>
                  <Button
                    type="button"
                    variant="quiet"
                    disabled={busy}
                    onClick={() => { void handleStartCall("video"); }}
                  >
                    {labels.startVideoCall}
                  </Button>
                </>
              ) : (
                <p className="text-xs text-ink-muted">{labels.attachmentsLocked}</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="submit" disabled={busy || (draft.trim().length === 0 && !pendingAttachment)}>
              {busy ? labels.sending : labels.send}
            </Button>
            {thread && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="quiet" onClick={() => void pollReplies(thread)}>
                  {labels.refreshReplies}
                </Button>
                <Button type="button" variant="quiet" onClick={() => void handleCopyReturnLink()}>
                  {copied ? labels.copiedReturnLink : labels.copyReturnLink}
                </Button>
              </div>
            )}
          </div>
        </form>
      </div>

      {thread && (
        <details className="rounded-xl border border-rule bg-surface p-4 text-sm">
          <summary className="cursor-pointer font-medium text-ink">{labels.nudgeSummary}</summary>
          <p className="mt-2 text-xs text-ink-muted">{labels.nudgeHint}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Input
              type="email"
              dir="ltr"
              placeholder={labels.nudgeEmailPlaceholder}
              value={nudgeEmail}
              onChange={(e) => setNudgeEmail(e.target.value)}
              className="max-w-xs"
            />
            <Button
              type="button"
              disabled={busy || !nudgeEmail.trim()}
              onClick={() => { void handleSaveNudge(true); }}
            >
              {labels.nudgeEnable}
            </Button>
            {nudgeEnabled && (
              <Button
                type="button"
                variant="quiet"
                disabled={busy}
                onClick={() => { void handleSaveNudge(false); }}
              >
                {labels.nudgeDisable}
              </Button>
            )}
          </div>
        </details>
      )}

      <details className="rounded-xl border border-rule bg-surface p-4 text-sm">
        <summary className="cursor-pointer font-medium text-ink">{labels.vaultSummary}</summary>
        <p className="mt-2 text-xs text-ink-muted">{labels.vaultHint}</p>
        {thread && (
          <div className="mt-3 grid gap-2">
            <Select
              value={vaultPolicy}
              onChange={(e) => setVaultPolicy(e.target.value as VaultHistoryPolicy)}
            >
              <option value="none">{labels.vaultHistoryNone}</option>
              <option value="30d">{labels.vaultHistory30d}</option>
              <option value="all">{labels.vaultHistoryAll}</option>
            </Select>
            <div>
              <Button type="button" variant="quiet" disabled={busy} onClick={() => { void handleCreateVaultBackup(); }}>
                {labels.vaultCreate}
              </Button>
            </div>
            {vaultBundleOut && (
              <div className="grid gap-1">
                <p className="text-xs font-medium text-ink">{labels.vaultBundleLabel}</p>
                <Input dir="ltr" readOnly value={vaultBundleOut} />
              </div>
            )}
          </div>
        )}
        <div className="mt-3 grid gap-2 border-t border-rule pt-3">
          <p className="text-xs font-medium text-ink">{labels.vaultRestoreLabel}</p>
          <Input
            dir="ltr"
            value={vaultRestoreInput}
            onChange={(e) => setVaultRestoreInput(e.target.value)}
          />
          <div>
            <Button
              type="button"
              variant="quiet"
              disabled={busy || !vaultRestoreInput.trim()}
              onClick={() => { void handleRestoreVault(); }}
            >
              {labels.vaultRestoreButton}
            </Button>
          </div>
        </div>
      </details>

      <p className="text-xs text-ink-muted">{labels.storageNotice}</p>
    </section>
  );
}

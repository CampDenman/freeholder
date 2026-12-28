// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { openMls } from "@/modules/members/e2ee/crypto";
import {
  b64,
  frankTag,
  openPayload,
  sealPayload,
  unb64,
} from "@/modules/members/e2ee/wire";
import {
  base64UrlToBase64,
  decodeBase64Url,
  encodeBase64Url,
  padEnvelopePayload,
  unpadEnvelopePayload,
  verifyDeskDeviceAuthorization,
} from "@/core/findmestill/desk-authority";
import { Button } from "@/ui/primitives";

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
}

interface StoredMessage {
  id: string;
  seq?: number;
  sender: "guest" | "desk";
  body: string;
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

function storageKey(identity: string): string {
  return `findmestill:guest-thread:v1:${identity}`;
}

function loadPersistedThread(identity: string): PersistedThread | null {
  if (typeof window === "undefined") return null;
  try {
    // Allow restoring a handoff link whose state lives strictly in the URL fragment (never sent to server).
    const hash = window.location.hash;
    if (hash.startsWith("#fms-thread=")) {
      const encoded = hash.slice("#fms-thread=".length);
      const bytes = decodeBase64Url(encoded, 250_000);
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as PersistedThread;
      if (parsed?.version === 1 && parsed.identity === identity && parsed.threadId) {
        window.localStorage.setItem(storageKey(identity), JSON.stringify(parsed));
        window.history.replaceState(null, "", window.location.pathname);
        return parsed;
      }
    }
    const raw = window.localStorage.getItem(storageKey(identity));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedThread;
    return parsed?.version === 1 && parsed.identity === identity ? parsed : null;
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
  const [copied, setCopied] = useState(false);
  const pollingRef = useRef(false);

  useEffect(() => {
    const existing = loadPersistedThread(identity);
    if (existing) setThread(existing);
  }, [identity]);

  const pollReplies = useCallback(async (current: PersistedThread) => {
    if (pollingRef.current) return;
    pollingRef.current = true;
    try {
      const response = await fetch(
        `/api/findmestill/mailbox/envelopes?threadId=${encodeURIComponent(current.threadId)}&after=${current.cursor}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${current.guestReadCapability}` },
          cache: "no-store",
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
  }, []);

  useEffect(() => {
    if (!thread) return;
    void pollReplies(thread);
    const timer = window.setInterval(() => void pollReplies(thread), 12_000);
    return () => window.clearInterval(timer);
  }, [thread, pollReplies]);

  async function handleSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!thread) {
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
        const sealed = await sealPayload(thread.threadId, text, {
          deviceId: thread.guestDeviceId,
          signKey: unb64(thread.guestPrivateKeyB64),
        });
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
              state: receipt.state,
              createdAt: new Date().toISOString(),
            },
          ],
        };
        savePersistedThread(next);
        setThread(next);
        setDraft("");
      }
    } catch {
      setError(labels.failed);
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
        </div>
        <p className="text-sm text-ink-muted">{labels.subtitle}</p>
      </header>

      <div className="grid gap-3 rounded-xl border border-rule bg-surface p-5">
        {!thread || thread.messages.length === 0 ? (
          <p className="text-sm text-ink-muted">{labels.emptyPrompt}</p>
        ) : (
          <ul className="grid gap-3">
            {thread.messages.map((msg) => (
              <li
                key={msg.id}
                className={
                  msg.sender === "guest"
                    ? "ml-auto max-w-[85%] rounded-xl bg-accent px-4 py-2.5 text-sm text-on-accent"
                    : "mr-auto max-w-[85%] rounded-xl border border-rule bg-surface-muted px-4 py-2.5 text-sm text-ink"
                }
              >
                <p className="text-xs opacity-75">
                  {msg.sender === "guest" ? labels.you : businessName}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-words">{msg.body}</p>
                {msg.sender === "guest" && (
                  <p className="mt-1 text-right text-[11px] opacity-80">{stateLabel(msg.state)}</p>
                )}
              </li>
            ))}
          </ul>
        )}

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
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
            required
            className="w-full rounded-md border border-rule-strong bg-field px-3 py-2 text-base text-ink"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="submit" disabled={busy || draft.trim().length === 0}>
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

      <p className="text-xs text-ink-muted">{labels.storageNotice}</p>
    </section>
  );
}

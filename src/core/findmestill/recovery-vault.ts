// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Browser- and server-safe implementation of FindMeStill Encrypted Recovery Vault v1
// (`findmestill.recovery-vault.v1`): AAD-bound AES-256-GCM backup keyed by either an
// unsynced `fmsvault1-...` recovery code or a 32-byte WebAuthn Passkey PRF output.

import { decodeBase64Url, encodeBase64Url } from "./desk-authority";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export const VAULT_MAGIC_TEXT = "findmestill.recovery-vault.v1\n";
const magic = encoder.encode(VAULT_MAGIC_TEXT);
const prfSalt = encoder.encode("findmestill.recovery-vault.v1.prf-salt");
const prfInfo = encoder.encode("findmestill.recovery-vault.v1.aes256gcm");
const ivBytes = 12;
const tagBytes = 16;

export const MAX_VAULT_BYTES = 4 * 1024 * 1024;
export const ALLOWED_HISTORY_POLICIES = ["none", "30d", "all"] as const;
export type VaultHistoryPolicy = (typeof ALLOWED_HISTORY_POLICIES)[number];

export interface VaultThreadRecord {
  threadId: string;
  identity: string;
  guestUserId?: string;
  guestDeviceId?: string;
  guestPrivateKeyB64?: string;
  guestPublicKeyB64?: string;
  guestWriteCapability?: string;
  guestReadCapability?: string;
  mlsState?: string;
  mlsEpoch?: number;
  cursor?: number;
  directory?: { userId: string; deviceId: string; signatureKey: string }[];
  excludeHistory?: boolean;
}

export interface VaultHistoryEntry {
  threadId: string;
  id: string;
  seq?: number;
  sender: "guest" | "desk";
  body: string;
  createdAt: string;
}

export interface RecoveryVaultPayload {
  v: 1;
  createdAt: number;
  historyPolicy: VaultHistoryPolicy;
  pins: [string, string][];
  threads: VaultThreadRecord[];
  history: VaultHistoryEntry[];
}

export class RecoveryVaultError extends Error {
  readonly code: string;
  constructor(code: string, message = code) {
    super(message);
    this.name = "RecoveryVaultError";
    this.code = code;
  }
}

function need(condition: unknown, code = "invalid_vault", message = code): asserts condition {
  if (!condition) throw new RecoveryVaultError(code, message);
}

const contactIdPattern = /^fms1-[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

function codeFor(bytes: Uint8Array): string {
  return `fmsvault1-${encodeBase64Url(bytes)}`;
}

async function importCodeKey(code: string, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  need(
    typeof code === "string"
      && code.length === 53
      && /^fmsvault1-[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(code),
    "invalid_code",
    "Invalid vault recovery code",
  );
  const raw = decodeBase64Url(code.slice(10), 43);
  try {
    need(raw.length === 32 && codeFor(raw) === code, "invalid_code", "Invalid vault recovery code");
    return await crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, [usage]);
  } finally {
    raw.fill(0);
  }
}

export async function derivePrfVaultKey(
  prfOutput: Uint8Array,
  usage: "encrypt" | "decrypt",
): Promise<CryptoKey> {
  need(prfOutput instanceof Uint8Array && prfOutput.length === 32, "invalid_prf", "Passkey PRF output must be 32 bytes");
  const ikm = await crypto.subtle.importKey("raw", prfOutput as BufferSource, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: prfSalt as BufferSource, info: prfInfo as BufferSource },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

function validateVaultPayload(payload: unknown): RecoveryVaultPayload {
  need(payload && typeof payload === "object" && !Array.isArray(payload), "invalid_vault");
  const p = payload as Partial<RecoveryVaultPayload>;
  need(p.v === 1, "invalid_vault");
  need(typeof p.createdAt === "number" && Number.isSafeInteger(p.createdAt) && p.createdAt >= 1, "invalid_vault");
  need(
    typeof p.historyPolicy === "string"
      && (ALLOWED_HISTORY_POLICIES as readonly string[]).includes(p.historyPolicy),
    "invalid_policy",
  );
  need(Array.isArray(p.pins), "invalid_vault");
  need(Array.isArray(p.threads), "invalid_vault");
  need(Array.isArray(p.history), "invalid_vault");

  const seenPins = new Set<string>();
  for (const entry of p.pins) {
    need(
      Array.isArray(entry)
        && entry.length === 2
        && typeof entry[0] === "string"
        && contactIdPattern.test(entry[0])
        && typeof entry[1] === "string"
        && entry[1].length > 0
        && !seenPins.has(entry[0]),
      "invalid_pin",
    );
    seenPins.add(entry[0]);
  }

  const excludedThreads = new Set<string>();
  for (const t of p.threads) {
    need(
      t && typeof t === "object" && typeof t.threadId === "string" && typeof t.identity === "string",
      "invalid_thread",
    );
    if (t.excludeHistory === true) excludedThreads.add(t.threadId);
  }

  if (p.historyPolicy === "none") {
    need(p.history.length === 0, "history_policy_violation");
  } else {
    for (const item of p.history) {
      need(item && typeof item === "object" && typeof item.threadId === "string", "invalid_history");
      need(!excludedThreads.has(item.threadId), "history_policy_violation");
    }
  }
  return p as RecoveryVaultPayload;
}

export function hasVaultHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length > magic.length + ivBytes + tagBytes
    && bytes.length <= MAX_VAULT_BYTES
    && magic.every((byte, idx) => byte === bytes[idx])
  );
}

export async function exportRecoveryVault(
  payload: RecoveryVaultPayload,
  options: { prfOutput?: Uint8Array } = {},
): Promise<{ file: Uint8Array; code: string | null }> {
  const valid = validateVaultPayload(payload);
  const plain = encoder.encode(JSON.stringify(valid));
  try {
    need(plain.length + magic.length + ivBytes + tagBytes <= MAX_VAULT_BYTES, "vault_too_large");
    let key: CryptoKey;
    let code: string | null = null;
    if (options.prfOutput !== undefined) {
      key = await derivePrfVaultKey(options.prfOutput, "encrypt");
    } else {
      const raw = crypto.getRandomValues(new Uint8Array(32));
      try {
        code = codeFor(raw);
        key = await crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt"]);
      } finally {
        raw.fill(0);
      }
    }
    const iv = crypto.getRandomValues(new Uint8Array(ivBytes));
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv as BufferSource, additionalData: magic as BufferSource },
      key,
      plain,
    );
    const file = new Uint8Array(magic.length + iv.length + encrypted.byteLength);
    file.set(magic);
    file.set(iv, magic.length);
    file.set(new Uint8Array(encrypted), magic.length + iv.length);
    return { file, code };
  } finally {
    plain.fill(0);
  }
}

export async function importRecoveryVault(
  file: Uint8Array,
  options: { code?: string; prfOutput?: Uint8Array },
): Promise<RecoveryVaultPayload> {
  need(file instanceof Uint8Array && hasVaultHeader(file), "invalid_vault");
  need((options.code !== undefined) !== (options.prfOutput !== undefined), "invalid_credentials");
  const key = options.prfOutput !== undefined
    ? await derivePrfVaultKey(options.prfOutput, "decrypt")
    : await importCodeKey(options.code!, "decrypt");
  const offset = magic.length + ivBytes;
  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: file.subarray(magic.length, offset) as BufferSource,
        additionalData: magic as BufferSource,
      },
      key,
      file.subarray(offset) as BufferSource,
    );
  } catch {
    throw new RecoveryVaultError("invalid_vault", "Could not decrypt recovery vault");
  }
  const plain = new Uint8Array(decrypted);
  try {
    let parsed: unknown;
    try {
      parsed = JSON.parse(decoder.decode(plain));
    } catch {
      throw new RecoveryVaultError("invalid_vault", "Invalid recovery vault payload");
    }
    return validateVaultPayload(parsed);
  } finally {
    plain.fill(0);
  }
}

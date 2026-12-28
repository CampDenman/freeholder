// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Browser- and server-safe implementation of FindMeStill Discovery v1.1:
// root-signed governance chain (`findmestill-id-v1`) + unbounded operational-key
// locator records (`findmestill-loc-v1`). Uses standard Web Crypto only.

import {
  decodeBase64Url,
  deriveContactId,
  encodeBase64Url,
  type Ed25519Jwk,
} from "./desk-authority";

export const GOVERNANCE_PROFILE = "findmestill-id-v1" as const;
export const LOCATOR_PROFILE = "findmestill-loc-v1" as const;
export const MAX_CARD_BYTES = 4_090;
export const MAX_GOVERNANCE_RECORDS = 64;
export const MAX_LOCATOR_LIFETIME = 366 * 86_400;
export const MAX_DELEGATION_LIFETIME = 400 * 86_400;
export const MIN_RECOVERY_DELAY_SECONDS = 86_400;
export const CLOCK_SKEW_SECONDS = 300;
export const ALLOWED_DELEGATION_SCOPES = ["desk.device", "move", "renew", "transport"] as const;
export const ALLOWED_ENDPOINT_KEYS = ["bundle", "calls", "mailbox"] as const;

export type DelegationScope = (typeof ALLOWED_DELEGATION_SCOPES)[number];
export type EndpointKey = (typeof ALLOWED_ENDPOINT_KEYS)[number];
export type GovernanceKind = "genesis" | "delegate" | "revoke" | "pq-commit" | "recovery-policy";

export interface DelegateDetails {
  expiresAt: number;
  notBefore: number;
  opKey: string;
  scopes: DelegationScope[];
}

export interface RevokeDetails {
  delegationDigest: string;
}

export interface PqCommitDetails {
  alg: "ML-DSA-65";
  publicKeySha256: string;
}

export interface RecoveryPolicyDetails {
  delaySeconds: number;
  guardians: string[];
  threshold: number;
}

export type GovernanceDetails =
  | Record<string, never>
  | DelegateDetails
  | RevokeDetails
  | PqCommitDetails
  | RecoveryPolicyDetails;

export interface VerifiedGovernanceEvent {
  profile: typeof GOVERNANCE_PROFILE;
  identity: string;
  rootPublicKey: Ed25519Jwk;
  revision: number;
  previousDigest: string | null;
  issuedAt: number;
  kind: GovernanceKind;
  details: GovernanceDetails;
  compactJws: string;
  digest: string;
}

export interface ActiveDelegation {
  digest: string;
  opKey: string;
  scopes: DelegationScope[];
  notBefore: number;
  expiresAt: number;
}

export interface VerifiedGovernanceState {
  identity: string;
  rootPublicKey: Ed25519Jwk;
  events: VerifiedGovernanceEvent[];
  head: VerifiedGovernanceEvent;
  activeDelegations: Map<string, ActiveDelegation>;
  revokedDelegations: Set<string>;
  pqCommit: PqCommitDetails | null;
  recoveryPolicy: RecoveryPolicyDetails | null;
}

export interface VerifiedLocatorRecord {
  profile: typeof LOCATOR_PROFILE;
  identity: string;
  delegationDigest: string | null;
  signedByRoot: boolean;
  signerScopes: DelegationScope[];
  sequence: number;
  issuedAt: number;
  expiresAt: number;
  primary: string;
  backups: string[];
  endpoints: Partial<Record<EndpointKey, string>>;
  previousPrimary: string | null;
  compactJws: string;
  digest: string;
}

export interface DiscoveryV11Bundle {
  idChain: readonly string[];
  locator: string;
}

export class DiscoveryV11Error extends Error {
  readonly code: string;
  constructor(code: string, message = code) {
    super(message);
    this.name = "DiscoveryV11Error";
    this.code = code;
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const contactIdPattern = /^fms1-[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
const idHeaderSegment = encodeBase64Url(encoder.encode(`{"alg":"Ed25519","typ":"${GOVERNANCE_PROFILE}"}`));
const locHeaderSegment = encodeBase64Url(encoder.encode(`{"alg":"Ed25519","typ":"${LOCATOR_PROFILE}"}`));

function need(condition: unknown, code = "invalid_card"): asserts condition {
  if (!condition) throw new DiscoveryV11Error(code);
}

function validateClock(now: number): number {
  need(Number.isSafeInteger(now) && now >= 1, "invalid_clock");
  return now;
}

function validateContactId(value: unknown): string {
  need(typeof value === "string" && contactIdPattern.test(value), "invalid_id");
  return value;
}

function validateLocator(value: unknown): string {
  need(typeof value === "string" && value.length > 0 && value.length <= 768, "invalid_locator");
  const match = /^https:\/\/([a-z0-9.-]+)(?::([1-9][0-9]{0,4}))?(\/[A-Za-z0-9_.~/-]*)$/.exec(value);
  const host = match?.[1];
  const port = match?.[2];
  const path = match?.[3];
  need(host && path, "invalid_locator");
  const labels = host.split(".");
  need(
    host.length <= 253
      && labels.length >= 2
      && !host.endsWith(".localhost")
      && labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
      && /^[a-z]/.test(labels.at(-1) ?? "")
      && (!port || (port !== "443" && Number(port) <= 65_535))
      && !path.includes("//")
      && !path.split("/").some((segment) => segment === "." || segment === "..")
      && URL.canParse(value)
      && new URL(value).href === value,
    "invalid_locator",
  );
  return value;
}

async function sha256B64Url(text: string): Promise<string> {
  return encodeBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))));
}

function canonicalRootJwk(jwk: unknown): Ed25519Jwk {
  need(jwk && typeof jwk === "object" && !Array.isArray(jwk) && Object.keys(jwk).length === 3);
  const record = jwk as { crv?: unknown; kty?: unknown; x?: unknown };
  need(record.crv === "Ed25519" && record.kty === "OKP" && typeof record.x === "string");
  need(decodeBase64Url(record.x, 43).length === 32);
  return { crv: "Ed25519", kty: "OKP", x: record.x };
}

function validateDigest(value: unknown): string {
  need(typeof value === "string" && value.length === 43 && decodeBase64Url(value, 43).length === 32);
  return value;
}

function validateDelegationScopes(scopes: unknown): DelegationScope[] {
  need(
    Array.isArray(scopes) && scopes.length >= 1 && scopes.length <= ALLOWED_DELEGATION_SCOPES.length,
    "invalid_scope",
  );
  const seen = new Set<string>();
  const checked: DelegationScope[] = [];
  for (const s of scopes as unknown[]) {
    need(
      typeof s === "string"
        && (ALLOWED_DELEGATION_SCOPES as readonly string[]).includes(s)
        && !seen.has(s),
      "invalid_scope",
    );
    seen.add(s);
    checked.push(s as DelegationScope);
  }
  const sorted = [...checked].sort();
  need(checked.every((s, i) => s === sorted[i]), "invalid_scope");
  return sorted;
}

function canonicalizeDetails(kind: unknown, details: unknown): { kind: GovernanceKind; details: GovernanceDetails } {
  need(details && typeof details === "object" && !Array.isArray(details));
  const record = details as Record<string, unknown>;
  if (kind === "genesis") {
    need(Object.keys(record).length === 0);
    return { kind: "genesis", details: {} };
  }
  if (kind === "delegate") {
    const keys = Object.keys(record).sort();
    need(keys.length === 4 && keys.join(",") === "expiresAt,notBefore,opKey,scopes");
    const { expiresAt, notBefore, opKey, scopes } = record;
    need(typeof notBefore === "number" && Number.isSafeInteger(notBefore) && notBefore >= 1);
    need(
      typeof expiresAt === "number"
        && Number.isSafeInteger(expiresAt)
        && expiresAt > notBefore
        && expiresAt - notBefore <= MAX_DELEGATION_LIFETIME,
      "invalid_lifetime",
    );
    return {
      kind: "delegate",
      details: {
        expiresAt,
        notBefore,
        opKey: validateDigest(opKey),
        scopes: validateDelegationScopes(scopes),
      },
    };
  }
  if (kind === "revoke") {
    const keys = Object.keys(record);
    need(keys.length === 1 && keys[0] === "delegationDigest");
    return { kind: "revoke", details: { delegationDigest: validateDigest(record.delegationDigest) } };
  }
  if (kind === "pq-commit") {
    const keys = Object.keys(record).sort();
    need(keys.length === 2 && keys.join(",") === "alg,publicKeySha256");
    need(record.alg === "ML-DSA-65");
    return {
      kind: "pq-commit",
      details: { alg: "ML-DSA-65", publicKeySha256: validateDigest(record.publicKeySha256) },
    };
  }
  if (kind === "recovery-policy") {
    const keys = Object.keys(record).sort();
    need(keys.length === 3 && keys.join(",") === "delaySeconds,guardians,threshold");
    const { delaySeconds, guardians, threshold } = record;
    need(typeof delaySeconds === "number" && Number.isSafeInteger(delaySeconds) && delaySeconds >= MIN_RECOVERY_DELAY_SECONDS);
    need(Array.isArray(guardians) && guardians.length >= 1 && guardians.length <= 7);
    const seen = new Set<string>();
    const checked: string[] = [];
    for (const g of guardians as unknown[]) {
      const valid = validateContactId(g);
      need(!seen.has(valid));
      seen.add(valid);
      checked.push(valid);
    }
    need(typeof threshold === "number" && Number.isSafeInteger(threshold) && threshold >= 1 && threshold <= checked.length);
    return {
      kind: "recovery-policy",
      details: { delaySeconds, guardians: checked, threshold },
    };
  }
  throw new DiscoveryV11Error("invalid_card");
}

function canonicalizeEndpoints(endpoints: unknown): Partial<Record<EndpointKey, string>> {
  need(endpoints && typeof endpoints === "object" && !Array.isArray(endpoints));
  const record = endpoints as Record<string, unknown>;
  const keys = Object.keys(record);
  const sorted = [...keys].sort();
  need(keys.every((k, i) => k === sorted[i]));
  const out: Partial<Record<EndpointKey, string>> = {};
  for (const key of sorted) {
    need((ALLOWED_ENDPOINT_KEYS as readonly string[]).includes(key));
    out[key as EndpointKey] = validateLocator(record[key]);
  }
  return out;
}

export async function signGovernanceEvent(input: {
  rootPrivateKey: CryptoKey;
  rootPublicJwk: Ed25519Jwk;
  revision: number;
  previousJws?: string | null;
  issuedAt: number;
  kind: GovernanceKind;
  details?: GovernanceDetails;
}): Promise<string> {
  const jwk = canonicalRootJwk(input.rootPublicJwk);
  const identity = await deriveContactId(jwk);
  need(Number.isSafeInteger(input.revision) && input.revision >= 1 && input.revision <= MAX_GOVERNANCE_RECORDS);
  validateClock(input.issuedAt);
  const prev = input.previousJws ?? null;
  if (input.revision === 1) {
    need(prev === null && input.kind === "genesis");
  } else {
    need(typeof prev === "string" && prev.length > 0);
  }
  const previousDigest = prev === null ? null : await sha256B64Url(prev);
  const checked = canonicalizeDetails(input.kind, input.details ?? {});
  const payload = [
    GOVERNANCE_PROFILE,
    identity,
    jwk,
    input.revision,
    previousDigest,
    input.issuedAt,
    checked.kind,
    checked.details,
  ];
  const payloadSegment = encodeBase64Url(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${idHeaderSegment}.${payloadSegment}`;
  const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", input.rootPrivateKey, encoder.encode(signingInput)));
  need(sig.length === 64, "invalid_signature");
  const jws = `${signingInput}.${encodeBase64Url(sig)}`;
  need(jws.length <= MAX_CARD_BYTES);
  return jws;
}

export async function verifyGovernanceEvent(
  compactJws: string,
  expectedIdentity: string,
  now = Math.floor(Date.now() / 1_000),
): Promise<VerifiedGovernanceEvent> {
  validateContactId(expectedIdentity);
  validateClock(now);
  need(typeof compactJws === "string" && compactJws.length > 0 && compactJws.length <= MAX_CARD_BYTES);
  const parts = compactJws.split(".");
  need(parts.length === 3);
  const [header, payloadSeg, sigSeg] = parts as [string, string, string];
  need(header === idHeaderSegment);
  const signature = decodeBase64Url(sigSeg, 86);
  need(signature.length === 64);
  const raw = decodeBase64Url(payloadSeg, MAX_CARD_BYTES);
  let text: string;
  let fields: unknown;
  try {
    text = decoder.decode(raw);
    fields = JSON.parse(text);
  } catch {
    throw new DiscoveryV11Error("invalid_card");
  }
  need(Array.isArray(fields) && fields.length === 8);
  const [profile, identity, rawJwk, revision, previousDigest, issuedAt, kind, details] = fields as unknown[];
  need(profile === GOVERNANCE_PROFILE);
  const validId = validateContactId(identity);
  need(validId === expectedIdentity, "identity_mismatch");
  const rootPublicKey = canonicalRootJwk(rawJwk);
  need(typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 1 && revision <= MAX_GOVERNANCE_RECORDS);
  let validPrev: string | null = null;
  if (revision === 1) {
    need(previousDigest === null && kind === "genesis");
  } else {
    validPrev = validateDigest(previousDigest);
  }
  need(typeof issuedAt === "number" && Number.isSafeInteger(issuedAt) && issuedAt >= 1 && issuedAt <= now + CLOCK_SKEW_SECONDS, "future_card");
  const checked = canonicalizeDetails(kind, details);
  const canonical = JSON.stringify([
    GOVERNANCE_PROFILE,
    validId,
    rootPublicKey,
    revision,
    validPrev,
    issuedAt,
    checked.kind,
    checked.details,
  ]);
  need(canonical === text);
  need((await deriveContactId(rootPublicKey)) === validId, "identity_mismatch");

  const verifyKey = await crypto.subtle.importKey("jwk", rootPublicKey, "Ed25519", false, ["verify"]);
  const ok = await crypto.subtle.verify(
    "Ed25519",
    verifyKey,
    signature as BufferSource,
    encoder.encode(`${header}.${payloadSeg}`),
  );
  need(ok, "invalid_signature");

  return {
    profile: GOVERNANCE_PROFILE,
    identity: validId,
    rootPublicKey,
    revision,
    previousDigest: validPrev,
    issuedAt,
    kind: checked.kind,
    details: checked.details,
    compactJws,
    digest: await sha256B64Url(compactJws),
  };
}

export async function verifyGovernanceChain(
  records: readonly string[],
  expectedIdentity: string,
  now = Math.floor(Date.now() / 1_000),
): Promise<VerifiedGovernanceState> {
  validateContactId(expectedIdentity);
  validateClock(now);
  need(records.length >= 1 && records.length <= MAX_GOVERNANCE_RECORDS);
  const events: VerifiedGovernanceEvent[] = [];
  const delegations = new Map<string, ActiveDelegation>();
  const revoked = new Set<string>();
  let pqCommit: PqCommitDetails | null = null;
  let recoveryPolicy: RecoveryPolicyDetails | null = null;

  for (const compactJws of records) {
    const prev = events.at(-1);
    const event = await verifyGovernanceEvent(compactJws, expectedIdentity, now);
    need(event.revision === events.length + 1);
    need(event.previousDigest === (prev ? prev.digest : null));
    if (prev) need(event.issuedAt >= prev.issuedAt);
    events.push(event);

    if (event.kind === "delegate") {
      const d = event.details as DelegateDetails;
      delegations.set(event.digest, {
        digest: event.digest,
        opKey: d.opKey,
        scopes: d.scopes,
        notBefore: d.notBefore,
        expiresAt: d.expiresAt,
      });
    } else if (event.kind === "revoke") {
      revoked.add((event.details as RevokeDetails).delegationDigest);
    } else if (event.kind === "pq-commit") {
      pqCommit = event.details as PqCommitDetails;
    } else if (event.kind === "recovery-policy") {
      recoveryPolicy = event.details as RecoveryPolicyDetails;
    }
  }

  const activeDelegations = new Map<string, ActiveDelegation>();
  for (const [digest, del] of delegations) {
    if (!revoked.has(digest)) activeDelegations.set(digest, del);
  }

  const head = events.at(-1);
  const first = events[0];
  need(head !== undefined && first !== undefined);

  return {
    identity: expectedIdentity,
    rootPublicKey: first.rootPublicKey,
    events,
    head,
    activeDelegations,
    revokedDelegations: revoked,
    pqCommit,
    recoveryPolicy,
  };
}

export async function signLocatorRecord(input: {
  signingPrivateKey: CryptoKey;
  identity: string;
  delegationDigest?: string | null;
  sequence: number;
  issuedAt: number;
  expiresAt: number;
  primary: string;
  backups?: readonly string[];
  endpoints?: Partial<Record<EndpointKey, string>>;
  previousPrimary?: string | null;
}): Promise<string> {
  validateContactId(input.identity);
  const delegationDigest = input.delegationDigest ?? null;
  if (delegationDigest !== null) validateDigest(delegationDigest);
  need(Number.isSafeInteger(input.sequence) && input.sequence >= 1);
  validateClock(input.issuedAt);
  validateClock(input.expiresAt);
  need(input.expiresAt > input.issuedAt && input.expiresAt - input.issuedAt <= MAX_LOCATOR_LIFETIME, "invalid_lifetime");
  const validPrimary = validateLocator(input.primary);
  const backups = input.backups ?? [];
  need(Array.isArray(backups) && backups.length <= 2);
  const validBackups = backups.map(validateLocator);
  need(new Set([validPrimary, ...validBackups]).size === 1 + validBackups.length, "invalid_locator");
  const validEndpoints = canonicalizeEndpoints(input.endpoints ?? {});
  const validPrev = input.previousPrimary ? validateLocator(input.previousPrimary) : null;

  const payload = [
    LOCATOR_PROFILE,
    input.identity,
    delegationDigest,
    input.sequence,
    input.issuedAt,
    input.expiresAt,
    validPrimary,
    validBackups,
    validEndpoints,
    validPrev,
  ];
  const payloadSegment = encodeBase64Url(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${locHeaderSegment}.${payloadSegment}`;
  const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", input.signingPrivateKey, encoder.encode(signingInput)));
  need(sig.length === 64, "invalid_signature");
  const jws = `${signingInput}.${encodeBase64Url(sig)}`;
  need(jws.length <= MAX_CARD_BYTES);
  return jws;
}

export async function verifyLocatorRecord(
  compactJws: string,
  governanceState: VerifiedGovernanceState,
  now = Math.floor(Date.now() / 1_000),
  options: { allowExpired?: boolean } = {},
): Promise<VerifiedLocatorRecord> {
  validateClock(now);
  need(typeof compactJws === "string" && compactJws.length > 0 && compactJws.length <= MAX_CARD_BYTES);
  const parts = compactJws.split(".");
  need(parts.length === 3);
  const [header, payloadSeg, sigSeg] = parts as [string, string, string];
  need(header === locHeaderSegment);
  const signature = decodeBase64Url(sigSeg, 86);
  need(signature.length === 64);
  const raw = decodeBase64Url(payloadSeg, MAX_CARD_BYTES);
  let text: string;
  let fields: unknown;
  try {
    text = decoder.decode(raw);
    fields = JSON.parse(text);
  } catch {
    throw new DiscoveryV11Error("invalid_card");
  }
  need(Array.isArray(fields) && fields.length === 10);
  const [profile, identity, delegationDigest, sequence, issuedAt, expiresAt, primary, backups, endpoints, previousPrimary] =
    fields as unknown[];
  need(profile === LOCATOR_PROFILE);
  need(identity === governanceState.identity, "identity_mismatch");
  need(typeof sequence === "number" && Number.isSafeInteger(sequence) && sequence >= 1);
  need(typeof issuedAt === "number" && Number.isSafeInteger(issuedAt) && issuedAt >= 1 && issuedAt <= now + CLOCK_SKEW_SECONDS, "future_card");
  need(typeof expiresAt === "number" && Number.isSafeInteger(expiresAt) && expiresAt > issuedAt && expiresAt - issuedAt <= MAX_LOCATOR_LIFETIME, "invalid_lifetime");
  if (!options.allowExpired) need(expiresAt > now, "expired_card");
  const validPrimary = validateLocator(primary);
  need(Array.isArray(backups) && backups.length <= 2);
  const validBackups = (backups as unknown[]).map(validateLocator);
  need(new Set([validPrimary, ...validBackups]).size === 1 + validBackups.length, "invalid_locator");
  const validEndpoints = canonicalizeEndpoints(endpoints);
  const validPrev = previousPrimary === null ? null : validateLocator(previousPrimary);

  let validDelegation: string | null = null;
  let verifyJwk: Ed25519Jwk;
  let signerScopes: DelegationScope[];

  if (delegationDigest === null) {
    verifyJwk = governanceState.rootPublicKey;
    signerScopes = [...ALLOWED_DELEGATION_SCOPES];
  } else {
    validDelegation = validateDigest(delegationDigest);
    need(!governanceState.revokedDelegations.has(validDelegation), "revoked_delegation");
    const del = governanceState.activeDelegations.get(validDelegation);
    need(del !== undefined, "unknown_delegation");
    need(issuedAt >= del.notBefore && issuedAt < del.expiresAt, "expired_delegation");
    if (!options.allowExpired) need(del.expiresAt > now, "expired_delegation");
    need(del.scopes.includes("renew"), "missing_scope");
    if (Object.keys(validEndpoints).length > 0) need(del.scopes.includes("transport"), "missing_scope");
    verifyJwk = { crv: "Ed25519", kty: "OKP", x: del.opKey };
    signerScopes = del.scopes;
  }

  const canonical = JSON.stringify([
    LOCATOR_PROFILE,
    governanceState.identity,
    validDelegation,
    sequence,
    issuedAt,
    expiresAt,
    validPrimary,
    validBackups,
    validEndpoints,
    validPrev,
  ]);
  need(canonical === text);

  const key = await crypto.subtle.importKey("jwk", verifyJwk, "Ed25519", false, ["verify"]);
  const ok = await crypto.subtle.verify(
    "Ed25519",
    key,
    signature as BufferSource,
    encoder.encode(`${header}.${payloadSeg}`),
  );
  need(ok, "invalid_signature");

  return {
    profile: LOCATOR_PROFILE,
    identity: governanceState.identity,
    delegationDigest: validDelegation,
    signedByRoot: validDelegation === null,
    signerScopes,
    sequence,
    issuedAt,
    expiresAt,
    primary: validPrimary,
    backups: validBackups,
    endpoints: validEndpoints,
    previousPrimary: validPrev,
    compactJws,
    digest: await sha256B64Url(compactJws),
  };
}

export async function selectDiscoveryV11(
  identity: string,
  bundles: readonly DiscoveryV11Bundle[],
  options: { pin?: { idHeadJws?: string; locJws?: string } | null; now?: number } = {},
): Promise<{ governance: VerifiedGovernanceState; locator: VerifiedLocatorRecord }> {
  const now = options.now ?? Math.floor(Date.now() / 1_000);
  const pin = options.pin ?? null;
  validateContactId(identity);
  validateClock(now);

  const observedGov = new Map<number, string>();
  let winningGov: VerifiedGovernanceState | null = null;
  let pinnedGovEvent: VerifiedGovernanceEvent | null = null;

  if (pin?.idHeadJws) {
    pinnedGovEvent = await verifyGovernanceEvent(pin.idHeadJws, identity, now);
    observedGov.set(pinnedGovEvent.revision, pinnedGovEvent.compactJws);
  }

  const validBundles: { gov: VerifiedGovernanceState; locatorJws: string }[] = [];
  for (const bundle of bundles) {
    if (!bundle || !Array.isArray(bundle.idChain) || typeof bundle.locator !== "string") continue;
    let gov: VerifiedGovernanceState;
    try {
      gov = await verifyGovernanceChain(bundle.idChain, identity, now);
    } catch {
      continue;
    }
    if (pinnedGovEvent) {
      const pred = gov.events[pinnedGovEvent.revision - 2];
      if (pred && pred.digest !== pinnedGovEvent.previousDigest) {
        throw new DiscoveryV11Error("conflict");
      }
    }
    for (const ev of gov.events) {
      const seen = observedGov.get(ev.revision);
      if (seen !== undefined && seen !== ev.compactJws) {
        throw new DiscoveryV11Error("conflict");
      }
      observedGov.set(ev.revision, ev.compactJws);
    }
    if (!winningGov || gov.head.revision > winningGov.head.revision) {
      winningGov = gov;
    }
    validBundles.push({ gov, locatorJws: bundle.locator });
  }

  need(winningGov !== null, "no_valid_card");

  const observedLoc = new Map<number, string>();
  let pinnedLoc: VerifiedLocatorRecord | null = null;
  if (pin?.locJws) {
    pinnedLoc = await verifyLocatorRecord(pin.locJws, winningGov, now, { allowExpired: true });
    observedLoc.set(pinnedLoc.sequence, pinnedLoc.compactJws);
  }

  let bestLoc: VerifiedLocatorRecord | null = pinnedLoc;
  for (const item of validBundles) {
    let loc: VerifiedLocatorRecord;
    try {
      loc = await verifyLocatorRecord(item.locatorJws, winningGov, now);
    } catch (err) {
      if (err instanceof DiscoveryV11Error && err.code === "revoked_delegation") throw err;
      continue;
    }
    const seen = observedLoc.get(loc.sequence);
    if (seen !== undefined && seen !== loc.compactJws) {
      throw new DiscoveryV11Error("conflict");
    }
    observedLoc.set(loc.sequence, loc.compactJws);
    if (pinnedLoc && loc.sequence > pinnedLoc.sequence && loc.primary !== pinnedLoc.primary) {
      need(loc.signerScopes.includes("move"), "unauthorized_move");
    }
    if (!bestLoc || loc.sequence > bestLoc.sequence) {
      bestLoc = loc;
    }
  }

  need(bestLoc !== null && bestLoc.expiresAt > now, "expired_card");
  return { governance: winningGov, locator: bestLoc };
}

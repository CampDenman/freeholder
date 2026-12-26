// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The service registry — the single choke point (MASTER.md §11). Admin UI,
// REST API, and MCP all call services; nothing else touches business logic.
// Every database mutation, regardless of caller: validates with Zod, checks
// permissions, executes in a transaction, can emit TimelineEvents, and writes
// AuditLog *inside the same transaction*. Slow provider workflows preserve
// their public service contract through `defineOrchestratedService`, with all
// database work delegated to ordinary short services on either side of I/O.
//
// Services compose through `ctx.call` / `ctx.callAsSystem`, which reuse the
// caller's transaction. That is deliberate: §11 routes all inter-module
// traffic through services, and §2 principle 12 requires one transaction per
// multi-table mutation — so composition must not mean a second transaction on
// a second connection.
import { hasOrchestratedAuthorization, withOrchestration } from "@/core/service-orchestration";
import { isSeeding, SEED_AUDIT_ACTOR } from "@/core/audit-origin";
import type { z } from "zod";
import { sql } from "drizzle-orm";
import { env } from "@/core/env";
import {
  isPlaygroundPublicVerb,
  PLAYGROUND_BASELINE_MODULE,
  PLAYGROUND_CLIENT_LIMITS,
  PLAYGROUND_PUBLIC_CONTACT_CAP,
  PLAYGROUND_REFUSAL,
  PLAYGROUND_ROW_CAPS,
  playgroundAllows,
} from "@/core/demo/playground-policy";
import { db, type Database } from "@/core/db";
import { auditLog } from "@/core/events/schema";
import { writeTimelineEvent } from "@/core/events";
import { dispatchNow, enqueue } from "@/core/events/outbox";
import type { TimelineEventInput } from "@/core/events";
import { anonymousClientKey, consume, rateLimitKey, TRUSTED_BACKSTOP_FACTOR, type RateLimitPolicy } from "@/core/security/rate-limit";
import {
  enqueueJob,
  prepareServiceJobRuntime,
  type EnqueuedJob,
  type EnqueueJobOptions,
} from "@/core/jobs";
import { ready } from "@/core/runtime";
import {withDeploymentContinuation} from '@/core/runtime/deployment-admission';
import { currentPluginAudit, currentPluginExecution, currentServiceTransaction, insideServiceTransaction, pluginActor, pluginOwnsTopic, pluginServiceOwner, withCoreExecution, withPluginExecution, withServiceTransaction } from "@/core/plugins/context";

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type GrantAccess = "view" | "manage";

export interface ModuleGrant {
  module: string;
  access: GrantAccess;
}

export interface RequestMetadata {
  /** Transient source address reported by the deployment proxy. */
  ip?: string;
  /** Only populated from the explicitly configured, proxy-overwritten header. */
  trustedIp?: string;
  /** Sanitized and bounded at the HTTP boundary. */
  userAgent?: string;
}

type ActorIdentity =
  | {
      kind: "user";
      userId: string;
      role: string;
      grants: readonly ModuleGrant[];
      /** Present on actors resolved from a live browser session. */
      sessionId?: string;
      /** Immutable server-resolved credential row, never a token or key name. */
      keyId?: string;
      security?: {
        twoFactorRequired: boolean;
        twoFactorEnrolled: boolean;
        twoFactorVerified: boolean;
        stepUpValid: boolean;
      };
      /**
       * C12.14: present when a person's own key acts for them. The key may
       * call only these services, and never staff or system ones.
       */
      keyScopes?: readonly string[];
    }
  | { kind: "agent"; keyName: string; scopes: string[]; keyId?: string }
  | { kind: "plugin"; name: string; grants: readonly ModuleGrant[] }
  | { kind: "system" }
  | { kind: "anonymous" };

export type Actor = ActorIdentity & {
  /** Request context is advisory metadata, never authorization input. */
  request?: RequestMetadata;
};

/**
 * A service declares only whether it is public, personal to a signed-in user,
 * governed by module grants, or reserved for trusted platform composition.
 * No role name appears in this contract.
 */
export type Permission = "public" | "authenticated" | "scoped" | "system";

export class ServiceError extends Error {
  constructor(
    readonly code:
      | "validation"
      | "permission"
      | "not_found"
      | "conflict"
      | "rate_limited"
      | "step_up_required"
      | "internal",
    message: string,
    /** Seconds until a rate-limited caller may retry; surfaced as Retry-After. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export { runAsSeed, SEED_AUDIT_ACTOR } from "@/core/audit-origin";

/** The audit_log actor for a call: `actorString`, or the seed marker. */
export function auditActorString(actor: Actor): string {
  if (isSeeding() && (actor.kind === "system" || actor.kind === "plugin")) return SEED_AUDIT_ACTOR;
  const origin = currentPluginAudit();
  if (origin) return `plugin:${origin.name}`;
  return actor.kind === "system" && isSeeding() ? SEED_AUDIT_ACTOR : actorString(actor);
}

export function actorString(actor: Actor): string {
  switch (actor.kind) {
    case "user":
      return `user:${actor.userId}`;
    case "agent":
      // An agent hired through core/agents holds a key already named
      // `agent:<worker>`, so prefixing unconditionally produced
      // "agent:agent:Inbox triager" in the audit trail an owner reads. The
      // prefix is what marks the actor kind; a key that already carries it
      // does not need a second.
      return actor.keyName.startsWith("agent:")
        ? actor.keyName
        : `agent:${actor.keyName}`;
    case "plugin":
      return `plugin:${actor.name}`;
    case "system":
      return "system";
    case "anonymous":
      return "anonymous";
  }
}

/** An API key is acting: an agent's key, or (C12.14) a person's own key. */
export function actsByKey(actor: Actor): boolean {
  return actor.kind === "agent" || (actor.kind === "user" && Boolean(actor.keyScopes));
}

/**
 * The whole authorization decision, as one pure function — exported so the
 * matrix can be tested exhaustively without a database standing behind it.
 * `public` admits anyone including unscoped API keys, which is the same reach
 * an anonymous visitor already has, so it grants nothing extra. `system` is
 * the opposite edge: only trusted platform composition can cross it.
 */
export function permits(
  actor: Actor,
  required: Permission,
  serviceName: string,
  kind: "query" | "mutation" = "mutation",
): boolean {
  if (actor.kind === "plugin") {
    if (required === "system" || required === "authenticated") return false;
    return hasModuleAccess(actor, serviceName.split(".")[0]!, kind === "query" ? "view" : "manage");
  }
  if (actor.kind === "system") return true;
  if (required === "system") return false;
  if (actor.kind === "user" && actor.keyScopes) {
    // A personal key: only what it names (even public reads, which as the
    // person can show what only they may see), and never staff services.
    const family = `${serviceName.split(".")[0]}.*`;
    if (!actor.keyScopes.includes(serviceName) && !actor.keyScopes.includes(family)) return false;
    if (required === "scoped") return false;
  }
  if (required === "public") return true;
  if (actor.kind === "anonymous") return false;
  if (actor.kind === "agent") {
    if (required === "authenticated") return false;
    const family = `${serviceName.split(".")[0]}.*`;
    return actor.scopes.includes(serviceName) || actor.scopes.includes(family);
  }
  if (required === "authenticated") return true;
  return hasModuleAccess(
    actor,
    serviceName.split(".")[0]!,
    kind === "query" ? "view" : "manage",
  );
}

/** The same stored-grant decision used by services, routes, and navigation. */
export function hasModuleAccess(
  actor: Actor,
  module: string,
  required: GrantAccess = "view",
): boolean {
  if (actor.kind === "system") return true;
  if (actor.kind === "plugin") {
    return actor.grants.some(grant => grant.module === module && (required === "view" || grant.access === "manage"));
  }
  if (actor.kind !== "user") return false;
  // A personal key never carries its person's staff access.
  if (actor.keyScopes) return false;
  if (
    actor.security?.twoFactorRequired &&
    (!actor.security.twoFactorEnrolled || !actor.security.twoFactorVerified)
  ) {
    return false;
  }
  const applicable = actor.grants.filter(
    (candidate) => candidate.module === "*" || candidate.module === module,
  );
  if (required === "view") return applicable.length > 0;
  // The database does not promise row order. A wildcard and a specific grant
  // may coexist, so authorization must depend on their meaning rather than on
  // whichever row happened to be returned first.
  return applicable.some((grant) => grant.access === "manage");
}

const REDACTED_KEY =
  /pass(word)?|secret|token|nonce|otp|key|credential|response|classificationNote|authorization|cookie|^(?:code|pin|totpCode|recoveryCode|backupCode|verificationCode)$/i;

/** Secrets never reach the audit trail, whatever shape the input takes. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        REDACTED_KEY.test(k) ? "[redacted]" : redact(v),
      ]),
    );
  }
  return value;
}

export interface QueuedEvent {
  eventName: string;
  payload: unknown;
  /** The outbox row, once the outermost call has written it. */
  id?: string;
}

/**
 * How a composed call joins its parent instead of starting its own work.
 * Callers outside the service layer never pass this — `ctx.call` does.
 */
export interface ServiceCallOptions {
  /** Reuse this transaction rather than opening one. */
  tx?: Tx;
  /** Append bus events here so the outermost call publishes them. */
  queued?: QueuedEvent[];
  /** Unexpected plugin failures are persisted only after the outer rollback. */
  pluginFailures?: Set<string>;
}

export interface ServiceContext {
  tx: Tx;
  actor: Actor;
  /** Written inside the transaction (§4.1: modules write, the CRM reads). */
  emitTimeline: (event: TimelineEventInput) => Promise<void>;
  /** Names what the audit row is about: setSubject("contact", id). */
  setSubject: (subjectType: string, subjectId: string) => void;
  /** Queues a bus event; published to listeners only after commit (§11). */
  queueEvent: (eventName: string, payload: unknown) => void;
  /**
   * Insert durable background work through this caller's transaction. The
   * returned id is stable when an idempotency key suppresses a duplicate.
   */
  queueJob: (
    name: string,
    data?: Record<string, unknown>,
    options?: EnqueueJobOptions,
  ) => Promise<EnqueuedJob>;
  /**
   * Call another service inside *this* transaction, as the same actor.
   * Composition is how modules reach each other (§11), and sharing the
   * transaction is what makes a multi-service mutation atomic (§2 principle
   * 12) — a quote that issues a deposit invoice either does both or neither.
   */
  call: <I extends z.ZodType, O>(
    service: Service<I, O>,
    input: z.input<I>,
  ) => Promise<O>;
  /**
   * Same, but as `system` — for machinery the caller is allowed to *trigger*
   * yet not to perform directly (an anonymous form submission resolving a
   * contact). Deliberately a separate, greppable name: privilege escalation
   * inside the spine is never implicit. Both audit rows are still written,
   * so the chain from real actor to elevated effect stays readable.
   */
  callAsSystem: <I extends z.ZodType, O>(
    service: Service<I, O>,
    input: z.input<I>,
  ) => Promise<O>;
  /**
   * Attribute a composed operation to a named, narrowly-scoped builder.
   *
   * This is not ambient impersonation: the parent service still authorizes
   * the human approval, names the exact key and scopes in code, shares the
   * transaction, and receives its own audit row. The nested mutation receives
   * the ordinary agent permission check and its audit row says who authored
   * the content rather than pretending the approving owner typed it.
   */
  callAsAgent: <I extends z.ZodType, O>(
    keyName: string,
    scopes: string[],
    service: Service<I, O>,
    input: z.input<I>,
  ) => Promise<O>;
}

/**
 * Throttling declared on the service rather than bolted onto a route.
 *
 * §2 principle 7 is the reason: the admin UI, a server action, the REST API and
 * an MCP tool all reach the same service, so a limit enforced at any one of
 * those doors is a limit the other three walk around. Declared here it applies
 * wherever the call comes from, exactly as the permission check does.
 */
export interface ServiceRateLimit extends RateLimitPolicy {
  /**
   * What to count separately — the email being attempted, the caller's IP.
   * Return undefined to skip counting this particular call.
   */
  subject: (input: never, actor: Actor) => string | undefined;
  /** Message shown when the limit is hit. Written for a person, not a log. */
  message: string;
  /**
   * C11.10: a site-wide ceiling for anonymous callers whose address the
   * deployment has not validated. Their per-caller key can be forged, so this
   * one bucket bounds the total; it is set well above what honest traffic
   * reaches so it is never the limit an ordinary visitor meets.
   */
  untrustedBackstop?: RateLimitPolicy;
  /**
   * The site-wide ceiling for anonymous callers whose address *was*
   * validated. Defaults to `untrustedBackstop` × `TRUSTED_BACKSTOP_FACTOR`.
   * It exists because validation rests on a platform behaving as documented,
   * and because one client can still hold many addresses.
   */
  trustedBackstop?: RateLimitPolicy;
}

/**
 * How the managed-write gate (C4.03) previews and gates a mutation an agent
 * asks for. Classification is declared here, on the definition, because a
 * name heuristic cannot promise "irreversible writes always queue": the
 * service author knows whether the verb moves money or destroys data; a
 * regex guesses.
 */
export const WRITE_CLASSES = [
  "blocks",
  "message",
  "money",
  "destructive",
  "write",
] as const;
export type WriteClass = (typeof WRITE_CLASSES)[number];

// C12.38: validated union variants may have their own audited identity fields.
// Runtime still includes a field only when it exists on the actual parsed input.
type AuditInputKey<Value> = Value extends unknown ? Extract<keyof Value, string> : never;

export interface ServiceDef<In extends z.ZodType, Out> {
  /** Dotted "<module>.<verb>": "contacts.create", "auth.login"… */
  name: string;
  summary: string;
  kind: "query" | "mutation";
  permission: Permission;
  input: In;
  /** Keep raw files/private text out of audit inputs; identity/action/subject
   * still come from the same authorized mutation and cannot be projected. */
  auditInputFields?: readonly AuditInputKey<z.output<In>>[];
  /**
   * C4.03: how `agents.proposeWrite` treats this mutation. Undeclared
   * mutations fail closed — they queue for owner approval whatever the
   * agent's autonomy. "destructive" queues even at autonomous.
   */
  writeClass?: WriteClass;
  /**
   * Mark query services whose returned records include visitor-authored or
   * external free-form text (blog comments, form submissions, reviews, chat
   * transcripts, inbox messages). Reading one during an agent run downgrades
   * that run and task to `untrusted` so indirect prompt injection cannot drive
   * autonomous writes.
   */
  outputTrust?: "untrusted";
  /**
   * Required public return shape (C3.01). Validated after the handler in
   * development and tests so a service cannot quietly return something the
   * contract does not describe. Optional only while the remaining services
   * are being annotated; the completeness gate refuses a missing schema.
   */
  output?: z.ZodType;
  /** Optional throttle, consumed before the transaction opens. */
  rateLimit?: ServiceRateLimit & {
    subject: (input: z.output<In>, actor: Actor) => string | undefined;
  };
  /** Require a fresh second-factor proof from an interactive user session. */
  stepUp?: boolean;
  /**
   * False when the operation inherently needs a person at the controls, such
   * as reviewing generated accessibility copy. It remains in the human UI and
   * HTTP contract, but API-key actors are refused and MCP never advertises it.
   */
  agentCallable?: boolean;
  /**
   * Explicit opt-in for a core internal contract a plugin must use. The
   * handler must also bind its input to that plugin's own resource/scope.
   * This never grants human/API-key access to a system-only service.
   */
  pluginAccess?: GrantAccess;
  /**
   * C3.04: hide this service from MCP discovery even when the caller could
   * invoke it over HTTP. Credential and invitation verbs use this so an
   * agent is never invited to guess a password.
   */
  mcpExclude?: boolean;
  /**
   * False for a short service phase that exists only to support trusted
   * orchestration. Unlike `permission: "system"`, this does not change who
   * the service authorizes; it only keeps the phase off HTTP, OpenAPI and MCP
   * while the public orchestrator preserves the caller's identity.
   */
  external?: boolean;
  /**
   * A same-family private scoped phase may use one explicitly named public
   * orchestrator's existing authorization, only during that invocation and
   * for its original actor. This never adds scopes or changes audit identity.
   */
  orchestratedBy?: string;
  /**
   * True only for services that continue an already durably admitted call or
   * session during graceful deployment draining. Declared explicitly on the
   * service definition so the core kernel never hardcodes module service names.
   */
  deploymentContinuation?: true;
  /**
   * Set by `defineOrchestratedService` only. Such a service refuses to run
   * under a caller's transaction, so generic dispatchers (the agent write
   * gate) must call it top-level after committing their own state.
   */
  orchestrated?: true;
  /**
   * C8.11: a signed-in customer may run this **query** about themselves.
   *
   * The portal is meant to be a second audience for the owner's queries
   * rather than a second implementation of them — and those queries already
   * take a contact id, because an owner needed to ask "what does this
   * person have?". A customer asking that about themselves is the identical
   * query with the identical filter. Without this, the portal would have to
   * grow a parallel read path per domain, which is the drift C8.11 exists
   * to prevent.
   *
   * Three things have to hold, and the framework checks all three so a
   * module cannot get any of them wrong:
   *
   *   - the service opted in, here, by naming the field that carries the
   *     contact id;
   *   - it is a query, so this can never widen what a customer may *do*;
   *   - the field is **present** and equals the caller's own contact.
   *
   * That last clause is the one that matters most. `contactId` is optional
   * on every one of these services and an absent filter means "everybody",
   * so treating a missing field as harmless would hand a customer the whole
   * table. Absent is refused, not ignored.
   */
  selfService?: { contactField: string };
  /**
   * For scheduled sweeps only: whether this run changed anything worth an
   * audit row. A sweep that runs every minute and finds nothing due wrote a
   * row each time, burying the runs that did publish a page or send a
   * recovery email. Returning false skips the row for a no-op run; a run
   * that acted is audited as usual. Omitted, every mutation is audited.
   */
  // Method syntax on purpose: bivariant, so a Service<In, Out> still fits
  // the registry's Service<ZodType, unknown>.
  auditWhen?(output: Out): boolean;
  handler: (input: z.output<In>, ctx: ServiceContext) => Promise<Out>;
}

export interface Service<In extends z.ZodType = z.ZodType, Out = unknown> {
  def: ServiceDef<In, Out>;
  call(
    rawInput: unknown,
    actor: Actor,
    options?: ServiceCallOptions,
  ): Promise<Out>;
}

type OrchestratedServiceDef<In extends z.ZodType, Out> = Omit<
  ServiceDef<In, Out>,
  "handler" | "selfService" | "orchestrated"
> & {
  /**
   * Runs with no database transaction open. Database reads and writes must be
   * delegated to ordinary short services so their authorization and audit
   * records remain structural rather than hand-written.
   */
  handler: (input: z.output<In>, actor: Actor) => Promise<Out>;
};

function authorizeInput<In extends z.ZodType, Out>(
  def: ServiceDef<In, Out>,
  rawInput: unknown,
  actor: Actor,
  allowOrchestration = true,
): { input: z.output<In>; viaSelfService: boolean } {
  if (env().FREEHOLDER_PLAYGROUND === "1" && actor.kind !== "system" && !playgroundAllows(def.name, def.kind)) {
    throw new ServiceError("permission", PLAYGROUND_REFUSAL);
  }
  const viaSelfService =
    def.selfService !== undefined &&
    def.kind === "query" &&
    actor.kind === "user" &&
    !actsByKey(actor) &&
    !permits(actor, def.permission, def.name, def.kind);

  const pluginBridge = actor.kind === "plugin" && def.permission === "system" && def.pluginAccess !== undefined && hasModuleAccess(actor, def.name.split(".")[0]!, def.pluginAccess);
  const inheritedOrchestration = allowOrchestration && !insideServiceTransaction() && actor.kind !== "plugin" && !pluginServiceOwner(def) && !currentPluginExecution() && hasOrchestratedAuthorization(def, actor);
  if (!viaSelfService && !pluginBridge && !inheritedOrchestration && !permits(actor, def.permission, def.name, def.kind)) {
    throw new ServiceError(
      "permission",
      actor.kind === "anonymous"
        ? "You are not signed in, or your session has expired. Sign in and try again."
        : actor.kind === "agent"
          ? `This API key is not allowed to call ${def.name}. Grant it "${def.name}" or "${def.name.split(".")[0]}.*" in Settings.`
          : `Your role does not have permission to ${def.kind === "query" ? "view" : "manage"} ${def.name.split(".")[0]}.`,
    );
  }
  if (def.agentCallable === false && (actsByKey(actor) || actor.kind === "plugin" || currentPluginExecution())) {
    throw new ServiceError(
      "permission",
      "Sign in as a person to perform this human-review action.",
    );
  }
  if (def.stepUp && (actsByKey(actor) || actor.kind === "plugin" || actor.kind === "anonymous" || currentPluginExecution())) {
    throw new ServiceError(
      "permission",
      "Sign in as a person to perform this security-sensitive action.",
    );
  }
  if (
    def.stepUp &&
    actor.kind === "user" &&
    !actor.security?.stepUpValid
  ) {
    throw new ServiceError(
      "step_up_required",
      "Confirm your identity with two-factor authentication to continue.",
    );
  }
  const parsed = def.input.safeParse(rawInput);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ");
    throw new ServiceError("validation", `${def.name}: ${details}`);
  }
  return { input: parsed.data, viaSelfService };
}

async function enforcePlaygroundRowCap<In extends z.ZodType, Out>(
  def: ServiceDef<In, Out>,
  actor: Actor,
): Promise<void> {
  if (env().FREEHOLDER_PLAYGROUND !== "1" || actor.kind === "system") return;
  const caps = [
    PLAYGROUND_ROW_CAPS[def.name],
    isPlaygroundPublicVerb(def.name) ? PLAYGROUND_PUBLIC_CONTACT_CAP : undefined,
  ];
  // Growth since the sample site was installed, not the table's size: the
  // seed's own rows must never use up what visitors may add.
  const [stored] = await db().execute<{ baseline: Record<string, number> | null }>(sql`
    select config->'baseline' as baseline from module_settings
    where module = ${PLAYGROUND_BASELINE_MODULE}
  `);
  const baseline = stored?.baseline ?? {};
  for (const cap of caps) {
    if (!cap) continue;
    const [row] = await db().execute<{ count: number }>(sql`
      select count(*)::int as count from ${sql.identifier(cap.table)}
    `);
    if (Number(row?.count ?? 0) - Number(baseline[cap.table] ?? 0) >= cap.limit) {
      throw new ServiceError(
        "rate_limited",
        "This playground surface is full. The shared demo holds a bounded sample — try again after the hourly reset.",
      );
    }
  }
}

async function enforceRateLimit<In extends z.ZodType, Out>(
  def: ServiceDef<In, Out>,
  input: z.output<In>,
  actor: Actor,
): Promise<void> {
  if (env().FREEHOLDER_PLAYGROUND === "1" && actor.kind !== "system" && def.kind === "mutation") {
    // One client's own budget first, so a single script spends itself out
    // before it can spend the ceiling and row caps every visitor shares. A
    // caller with no client address (an in-process call, or a host that
    // reports none) has no client to key on and meets the shared ceiling
    // alone — keying them all on "unknown" would make one bucket for everyone.
    if (actor.request?.trustedIp || actor.request?.ip) {
      const client = anonymousClientKey(actor);
      const minute = await consume(`playground:client:${client}`, PLAYGROUND_CLIENT_LIMITS.perMinute);
      if (!minute.allowed) throw new ServiceError("rate_limited", "Too many changes from this connection. Please wait a moment.", minute.retryAfterSeconds);
      if (isPlaygroundPublicVerb(def.name)) {
        const hour = await consume(`playground:client-public:${client}`, PLAYGROUND_CLIENT_LIMITS.publicPerHour);
        if (!hour.allowed) throw new ServiceError("rate_limited", "Too many submissions from this connection. Please try again later.", hour.retryAfterSeconds);
      }
    }
    const verdict = await consume("playground:all-mutations", { limit: 300, windowSeconds: 60 });
    if (!verdict.allowed) throw new ServiceError("rate_limited", "The shared playground is busy. Please try again shortly.", verdict.retryAfterSeconds);
  }
  if (!def.rateLimit || actor.kind === "system") return;
  const subject = def.rateLimit.subject(input, actor);
  if (subject === undefined) return;
  const verdict = await consume(rateLimitKey(def.name, subject), def.rateLimit);
  if (!verdict.allowed) {
    throw new ServiceError(
      "rate_limited",
      def.rateLimit.message,
      verdict.retryAfterSeconds,
    );
  }
  // Only after the caller's own bucket allowed it (C11.10): a caller already
  // over their own limit must not also spend the ceiling everybody shares.
  // Validated callers get a looser ceiling in a bucket of their own, never
  // none: a header that turns out to be client-writable, or a client cycling
  // its addresses, is still bounded.
  const backstop = def.rateLimit.untrustedBackstop;
  if (backstop && actor.kind === "anonymous") {
    const trusted = Boolean(actor.request?.trustedIp);
    const policy = trusted
      ? (def.rateLimit.trustedBackstop ?? {
          limit: backstop.limit * TRUSTED_BACKSTOP_FACTOR,
          windowSeconds: backstop.windowSeconds,
        })
      : backstop;
    const total = await consume(
      rateLimitKey(def.name, trusted ? "trusted-backstop" : "untrusted-backstop"),
      policy,
    );
    if (!total.allowed) {
      throw new ServiceError("rate_limited", def.rateLimit.message, total.retryAfterSeconds);
    }
  }
}

/**
 * A public service contract whose slow/provider work is an orchestrator, not
 * a transaction owner. It cannot be composed through `ctx.call`: doing so
 * would put its I/O back inside the caller's transaction. Each database phase
 * remains an ordinary `defineService` call and therefore keeps atomic writes,
 * caller authorization, audit records and post-commit event dispatch.
 */
export function defineOrchestratedService<In extends z.ZodType, Out>(
  orchestration: OrchestratedServiceDef<In, Out>,
): Service<In, Out> {
  const unavailableInsideTransaction = async (): Promise<Out> => {
    throw new ServiceError(
      "internal",
      `${orchestration.name} must run outside a service transaction.`,
    );
  };
  const def = {
    ...orchestration,
    orchestrated: true,
    handler: unavailableInsideTransaction,
  } as ServiceDef<In, Out>;
  return {
    def,
    async call(rawInput, actor, options): Promise<Out> {
      const executing = currentPluginExecution();
      if (executing && pluginServiceOwner(def)?.name !== executing.name) actor = pluginActor(executing, actor);
      if (options?.tx || insideServiceTransaction()) return unavailableInsideTransaction();
      const { input } = authorizeInput(def, rawInput, actor);
      await ready();
      await enforceRateLimit(def, input, actor);
      const owner = pluginServiceOwner(def);
      const execute = async () => withOrchestration(def.name, def.permission, def.kind, actor, async () => assertOutput(def, await orchestration.handler(input, actor)));
      if (owner) {
        const { runPluginContribution } = await import("@/core/plugins/runtime");
        return runPluginContribution(owner, execute);
      }
      return withCoreExecution(execute);
    },
  };
}

export function defineService<In extends z.ZodType, Out>(
  def: ServiceDef<In, Out>,
): Service<In, Out> {
  if (def.orchestratedBy && (def.external !== false || def.permission !== "scoped" || def.name.split(".")[0] !== def.orchestratedBy.split(".")[0])) {
    throw new Error("An orchestration phase must be private, scoped and in the public operation's service family.");
  }
  return {
    def,
    async call(
      rawInput: unknown,
      actor: Actor,
      options?: ServiceCallOptions,
    ): Promise<Out> {
      const executing = currentPluginExecution();
      if (executing && pluginServiceOwner(def)?.name !== executing.name) actor = pluginActor(executing, actor);
      // Ownership cannot be decided by `permits`: it is pure by design, and
      // whether this contact belongs to this user is a fact about rows. So
      // eligibility is decided here and *verified inside the transaction*,
      // below, before the handler runs.
      const { input: parsedInput, viaSelfService } = authorizeInput(
        def,
        rawInput,
        actor,
        options?.tx === undefined,
      );
      await enforcePlaygroundRowCap(def, actor);

      // A composed call inherits its parent's transaction and event queue; a
      // top-level call owns both. Exactly one transaction per outermost call.
      const inheritedTx = options?.tx;
      if (!inheritedTx && insideServiceTransaction()) throw new ServiceError("internal", "Compose services with ctx.call so this mutation shares its transaction.");
      if (inheritedTx && currentServiceTransaction() && inheritedTx !== currentServiceTransaction()) throw new ServiceError("internal", "A composed service must use its caller's transaction.");

      // The platform must be wired before a mutation can fan out to the
      // modules listening for it. Awaited here rather than at each entry point
      // because every surface reaches the platform through a service, so this
      // is the one place that cannot be forgotten — and only on the outermost
      // call, since a composed one is already inside a booted graph. See
      // core/runtime.ts for why boot cannot be left to instrumentation alone.
      if (!inheritedTx) {
        await ready();
        if(def.kind==='mutation')await prepareServiceJobRuntime();
      }

      // Throttled *before* the transaction opens, and skipped for composed and
      // system calls. A composed call is one step of a mutation the outermost
      // caller was already allowed to make — charging it again would let an
      // internal refactor that adds a step start failing under a limit nobody
      // changed. See rate-limit.ts for why the counter commits separately.
      if (!inheritedTx) await enforceRateLimit(def, parsedInput, actor);
      const queued: QueuedEvent[] = options?.queued ?? [];
      const pluginFailures = options?.pluginFailures ?? new Set<string>();
      let subject: { subjectType: string; subjectId: string } | undefined;

      const runHandler = async (tx: Tx): Promise<Out> => {
        // A caller who got here only because the service is self-service has
        // proved nothing yet. Prove it now, against the same transaction the
        // handler is about to read from.
        if (viaSelfService && actor.kind === "user") {
          const { contacts } = await import("@/core/contacts/schema");
          const { eq } = await import("drizzle-orm");
          const asked = (parsedInput as Record<string, unknown>)[
            def.selfService!.contactField
          ];
          const [own] = await tx
            .select({ id: contacts.id })
            .from(contacts)
            .where(eq(contacts.userId, actor.userId))
            .limit(1);
          if (!own || typeof asked !== "string" || asked !== own.id) {
            // One message for "you are not a customer", "you asked about
            // somebody else" and "you asked about everybody". Distinguishing
            // them would tell a prober which contact ids exist.
            throw new ServiceError(
              "permission",
              "You can only see your own records.",
            );
          }
        }
        const requireContributionTopic = (topic: string): void => {
          const plugin = currentPluginExecution();
          if (plugin && !pluginOwnsTopic(plugin, topic)) throw new ServiceError("permission", "A plugin may emit events, write timeline entries and enqueue jobs only in its own namespace.");
        };
        const ctx: ServiceContext = {
          tx,
          actor,
          emitTimeline: (event) => {
            requireContributionTopic(event.eventType);
            return writeTimelineEvent(tx, currentPluginAudit() ? auditActorString(actor) : actorString(actor), event);
          },
          setSubject: (subjectType, subjectId) => {
            subject = { subjectType, subjectId };
          },
          queueEvent: (eventName, payload) => {
            requireContributionTopic(eventName);
            // Recorded *inside* this transaction, so the event commits with
            // the change that caused it or not at all (§11's outbox). The
            // write is deferred to the end of the handler rather than awaited
            // here, because queueEvent's signature is synchronous and every
            // caller in the codebase treats it as fire-and-forget.
            queued.push({ eventName, payload });
          },
          queueJob: (name, data = {}, jobOptions = {}) => {
            requireContributionTopic(name);
            return enqueueJob(tx, name, data, jobOptions);
          },
          call: (service, input) => service.call(input, actor, { tx, queued, pluginFailures }),
          callAsSystem: (service, input) =>
            service.call(
              input,
              { kind: "system", request: actor.request },
              { tx, queued, pluginFailures },
            ),
          callAsAgent: (keyName, scopes, service, input) =>
            service.call(
              input,
              { kind: "agent", keyName, scopes },
              { tx, queued, pluginFailures },
            ),
        };
        const out = assertOutput(def, await def.handler(parsedInput, ctx));
        if (!inheritedTx && pluginFailures.size) throw new ServiceError("internal", "A plugin failed; this operation was rolled back.");

        // The outermost call owns the outbox rows: a composed call shares the
        // queue, and writing them per-nested-call would order them by who
        // finished first rather than by what happened.
        if (!inheritedTx) {
          for (const event of queued) {
            event.id = await enqueue(tx, event.eventName, event.payload);
          }
        }

        if (def.kind === "mutation" && (def.auditWhen?.(out) ?? true)) {
          await tx.insert(auditLog).values({
            // A composed transaction can change identity between mutations.
            at: sql`clock_timestamp()`,
            actor: auditActorString(actor),
            action: def.name,
            subjectType: subject?.subjectType,
            subjectId: subject?.subjectId,
            diff: redact(def.auditInputFields
              ? Object.fromEntries(def.auditInputFields.filter(key => Object.hasOwn(parsedInput as object, key)).map(key => [key, (parsedInput as Record<string, unknown>)[key]]))
              : parsedInput) ?? {},
          });
        }
        return out;
      };

      const run = (tx: Tx): Promise<Out> => {
        const owner = pluginServiceOwner(def);
        if (!owner) return withServiceTransaction(tx, pluginFailures, () => withCoreExecution(() => runHandler(tx)));
        return withServiceTransaction(tx, pluginFailures, () => withPluginExecution(owner, async () => {
          const { assertPluginCanRun } = await import("@/core/plugins/permission-policy");
          await assertPluginCanRun(owner, tx);
          try { return await runHandler(tx); }
          catch (error) {
            const { unexpectedPluginError } = await import("@/core/plugins/runtime");
            if (unexpectedPluginError(error)) pluginFailures.add(owner.name);
            throw error;
          }
        }));
      };

      const complete=async()=>{
      let result: Out;
      try { result = inheritedTx ? await run(inheritedTx) : await db().transaction(run); }
      catch (error) {
        if (!inheritedTx && pluginFailures.size) {
          const { recordPluginFailures } = await import("@/core/plugins/runtime");
          await recordPluginFailures(pluginFailures);
        }
        throw error;
      }

      // Only the outermost call dispatches, and only after its commit — a
      // listener must never observe state that later rolled back (§11). The
      // rows are already durable, so a crash here costs latency rather than
      // the event.
      if (!inheritedTx) {
        await dispatchNow(
          queued
            .filter((event): event is Required<QueuedEvent> => Boolean(event.id))
            .map(({ id, eventName, payload }) => ({ id, eventName, payload })),
        );
      }
      return result;
      };
      // Services that continue an already durably admitted call opt in via
      // `deploymentContinuation: true` on their definition. No request or key
      // option can create this exception.
      return def.deploymentContinuation
        ? withDeploymentContinuation(complete)
        : complete();
    },
  };
}

/**
 * C3.01: a declared output schema is the contract. In development and tests
 * a mismatch is a thrown error so the handler cannot quietly lie. Production
 * logs and still returns the handler value — a live instance must not 500
 * because a new column appeared on a row the schema has not listed yet.
 */
function assertOutput<Out>(def: ServiceDef<z.ZodType, Out>, out: Out): Out {
  if (!def.output) return out;
  const parsed = def.output.safeParse(out);
  if (parsed.success) return parsed.data as Out;
  const message = `${def.name} returned a shape its output schema rejects: ${parsed.error.message}`;
  if (process.env.NODE_ENV === "production") {
    console.error(message);
    return out;
  }
  throw new ServiceError("internal", message);
}

const registry = new Map<string, Service>();

export function registerService(service: Service): void {
  const existing = registry.get(service.def.name);
  // Registering the *same* service again is a no-op, not an error. Boot is a
  // precondition now (core/runtime.ts) rather than a one-shot startup step, so
  // a graph can legitimately be asked to boot more than once. What must still
  // fail is two *different* services claiming one name — that is a collision
  // between modules, and silently letting the second win would route calls to
  // whichever happened to load last.
  if (existing === service) return;
  if (existing) {
    throw new Error(`service "${service.def.name}" registered twice`);
  }
  registry.set(service.def.name, service);
}

export function getService(name: string): Service {
  const service = registry.get(name);
  if (!service) {
    throw new ServiceError("not_found", `no service named "${name}"`);
  }
  return service;
}

/**
 * Whether a registered service belongs on an external protocol surface.
 *
 * System services still live in the registry because jobs, listeners and
 * composed services resolve them by name. They are not endpoints: exposing a
 * scheduler or briefing contributor just because it is registered turns an
 * internal implementation detail into an anonymous/API-key back door.
 */
export function isExternallyExposed(service: Service): boolean {
  return service.def.permission !== "system" && service.def.external !== false;
}

/** Resolve exactly the services the versioned HTTP dispatcher may expose. */
export function getExternalService(name: string): Service {
  const service = getService(name);
  if (!isExternallyExposed(service)) {
    // Deliberately indistinguishable from a miss. A private service name is
    // not part of the public contract and probing it should reveal nothing.
    throw new ServiceError("not_found", `no service named "${name}"`);
  }
  return service;
}

/** A fresh projection so callers cannot mutate the complete registry. */
export function listExternalServices(): ReadonlyMap<string, Service> {
  return new Map(
    [...registry].filter(([, service]) => isExternallyExposed(service)),
  );
}

export function listServices(): ReadonlyMap<string, Service> {
  return registry;
}

export function resetRegistryForTests(): void {
  registry.clear();
}

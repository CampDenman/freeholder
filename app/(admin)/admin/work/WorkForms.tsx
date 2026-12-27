// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
"use client";

import { useActionState, useState } from "react";
import { Button, Field, Input, Select } from "@/ui/primitives";
import {
  DEFAULT_MAX_UNTRUSTED_WRITES_PER_RUN,
  MAX_UNTRUSTED_WRITES_PER_RUN_LIMIT,
  UNTRUSTED_WRITE_PRESETS,
  type UntrustedWritePresetKey,
} from "@/core/agents/untrusted-policy";
import {
  connectRuntimeAction,
  createTaskAction,
  flagTaskAction,
  hireAgentAction,
  updateAgentAction,
  updateTaskAction,
  type WorkActionState,
} from "../../work-actions";

const empty: WorkActionState = {};

export function CreateTaskForm({
  agents,
  labels,
}: {
  agents: Array<{ id: string; name: string }>;
  labels: {
    title: string;
    brief: string;
    agent: string;
    unassigned: string;
    priority: string;
    due: string;
    submit: string;
    error: string;
  };
}) {
  const [state, action] = useActionState(createTaskAction, empty);
  return (
    <form action={action} className="grid gap-4">
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      <Field htmlFor="title" label={labels.title}>
        <Input id="title" name="title" required maxLength={200} />
      </Field>
      <Field htmlFor="brief" label={labels.brief}>
        <textarea
          id="brief"
          name="brief"
          rows={3}
          maxLength={50_000}
          className="w-full rounded-md border border-rule-strong bg-field px-3 py-2 text-sm text-ink"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field htmlFor="agentId" label={labels.agent}>
          <Select id="agentId" name="agentId" defaultValue="">
            <option value="">{labels.unassigned}</option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field htmlFor="priority" label={labels.priority}>
          <Select id="priority" name="priority" defaultValue="3">
            {[1, 2, 3, 4, 5].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </Field>
        <Field htmlFor="dueAt" label={labels.due}>
          <Input id="dueAt" name="dueAt" type="datetime-local" />
        </Field>
      </div>
      <Button type="submit">{labels.submit}</Button>
    </form>
  );
}

export function UpdateTaskForm({
  task,
  labels,
}: {
  task: { id: string; title: string; brief: string; priority: number; dueAt: Date | null };
  labels: {
    title: string;
    brief: string;
    priority: string;
    due: string;
    submit: string;
    error: string;
  };
}) {
  const [state, action] = useActionState(updateTaskAction, empty);
  const dueValue = task.dueAt
    ? new Date(task.dueAt.getTime() - task.dueAt.getTimezoneOffset() * 60_000)
        .toISOString()
        .slice(0, 16)
    : "";
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="id" value={task.id} />
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      <Field htmlFor="title" label={labels.title}>
        <Input id="title" name="title" required maxLength={200} defaultValue={task.title} />
      </Field>
      <Field htmlFor="brief" label={labels.brief}>
        <textarea
          id="brief"
          name="brief"
          rows={4}
          maxLength={50_000}
          defaultValue={task.brief}
          className="w-full rounded-md border border-rule-strong bg-field px-3 py-2 text-sm text-ink"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field htmlFor="priority" label={labels.priority}>
          <Select id="priority" name="priority" defaultValue={String(task.priority)}>
            {[1, 2, 3, 4, 5].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </Field>
        <Field htmlFor="dueAt" label={labels.due}>
          <Input id="dueAt" name="dueAt" type="datetime-local" defaultValue={dueValue} />
        </Field>
      </div>
      <Button type="submit">{labels.submit}</Button>
    </form>
  );
}

export function FlagTaskForm({
  id,
  labels,
}: {
  id: string;
  labels: { reason: string; submit: string; error: string };
}) {
  const [state, action] = useActionState(flagTaskAction, empty);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      <Field htmlFor="reason" label={labels.reason}>
        <Input id="reason" name="reason" required maxLength={500} />
      </Field>
      <Button type="submit">{labels.submit}</Button>
    </form>
  );
}

export function ConnectRuntimeForm({
  adapters,
  labels,
}: {
  adapters: readonly string[];
  labels: {
    name: string;
    kind: string;
    inbound: string;
    managed: string;
    adapter: string;
    model: string;
    credential: string;
    credentialHint: string;
    credentialPlaceholder: string;
    submit: string;
    noConnection?: string;
  };
}) {
  const [state, action] = useActionState(connectRuntimeAction, empty);
  return (
    <form action={action} className="grid gap-4">
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      <Field htmlFor="runtime-name" label={labels.name}>
        <Input id="runtime-name" name="name" required maxLength={80} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field htmlFor="runtime-kind" label={labels.kind}>
          <Select id="runtime-kind" name="kind" defaultValue="inbound">
            <option value="inbound">{labels.inbound}</option>
            <option value="managed">{labels.managed}</option>
          </Select>
        </Field>
        <Field htmlFor="runtime-adapter" label={labels.adapter}>
          <Select id="runtime-adapter" name="adapter" defaultValue="">
            <option value="">—</option>
            {adapters.map((adapter) => (
              <option key={adapter} value={adapter}>
                {adapter}
              </option>
            ))}
          </Select>
        </Field>
        <Field htmlFor="runtime-model" label={labels.model}>
          <Input id="runtime-model" name="model" maxLength={120} />
        </Field>
        <Field htmlFor="runtime-credential" label={labels.credential} hint={labels.credentialHint}>
          <Input
            id="runtime-credential"
            name="credentialRef"
            maxLength={120}
            placeholder={labels.credentialPlaceholder}
            className="font-mono uppercase"
          />
        </Field>
      </div>
      <Button type="submit">{labels.submit}</Button>
    </form>
  );
}

export interface UntrustedWritePolicyLabels {
  untrustedScopes: string;
  untrustedScopesHint: string;
  untrustedScopesPlaceholder: string;
  untrustedMax: string;
  untrustedPresets: string;
  presetStrict: string;
  presetLeadSpamTriage: string;
  presetInboxReplies: string;
  presetBookingDesk: string;
}

const PRESET_ORDER: readonly UntrustedWritePresetKey[] = [
  "strict",
  "lead_spam_triage",
  "inbox_replies",
  "booking_desk",
];

function presetLabel(key: UntrustedWritePresetKey, labels: UntrustedWritePolicyLabels): string {
  if (key === "lead_spam_triage") return labels.presetLeadSpamTriage;
  if (key === "inbox_replies") return labels.presetInboxReplies;
  if (key === "booking_desk") return labels.presetBookingDesk;
  return labels.presetStrict;
}

function UntrustedWritePolicyFields({
  idPrefix,
  defaultScopes = [],
  defaultMax = DEFAULT_MAX_UNTRUSTED_WRITES_PER_RUN,
  labels,
}: {
  idPrefix: string;
  defaultScopes?: readonly string[];
  defaultMax?: number;
  labels: UntrustedWritePolicyLabels;
}) {
  const [scopesText, setScopesText] = useState(defaultScopes.join(", "));
  return (
    <div className="grid gap-3 rounded-md border border-rule p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-ink-muted">{labels.untrustedPresets}:</span>
        {PRESET_ORDER.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setScopesText(UNTRUSTED_WRITE_PRESETS[key].join(", "))}
            className="rounded border border-rule px-2 py-1 text-xs font-medium text-ink hover:bg-surface-muted"
          >
            {presetLabel(key, labels)}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
        <Field
          htmlFor={`${idPrefix}-untrusted-scopes`}
          label={labels.untrustedScopes}
          hint={labels.untrustedScopesHint}
        >
          <Input
            id={`${idPrefix}-untrusted-scopes`}
            name="untrustedWriteScopes"
            value={scopesText}
            onChange={(event) => setScopesText(event.target.value)}
            placeholder={labels.untrustedScopesPlaceholder}
            className="font-mono text-xs"
          />
        </Field>
        <Field htmlFor={`${idPrefix}-untrusted-max`} label={labels.untrustedMax}>
          <Input
            id={`${idPrefix}-untrusted-max`}
            name="maxUntrustedWritesPerRun"
            type="number"
            min={0}
            max={MAX_UNTRUSTED_WRITES_PER_RUN_LIMIT}
            defaultValue={String(defaultMax)}
          />
        </Field>
      </div>
    </div>
  );
}

export function UpdateAgentForm({
  agent,
  labels,
}: {
  agent: {
    id: string;
    role: string;
    autonomy: "suggest" | "approve" | "autonomous";
    untrustedWriteScopes: readonly string[];
    maxUntrustedWritesPerRun: number;
  };
  labels: UntrustedWritePolicyLabels & {
    role: string;
    autonomy: string;
    suggest: string;
    approve: string;
    autonomous: string;
    save: string;
  };
}) {
  return (
    <form action={updateAgentAction} className="grid w-full gap-3 border-t border-rule pt-3">
      <input type="hidden" name="id" value={agent.id} />
      <div className="flex flex-wrap items-end gap-2">
        <Field htmlFor={`role-${agent.id}`} label={labels.role}>
          <Input id={`role-${agent.id}`} name="role" defaultValue={agent.role} maxLength={200} />
        </Field>
        <Field htmlFor={`autonomy-${agent.id}`} label={labels.autonomy}>
          <Select id={`autonomy-${agent.id}`} name="autonomy" defaultValue={agent.autonomy}>
            <option value="suggest">{labels.suggest}</option>
            <option value="approve">{labels.approve}</option>
            <option value="autonomous">{labels.autonomous}</option>
          </Select>
        </Field>
        <Button type="submit" variant="quiet">
          {labels.save}
        </Button>
      </div>
      <UntrustedWritePolicyFields
        idPrefix={`worker-${agent.id}`}
        defaultScopes={agent.untrustedWriteScopes}
        defaultMax={agent.maxUntrustedWritesPerRun}
        labels={labels}
      />
    </form>
  );
}

export function HireAgentForm({
  connections,
  labels,
}: {
  connections: Array<{ id: string; name: string }>;
  labels: UntrustedWritePolicyLabels & {
    name: string;
    role: string;
    connection: string;
    instructions: string;
    scopes: string;
    scopesHint: string;
    scopesPlaceholder: string;
    autonomy: string;
    suggest: string;
    approve: string;
    autonomous: string;
    submit: string;
    tokenShown: string;
    tokenHint: string;
    noConnection: string;
  };
}) {
  const [state, action] = useActionState(hireAgentAction, empty);
  if (connections.length === 0) {
    return <p className="text-sm text-ink-muted">{labels.noConnection}</p>;
  }
  return (
    <form action={action} className="grid gap-4">
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      {state.token ? (
        <p role="status" className="rounded-md border border-success bg-success-soft px-3 py-2 text-sm text-success">
          <span className="font-semibold">{labels.tokenShown}</span>
          <code className="mt-1 block overflow-x-auto font-mono text-xs text-ink">{state.token}</code>
          <span className="mt-1 block text-xs text-ink-muted">{labels.tokenHint}</span>
        </p>
      ) : null}
      <Field htmlFor="hire-name" label={labels.name}>
        <Input id="hire-name" name="name" required maxLength={80} />
      </Field>
      <Field htmlFor="hire-role" label={labels.role}>
        <Input id="hire-role" name="role" required maxLength={200} />
      </Field>
      <Field htmlFor="hire-connection" label={labels.connection}>
        <Select id="hire-connection" name="connectionId" required>
          {connections.map((connection) => (
            <option key={connection.id} value={connection.id}>
              {connection.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field htmlFor="hire-instructions" label={labels.instructions}>
        <textarea
          id="hire-instructions"
          name="instructions"
          rows={3}
          maxLength={20_000}
          className="w-full rounded-md border border-rule-strong bg-field px-3 py-2 text-sm text-ink"
        />
      </Field>
      <Field htmlFor="hire-scopes" label={labels.scopes} hint={labels.scopesHint}>
        <Input id="hire-scopes" name="toolScopes" placeholder={labels.scopesPlaceholder} />
      </Field>
      <Field htmlFor="hire-autonomy" label={labels.autonomy}>
        <Select id="hire-autonomy" name="autonomy" defaultValue="suggest">
          <option value="suggest">{labels.suggest}</option>
          <option value="approve">{labels.approve}</option>
          <option value="autonomous">{labels.autonomous}</option>
        </Select>
      </Field>
      <UntrustedWritePolicyFields idPrefix="hire" labels={labels} />
      <Button type="submit">{labels.submit}</Button>
    </form>
  );
}

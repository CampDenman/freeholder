// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// PREPARED/UNRUN source boundaries; not actual bank/parent/native acceptance.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const compact = (text: string) => text.replace(/\s+/g, "").replace(/,(?=[)\]}])/g, "");
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const rawContext = read("src/modules/invoicing/controlled/controlled-cash-prospective-context.ts");
const context = compact(rawContext);
const policy = compact(read("src/modules/invoicing/controlled/controlled-target-raw-policy.ts"));

describe("genuine private retained-unapplied prospective source", () => {
  it("installs context only from the actual real-context bank reader, with no caller proof/flag/session setter", () => {
    expect(context).toContain(
      compact("const active = new WeakMap<Tx, ControlledCashProspectiveProjection>()"),
    );
    expect(context).toContain(
      compact("const proof = await readControlledAtomicCollectionCashAuthority(ctx, request)"),
    );
    expect(context).toContain(compact("active.set(ctx.tx, projection)"));
    expect(context).toContain(compact("finally { active.delete(ctx.tx); }"));
    expect(rawContext).not.toContain("current_setting(");
    expect(rawContext).not.toContain("ctx.metadata");
    expect(rawContext).not.toContain("export function set");
  });

  it("keeps actual full bank and complete PG parent evidence fresh across read-only evaluation", () => {
    expect(context).toContain(compact("physical.get(`${row.table}:${row.id}`) !== row.fingerprint"));
    expect(context).toContain(
      compact("const afterProof = await readControlledAtomicCollectionCashAuthority(ctx, request)"),
    );
    expect(context).toContain(compact("merchantTaxDigest(afterProof) !== merchantTaxDigest(proof)"));
    expect(context).toContain(compact("after.revision !== before.revision"));
    expect(context).toContain(
      compact("JSON.stringify(after.entries) !== JSON.stringify(before.entries)"),
    );
  });

  it("avoids eager service import cycles and represents retained receipts without a fictional payment UUID", () => {
    expect(context).toContain(
      compact('await import("@/modules/subscriptions/controlled/controlled-provider-collection-cash")'),
    );
    expect(rawContext).not.toContain(
      'from "@/modules/subscriptions/controlled/controlled-provider-collection-cash"',
    );
    const start = context.indexOf(compact("export type RetainedUnappliedControlledCash ="));
    const end = context.indexOf(
      compact("export type ControlledCashProspectiveProjection ="),
      start,
    );
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(context.slice(start, end)).not.toContain("paymentId");
    expect(context.slice(start, end)).toContain(compact('kind: "retained_unapplied"'));
    expect(policy).toContain(
      compact("inventory.paidMinor) !== BigInt(target.canonicalPaidMinor) + prospective.receipts.reduce"),
    );
    expect(policy).not.toContain(compact("target.canonicalPaidMinor ="));
  });

  it("requires exact complete known atom owner sets while retaining unknown/ambiguous raw debt and original default revisions", () => {
    expect(policy).toContain(compact("owners.length === 1 ? owners[0] : null"));
    expect(policy).toContain(
      compact("new Set(pages.map((row) => ref(row.id))).size === pages.length"),
    );
    expect(policy).toContain(
      compact(
        "if (!actual || !exactInvoiceSnapshot(owner, actual, data, fact.callId, historicalPaidProofs, nonpayableSubsetProofs)) return false",
      ),
    );
    expect(policy).toContain(
      compact(
        "if (targets.some((candidate) => candidate.resource.id === target.resource.id && candidate.binding?.providerInvoiceRef === ref(data.id))) return false",
      ),
    );
    expect(policy).toContain(
      compact("if (!preparation || !exactBootstrapZeroSnapshot(target, preparation, data)) return false"),
    );
    expect(policy).toContain(compact("collectionId: null, collectionIds: listOwners.map"));
    expect(policy).toContain(compact("canonicalRefunds: listOwners.map"));
    expect(compact(read("src/modules/invoicing/controlled/controlled-target-raw-classification.ts"))).toContain(
      compact("...(prospectiveRevisions.length ? { prospectiveRevisions } : {})"),
    );
    expect(rawContext).not.toContain("defineService(");
  });
});

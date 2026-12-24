<!--
Copyright (C) 2026 Tony Aly
SPDX-License-Identifier: Apache-2.0
-->

# F-criteria evidence matrix — C11.09

*C11.09's artifact. One row per live §43 C-item (row set computed from
`scripts/plan-gate.mjs` — never retyped), plus the seven §43.18 v2-deferred
mobile items, plus one row per workspace package and first-party plugin.
Columns are §43.2's F01–F12. Every cell is either a citation that resolves in
the repository or an explicit `N/A — reason`; nothing is empty, nothing is
"see above". `scripts/f-matrix.mjs` + `tests/core/f-matrix.test.ts` fail on
row-set drift, empty cells, unresolvable citations, citations of test files
outside the suite, and lazy N/A — the matrix cannot silently rot the way the
2026-09-13 audit caught evidence being stamped rather than proven.*

**Method.** For each C-item, the F04/F05/F07/F09/F12 cells transcribe the
item's own §43 annotation (plan-gate refuses a checked item that names none),
with a repository citation appended where the annotation asserted without
one. Cells for criteria the annotation does not name are derived, not
invented: F01 maps the item's migration tag onto the reviewed baseline
(`db/migrations/0000_reviewed-baseline.sql`, C10.19 — equivalence to the
pre-collapse chain is proven by `scripts/schema-baseline-identity.mjs` and
`tests/fixtures/c1019-chain.catalog`); F02/F03 cite the item's own test
files only where those files assert service-boundary or spine behaviour;
F06/F10 name the shared gates and say exactly what they do *not* prove; F11
names the changeset, deploy doc or annotation the claim lives in. Where no
honest derivation existed, the cell was curated by hand in this change. Rows
marked **v2-deferred** quote §43.18 verbatim; their obligations survive to
v2.

**Verification record.** See "Full-suite verification" below; every
`tests/…` file cited in this matrix was part of that run.

## How to read a row

- A backticked path is a claim you can open; `scripts/f-matrix.mjs` fails if
  it does not exist or if a cited test file is not in the suite.
- `N/A — reason` means the criterion does not apply to that row, with the
  specific reason why.
- "Shared gates only" and "Partial, honestly labelled" are deliberate: they
  record what the evidence proves and refuse to claim more.

## Full-suite verification

*Recorded by the C0.11 audit, 2026-09-16, on the final tree of this change.*

- **Command:** `CI=1 TEST_DATABASE_URL=postgres://postgres@127.0.0.1:55432/<fresh-db> pnpm test` (vitest run, 349 files), executed twice — runs 3 and 4 below — each on a fresh disposable PostgreSQL 16 database.
- **Result (both runs):** 3,657 tests — 3,639 passed, 17 skipped (inapplicable deploy-recipe cases in `tests/core/deploy-recipe.test.ts`), 1 failed.
- **The one failure, both times:** `tests/modules/funnel.test.ts > the funnel > reports how many of a band were also in the one before it`. This is a pre-existing cross-file isolation flake, not a defect this change introduced or touches: the test asserts exact analytics counts on the shared disposable database and intermittently collides with a concurrently sequenced file's inserts. It passed 8/8 in isolation, failed identically on the pre-change tree (the audit's first verification run, before any file of this change existed), and involves no assertion any matrix row cites — C9.07's banding claims rest on the file's other band tests, which passed. Recorded and reported per the audit's rules, not silently fixed.
- **Run 3 additionally failed** `tests/core/changelog-output.test.ts` because this change adds a changeset without regenerating `CHANGELOG.md`; the changelog was regenerated (`node scripts/generate-changelog.mjs`) and the test passed in run 4 and in isolation.
- **Every `tests/…` file cited in this matrix was part of these runs.** The suite collects the whole `tests/` tree, and `tests/core/f-matrix.test.ts` independently fails if any cited test file is not in that tree — so a citation cannot point at a file the green run never executed.
- **HEAD:** branch `docs/f-criteria-matrix`, parent `2d9cac8` (`origin/main`); the matrix and checker are part of the commit this header ships in.

### C10.32/C10.33 source addendum — 2026-11-09

The two new rows below are source evidence mappings, added after the historical
full-suite run above. That run does not qualify these new files. Focused native
matrix/changelog checks must pass on the combined source; normal hosted build
and actual storage/deployment acceptance remain OPEN in `MASTER.md`. The first
quota source CI exposed missing generated release notes and the C10.32 row;
this addendum also includes C10.33 instead of weakening either gate.

## C0.01 — Consolidate product specification, current state, dependency

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — the live plan is `MASTER.md`, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — reads or writes no customer data.
- **F08** — `tests/core/plan-gate.test.ts` — the gate suite proving this class of item; no product test applies.
- **F09** — `pnpm plan:check` / license / docs gates in CI. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — N/A — planning, legal or CI text, not a composed product journey.

## C0.02 — Retire the root roadmap and JSON session backlog; remove every

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — a planning-file retirement gate, not a product surface.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — reads or writes no customer data.
- **F08** — `tests/core/plan-gate.test.ts` — the gate suite proving this class of item; no product test applies.
- **F09** — `pnpm plan:check` / license / docs gates in CI. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — N/A — planning, legal or CI text, not a composed product journey.

## C0.03 — Record Tony Aly as owner of the original Freeholder copyright

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — copyright notices, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — reads or writes no customer data.
- **F08** — `tests/core/plan-gate.test.ts` — the gate suite proving this class of item; no product test applies.
- **F09** — `pnpm plan:check` / license / docs gates in CI. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — N/A — planning, legal or CI text, not a composed product journey.

## C0.04 — Credit Tony Aly

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — package metadata, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — reads or writes no customer data.
- **F08** — `tests/core/plan-gate.test.ts` — the gate suite proving this class of item; no product test applies.
- **F09** — `pnpm plan:check` / license / docs gates in CI. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — N/A — planning, legal or CI text, not a composed product journey.

## C0.05 — Describe the `CampDenman` GitHub organization only as the

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — repository-host wording, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — reads or writes no customer data.
- **F08** — `tests/core/plan-gate.test.ts` — the gate suite proving this class of item; no product test applies.
- **F09** — `pnpm plan:check` / license / docs gates in CI. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — N/A — planning, legal or CI text, not a composed product journey.

## C0.06 — Merge the translation-admin branch to `main` and reconcile its

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — a historical merge, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — reads or writes no customer data.
- **F08** — `tests/core/plan-gate.test.ts` — the gate suite proving this class of item; no product test applies.
- **F09** — `pnpm plan:check` / license / docs gates in CI. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — N/A — planning, legal or CI text, not a composed product journey.

## C0.07 — Require CI and the merge queue on protected `main`, including administrators

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — GitHub branch protection, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — reads or writes no customer data.
- **F08** — `tests/core/plan-gate.test.ts` — the gate suite proving this class of item; no product test applies.
- **F09** — `pnpm plan:check` / license / docs gates in CI. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — N/A — planning, legal or CI text, not a composed product journey.

## C0.08 — Add a plan-consistency gate that rejects references to retired

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — `scripts/plan-gate.mjs` / `pnpm plan:check` names the item and what it owes.
- **F05** — N/A — not an agent capability.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — N/A — reads or writes no customer data.
- **F08** — `tests/core/plan-gate.test.ts` — the gate suite proving this class of item; no product test applies.
- **F09** — `pnpm plan:check` / license / docs gates in CI. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — N/A — planning, legal or CI text, not a composed product journey.

## C0.09 — Reconcile `README.md`, setup text, package descriptions, and

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — documentation honesty, not a product surface.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — writes no customer data.
- **F08** — `tests/core/docs-availability.test.ts` — the item's unit/service/database coverage.
- **F09** — `tests/core/docs-availability.test.ts` in CI.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — N/A — this item is documentation honesty.

## C0.10 — License all Freeholder-authored code, documentation, deploy

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — license text and SPDX headers, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — reads or writes no customer data.
- **F08** — `tests/core/plan-gate.test.ts` — the gate suite proving this class of item; no product test applies.
- **F09** — `pnpm plan:check` / license / docs gates in CI. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `apache-license.md` named in §43.
- **F12** — changeset `apache-license.md` landed with the rest of the spine. — `scripts/plan-gate.mjs` (the gate this claim is enforced by).

## C0.11 — Audit every checked C-item against the twelve F-criteria, reopen or narrow

- **F01** — N/A — the audit re-verifies existing claims; it adds no schema.
- **F02** — N/A — not a service item; the audited objects are the typed services themselves.
- **F03** — `tests/core/record-participation.test.ts` — contact-merge participation re-checked as part of the audit sample.
- **F04** — N/A — the audit, not a screen.
- **F05** — N/A — not an agent capability; per-row agent surfaces are audited in the F05 column.
- **F06** — N/A — no human surface.
- **F07** — `scripts/plan-gate.mjs` + `tests/core/plan-gate.test.ts` — the missing-proof and resolvable-evidence gates the audit leans on.
- **F08** — `tests/core/f-matrix.test.ts` — the matrix checker suite added by this change, plus the sampled truth audit recorded in this row's §43 annotation.
- **F09** — `scripts/plan-gate.mjs` and `scripts/f-matrix.mjs` run in `pnpm gates`; `pnpm plan:check` in CI.
- **F10** — N/A — no owner/staff/customer UI.
- **F11** — `deploy/f-criteria-matrix.md` (this matrix) + the §43 annotation this row transcribes.
- **F12** — `deploy/f-criteria-matrix.md` composed with `tests/core/f-matrix.test.ts` — every row of the plan audited in one call.

## C0.12 — Extend `plan:check` beyond identifier syntax: checked items must

- **F01** — N/A` are understood, because evidence is written for readers rather than for a regex. It found C3.13 claiming completion while naming neither its agent surface nor its operational story. Two hundred and seventeen items checked before this clause existed sat in an explicit `PROOF_DEBT` set — bounded and visible rather than silent, only ever shrinking. C11.09 emptied it by writing
- **F02** — N/A` are understood, because evidence is written for readers rather than for a regex. It found C3.13 claiming completion while naming neither its agent surface nor its operational story. Two hundred and seventeen items checked before this clause existed sat in an explicit `PROOF_DEBT` set — bounded and visible rather than silent, only ever shrinking. C11.09 emptied it by writing
- **F03** — N/A` are understood, because evidence is written for readers rather than for a regex. It found C3.13 claiming completion while naming neither its agent surface nor its operational story. Two hundred and seventeen items checked before this clause existed sat in an explicit `PROOF_DEBT` set — bounded and visible rather than silent, only ever shrinking. C11.09 emptied it by writing
- **F04** — (or N/A why) beside each; nothing new may join it. — `tests/core/plan-gate.test.ts`.
- **F05** — N/A` are understood, because evidence is written for readers rather than for a regex. It found C3.13 claiming completion while naming neither its agent surface nor its operational story. Two hundred and seventeen items checked before this clause existed sat in an explicit `PROOF_DEBT` set — bounded and visible rather than silent, only ever shrinking. C11.09 emptied it by writing
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — (or N/A why) beside each; nothing new may join it. — `tests/core/plan-gate.test.ts`.
- **F08** — `tests/core/plan-gate.test.ts` — the gate suite proving this class of item; no product test applies.
- **F09** — (or N/A why) beside each; nothing new may join it. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — (or N/A why) beside each; nothing new may join it. — `tests/core/plan-gate.test.ts`.

## C1.01 — Replace coarse roles with named roles and per-module grants

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0017_named-roles-grants.sql`; table invariants asserted in `tests/core/roles.test.ts`.
- **F02** — `tests/core/roles.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/roles.test.ts`.
- **F04** — /admin/roles RoleManager empty/error/destructive. — screen file `app/(admin)/admin/roles/page.tsx`.
- **F05** — `roles.list`/`create`/`update`/`delete`/`assign`/`modules`/`users` at /api/v1/roles.*, OpenAPI/SDK, MCP `roles_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/roles.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/roles.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `named-roles-grants.md` named in §43.
- **F12** — `tests/core/roles.test.ts` is the composition proof.

## C1.02 — Build staff invitations, acceptance, expiry/revocation

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0018_staff-invitations.sql`; table invariants asserted in `tests/core/invitations.test.ts`.
- **F02** — `tests/core/invitations.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/invitations InvitationManager. — screen file `app/(admin)/admin/invitations/page.tsx`.
- **F05** — `invitations.create`/`list`/`revoke`/`resend`/`inspect`/`roles` at /api/v1/invitations.* and OpenAPI/SDK; MCP excludes the `invitations` family (credential issuance). `invitations.accept` is the public HTTP accept path, not a tool. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/invitations.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/invitations.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/invitations.test.ts` is the composition proof.

## C1.03 — Add TOTP/WebAuthn-capable 2FA, recovery codes, mandatory 2FA

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0019_privileged-2fa-step-up.sql`; table invariants asserted in `tests/core/two-factor.test.ts`.
- **F02** — `tests/core/two-factor.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — `/security` TOTP/WebAuthn/recovery and step-up. — `tests/core/two-factor.test.ts`.
- **F05** — `auth.beginTotpEnrollment`/`confirmTotpEnrollment`/`beginWebAuthnRegistration`/`finishWebAuthnRegistration`/`beginWebAuthnStepUp`/`finishWebAuthnStepUp`/`regenerateRecoveryCodes` at /api/v1/auth.* and OpenAPI/SDK; MCP excludes the `auth` family. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/two-factor.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/two-factor.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/two-factor.test.ts` is the composition proof.

## C1.04 — Add owner-visible session/device management, revoke-one

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0020_session-device-management.sql`; table invariants asserted in `tests/core/session-management.test.ts`.
- **F02** — `tests/core/session-management.test.ts` — session device management on the typed identity boundary, with refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — `/security` session/device revoke-one/revoke-all. — `tests/core/session-management.test.ts`.
- **F05** — `auth.listSessions`/`revokeSession`/`revokeOtherSessions`/`recentLoginSecurity` at /api/v1/auth.* and OpenAPI/SDK; MCP excludes `auth`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/session-management.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/session-management.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/session-management.test.ts` is the composition proof.

## C1.05 — Add customer magic links and portal account linking without

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0021_customer-magic-links.sql`; table invariants asserted in `tests/core/customer-magic-links.test.ts`.
- **F02** — `tests/core/customer-magic-links.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/customer-magic-links.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — customer portal magic-link sign-in, not a second contact identity. — `tests/core/customer-magic-links.test.ts`.
- **F05** — `auth.requestCustomerMagicLink`/`consumeCustomerMagicLink` at /api/v1/auth.* plus portal sign-in; MCP excludes `auth`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/customer-magic-links.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/customer-magic-links.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/customer-magic-links.test.ts` is the composition proof.

## C1.06 — Complete organizations, contact tags, owner-defined custom

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0022_contact-data-depth.sql`; table invariants asserted in `tests/core/contact-data-depth.test.ts`.
- **F02** — `tests/core/contact-data-depth.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/contact-data-depth.test.ts`.
- **F04** — /admin/contacts organizations, tags, custom fields, relationships. — screen file `app/(admin)/admin/contacts/page.tsx`.
- **F05** — `contacts.create`/`update`/`list`/`get`/`listTags` plus `contacts.createOrganization`/`listOrganizations` and custom-field/relationship services at /api/v1/contacts.*, OpenAPI/SDK, MCP `contacts_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/contact-data-depth.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/contact-data-depth.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `contact-data-depth.md` named in §43.
- **F12** — `tests/core/contact-data-depth.test.ts` is the composition proof.

## C1.07 — Build duplicate candidate detection/queue, explainable scores

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0023_contact-duplicate-review.sql`; table invariants asserted in `tests/core/contact-duplicate-review.test.ts`.
- **F02** — `tests/core/contact-duplicate-review.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/contact-duplicate-review.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — /admin/contacts/duplicates dismiss/merge/undo. — screen file `app/(admin)/admin/contacts/duplicates/page.tsx`.
- **F05** — `contacts.scanDuplicates`/`listDuplicateCandidates`/`dismissDuplicateCandidate`/`mergeDuplicateCandidate`/`merge`/`undoMerge` at /api/v1/contacts.*, MCP `contacts_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/contact-duplicate-review.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/contact-duplicate-review.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/contact-duplicate-review.test.ts` is the composition proof.

## C1.09 — Enqueue jobs inside the caller transaction; add idempotency

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0025_transactional-jobs.sql`; table invariants asserted in `tests/core/transactional-jobs.test.ts`, `tests/core/webhooks.test.ts`.
- **F02** — `tests/core/transactional-jobs.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A as a new screen — F04 is C1.10 /admin/jobs.
- **F05** — N/A as a new agent tool — enqueue is inside the caller transaction; owner/agent job control is C1.10 `platform.listJobs`/`retryJob`.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/transactional-jobs.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/transactional-jobs.test.ts`, `tests/core/webhooks.test.ts`, `tests/core/service-composition.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/background-jobs.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/transactional-jobs.test.ts` is the composition proof.

## C1.10 — Build owner job history, run detail, retry/cancel controls

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/transactional-jobs.test.ts`.
- **F02** — `tests/core/transactional-jobs.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/jobs history, retry, cancel, dead-letter. — screen file `app/(admin)/admin/jobs/page.tsx`.
- **F05** — `platform.listJobs`/`getJob`/`jobSummary`/`listJobQueues`/`cancelJob`/`retryJob`/`redriveDeadLetters` at /api/v1/platform.*, OpenAPI/SDK, MCP `platform_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/transactional-jobs.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/transactional-jobs.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/background-jobs.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `job-operations.md` named in §43.
- **F12** — `tests/core/transactional-jobs.test.ts` is the composition proof.

## C1.11 — Add dead-letter handling for unconsumed or permanently failing

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0026_outbox-dead-letters.sql`, `0028_outbox-state-invariants.sql`; table invariants asserted in `tests/core/outbox.test.ts`, `tests/core/webhooks.test.ts`.
- **F02** — `tests/core/outbox.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/jobs/outbox redacted replay with step-up. — screen file `app/(admin)/admin/jobs/outbox/page.tsx`.
- **F05** — `platform.listOutboxEvents`/`getOutboxEvent`/`replayOutboxEvent`/`outboxSummary` at /api/v1/platform.*, MCP `platform_*` (replay is step-up). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/outbox.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/outbox.test.ts`, `tests/core/webhooks.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/event-outbox.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/outbox.test.ts` is the composition proof.

## C1.13 — Add generated image alt-text suggestions with explicit human

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0030_tired_northstar.sql`; table invariants asserted in `tests/core/alt-text-adapter.test.ts`.
- **F02** — `tests/core/alt-text-adapter.test.ts` — the proposal/review ledger service enforced (human-only provider calls, stale-write protection, refusal).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/media alt-text proposal review. — screen file `app/(admin)/admin/media/page.tsx`.
- **F05** — `media.generateAltTextSuggestion`/`listAltTextSuggestionStates`/`acceptAltTextSuggestion`/`applyAltTextSuggestion` at /api/v1/media.* and SDK; provider generation is MCP-opted-out, accept/apply stay on HTTP/SDK. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/alt-text-adapter.test.ts`.
- **F08** — `tests/core/alt-text-adapter.test.ts` — the 74 focused adapter/media/doctor/MCP tests the annotation counts.
- **F09** — operator runbook `deploy/alt-text-suggestions.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `alt-text-suggestions.md` named in §43.
- **F12** — changeset `alt-text-suggestions.md` landed with the rest of the spine. — `tests/core/alt-text-adapter.test.ts`.

## C1.14 — Complete Gmail and Microsoft transactional OAuth adapters

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0031_lucky_maria_hill.sql`; table invariants asserted in `tests/core/mail-service.test.ts`.
- **F02** — `tests/core/mail-service.test.ts` + `tests/core/mail-adapters.test.ts` — typed OAuth/SMTP/broadcast adapter boundary, sender verification and suppression-state refusals.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/settings mail connect/verify/pause/test. — screen file `app/(admin)/admin/settings/page.tsx`.
- **F05** — `mail.beginOAuth`/`status`/`registerSender`/`verifySender`/`testSend`/`setDefaultSender` at /api/v1/mail.*, MCP `mail_*`; OAuth callback is /api/mail/oauth/[provider]/callback (not a tool). Feedback webhooks at /api/mail/webhooks/{postmark,resend,ses}. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/mail-service.test.ts`.
- **F08** — `tests/core/mail-service.test.ts`, `tests/core/mail-adapters.test.ts`, `tests/core/mail-oauth.test.ts`, `tests/core/mail-webhooks.test.ts` — the focused mail adapter coverage.
- **F09** — operator runbook `deploy/mail-delivery.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `mail-adapter-completion.md` named in §43.
- **F12** — changeset `mail-adapter-completion.md` landed with the rest of the spine. — `tests/core/mail-service.test.ts`.

## C1.15 — Build the notification fanout model and inbox: in-app, email

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0032_fancy_namora.sql`, `0033_thin_lady_bullseye.sql`; table invariants asserted in `tests/core/notifications.test.ts`.
- **F02** — `tests/core/notifications.test.ts` — notification fanout service: system-only creation, per-topic preference and refusal assertions.
- **F03** — `tests/core/notifications.test.ts` — contact-owned notification state repoints through a reversible merge.
- **F04** — /admin/notifications bell, queue and preferences. — screen file `app/(admin)/admin/notifications/page.tsx`.
- **F05** — `notifications.list`/`markRead`/`preferences`/`updateSettings`/`registerDevice` at /api/v1/notifications.*, MCP `notifications_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/notifications.test.ts`.
- **F08** — `tests/core/notifications.test.ts` + `tests/core/notification-ui.test.ts` — fanout model, inbox, digest and escalation coverage.
- **F09** — operator runbook `deploy/notification-fanout.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `notification-fanout-inbox.md` named in §43.
- **F12** — changeset `notification-fanout-inbox.md` landed with the rest of the spine.) #### International, analytics, security, and quality. — `tests/core/notifications.test.ts`.

## C1.16 — Finish translated site chrome and all customer-facing locale

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0034_furry_ozymandias.sql`, `0035_slim_wiccan.sql`; table invariants asserted in `tests/core/customer-locale.test.ts`, `tests/core/customer-locale-ui.test.ts`.
- **F02** — `tests/core/customer-locale.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/customer-magic-links.test.ts`, `tests/core/notifications.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — public chrome and customer portal locale, not a new admin screen. — `tests/core/customer-locale.test.ts`.
- **F05** — `i18n.getMyLocale`/`setMyLocale`/`setTranslation`/`listTranslations` at /api/v1/i18n.*, MCP `i18n_*`; contact locale is `contacts.update`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/customer-locale.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/customer-locale.test.ts`, `tests/core/customer-locale-ui.test.ts`, `tests/core/customer-magic-links.test.ts` — the item's unit/service/database coverage (+2 more cited in §43).
- **F09** — operator runbook `deploy/customer-locales.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `locale-driven-customer-surfaces.md` named in §43.
- **F12** — `tests/core/customer-locale.test.ts` is the composition proof.

## C1.17 — Complete and continuously verify English, French and Spanish

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/i18n-gate.test.ts`.
- **F02** — N/A — a catalog-completeness gate, not a typed service; the catalogs it guards are exercised in `tests/core/i18n-gate.test.ts`.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A as a screen — `tests/core/i18n-gate.test.ts` is the human-surface gate.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — a catalog-completeness gate with no customer-data surface; it refuses missing keys and unexecutable catalogs (`tests/core/i18n-gate.test.ts`).
- **F08** — `tests/core/i18n-gate.test.ts`, `tests/core/locale-quality.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `catalog-quality-rtl.md` named in §43.
- **F12** — `tests/core/i18n-gate.test.ts` — every shipped catalog parses and formats against the default locale.

## C1.18 — Add analytics consent policy, configurable retention/pruning

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0036_milky_radioactive_man.sql`; table invariants asserted in `tests/core/analytics.test.ts`, `tests/core/analytics-consent.test.ts`.
- **F02** — `tests/core/analytics.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/traffic consent and retention. — screen file `app/(admin)/admin/traffic/page.tsx`.
- **F05** — `analytics.track`/`identify`/`overview`/`exportAnonymized`/`webVitals` at /api/v1/analytics.*, MCP `analytics_*`; public beacons are /api/analytics/consent and /api/analytics/vitals. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/analytics.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/analytics.test.ts`, `tests/core/analytics-consent.test.ts`, `tests/core/analytics-governance-migration.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/analytics-governance.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `analytics-governance.md` named in §43.
- **F12** — `tests/core/analytics.test.ts` is the composition proof.

## C1.19 — Add a Content Security Policy compatible with editor preview

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0037_tidy_thunderbolts.sql`; table invariants asserted in `tests/core/csp.test.ts`, `tests/core/csp-reports.test.ts`.
- **F02** — `tests/core/csp.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — Content-Security-Policy headers, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/csp.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/csp.test.ts`, `tests/core/csp-reports.test.ts`, `tests/core/csp-migration.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/content-security-policy.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `content-security-policy.md` named in §43.
- **F12** — `tests/core/csp.test.ts` is the composition proof.

## C1.20 — Patch all actionable dependency advisories and keep a zero

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/dependency-audit.test.ts`.
- **F02** — N/A — a dependency-audit policy gate, not a typed product service.
- **F03** — N/A — no contact, money or audit surface; the ledger it writes is the exception JSON, not the spine.
- **F04** — N/A — dependency audit CI, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — a CI policy gate, not a customer-data threat model.
- **F08** — `tests/core/dependency-audit.test.ts` — advisory floors, unwaivable high/critical policy and exception-ledger expiry asserted.
- **F09** — `scripts/dependency-audit.mjs` in CI and `SECURITY.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `dependency-security-policy.md` named in §43.
- **F12** — N/A — lockfile policy, not a composed product journey.

## C1.21 — Replace simulated public accessibility checks with real-browser

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/browser/accessibility.spec.ts`.
- **F02** — `tests/browser/accessibility.spec.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A as a new screen — real-browser axe on existing journeys.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/browser/accessibility.spec.ts` covers permission, refusal and recovery.
- **F08** — `tests/browser/accessibility.spec.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/accessibility-testing.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/browser/accessibility.spec.ts` is the composition proof.

## C1.22 — Add Playwright-style browser journeys for setup, auth, editing

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/browser/journeys.spec.ts`.
- **F02** — `tests/browser/journeys.spec.ts` — the narrow 2FA-bridging identity services are exercised through the real browser login journey (wrong-password, password-plus-factor, recovery codes).
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/browser/journeys.spec.ts`.
- **F04** — N/A as a new screen — Playwright journeys over existing setup/auth/edit.
- **F05** — N/A as a new capability — the journey already mints an API key and calls POST /api/mcp `contacts_list`; no extra agent route.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/browser/journeys.spec.ts` proves refusal and recovery through the real browser; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/browser/journeys.spec.ts` — one serial production-Chromium story across setup, auth, editing, publishing, forms, contacts, translations, API keys, MCP and recovery.
- **F09** — operator runbook `deploy/browser-journeys.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/browser/journeys.spec.ts` is the composition proof.

## C1.23 — Add database backup/restore drills, complete export, media

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/ownership-export.test.ts`.
- **F02** — `tests/core/ownership-export.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — backup/restore drill, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/ownership-export.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/ownership-export.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/ownership-recovery.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/ownership-export.test.ts` is the composition proof.

## C1.24 — Make a fresh development/demo install serve a complete seeded

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/seed-demo.test.ts`.
- **F02** — N/A — install-time seeding behaviour, not a service contract.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — setup wizard demo install, not a new admin screen. — `tests/core/seed-demo.test.ts`.
- **F05** — `demo.install` and `seed.installPreset` at /api/v1/demo.install and /api/v1/seed.installPreset, MCP `demo_install`/`seed_installPreset`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/seed-demo.test.ts`.
- **F08** — `tests/core/seed-demo.test.ts` — pristine-database auto-install, in-progress refusal and explicit blank-setup preservation.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `seeded-development-home.md` named in §43.
- **F12** — changeset `seeded-development-home.md` landed with the rest of the spine. — `tests/core/seed-demo.test.ts`.

## C1.25 — Build resumable, role/capability-derived onboarding for owner

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0040_curved_purple_man.sql`; table invariants asserted in `tests/core/guidance-definitions.test.ts`, `tests/core/guidance-ui.test.ts`, `tests/core/guidance.test.ts`.
- **F02** — `tests/core/guidance.test.ts` — capability-derived task activation and permission refusal on the guidance service.
- **F03** — `tests/core/guidance.test.ts` — per-user progress is contact/user-owned and reconciliation is outcome-based.
- **F04** — /admin/guidance resumable onboarding. — screen file `app/(admin)/admin/guidance/page.tsx`.
- **F05** — `guidance.list`/`start`/`dismiss`/`reset`/`contexts` at /api/v1/guidance.*, MCP `guidance_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/guidance-definitions.test.ts`, `tests/core/guidance-ui.test.ts`, `tests/core/guidance.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/guidance.test.ts` + `tests/core/guidance-ui.test.ts` + `tests/core/guidance-definitions.test.ts` — the `guidance*` suite the annotation cites.
- **F09** — operator runbook `deploy/role-guidance.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `role-guidance.md` named in §43.
- **F12** — `tests/core/guidance-definitions.test.ts`, `tests/core/guidance-ui.test.ts`, `tests/core/guidance.test.ts` is the composition proof.

## C1.26 — Build the normalized, versioned `DemoScenario` definition/run/

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0041_red_zeigeist.sql`, `0042_worthless_naoko.sql`; table invariants asserted in `tests/core/demo-scenarios.test.ts`.
- **F02** — `tests/core/demo-scenarios.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/demo-scenarios.test.ts`.
- **F04** — /admin/demos load/reload/reset/purge. — screen file `app/(admin)/admin/demos/page.tsx`.
- **F05** — `demo.list`/`load`/`reload`/`reset`/`purge` at /api/v1/demo.*, MCP `demo_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/demo-scenarios.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/demo-scenarios.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/demo-scenarios.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/demo-scenarios.test.ts` is the composition proof.

## C1.27 — After the required C5–C9 domain modules exist, ship complete

- **F01** — no new tables — provenance is still `demo_records`. — `tests/core/demo-scenarios.test.ts`.
- **F02** — per-module load/purge/verify handlers behind `requireDemoHandlerRun`. — `tests/core/demo-scenarios.test.ts`.
- **F03** — contacts go through `contacts.resolve`; merge already covers the owned tables. — `tests/core/demo-scenarios.test.ts`.
- **F04** — /admin/demos lists all five scenarios with outcome links. — screen file `app/(admin)/admin/demos/page.tsx`.
- **F05** — `demo.load` is the same service HTTP/MCP already expose. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/demo-scenarios.test.ts` plus the existing Chromium lifecycle.
- **F08** — `tests/core/demo-scenarios.test.ts` — the item's unit/service/database coverage.
- **F09** — Apache-2.0 SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `deploy/demo-scenarios.md` and `seed/README.md`. Changeset `complete-demo-scenarios.md`.

## C1.28 — Make screen/window/tab, camera and microphone recording a

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/media-capture.test.ts`.
- **F02** — `tests/core/media-capture.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/media/record camera/microphone capture. — screen file `app/(admin)/admin/media/record/page.tsx`.
- **F05** — `media.appendCaptureChunk`/`assembleCapture`/`applyCaptureComplete` at /api/v1/media.*, MCP `media_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/media-capture.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/media-capture.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `media-capture-review.md` named in §43.
- **F12** — `tests/core/media-capture.test.ts` is the composition proof.

## C1.29 — Make phone ingest require no app: QR and expiring upload-link

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/media-capture.test.ts`.
- **F02** — `tests/core/media-capture.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — public capture link `/capture/[token]`, not a second app. — `tests/core/media-capture.test.ts`.
- **F05** — public `/capture/[token]` plus `media.completeUpload`/`registerStoredOriginal` at /api/v1/media.*; the token page is not an MCP tool. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/media-capture.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/media-capture.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `media-phone-ingest.md` named in §43.
- **F12** — `tests/core/media-capture.test.ts` is the composition proof.

## C1.30 — Model and services for the contribution channel: kinds, local

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0068_careless_jack_power.sql`; table invariants asserted in `tests/core/contribute.test.ts`.
- **F02** — `tests/core/contribute.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/contribute.test.ts`.
- **F04** — N/A as a screen — F04 is C1.31 /admin/contribute.
- **F05** — `contribute.draft`/`submit`/`list`/`get`/`attach` at /api/v1/contribute.* (C1.32 is the MCP/HTTP parity item). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/contribute.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/contribute.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/contribute.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `contribute-channel.md` named in §43.
- **F12** — `tests/core/contribute.test.ts` is the composition proof.

## C1.31 — Human surfaces: spoke compose/history, hub inbox/determination

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/contribute.test.ts`.
- **F02** — `tests/core/contribute.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/contribute compose, history, determination. — screen file `app/(admin)/admin/contribute/page.tsx`.
- **F05** — `contribute.ingest`/`triage`/`determine`/`list`/`get` at /api/v1/contribute.*; public `/contribute` is the human form, not a second contract. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/contribute.test.ts`.
- **F08** — `tests/core/contribute.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/contribute.test.ts` is the composition proof.

## C1.32 — Agent and delivery: MCP/HTTP parity from the registry; deliver

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/contribute.test.ts`.
- **F02** — `tests/core/contribute.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A as a new screen — MCP/HTTP parity of C1.31.
- **F05** — this item *is* the agent surface — `contribute.*` at /api/v1/contribute.* and MCP `contribute_*`; hub POST is the `contribute.deliver` job, not a second catalogue. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/contribute.test.ts`.
- **F08** — `tests/core/contribute.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/contribute.test.ts` is the composition proof.

## C1.33 — Code submissions: patch/diff/PR URL, DCO attestation, license

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/contribute.test.ts`.
- **F02** — `tests/core/contribute.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/contribute code-submission kind. — screen file `app/(admin)/admin/contribute/page.tsx`.
- **F05** — `contribute.submit` with the code-submission kind at /api/v1/contribute.submit, MCP `contribute_submit` (never auto-merge). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/contribute.test.ts`.
- **F08** — `tests/core/contribute.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/contribute.test.ts` is the composition proof.

## C1.34 — Reply hub determinations to the speaking instance: store a

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0069_colossal_maria_hill.sql`; table invariants asserted in `tests/core/contribute.test.ts`.
- **F02** — `tests/core/contribute.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/contribute determination reply. — screen file `app/(admin)/admin/contribute/page.tsx`.
- **F05** — `contribute.setHubEnabled`/`recordStatus` at /api/v1/contribute.*, MCP `contribute_setHubEnabled`/`contribute_recordStatus`; spoke apply is the `contribute.reply` job. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/contribute.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/contribute.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/contribute.test.ts` is the composition proof.

## C1.35 — Close outbound-request SSRF completely: resolve every webhook

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/webhooks.test.ts`.
- **F02** — `tests/core/webhooks.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — webhook destination pinning, not a screen.
- **F05** — N/A — destination pinning lives under `webhooks.create`/`test`/`replay` transport, not a new tool.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/webhooks.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/webhooks.test.ts`, `tests/core/social-http.test.ts`, `tests/core/outbound-boundaries.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/webhook-delivery.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/webhooks.test.ts` is the composition proof.

## C1.36 — Make required background work operationally truthful: expose

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/job-runtime-health.test.ts`.
- **F02** — N/A — operational truthfulness work on the job runtime, not a customer-facing service contract.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/health Doctor runtime evidence. — screen file `app/(admin)/admin/health/page.tsx`.
- **F05** — `platform.doctor` at /api/v1/platform.doctor, MCP `platform_doctor`, plus public /api/health and /api/health/live (liveness is not an MCP tool). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/job-runtime-health.test.ts`.
- **F08** — `tests/core/job-runtime-health.test.ts` + `tests/core/runtime-shutdown.test.ts` — heartbeat, queue-lag, liveness/readiness split and drain-on-shutdown.
- **F09** — operator runbook `deploy/background-jobs.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — Doctor health is the operational composition proof. — `tests/core/job-runtime-health.test.ts`.

## C1.37 — Make supply-chain and release provenance enforceable: split and

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/dependency-attestation.test.ts`.
- **F02** — N/A — CI/release provenance policy, not a product service.
- **F03** — N/A — no spine touchpoint; the evidence is pipeline configuration and attestations.
- **F04** — N/A — supply-chain provenance CI, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — CI provenance, not a customer-data threat model.
- **F08** — `tests/core/dependency-attestation.test.ts` — lockfile-keyed audit evidence and exact-digest promotion policy.
- **F09** — operator runbook `deploy/ci-release-gate.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — N/A — CI/SBOM policy, not a composed product journey.

## C1.38 — Disposable public playground

- **F01** — Existing users, roles and sessions; no additional tenant schema. `src/core/demo/playground.ts` initializes only a disposable database.
- **F02** — `src/core/demo/playground.ts` defines the entry contract; `src/core/demo/playground-policy.ts` explicitly lists editing mutations, the external-delivery block and per-surface row caps; `src/core/service.ts` enforces both at the single choke point.
- **F03** — Uses the ordinary unified contact services; no separate demo contact model. `src/core/contacts/service.ts`.
- **F04** — `app/playground/page.tsx` and the shared root banner; the browser proof signs in and edits through the real screens. `app/layout.tsx`, `tests/browser/playground.spec.ts`; container entry exercised by `scripts/playground-gate.sh`.
- **F05** — Browser-only entry is deliberately excluded from external API/MCP projections; the privileged-operation refusal is in `authorizeInput`, so every projection refuses identically and the browser proof posts to the REST API as the visitor. `tests/core/internal-services.test.ts`, `src/core/service.ts`, `tests/browser/playground.spec.ts`.
- **F06** — Entry/banner strings in all four locale catalogs; shared semantic tokens. `locales/en.json`, `src/core/design/tokens.ts`.
- **F07** — `tests/core/playground.test.ts` proves edits, privilege refusal, external-delivery refusals (mail/SMS/webhooks, with playground-off controls), the shared 300-mutations/minute ceiling and per-surface row caps; the container gate checks blocked egress.
- **F08** — `tests/core/playground.test.ts`, `tests/browser/playground.spec.ts`; `scripts/playground-gate.sh` exercises the built artifact.
- **F09** — Disposable data and files reset hourly; the reset's recovery is proven service-side (old session dead, visitor content gone, sample reinstalled). `deploy/docker-selfhost/playground/reset.sh`, `tests/core/playground.test.ts`.
- **F10** — Published sample content is installed at boot, with a persistent shared-data/reset notice. `src/modules/seed/boot.ts`, `app/layout.tsx`.
- **F11** — `deploy/docker-selfhost/playground/README.md`; `MASTER.md` §43 annotation this row transcribes; changeset `playground-hardening.md`.
- **F12** — Entry → edit → publish → API denial → reset → re-entry in one Chromium journey; `tests/browser/playground.spec.ts`, with database separation proven service-side in the same file.

## C1.39 — Owner protection and assistant connection

- **F01** — `src/core/auth/schema.ts`: existing `two_factor_challenges` and `webauthn_credentials` store identity/challenges; the new passkey-only purpose uses the existing text column without a database migration.
- **F02** — `src/core/auth/two-factor.ts` generates discoverable credentials with required user verification and redeems separate, expiring, once-only passkey challenges through the same WebAuthn verification/session implementation.
- **F03** — `src/core/apikeys/profiles.ts` projects exact permission presets onto available services; credential creation retains the existing human-only service and audit boundary.
- **F04** — `app/setup/security/page.tsx`, `app/(admin)/login/PasskeySignIn.tsx`, `app/(admin)/admin/connect/page.tsx`: protection, recovery, sign-in and connection in the actual browser flows.
- **F05** — `src/core/auth/two-factor.ts`: `auth.beginPasskeyLogin` and `auth.completePasskeyLogin` in HTTP/OpenAPI/SDK; auth stays excluded from MCP. Business MCP capabilities still derive from the registry.
- **F06** — `app/(admin)/security/SecurityControls.tsx` offers passkey and authenticator enrollment, recovery download and saved-code acknowledgment; locale catalogs cover all four shipped languages.
- **F07** — `tests/core/two-factor.test.ts` rejects TOTP completion of anonymous passkey challenges and equalizes unknown-account failure; `tests/browser/agent-launch.spec.ts` verifies actual WebAuthn and forbidden MCP operations.
- **F08** — `tests/browser/agent-launch.spec.ts` runs real-browser accessibility checks in both themes; UI uses shared semantic tokens and form controls.
- **F09** — `deploy/agent-launch.md` documents password/factor fallback, domain changes, connection revocation and ownership of recovery material.
- **F10** — N/A — no new provider integration or plugin package; existing identity services and ordinary connection settings are reused.
- **F11** — `MASTER.md` §43 C1.39 and `CHANGELOG.md` (`scripts/generate-changelog.mjs`) record the scope and owner-visible change.
- **F12** — `tests/browser/agent-launch.spec.ts` composes claim, enrollment, recovery, passwordless sign-in, key issuance, actual MCP publishing/public rendering and refusal. Actual Replit/Lovable accounts remain C3.28.

## C2.01 — Separate working drafts from published revisions for every

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-lifecycle.test.ts`.
- **F02** — `tests/core/cms-lifecycle.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] working draft vs published. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — `cms.updatePage`/`publishPage` at /api/v1/cms.updatePage and /api/v1/cms.publishPage, MCP `cms_updatePage`/`cms_publishPage`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-lifecycle.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/cms-lifecycle.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-content-lifecycle.md` named in §43.
- **F12** — `tests/core/cms-lifecycle.test.ts` is the composition proof.

## C2.02 — Add preview links, scheduled publish/unpublish, approval state

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-lifecycle.test.ts`.
- **F02** — `tests/core/cms-lifecycle.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] preview, schedule, approval. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — `cms.createPreviewLink`/`schedulePage`/`requestApproval`/`compareRevisions`/`snapshotRevision`/`restoreRevision`/`listRevisions` at /api/v1/cms.*, MCP `cms_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-lifecycle.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/cms-lifecycle.test.ts`, `tests/core/cms-history.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-author-history.md` named in §43.
- **F12** — `tests/core/cms-lifecycle.test.ts` is the composition proof.

## C2.03 — Add optimistic concurrency/version tokens, presence, edit

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-lifecycle.test.ts`.
- **F02** — `tests/core/cms-lifecycle.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] presence and edit lease. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — `cms.updatePage` version tokens plus `cms.heartbeatPresence`/`listPresence`/`leavePresence` at /api/v1/cms.*, MCP `cms_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-lifecycle.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/cms-lifecycle.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-collab-presence-comments.md` named in §43.
- **F12** — `tests/core/cms-lifecycle.test.ts` is the composition proof.

## C2.04 — Add comments, mentions, review requests and resolved threads

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-lifecycle.test.ts`.
- **F02** — `tests/core/cms-lifecycle.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] comments and review requests. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — `cms.addComment`/`listComments`/`resolveThread`/`requestReview`/`decideReview` at /api/v1/cms.*, MCP `cms_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-lifecycle.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/cms-lifecycle.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-collab-presence-comments.md` named in §43.
- **F12** — `tests/core/cms-lifecycle.test.ts` is the composition proof.

## C2.05 — Specify and implement constrained typed rich-text inline nodes

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-rich.test.ts`.
- **F02** — `tests/core/cms-rich.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] PageEditor rich text. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — N/A as a distinct tool — typed inline nodes persist through `cms.updatePage` at /api/v1/cms.updatePage / MCP `cms_updatePage`.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-rich.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/cms-rich.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-rich-editor-foundations.md` named in §43.
- **F12** — `tests/core/cms-rich.test.ts` is the composition proof.

## C2.06 — Add slash-command insertion, keyboard block movement, undo/

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-rich.test.ts`.
- **F02** — `tests/core/cms-rich.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] slash-command and keyboard movement. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — N/A as a distinct tool — slash-command/keyboard/undo are editor chrome; the page is still `cms.updatePage`.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-rich.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/cms-rich.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-rich-editor-foundations.md` named in §43.
- **F12** — `tests/core/cms-rich.test.ts` is the composition proof.) #### Complete block and design vocabulary

## C2.07 — Finish foundational blocks: rich text, heading, image, video

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-rich.test.ts`.
- **F02** — `tests/core/cms-rich.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] foundational blocks. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — foundational blocks persist through `cms.updatePage`; the custom-HTML sanitizer is not an MCP tool. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-rich.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/cms-rich.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/cms-rich.test.ts` is the composition proof.

## C2.08 — Finish trust/content blocks: FAQ with schema, testimonial/

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-blocks.test.ts`.
- **F02** — `tests/core/cms-blocks.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] FAQ/testimonial blocks. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — FAQ/testimonial/gallery/map/share blocks persist through `cms.updatePage` at /api/v1/cms.updatePage, MCP `cms_updatePage`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-blocks.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/cms-blocks.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-surface-blocks.md` named in §43.
- **F12** — `tests/core/cms-blocks.test.ts` is the composition proof.

## C2.09 — Finish conversion blocks: live product/service card, booking

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-blocks.test.ts`.
- **F02** — `tests/core/cms-blocks.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] conversion blocks. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — conversion blocks persist through `cms.updatePage`; public submit paths are `cms.submitQuoteRequest`/`cms.submitSiteChat`/`cms.submitTipIntent`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-blocks.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/cms-blocks.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-surface-blocks.md` named in §43.
- **F12** — `tests/core/cms-blocks.test.ts` is the composition proof.

## C2.10 — Finish controlled-access/revenue blocks: paywall gate and ad

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-blocks.test.ts`.
- **F02** — `tests/core/cms-blocks.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] paywall/ad blocks. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — paywall/ad blocks persist through `cms.updatePage`; evaluation is `paywalls.evaluate` / `ads.slotByCode` (C9.15/C9.17). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-blocks.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/cms-blocks.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-surface-blocks.md` named in §43.
- **F12** — `tests/core/cms-blocks.test.ts` is the composition proof.

## C2.11 — Make headers, footers, navigation, announcement bars and menus

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-sections.test.ts`.
- **F02** — `tests/core/cms-sections.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/sections header/footer/nav/announcement. — screen file `app/(admin)/admin/sections/page.tsx`.
- **F05** — `cms.createSection`/`listSections`/`updateSection`/`getSection` at /api/v1/cms.*, MCP `cms_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-sections.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/cms-sections.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-chrome-sections.md` named in §43.
- **F12** — `tests/core/cms-sections.test.ts` is the composition proof.

## C2.12 — Support save-as-Section, synced instances, detach-to-copy

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-sections.test.ts`.
- **F02** — `tests/core/cms-sections.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/sections save-as-section and detach. — screen file `app/(admin)/admin/sections/page.tsx`.
- **F05** — `cms.saveAsSection`/`detachSection`/`deleteSection` at /api/v1/cms.*, MCP `cms_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-sections.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/cms-sections.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-section-instances.md` named in §43.
- **F12** — `tests/core/cms-sections.test.ts` is the composition proof.

## C2.13 — Build page/post/product/service/email templates and per-business

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-templates.test.ts`.
- **F02** — `tests/core/cms-templates.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/templates page/email templates. — screen file `app/(admin)/admin/templates/page.tsx`.
- **F05** — `cms.listTemplates`/`updateTemplate`/`resetTemplate`/`createFromTemplate`/`previewTemplate`/`ensureTemplates` at /api/v1/cms.*, MCP `cms_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-templates.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/cms-templates.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-templates.md` named in §43.
- **F12** — `tests/core/cms-templates.test.ts` is the composition proof.

## C2.14 — Add per-entity layout overrides and clean detach/rejoin behavior

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-layouts.test.ts`.
- **F02** — `tests/core/cms-layouts.test.ts` — section/layout mutations through the typed CMS service with validation and refusal.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages/[id] layout detach/rejoin. — screen file `app/(admin)/admin/pages/[id]/page.tsx`.
- **F05** — `cms.attachLayout`/`detachLayout`/`rejoinLayout`/`getLayout` at /api/v1/cms.*, MCP `cms_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-layouts.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/cms-layouts.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-entity-layouts.md` named in §43.
- **F12** — `tests/core/cms-layouts.test.ts` is the composition proof.

## C2.15 — Build visual design controls over semantic tokens: colors

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/design-tokens.test.ts`.
- **F02** — `tests/core/design-tokens.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/design-tokens.test.ts`.
- **F04** — /admin/design semantic tokens. — screen file `app/(admin)/admin/design/page.tsx`.
- **F05** — `settings.getDesign`/`updateDesign`/`resetDesign` at /api/v1/settings.*, MCP `settings_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/design-tokens.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/design-tokens.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-design-tokens.md` named in §43.
- **F12** — `tests/core/design-tokens.test.ts` is the composition proof.

## C2.16 — Support locale-aware content workflow, side-by-side source/

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-translation-workflow.test.ts`.
- **F02** — `tests/core/cms-translation-workflow.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/translations side-by-side workflow. — screen file `app/(admin)/admin/translations/page.tsx`.
- **F05** — `cms.draftPageTranslation`/`pageTranslationReport` at /api/v1/cms.*, MCP `cms_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-translation-workflow.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/cms-translation-workflow.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-locale-workflow.md` named in §43.
- **F12** — `tests/core/cms-translation-workflow.test.ts` is the composition proof.) #### Experiments, email, SEO, and performance

## C2.17 — Add variants to blocks, Sections, pages and entity layouts

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-experiments.test.ts`.
- **F02** — `tests/core/cms-experiments.test.ts` — variant persistence and sticky assignment through the typed CMS service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/experiments variants. — screen file `app/(admin)/admin/experiments/page.tsx`.
- **F05** — experiment/variant blocks persist through `cms.updatePage`; sticky assignment is server-side, not a separate MCP family. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-experiments.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/cms-experiments.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/cms-experiments.test.ts` is the composition proof.

## C2.18 — Record experiment impressions/conversions and join outcomes to

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/analytics-experiments.test.ts`.
- **F02** — `tests/core/analytics-experiments.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/analytics-experiments.test.ts`.
- **F04** — /admin/experiments impressions. — screen file `app/(admin)/admin/experiments/page.tsx`.
- **F05** — `analytics.recordExperimentImpressions`/`recordExperimentConversion`/`experimentReport` at /api/v1/analytics.*, MCP `analytics_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/analytics-experiments.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/analytics-experiments.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/analytics-experiments.test.ts` is the composition proof.

## C2.19 — Reuse the block editor for email-safe output with restricted

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-email.test.ts`.
- **F02** — `tests/core/cms-email.test.ts` — transactional email templates on the typed CMS boundary with stable errors.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages empty/error/recovery. — screen file `app/(admin)/admin/pages/page.tsx`.
- **F05** — `cms.previewEmail`/`testSendEmail` at /api/v1/cms.previewEmail and /api/v1/cms.testSendEmail, MCP `cms_previewEmail`/`cms_testSendEmail`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-email.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/cms-email.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-email-editor.md` named in §43.
- **F12** — `tests/core/cms-email.test.ts` is the composition proof.

## C2.20 — Enforce one H1, heading order, semantic landmarks, required alt

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-a11y.test.ts`.
- **F02** — `tests/core/cms-a11y.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/cms-a11y.test.ts`.
- **F04** — N/A as a new screen — editor a11y of C2.05–C2.10.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — publish refuses 0 or 2+ H1s. — `tests/core/cms-a11y.test.ts`.
- **F08** — `tests/core/cms-a11y.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A — heading order is not a backup/export record. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-a11y-hints.md` named in §43.
- **F12** — `tests/core/cms-a11y.test.ts` is the composition proof.

## C2.21 — Generate OG images, IndexNow notifications and product/location/

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/seo-surface.test.ts`.
- **F02** — `tests/core/seo-surface.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/builder prompt-to-proposal. — screen file `app/(admin)/admin/builder/page.tsx`.
- **F05** — public `/og`, `/feeds/[kind]`, `/indexnow-key` plus `seo.submitIndexNow` at /api/v1/seo.submitIndexNow, MCP `seo_submitIndexNow`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/seo-surface.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/seo-surface.test.ts`, `tests/core/seo-public-entities.test.ts`, `tests/core/catalog-public-pages.test.ts` — the item's unit/service/database coverage (+2 more cited in §43).
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `events-newsletters-seo.md` named in §43.
- **F12** — `tests/core/seo-surface.test.ts` is the composition proof.

## C2.22 — Add draft/published cache invalidation, image and page budgets

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/cms-cache.test.ts`.
- **F02** — `tests/core/cms-cache.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/builder apply/rollback proposal. — screen file `app/(admin)/admin/builder/page.tsx`.
- **F05** — N/A as a new tool — cache bust and page/image budgets run inside `cms.publishPage`/`cms.updatePage`.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/cms-cache.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/cms-cache.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-cache-budgets.md` named in §43.
- **F12** — `tests/core/cms-cache.test.ts` is the composition proof.

## C2.23 — Prove a plugin can register a schema, renderer, editor fields

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0073_plain_lilandra.sql`; table invariants asserted in `tests/core/cms-plugin-proof.test.ts`.
- **F02** — `tests/core/cms-plugin-proof.test.ts` — plugin-provided CMS fields render through the typed host contract.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — editor performance budgets, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/cms-plugin-proof.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/cms-plugin-proof.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `cms-plugin-proof.md` named in §43.
- **F12** — `tests/core/cms-plugin-proof.test.ts` is the composition proof.

## C2.24 — Build the storefront commerce blocks

- **F01** — N/A — no schema in this item — the blocks render C3.25's taxonomy and the existing cart services; the tables belong to C3.25 and C5.20–C5.22.
- **F02** — N/A — no new service in this item — block `resolve` calls the existing services through the registry; service-boundary proof stays with those services.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A until built — the deliverable is public page blocks (add-to-cart, collection, facet, search); the checked item will cite the block files under `src/modules/cms/blocks/` and their browser coverage.
- **F05** — N/A — not an agent capability — blocks render through existing HTTP-projected services.
- **F06** — N/A — no shipped strings yet — locale and WCAG gates cover the blocks when they land.
- **F07** — N/A — no executable path yet — safety evidence belongs to the landing change, riding on the cart-access boundary proven in `tests/core/cart-access.test.ts`.
- **F08** — N/A — nothing executable is claimed yet — the landing change adds tests under `tests/` and names them here.
- **F09** — N/A — no new jobs or storage — blocks resolve per request from existing services.
- **F10** — N/A — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 C2.24 annotation + `deploy/c324-storefront-parity-2026-09-29.md` (the mapping carrying this item's gap list).
- **F12** — N/A — no composed journey is claimed yet — the public browse→cart→checkout journey this item composes is proven when C3.25 lands.

## C2.25 — World-class visual editing: true what-you-see-is-what-renders editing

- **F01** — N/A — no schema yet — the first deliverable is the dated current-state UX audit; tables belong to the overhaul it schedules.
- **F02** — N/A — no new service in the audit deliverable — overhaul services will name their typed coverage when they land.
- **F03** — N/A — the item claims no executable yet — nothing to wire into the contact, money or audit spine.
- **F04** — N/A — nothing executable is claimed yet — the overhaul's editor screens become the human-surface evidence when it lands.
- **F05** — N/A — no agent surface is part of the audit — HTTP/MCP evidence arrives with the overhaul.
- **F06** — N/A — the audit changes no shipped strings — locale gates keep covering whatever surfaces the overhaul touches.
- **F07** — N/A — the audit adds no executable path — safety evidence belongs to each overhaul change.
- **F08** — N/A — nothing executable is claimed yet — the overhaul adds tests under `tests/` and names them here.
- **F09** — N/A — no new jobs or storage — the audit is a document plus the overhaul it schedules.
- **F10** — N/A — the audit is not a setup or help surface.
- **F11** — N/A — no doc ships with this change itself — the dated UX audit lands under `deploy/` or `docs/` as the item's first evidence, and this row updates then.
- **F12** — N/A — no composed journey is claimed yet — the browser journeys proving drag, drop, inline edit and store-section composition are the composition proof the overhaul must name.

## C2.26 — Public blog index

- **F01** — Additive customer identifiers and asset privacy backfill: `db/migrations/0022_customer_surfaces.sql`.
- **F02** — Typed shared services: `src/modules/cms/blog.tsx`; customer identity and refusal tests: `tests/modules/customer-surfaces.test.ts`.
- **F03** — Canonical contact, invoice, grant and share-policy composition: `tests/modules/customer-surfaces.test.ts`.
- **F04** — Human surface: `app/(admin)/admin/blog/page.tsx`; browser evidence: `tests/browser/customer-surfaces.spec.ts`.
- **F05** — The service registry projects the same schemas and permissions to HTTP/MCP: `src/modules/cms/blog.tsx`, `packages/sdk/src/generated.ts`.
- **F06** — Four locale catalogs: `locales/en.json`, `locales/fr.json`, `locales/es.json`, `locales/ar.json`; runtime catalog gate: `tests/core/locale-quality.test.ts`.
- **F07** — Customer ownership, stale terms, duplicate reservations, payment-bound grants and private downloads: `tests/modules/customer-surfaces.test.ts`.
- **F08** — Database regressions: `tests/modules/customer-surfaces.test.ts`; browser forms: `tests/browser/customer-surfaces.spec.ts`.
- **F09** — Provider and deployment limitations remain explicit: `deploy/customer-surfaces-2026-10-07.md`; no mocked live-provider acceptance is claimed.
- **F10** — Configuration and customer entry points: `deploy/customer-surfaces-2026-10-07.md`.
- **F11** — Beta release notes: `CHANGELOG.md` (`scripts/generate-changelog.mjs`); scope and remaining acceptance: `deploy/customer-surfaces-2026-10-07.md`.
- **F12** — Composed software journeys: `tests/browser/customer-surfaces.spec.ts`, `tests/modules/customer-surfaces.test.ts`; actual provider acceptance remains open in `MASTER.md`.

## C2.27 — Blog categories and tags

- **F01** — Additive blog and reader-comment schema: `db/migrations/0061_blog_structure.sql`, `db/migrations/0062_blog_reader_comments.sql`.
- **F02** — Shared typed services: `src/modules/cms/blog-service.ts`, `src/modules/cms/blog-comments.ts`; refusal and published-only checks in `tests/core/blog-structure-comments.test.ts`.
- **F03** — Contact resolution, merge/undo, export and erasure: `src/modules/cms/blog-comments.ts`, `tests/core/blog-structure-comments.test.ts`; author contact details stay private.
- **F04** — Owner blog, taxonomy, author and moderation screens: `app/(admin)/admin/blog/page.tsx`, `app/(admin)/admin/blog/[kind]/page.tsx`, `app/(admin)/admin/blog/comments/page.tsx`.
- **F05** — Registry HTTP/MCP projections and generated SDK: `src/modules/cms/service.ts`, `packages/sdk/src/generated.ts`.
- **F06** — Four locale catalogs and semantic tokens: `locales/en.json`, `locales/fr.json`, `locales/es.json`, `locales/ar.json`; production-build browser coverage and hosted light/dark Axe acceptance are recorded in `deploy/blog-wordpress-2026-11-07.md`.
- **F07** — Public email exclusion, moderated publication, honeypot, closed comments, contact merge and erasure: `tests/core/blog-structure-comments.test.ts`.
- **F08** — Migration/rollback regressions: `tests/core/wordpress-import-flow.test.ts`; parser regressions: `tests/core/wordpress-import.test.ts`; redirect projection: `tests/core/legacy-redirect-proxy.test.ts`.
- **F09** — Explicit operational limits, source crawl and cutover review: `deploy/blog-wordpress-2026-11-07.md`.
- **F10** — Bounded redirect lookup, no cookie forwarding and outage fallback: `src/core/seo/legacy-proxy.ts`, `tests/core/legacy-redirect-proxy.test.ts`; scale acceptance remains pending.
- **F11** — Release notes and qualified claims: `CHANGELOG.md` (`scripts/generate-changelog.mjs`), `deploy/blog-wordpress-2026-11-07.md`.
- **F12** — Native import/privacy regressions: `tests/core/wordpress-import-flow.test.ts`, `tests/core/blog-structure-comments.test.ts`; the production-build browser and ten hosted demo checks passed, including the single 301. Production and actual source URL acceptance remain open in `deploy/blog-wordpress-2026-11-07.md`.

## C2.28 — Blog author profiles

- **F01** — Additive blog and reader-comment schema: `db/migrations/0061_blog_structure.sql`, `db/migrations/0062_blog_reader_comments.sql`.
- **F02** — Shared typed services: `src/modules/cms/blog-service.ts`, `src/modules/cms/blog-comments.ts`; refusal and published-only checks in `tests/core/blog-structure-comments.test.ts`.
- **F03** — Contact resolution, merge/undo, export and erasure: `src/modules/cms/blog-comments.ts`, `tests/core/blog-structure-comments.test.ts`; author contact details stay private.
- **F04** — Owner blog, taxonomy, author and moderation screens: `app/(admin)/admin/blog/page.tsx`, `app/(admin)/admin/blog/[kind]/page.tsx`, `app/(admin)/admin/blog/comments/page.tsx`.
- **F05** — Registry HTTP/MCP projections and generated SDK: `src/modules/cms/service.ts`, `packages/sdk/src/generated.ts`.
- **F06** — Four locale catalogs and semantic tokens: `locales/en.json`, `locales/fr.json`, `locales/es.json`, `locales/ar.json`; production-build browser coverage and hosted light/dark Axe acceptance are recorded in `deploy/blog-wordpress-2026-11-07.md`.
- **F07** — Public email exclusion, moderated publication, honeypot, closed comments, contact merge and erasure: `tests/core/blog-structure-comments.test.ts`.
- **F08** — Migration/rollback regressions: `tests/core/wordpress-import-flow.test.ts`; parser regressions: `tests/core/wordpress-import.test.ts`; redirect projection: `tests/core/legacy-redirect-proxy.test.ts`.
- **F09** — Explicit operational limits, source crawl and cutover review: `deploy/blog-wordpress-2026-11-07.md`.
- **F10** — Bounded redirect lookup, no cookie forwarding and outage fallback: `src/core/seo/legacy-proxy.ts`, `tests/core/legacy-redirect-proxy.test.ts`; scale acceptance remains pending.
- **F11** — Release notes and qualified claims: `CHANGELOG.md` (`scripts/generate-changelog.mjs`), `deploy/blog-wordpress-2026-11-07.md`.
- **F12** — Native import/privacy regressions: `tests/core/wordpress-import-flow.test.ts`, `tests/core/blog-structure-comments.test.ts`; the production-build browser and ten hosted demo checks passed, including the single 301. Production and actual source URL acceptance remain open in `deploy/blog-wordpress-2026-11-07.md`.

## C2.29 — Moderated public reader comments

- **F01** — Additive blog and reader-comment schema: `db/migrations/0061_blog_structure.sql`, `db/migrations/0062_blog_reader_comments.sql`.
- **F02** — Shared typed services: `src/modules/cms/blog-service.ts`, `src/modules/cms/blog-comments.ts`; refusal and published-only checks in `tests/core/blog-structure-comments.test.ts`.
- **F03** — Contact resolution, merge/undo, export and erasure: `src/modules/cms/blog-comments.ts`, `tests/core/blog-structure-comments.test.ts`, `src/core/import/privacy.ts`, `tests/core/import-source-privacy.test.ts`; cached readers follow existing contact identity and scoped erasure.
- **F04** — Owner blog, taxonomy, author and moderation screens: `app/(admin)/admin/blog/page.tsx`, `app/(admin)/admin/blog/[kind]/page.tsx`, `app/(admin)/admin/blog/comments/page.tsx`.
- **F05** — Registry HTTP/MCP projections and generated SDK: `src/modules/cms/service.ts`, `packages/sdk/src/generated.ts`.
- **F06** — Four locale catalogs and semantic tokens: `locales/en.json`, `locales/fr.json`, `locales/es.json`, `locales/ar.json`; production-build browser coverage and hosted light/dark Axe acceptance are recorded in `deploy/blog-wordpress-2026-11-07.md`.
- **F07** — Public email exclusion, moderated publication, honeypot, closed comments, contact merge and erasure: `tests/core/blog-structure-comments.test.ts`.
- **F08** — Legacy reader cleanup/quarantine and prior-image cutover refusal: `db/migrations/0069_import_reader_privacy.sql`, `tests/core/import-source-privacy.test.ts`; migration/rollback regressions: `tests/core/wordpress-import-flow.test.ts`; parser regressions: `tests/core/wordpress-import.test.ts`; redirect projection: `tests/core/legacy-redirect-proxy.test.ts`.
- **F09** — `tests/core/import-raw-source-erasure.test.ts` covers raw-byte pending acknowledgement, provider failure, holds, historical audit cleanup and snapshot races; `deploy/import-source-storage.md` records the original-task recovery boundary. Reader cache export/erasure, named holds and source recovery: `deploy/import-reader-privacy.md`; explicit operational limits, source crawl and cutover review: `deploy/blog-wordpress-2026-11-07.md`.
- **F10** — Bounded redirect lookup, no cookie forwarding and outage fallback: `src/core/seo/legacy-proxy.ts`, `tests/core/legacy-redirect-proxy.test.ts`; scale acceptance remains pending.
- **F11** — Release notes and qualified claims: `CHANGELOG.md` (`scripts/generate-changelog.mjs`), `deploy/blog-wordpress-2026-11-07.md`.
- **F12** — Native import/privacy regressions: `tests/core/wordpress-import-flow.test.ts`, `tests/core/blog-structure-comments.test.ts`; the production-build browser and ten hosted demo checks passed, including the single 301. Production and actual source URL acceptance remain open in `deploy/blog-wordpress-2026-11-07.md`.


The private graph-reader review correction is covered by
`tests/core/import-graph-reader-review.test.ts`: a real501-item WXR requires
fresh human review before importing its unknown reader, denies direct private
child review, and projects the exact chosen person while retaining original
receipt ownership and the child's operation checkpoint. The before SQL55000
and unchanged after9.00s are recorded in `deploy/import-reader-privacy.md`.
The repair adds only73 graph-writer ABI admission after existing checks in
`reader-ownership.ts`; API/schema/locale surfaces remain unchanged. Changeset:
`CHANGELOG.md` (`scripts/generate-changelog.mjs`). No complete C2.29/C3.46 acceptance
or new production/browser/provider qualification is claimed by this fix.

## C3.01 — Add required output schemas to every service and validate

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/service-output.test.ts`.
- **F02** — `tests/core/service-output.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/service-output.test.ts`.
- **F04** — N/A — service contract shape, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — a schema-completeness gate, not a customer-data threat model.
- **F08** — `tests/core/service-output.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A — output schemas are not operational records. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `service-output-schemas.md` named in §43.
- **F12** — `tests/core/service-output.test.ts` is the completeness proof.

## C3.02 — Generate complete OpenAPI request, success, error, auth and

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/contract-projections.test.ts`.
- **F02** — `tests/core/contract-projections.test.ts` — registry-derived projections keep the typed contract stable.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — HTTP /api/v1 OpenAPI, not a new admin screen. — `tests/core/contract-projections.test.ts`.
- **F05** — this item *is* GET /api/openapi.json documenting every /api/v1/{service} path. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/contract-projections.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/contract-projections.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/contract-projections.test.ts` is the composition proof.

## C3.03 — Generate and test `@freeholder/sdk` types/client from the live

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/sdk.test.ts`.
- **F02** — `tests/core/sdk.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — generated SDK, not a screen.
- **F05** — this item *is* `@freeholder/sdk` generated from that OpenAPI; no extra routes. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/sdk.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/sdk.test.ts`, `tests/core/sdk-schema.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/sdk.test.ts` is the composition proof.

## C3.04 — Make MCP discovery actor-aware—including actor kind, service

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/mcp.test.ts`.
- **F02** — `tests/core/mcp.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/settings API keys. — screen file `app/(admin)/admin/settings/page.tsx`.
- **F05** — POST /api/mcp tools/list is actor-filtered; `apikeys.create`/`list`/`revoke`/`scopes` stay HTTP/SDK (/api/v1/apikeys.*) because MCP excludes the `apikeys` family. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/mcp.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/mcp.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/mcp.test.ts` is the composition proof.

## C3.05 — Complete MCP resources/prompts and supported transport/session

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/mcp.test.ts`.
- **F02** — `tests/core/mcp.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — MCP /api/mcp, not a new admin screen. — `tests/core/mcp.test.ts`.
- **F05** — POST /api/mcp `resources/list|read` on `freeholder://contract/*` and `prompts/list|get`; session header only, no second registry. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/mcp.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/mcp.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/mcp.test.ts` is the composition proof.

## C3.06 — Generate human reference docs and `llms.txt` contract sections

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/contract-projections.test.ts`.
- **F02** — `tests/core/contract-projections.test.ts` — the OpenAPI/SDK projection round-trips against the registry.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/settings webhooks create/pause/test. — screen file `app/(admin)/admin/settings/page.tsx`.
- **F05** — GET /llms.txt and GET /llms-full.txt are the human/LLM projection of the same registry. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/contract-projections.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/contract-projections.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/contract-projections.test.ts` is the composition proof.

## C3.07 — Add webhook subscriptions, delivery inspection/replay, schema

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/webhooks.test.ts`.
- **F02** — `tests/core/webhooks.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/settings webhook inspect/replay (C11.09 F04). — screen file `app/(admin)/admin/settings/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `webhooks.create`/`list`/`update`/`remove`/`test`/`inspectDelivery`/`replay`/`rotateEndpoint`/`rotateSecret` at /api/v1/webhooks.*, MCP `webhooks_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/webhooks.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/webhooks.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/webhooks.test.ts` is the composition proof.) #### Plugin system and registries

## C3.08 — Finalize plugin manifest/version/capability contracts, module

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/plugin-contract.test.ts`.
- **F02** — `tests/core/plugin-contract.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — plugin contract, not a screen.
- **F05** — N/A as an instance agent tool — `@freeholder/plugin-kit` `definePlugin` contract; plugin services join /api/v1 and MCP only after install (C3.09).
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/plugin-contract.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/plugin-contract.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/plugin-contract.test.ts` is the composition proof.

## C3.09 — Implement install, enable, disable, update and uninstall with

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/plugins-lifecycle.test.ts`.
- **F02** — `tests/core/plugins-lifecycle.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/plugins install/enable/disable/uninstall. — screen file `app/(admin)/admin/plugins/page.tsx`.
- **F05** — `plugins.install`/`enable`/`disable`/`update`/`rollback`/`uninstall`/`list`/`get` at /api/v1/plugins.*, MCP `plugins_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/plugins-lifecycle.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/plugins-lifecycle.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/plugins-lifecycle.test.ts` is the composition proof.

## C3.10 — Enforce plugin boundaries and failure isolation so a bad plugin

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/plugins-lifecycle.test.ts`.
- **F02** — `tests/core/plugins-lifecycle.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/plugins update/rollback (C11.09 F04). — screen file `app/(admin)/admin/plugins/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — isolation is boot-time; the operator tool is `plugins.disable` at /api/v1/plugins.disable, MCP `plugins_disable`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/plugins-lifecycle.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/plugins-lifecycle.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/plugins-lifecycle.test.ts` is the composition proof.

## C3.11 — Build local/community/verified/private registries, signed

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/plugins-lifecycle.test.ts`.
- **F02** — `tests/core/plugins-lifecycle.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/plugins registries and catalogue (C11.09 F04). — screen file `app/(admin)/admin/plugins/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `plugins.addRegistry`/`listRegistries`/`cacheRegistry`/`listCatalog` at /api/v1/plugins.*, MCP `plugins_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/plugins-lifecycle.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/plugins-lifecycle.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/plugins-lifecycle.test.ts` is the composition proof.

## C3.12 — Ship plugin scaffolding, dev harness, fixture instance, contract

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/plugin-scaffold.test.ts`.
- **F02** — `tests/core/plugin-scaffold.test.ts` — the scaffolded plugin compiles against the typed authoring contract.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/imports start/preview/commit. — screen file `app/(admin)/admin/imports/page.tsx`.
- **F05** — N/A — `packages/plugin-kit` scaffold/dev harness and `tests/fixtures/sample-plugin`, not an HTTP/MCP route.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/plugin-scaffold.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/plugin-scaffold.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/plugin-scaffold.test.ts` is the composition proof.

## C3.13 — Ship first-party plugins for gift options/registries, advanced communities, and voice and video artifacts

- **F01** — `plugins/community/schema.ts`, `plugins/gift-registry/schema.ts`, `plugins/marketplace/schema.ts`, `plugins/print-on-demand/schema.ts`, `plugins/voice-video/schema.ts` — plugin tables fold through `db/migrations/0000_reviewed-baseline.sql` and the on-disk post-collapse migrations 0001–0004.
- **F02** — `tests/core/plugin-contract.test.ts` + the per-plugin suites (`tests/core/community-rooms.test.ts`, `tests/core/printify-fulfillment.test.ts`, `tests/core/marketplace-claims.test.ts`, `tests/core/daily-flow.test.ts`, `tests/core/product-gift-share.test.ts`).
- **F03** — `tests/core/plugin-claims.test.ts` — gift contributions and marketplace orders land on invoices through `contacts.resolve`.
- **F04** — `tests/browser/first-party-plugins.spec.ts` — admin screens plus `/gifts/<slug>` and `/community/<slug>` in the real browser.
- **F05** — the §43 annotation names the surfaced services (`community.getFeedBySlug`, `printOnDemand.submit`, `marketplace.sync`, `voiceVideo.*`); derivation equivalence is `tests/core/api.test.ts`.
- **F06** — Host catalog gates `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts`; no per-item scan claimed.
- **F07** — `tests/core/plugin-provider-boundary.test.ts` — fixture adapters refuse outside `NODE_ENV=test` (the audit repair); the Printify live adapter shipped with `tests/core/printify-fulfillment.test.ts`, now in-tree optional code with print-on-demand deferred to v2 (MASTER.md §43.18, owner decision 2026-09-27).
- **F08** — the per-plugin suites + `tests/core/plugins-lifecycle.test.ts` + `tests/core/plugin-provider-boundary.test.ts`.
- **F09** — retry-in-place evidence in the per-plugin suites; retention/erasure ride the host seams (C11.14, `tests/core/record-participation.test.ts`).
- **F10** — N/A — plugins ride the host demo; no plugin-specific seed claimed.
- **F11** — `deploy/spec-reconciliation.md` + the §43 annotation this row transcribes.
- **F12** — Open — `tests/browser/first-party-plugins.spec.ts` passes for every plugin; the box stayed open for live paradisemodern video acceptance (the #364 seam and #394 import shipped against Daily and needed the PM adapter re-targeted). Closed 2026-09-28: the live Paradise Comms acceptance ran the full journey against production paradisemodern.com — real room, headless-Chromium media participant (1,888,138 bytes published), provider-confirmed end (`media_ended: true`), recording + owner-storage import (51,369 bytes, sha256 verified), and the erasure round-trip (PM DELETE → re-GET 404 → receipt completed after provider confirmation); $0.027634 of the $1.00 grant spent. Evidence: `deploy/c313-live-acceptance-2026-09-28.log` + `deploy/c313-live-acceptance-2026-09-28.md`.

## C3.14 — Implement `create-freeholder` with explicit environment checks

- **F01** — N/A — installer CLI, no schema/services/spine/HTTP.
- **F02** — N/A — installer CLI, no schema/services/spine/HTTP.
- **F03** — N/A — installer CLI, no schema/services/spine/HTTP.
- **F04** — CLI empty/error/recovery: missing `.env`, incomplete keys, migrate refusal, unreachable setup URL. — `tests/core/create-freeholder.test.ts`.
- **F05** — N/A — installer CLI, no schema/services/spine/HTTP.
- **F06** — N/A — terminal installer.
- **F07** — existing unsafe-target refusals; migrate blocked until `DATABASE_URL`; recovery names the fix. — `tests/core/create-freeholder.test.ts`.
- **F08** — `tests/core/create-freeholder.test.ts`; tarball exercise in `scripts/package-artifact-gate.mjs`.
- **F09** — N/A — no jobs; Doctor remains after owner claim. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — `--demo`, `GETTING_STARTED.md`, printed setup URL. — `tests/core/create-freeholder.test.ts`.
- **F11** — MASTER §22/§43, package README, changeset `create-freeholder-setup.md`. — `tests/core/create-freeholder.test.ts`.
- **F12** — env → install → migrate → setup URL with an injected runner; packed tarball in the package artifact gate. — `tests/core/create-freeholder.test.ts`.

## C3.15 — Turn `@freeholder/templates` into tested business presets using

- **F01** — N/A — no new tables; existing CMS/catalog/forms rows.
- **F02** — N/A — no new tables; existing CMS/catalog/forms rows.
- **F03** — N/A — no new tables; existing CMS/catalog/forms rows.
- **F04** — N/A as a new screen — the CMS template list already shows seeded letters.
- **F05** — `seed.installPreset` on HTTP/MCP. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — seed copy is English starter text the owner replaces.
- **F07** — unknown preset refused; existing slugs/forms skipped. — `tests/core/templates.test.ts`.
- **F08** — `tests/core/templates.test.ts` and `tests/core/cms-templates.test.ts`.
- **F09** — N/A. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — `--preset` plus `seed.installPreset`. — `tests/core/templates.test.ts`.
- **F11** — package README, MASTER §32/§43, changeset `business-presets.md`. — `tests/core/templates.test.ts`.
- **F12** — creator/service/shop install yields pages, a catalog entity and a slotted email template. — `tests/core/templates.test.ts`.

## C3.16 — Provide working recipes for Replit, DigitalOcean App Platform

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/recipes.test.ts`.
- **F02** — `tests/core/recipes.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — `packages/cli` doctor/migrate, not a new admin screen. — `tests/core/recipes.test.ts`.
- **F05** — N/A — IaC recipes (`replit.nix`, `render.yaml`, compose, DO/Railway); operator CLI is C10.21.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/recipes.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/recipes.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/recipes.test.ts` is the composition proof.

## C3.17 — Give every Tier-1 recipe install, verify, backup, restore

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/recipes.test.ts`.
- **F02** — `tests/core/recipes.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — versioned platform contract, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/recipes.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/recipes.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/migration-runbook.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/recipes.test.ts` is the composition proof.

## C3.18 — Build one-command full export of normalized data, media manifest

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/ownership-export.test.ts`.
- **F02** — `tests/core/ownership-export.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/health Doctor checks. — screen file `app/(admin)/admin/health/page.tsx`.
- **F05** — `platform.export` at /api/v1/platform.export, MCP `platform_export`, plus `pnpm ownership:export` CLI. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/ownership-export.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/ownership-export.test.ts`, `tests/core/portability.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/ownership-export.test.ts` is the composition proof.

## C3.19 — Prove round-trip migration between every Tier-1 pair while

- **F01** — N/A — no schema; portability proves the existing schema round-trips.
- **F02** — `tests/core/portability.test.ts` — dump/restore round-trip preserving IDs, money, timestamps and locales through the service layer.
- **F03** — `tests/core/portability.test.ts` — contact-owned records survive the round-trip on the spine.
- **F04** — N/A — adapter conformance tests, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/portability.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/portability.test.ts` + `scripts/ownership-drill.mjs` — the Tier-1 pair round-trip drill the item specifies.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/portability.test.ts` is the composition proof.

## C3.20 — Add semantic platform/plugin/API versions, compatibility

- **F01** — N/A — versions live in package manifests (`packages/sdk/package.json` stamps `PLATFORM_VERSION`) and generated artifacts, not the database schema.
- **F02** — `tests/core/release-packages.test.ts` — the tag/version matching boundary refuses mismatched publishes.
- **F03** — N/A — no contact, money or audit surface.
- **F04** — admin header shows the version. — `tests/core/release-packages.test.ts`.
- **F05** — health/OpenAPI/SDK. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — `admin.platformVersion` in en/es/fr. — `tests/core/release-packages.test.ts`.
- **F07** — tag mismatch and missing `NPM_TOKEN` refuse publish. — `tests/core/release-packages.test.ts`.
- **F08** — `tests/core/release-packages.test.ts`.
- **F09** — N/A — no jobs or storage; publishing is a CI step (`scripts/release-packages.mjs`).
- **F10** — N/A — no setup or demo surface of its own.
- **F11** — `deploy/README.md` + `packages/README.md` + changeset `versioned-release.md`.
- **F12** — `scripts/package-artifact-gate.mjs` — `pnpm packages:verify` asserts aligned versions on packed tarballs.

## C3.21 — Define the importer plugin contract and kit: typed source/auth

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/importers.test.ts`.
- **F02** — `tests/core/importers.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/imports map/review-conflicts. — screen file `app/(admin)/admin/imports/page.tsx`.
- **F05** — N/A as a new HTTP family — `defineImporter` in plugin-kit; owner runs go through `imports.*` (C3.23).
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/importers.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/importers.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/importers.test.ts` is the composition proof.

## C3.23 — Build the owner import studio and resumable run ledger

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/plugins-lifecycle.test.ts`.
- **F02** — `tests/core/plugins-lifecycle.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — federated registry signature, not a screen.
- **F05** — `imports.start`/`preview`/`map`/`reviewConflicts`/`commit`/`reconcile`/`publish`/`rollback`/`list` at /api/v1/imports.*, MCP `imports_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/plugins-lifecycle.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/plugins-lifecycle.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/plugins-lifecycle.test.ts` is the composition proof.

## C3.24 — Prove the native Freeholder store covers Shopify-core capability

*Closed 2026-09-29 — both fix-now gaps of `deploy/c324-storefront-parity-2026-09-29.md` closed (G1 by C3.25 slices 1–2 + C2.24's collection/facet/search blocks; G2 by C3.25 slice 3 + C2.24's buy affordance on the product blocks), rows 2–3 flipped native with cited tests, and the dated sentences live under each item's MASTER.md annotation.*

- **F01** — `db/migrations/0020_collections.sql` (collections + collection_products, C3.25 slice 1); database coverage in `tests/core/catalog-collections.test.ts` and `tests/core/catalog-browse.test.ts`.
- **F02** — `catalog.browseProducts` / `catalog.purchaseOptions` / `catalog.shopperCheckout` / `catalog.shopperOrder` typed coverage in `tests/core/catalog-browse.test.ts`, `tests/core/storefront-commerce.test.ts` and `tests/core/cart-storefront.test.ts` (permission, refusal and recovery included).
- **F03** — N/A — the gap-closing work rides the existing contact, money and audit spine (checkout composes `catalog.checkoutCart`; orders fan out on the outbox bus); no parallel money path was added.
- **F04** — Public surfaces: `/c/<slug>` faceted browse and `/search` (C3.25 slice 2, `app/(public)/c/[slug]/`, `app/(public)/search/`), `/cart`, `/checkout`, `/orders/confirm` (C3.25 slice 3, `app/(public)/cart/`, `app/(public)/checkout/`, `app/(public)/orders/confirm/`), and the merchandising blocks composing the same components onto CMS pages (C2.24, `src/modules/cms/blocks/merchandising.tsx`); browser coverage in `tests/browser/storefront-checkout.spec.ts` and `tests/browser/storefront-merch-blocks.spec.ts`.
- **F05** — N/A — not a new agent capability — the public surfaces render through the HTTP-projected services (`/api/v1/catalog.*`) the SDK/MCP gates already cover.
- **F06** — `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts` (browse/buy/merch chrome ships EN/FR/ES/AR); axe WCAG over the composed shop page in `tests/browser/storefront-merch-blocks.spec.ts`.
- **F07** — `tests/core/cart-access.test.ts` (the guest-cart capability boundary) and `tests/core/storefront-commerce.test.ts` (permission, refusal and recovery on the public commerce services).
- **F08** — `tests/core/browse-storefront.test.ts`, `tests/core/collections-storefront.test.ts`, `tests/core/storefront-commerce.test.ts`, `tests/core/cart-storefront.test.ts`, `tests/core/merch-blocks.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — the gap-closing work uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open.
- **F10** — N/A — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 C3.24 annotation (dated 2026-09-29) + `deploy/c324-storefront-parity-2026-09-29.md` (the mapping, rows 2–3 flipped native with cited tests).
- **F12** — `tests/browser/storefront-merch-blocks.spec.ts` is the composed journey: a page built from the merchandising blocks (featured collection + product grid + buy button) publishes, a shopper browses, filters through crawlable facet URLs and buys to the token-gated confirmation; `tests/browser/storefront-checkout.spec.ts` proves the same on the entity routes.

## C3.25 — Close the native storefront's two parity gaps (mapping G1/G2)

*Closed 2026-09-29 — mapping gaps G1 and G2 closed on the existing commerce spine (G1 by slices 1–2, #448/#449; G2 by slice 3, #451), the C3.24 mapping's rows 2–3 flipped native with cited tests when #453's merchandising blocks landed, and the dated sentences live under each item's MASTER.md annotation.*

- **F01** — `db/migrations/0020_collections.sql` (collections + collection_products, slice 1); database coverage in `tests/core/catalog-collections.test.ts` and `tests/core/catalog-browse.test.ts`.
- **F02** — `catalog.browseProducts` / `catalog.purchaseOptions` / `catalog.shopperCheckout` / `catalog.shopperOrder` typed coverage in `tests/core/catalog-browse.test.ts`, `tests/core/storefront-commerce.test.ts` and `tests/core/cart-storefront.test.ts` (permission, refusal and recovery included).
- **F03** — N/A — the slices ride the existing contact, money and audit spine (checkout composes `catalog.checkoutCart` as system in one transaction); no parallel money path was added.
- **F04** — Public surfaces: `/c/<slug>` faceted browse and `/search` (slice 2, `app/(public)/c/[slug]/`, `app/(public)/search/`), `/cart`, `/checkout`, `/orders/confirm` (slice 3, `app/(public)/cart/`, `app/(public)/checkout/`, `app/(public)/orders/confirm/`); browser coverage in `tests/browser/storefront-checkout.spec.ts`.
- **F05** — N/A — not a new agent capability — the public pages render through the HTTP-projected services (`/api/v1/catalog.*`) the SDK/MCP gates already cover.
- **F06** — `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts` (browse/buy chrome ships EN/FR/ES/AR); axe WCAG over the shop pages in `tests/browser/storefront-checkout.spec.ts`.
- **F07** — `tests/core/cart-access.test.ts` (the guest-cart capability boundary) and `tests/core/storefront-commerce.test.ts` (permission, refusal and recovery on the public commerce services).
- **F08** — `tests/core/browse-storefront.test.ts`, `tests/core/collections-storefront.test.ts`, `tests/core/storefront-commerce.test.ts`, `tests/core/cart-storefront.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — the slices use the shared audit/outbox; collections trash/restore/purge is proven in `tests/core/catalog-collections.test.ts`; product-wide export/restore/retention/erasure proof is still open.
- **F10** — N/A — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 C3.25 annotation (dated 2026-09-29) + `deploy/c324-storefront-parity-2026-09-29.md` (the mapping carrying this item's gap list, rows 2–3 flipped native with cited tests).
- **F12** — `tests/browser/storefront-checkout.spec.ts` is the composed journey (browse → variant picker → cart → email proof → order → token-gated confirmation); the mapping's rows 2–3 flip cites `tests/core/merch-blocks.test.ts` and `tests/browser/storefront-merch-blocks.spec.ts`.

## C3.26 — World-class merchandising: first-class product taxonomy

*Closed 2026-09-29 — every proof the item names is evidenced: taxonomy with manual and segment-driven membership (#448), faceted storefront browsing and storefront search (#449), the public buy flow (#451) and the merchandising editor blocks (#453), with the world-class browser journey proving browse → filter → buy from a composed page.*

- **F01** — `db/migrations/0020_collections.sql` (collections + collection_products, manual and segment-driven membership, slice 1); database coverage in `tests/core/catalog-collections.test.ts`.
- **F02** — `catalog.browseProducts` typed coverage in `tests/core/catalog-browse.test.ts` (facet dimensions, filters, sort, pagination and refusal).
- **F03** — N/A — the item rides the existing store spine (the buy blocks render the existing `catalog.purchaseOptions`/`catalog.shopperCheckout` flow); no new contact, money or audit wiring.
- **F04** — native collection pages `app/(public)/c/[slug]/` (grids, pagination, SEO stamping and the `catalog.collectionPaths` sitemap integration) plus the merchandising blocks composing the same components onto CMS pages (#453, `src/modules/cms/blocks/merchandising.tsx`); browser coverage in `tests/browser/storefront-merch-blocks.spec.ts`.
- **F05** — N/A — no new agent capability — the pages and blocks render through the HTTP-projected services the SDK/MCP gates already cover.
- **F06** — `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts` (merch chrome ships EN/FR/ES/AR); axe WCAG over the composed shop page in `tests/browser/storefront-merch-blocks.spec.ts`.
- **F07** — `tests/core/cart-access.test.ts` (the buy flow's guest-cart boundary) and `tests/core/storefront-commerce.test.ts` (permission, refusal and recovery), inherited by the blocks rendering the same buy flow.
- **F08** — `tests/core/merch-blocks.test.ts`, `tests/core/catalog-collections.test.ts`, `tests/core/collections-storefront.test.ts`, `tests/core/catalog-browse.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — collection pages resolve per request over the shared audit/outbox spine; product-wide export/restore/retention/erasure proof is still open.
- **F10** — N/A — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 C3.26 annotation (dated 2026-09-29) + `deploy/c324-storefront-parity-2026-09-29.md` (rows 2–3 flipped native with cited tests).
- **F12** — `tests/browser/storefront-merch-blocks.spec.ts` is the world-class composed journey — a page built from the merchandising blocks publishes, a shopper browses it, filters through crawlable facet URLs and buys to the token-gated confirmation.

## C3.27 — Private launch preparation and agent instructions

- **F01** — N/A — launch preparation writes private configuration files; it adds no business tables or secondary data spine.
- **F02** — `scripts/launch-prepare.mjs` generates independent secrets, preserves existing configuration, writes a private claim fragment and returns a redacted missing-infrastructure report.
- **F03** — `scripts/start-replit.mjs` checks durable Replit storage/configuration before startup; runtime instrumentation owns migrations and job initialization.
- **F04** — `GETTING_STARTED.md`, `deploy/replit/README.md` and `deploy/agent-launch.md` supply the owner-facing launch path.
- **F05** — `deploy/agent-launch.md`, `AGENTS.md` and `pnpm launch:prepare --json` supply the coding-agent entry point; pre-instance provisioning is done through the hosting provider, not an endpoint on a nonexistent instance.
- **F06** — N/A — a terminal preparation tool does not add a public localized screen; its later owner/connection screens are C1.39.
- **F07** — `tests/core/agent-launch.test.ts` verifies private permissions, secret separation, credential preservation, redacted output and invalid URL/secret/symlink refusal.
- **F08** — N/A — no new visual primitive; browser accessibility for the associated setup/connection flows is C1.39.
- **F09** — `deploy/agent-launch.md` requires durable provider Secrets, database/object recovery, same encryption keys across restarts, and independent runtime API credentials.
- **F10** — `packages/create-freeholder/scripts/build.mjs` includes agent instructions in the integrity-manifested source template; private launch state and env files are excluded from generated source and production artifacts.
- **F11** — `MASTER.md` §43 C3.27 and `CHANGELOG.md` (`scripts/generate-changelog.mjs`); C3.28 explicitly tracks actual provider acceptance separately.
- **F12** — `scripts/package-artifact-gate.mjs` proves packed scaffolding, frozen install and typecheck outside the workspace; `tests/core/agent-launch.test.ts` runs preparation against real temporary files.

## C3.30 — Launch a new hosted site with one command

*Checked 2026-10-22 on owner attestation: the owner reports running Freeholder on DigitalOcean for multiple projects. The tests below use fakes of every outside party; no agent-observed live launch on a real account is recorded.*

- **F01** — N/A — the CLI adds no schema; the site it installs migrates itself on boot.
- **F02** — N/A — no new service; `packages/cli/src/launch/` drives DigitalOcean's API and the installed stack from outside the app.
- **F03** — N/A — no contact data; the owner is created by the existing `/setup` claim, never by the CLI.
- **F04** — N/A — a terminal command, not an admin screen; it ends at the existing `/setup` claim link.
- **F05** — `packages/cli/README.md`: `--non-interactive`, `--json` and documented exit codes make the command agent-drivable; covered in `tests/core/launch-cli.test.ts`.
- **F06** — N/A — operator CLI output is English like the rest of `@freeholder/cli`; the claimed site's own surfaces are localized.
- **F07** — `tests/core/launch-cli.test.ts`: secrets only in the mode-600 env file and redacted from output, scoped and temporary Spaces keys, confirmed `--destroy` that keeps non-empty buckets and reports any deletion it could not make, linear-time argument parsing.
- **F08** — `tests/core/launch-cli.test.ts` against fakes of DigitalOcean, Spaces' S3, the registry, DNS and SSH.
- **F09** — `packages/cli/README.md`: resumable state, nightly backups confirmed at launch, cutover, teardown, costs (Spaces billing continues after `--destroy` until cancelled) and safe storage of the env file holding `CREDENTIAL_KEY`.
- **F10** — N/A — a one-off provisioning command; the installed site's performance is the recipe's (`deploy/digitalocean-droplet/README.md`).
- **F11** — `packages/cli/README.md`, `deploy/digitalocean-droplet/README.md`, changesets `CHANGELOG.md` (`scripts/generate-changelog.mjs`) and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `packages/cli/scripts/copy-recipe.mjs` ships exactly the repository's `deploy/digitalocean-droplet/infra` recipe, asserted byte-for-byte in `tests/core/launch-cli.test.ts`.

## C3.40 — Enforce a plugin's declared permissions at runtime

- **F01** — `src/core/plugins/schema.ts`: `plugin_permission_consents`, migration 0066 and core table export record exact-scope approval, revocation and runtime disable. Real 65→66 rehearsal preserved two registrations and accepted outbox data, disabled both and invented zero consents (SQL SHA-256 `95fb48a8c3bd80228fb638391a10f5c535280c0ec165f8eaf8826caaaff34883`).
- **F02** — `src/core/service.ts` and `plugins/context.ts` replace cross-module caller-supplied owner/system authority with declared plugin grants; human review and unsafe nested transactions are refused. Permitted core composition retains its own authority. The privacy erasure bridge checks exact plugin ownership; the internal automatic-refund bridge checks own imported invoice source, original currency, idempotency and remaining credit bounds without exposing generic owner review.
- **F03** — `src/core/service.ts`: Shared mutation/audit/timeline composition uses `plugin:<name>`; nested unexpected failure forces outer rollback even if caught, followed by generic system runtime-disable recording. Independent core event callbacks begin with core authority, outside the initiating plugin context.
- **F04** — `tests/browser/plugin-publisher-trust.spec.ts`: `/admin/plugins` explains every permission, requires explicit confirmation before approval/revocation, resets confirmation on changed scopes and provides owner recovery. Delegated staff cannot approve; inactive plugin admin sections direct the owner to review.
- **F05** — `plugins.listPermissions`, `approvePermissions` and `revokePermissions` are shared typed service/API/MCP contracts; both API keys and plugin execution are refused by fresh-owner review. `packages/sdk/src/generated.ts` regenerated; eight live SDK checks passed.
- **F06** — `locales/en.json`: All permission, recovery, widget and Doctor copy ships in en/fr/es/ar with semantic tokens and logical spacing. Actual Arabic RTL owner browser, keyboard, both-theme Axe and 320px reflow passed.
- **F07** — `tests/core/plugin-execution.test.ts`: `plugin-execution.test.ts`, `plugin-egress.test.ts` and `boot.test.ts`: 36 focused checks passed, including forged authority, direct nested transaction/orchestration refusal, borrowed network scope refusal, provider-I/O transaction refusal, concurrent scope isolation and transitive load failure isolation.
- **F08** — `tests/core/plugin-permissions-postgres.test.ts`: 81 native PostgreSQL cases passed across consent, outbox, signature lifecycle and first-party/Paradise/Daily flows; 24 final callback/outbox cases and 27 final scope/provider cases also passed. CI exposed the automatic Shopify credit path; 17 imported-refund/permission cases and 19 discovery/audit/context controls passed after its narrow internal bridge was supplied. Explicit fixture review approves exact bundled scopes rather than wildcard privileges. Current manifest grants include actual shared-service dependencies.
- **F09** — `src/core/plugins/runtime.ts`: Server widget/schema/resolve failures show a generic localized unavailable widget and disable for owner review; core content and JSON-LD continue. Client React boundaries contain client render failures without an anonymous privileged endpoint. Jobs/events retain accepted work while paused; events created while inactive exclude the listener even after approval/replay. Expected transport/provider errors retain retry semantics.
- **F10** — `src/core/plugins/permission-policy.ts`: Grant authorization remains pure. Current consent/revocation intentionally uses bounded primary-key reads at entry, reusing the current transaction; no stale grant cache. No provider I/O in mutations. Production build and standalone leakage gate passed.
- **F11** — MASTER §26, S11, this matrix, `CHANGELOG.md` (`scripts/generate-changelog.mjs`), `deploy/plugin-publisher-trust.md` and `security/independent-review-packet.md` describe actual controls and trusted in-process limits. C11.10 independent review remains open.
- **F12** — `tests/browser/plugin-runtime-recovery.spec.ts`: Two actual Chromium journeys passed: signed install → refused enable → owner scope approval → enable → changed-scope update invalidation/review; and corrupt server widget → healthy page/generic disable → repair still paused → owner review → restored widget. Synthetic demo consent cannot authorize a real site.

## C3.41 — Route plugin egress through a `network:external` fetch wrapper

- **F01** — N/A — no schema change; the declared scope is existing artifact/catalogue metadata.
- **F02** — `src/core/plugins/fetch.ts`: captured manifest permission gates provider HTTP and downloads before transport. `src/core/http/pinned-download.ts` shares checked/pinned connections with API methods, headers/body bytes, cancellation and finite bounds. Provider defaults use that wrapper.
- **F03** — N/A — no new contact, payment, timeline or event; owning shared services retain their existing transactions/audit. C3.40 separately supplies named plugin actor enforcement.
- **F04** — `app/(admin)/admin/plugins/page.tsx` shows declared outbound access on installed artifacts and catalogue entries; `tests/browser/plugin-publisher-trust.spec.ts` exercises absent/present scope before and after signed update.
- **F05** — N/A — an internal transport, not a new HTTP/MCP action. `tests/core/plugin-egress.test.ts` exercises allowed/refused requests through shared service orchestration; no transport-specific business logic is introduced.
- **F06** — `locales/en.json`, `locales/fr.json`, `locales/es.json`, `locales/ar.json`: network scope copy; existing semantic Pill tokens. Owner browser passes keyboard, 320px reflow and both-theme Axe.
- **F07** — `tests/core/plugin-egress.test.ts`: missing/caller-mutated grants refuse before I/O; private/mixed DNS, redirect/credential forwarding, request/response limits, deadlines and cancellation. Actual local receiver controls run only on an explicitly permitted test transport; plugin options cannot allow private destinations. Raw Node capability sandboxing remains C3.43's explicit deferral.
- **F08** — `tests/core/plugin-egress.test.ts` proves 13 boundary/default controls. Existing Daily/Paradise/Printify/Shopify adapter tests, plus PostgreSQL flow/recovery tests, pass; scope disclosure is covered by the owner-browser journey.
- **F09** — N/A — no data, credentials, jobs or retained response is added. Provider credentials/recovery remain in their existing shared services; actual provider acceptance stays open separately.
- **F10** — `src/core/plugins/fetch.ts` captures the capability once, adds no permission database lookup and uses the existing DNS resolution cost. API bodies/responses cap at 1/2 MiB and twenty seconds; recording downloads cap at 512 MiB/sixty seconds. Caller cancellation is honored.
- **F11** — `deploy/first-party-plugins.md`, MASTER §26 and `CHANGELOG.md` (`scripts/generate-changelog.mjs`) describe methods, identity encoding, bounds, provider-default inventory and trusted-code limits. S11 remains narrowed for trusted in-process limits and C11.10 independent review remains open.
- **F12** — `tests/core/plugin-egress.test.ts`: shared service → allowed/refused wrapper → transport and actual pinned socket controls. `tests/core/paradise-flow.test.ts` and existing Daily/Shopify/Printify PostgreSQL flows retain provider recovery; owner browser covers network disclosure and signed-update changes.

## C3.42 — Publisher Ed25519 signatures for plugins and registry indexes

- **F01** — `db/migrations/0065_plugin_publisher_trust.sql`, `src/core/plugins/schema.ts`: constrained public key records, permanent revocations, registry-key FK and previous artifact snapshot. Real 64→65 rehearsal preserves metadata, disables legacy registrations and creates no trust.
- **F02** — `src/core/plugins/integrity.ts`, `publisher-keys.ts`, `service.ts`: bounded length-framed hashes, purpose-separated Ed25519, typed errors and one transaction/lock for trust and artifact changes. An identical update retry preserves actual rollback history.
- **F03** — `src/core/plugins/publisher-keys.ts`: no contact or money records are added. Successful shared-service mutations set audit subjects and queue declared events transactionally; refused mutations roll back. There is no new persistent denial log.
- **F04** — `app/(admin)/admin/plugins/page.tsx`: owner key/fingerprint confirmation, signer status, signed install/update, registry pin/refresh, permanent revocation confirmation, inline refusal and expired-verification recovery. Browser journey exercises the composed controls.
- **F05** — `src/core/plugins/service.ts`, `packages/sdk/src/generated.ts`: shared services and generated SDK require signatures; caller verification secrets cannot establish trust. `trustPublisherKey`, `revokePublisherKey` and `setRegistryPublisherKey` refuse agents, personal keys, staff and system actors; UI/HTTP/MCP share those checks.
- **F06** — en/fr/es/ar labels, refusal and recovery copy; keyboard flow, 320px reflow and both-theme Axe in `tests/browser/plugin-publisher-trust.spec.ts`; localized Doctor trust remedy.
- **F07** — `tests/core/plugin-publisher-trust-postgres.test.ts`: native tests refuse unsigned, forged, wrong-purpose, unknown/revoked-key and URL-replayed signatures, linked manifests, private PEM and silent publisher changes. Fresh owner trust, destructive confirmation, serialized revocation, immutable release guidance and verified rollback; no sandbox claim.
- **F08** — `tests/core/plugin-publisher-trust.test.ts`, `tests/core/plugin-publisher-trust-postgres.test.ts`, `tests/core/plugins-lifecycle.test.ts`: real keys, offline CLI and PostgreSQL refusals, rotation, retry/rollback and concurrency. Owner-browser journey and live SDK schema verification supplement production build/artifact checks.
- **F09** — `src/core/doctor/index.ts` checks enabled artifact bytes and cached registry trust. Public keys, pins and revocations are normal core backup/restore tables. Keep retiring keys during supported-release overlap; revoke compromised keys immediately. No publisher private key, customer erasure data or job is added.
- **F10** — `app/(admin)/admin/plugins/PluginForms.tsx`: existing Plugins screen supplies key, registry and artifact setup, contextual help and fresh-verification recovery; migration leaves legacy installations disabled for explicit review. Hashing is streamed and bounded; verification makes no provider request or seed change.
- **F11** — `deploy/plugin-publisher-trust.md`, MASTER §26, `CHANGELOG.md` (`scripts/generate-changelog.mjs`), SDK and independent-review packet describe the implemented boundary. S11 remains narrowed for trusted in-process limits, and C11.10 independent review remains open.
- **F12** — `tests/browser/plugin-publisher-trust.spec.ts`: owner-browser proof: trust → verify catalogue → signed install/update → rotate registry key → refresh → revoke → refused rollback/enable. The actual previous artifact and preserved history are also exercised on PostgreSQL.

## C4.01 — Build the work board, task tree/dependency view, assignment

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/agents-board.test.ts`.
- **F02** — `tests/core/agents-board.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/work agent hire/connect. — screen file `app/(admin)/admin/work/page.tsx`.
- **F05** — `agents.board`/`updateTask`/`flagTask`/`reopenTask`/`createTask`/`assignTask` at /api/v1/agents.*, MCP `agents_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/agents-board.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/agents-board.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/agents-board.test.ts` is the composition proof.

## C4.02 — Build live run streaming, redacted step inspection, retry

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/agents-run.test.ts`.
- **F02** — `tests/core/agents-run.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/work tasks/runs. — screen file `app/(admin)/admin/work/page.tsx`.
- **F05** — `agents.inspectRun`/`tailRun`/`stopRun`/`retryTask` at /api/v1/agents.*, MCP `agents_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/agents-run.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/agents-run.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/agents-run.test.ts` is the composition proof.

## C4.03 — Enforce suggest/approve/autonomous behavior for every managed

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0077_agent_approval_autonomy.sql`; table invariants asserted in `tests/core/agents-autonomy.test.ts`.
- **F02** — `tests/core/agents-autonomy.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/work/approvals approval inbox. — screen file `app/(admin)/admin/work/approvals/page.tsx`.
- **F05** — `agents.proposeWrite`/`listApprovals` at /api/v1/agents.*, MCP `agents_*` (writes queue; suggest never escalates). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/agents-autonomy.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/agents-autonomy.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/agents-autonomy.test.ts` is the composition proof.

## C4.04 — Build approval inbox, expiry, rejection notes, step-up auth

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/agents-approvals.test.ts`.
- **F02** — `tests/core/agents-approvals.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/work/spend budgets. — screen file `app/(admin)/admin/work/spend/page.tsx`.
- **F05** — `agents.approveWrite`/`rejectWrite`/`expireApprovals` at /api/v1/agents.*, MCP `agents_*` (step-up + human-only on decisions). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/agents-approvals.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/agents-approvals.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/agents-approvals.test.ts` is the composition proof.

## C4.05 — Implement the managed-agent adapter family, provider/model

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/agents-workforce-adapter.test.ts`.
- **F02** — `tests/core/agents-workforce-adapter.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/work pause/kill. — screen file `app/(admin)/admin/work/page.tsx`.
- **F05** — `agents.connect`/`claimTask`/`reportStep`/`completeTask` at /api/v1/agents.*; the managed loop's tool surface is `mcp/tools.toolsFor` (same catalogue). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/agents-workforce-adapter.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/agents-workforce-adapter.test.ts`, `tests/core/agents-managed-loop.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/agents-workforce-adapter.test.ts` is the composition proof.

## C4.06 — Enforce per-run/task/agent/period budgets before every step

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0078_agent_model_prices.sql`; table invariants asserted in `tests/core/agents-budgets.test.ts`.
- **F02** — `tests/core/agents-budgets.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/work/playbooks playbook export/run. — screen file `app/(admin)/admin/work/playbooks/page.tsx`.
- **F05** — `agents.spend` at /api/v1/agents.spend, MCP `agents_spend` (the budget topic is a notification, not a second API). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/agents-budgets.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/agents-budgets.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/agents-budgets.test.ts` is the composition proof.

## C4.07 — Add per-agent pause and global kill switch that prevent new

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/agents-pause.test.ts`.
- **F02** — `tests/core/agents-pause.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — untrusted-input markers, not a new screen.
- **F05** — `agents.pause`/`pauseAll` at /api/v1/agents.pause and /api/v1/agents.pauseAll, MCP `agents_pause`/`agents_pauseAll`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/agents-pause.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/agents-pause.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/agents-pause.test.ts` is the composition proof.

## C4.08 — Complete playbooks with parameter schemas, manual/event/schedule

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0079_agent_playbook_versions.sql`; table invariants asserted in `tests/core/agents-playbooks.test.ts`.
- **F02** — `tests/core/agents-playbooks.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — `app/(admin)/admin/work/playbooks/page.tsx` — playbook writing/running/enabling/deleting/importing in EN/FR/ES (annotation's calendar route was a copy-paste error, corrected by the C0.11 audit).
- **F05** — `agents.createPlaybook`/`exportPlaybook`/`importPlaybook`/`deletePlaybook` at /api/v1/agents.* for humans/SDK; playbook authoring is hidden from MCP. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/agents-playbooks.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/agents-playbooks.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/agents-playbooks.test.ts` is the composition proof.

## C4.09 — Harden untrusted-input envelopes, indirect prompt-injection

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/agents-injection.test.ts`.
- **F02** — `tests/core/agents-injection.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/agents-injection.test.ts`.
- **F04** — /admin/inbox mail-read begin-OAuth (C11.09 F04). — screen file `app/(admin)/admin/inbox/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — N/A as a new tool — this item *removes* playbook authoring from MCP and fences untrusted input on existing `agents_*` tools.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/agents-injection.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/agents-injection.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/agents-injection.test.ts` is the composition proof.) #### Connected accounts and recurring work

## C4.10 — Complete credential-key rotation, backup/recovery documentation

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0080_agent_connection_grants.sql`; table invariants asserted in `tests/core/connection-grants.test.ts`.
- **F02** — `tests/core/connection-grants.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/calendar busy/writeback. — screen file `app/(admin)/admin/calendar/page.tsx`.
- **F05** — `connections.rotateCredentials`/`grantToAgent`/`revokeFromAgent`/`mine` at /api/v1/connections.*, MCP `connections_*` (grant is step-up/human-only). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/connection-grants.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/connection-grants.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/ownership-recovery.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/connection-grants.test.ts` is the composition proof.

## C4.11 — Implement Google and Microsoft OAuth with incremental calendar

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0081_connection_oauth_purpose.sql`; table invariants asserted in `tests/core/calendar-oauth.test.ts`.
- **F02** — `tests/core/calendar-oauth.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/work inbound agent claim. — screen file `app/(admin)/admin/work/page.tsx`.
- **F05** — `connections.beginCalendarOAuth` at /api/v1/connections.beginCalendarOAuth, MCP `connections_beginCalendarOAuth`; callback /api/connections/calendar/[provider]/callback is not a tool. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/calendar-oauth.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/calendar-oauth.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/calendar-oauth.test.ts` is the composition proof.

## C4.12 — Sync external calendars with tokens, busy-only default

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/calendar-sync.test.ts`.
- **F02** — `tests/core/calendar-sync.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — credential encryption, not a screen.
- **F05** — sync is `core.syncExternalCalendars` (system, hidden from MCP/HTTP); owner query is `connections.calendarSources` at /api/v1/connections.calendarSources. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/calendar-sync.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/calendar-sync.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/calendar-sync.test.ts` is the composition proof.

## C4.13 — Build unified calendar display and connect busy unions to the

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/calendar-busy.test.ts`.
- **F02** — `tests/core/calendar-busy.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/calendar-busy.test.ts`.
- **F04** — /admin/health connection doctor. — screen file `app/(admin)/admin/health/page.tsx`.
- **F05** — `connections.busyWindows` at /api/v1/connections.busyWindows, MCP `connections_busyWindows` (shape is `{startsAt,endsAt}` only). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/calendar-busy.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/calendar-busy.test.ts`, `tests/core/zoned.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/calendar-busy.test.ts` is the composition proof.

## C4.14 — Implement runtime playbook scheduling with timezone/DST

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/agents-schedule.test.ts`.
- **F02** — `tests/core/agents-schedule.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/briefing daily briefing. — screen file `app/(admin)/admin/briefing/page.tsx`.
- **F05** — `agents.setPlaybookSchedule` at /api/v1/agents.setPlaybookSchedule, MCP `agents_setPlaybookSchedule`; `agents.runDuePlaybooks` is the system tick (hidden). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/agents-schedule.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/agents-schedule.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/agents-schedule.test.ts` is the composition proof.

## C4.15 — Build briefing entities, contributor registry, preassembly

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0083_briefings.sql`; table invariants asserted in `tests/core/briefing.test.ts`.
- **F02** — `tests/core/briefing.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/briefing.test.ts`.
- **F04** — /admin/work scheduled playbooks. — screen file `app/(admin)/admin/work/page.tsx`.
- **F05** — `briefing.today`/`assemble`/`markRead`/`recent`/`setSection` at /api/v1/briefing.*, MCP `briefing_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/briefing.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/briefing.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/briefing.test.ts` is the composition proof.

## C4.16 — Add core briefing contributors for appointments, enquiries

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/briefing-contributors.test.ts`.
- **F02** — `tests/core/briefing-contributors.test.ts` — briefing contributors assemble through the typed service boundary.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/briefing-contributors.test.ts`.
- **F04** — N/A — agent isolation, not a screen.
- **F05** — core contributors feed `briefing.assemble`; no extra HTTP family beyond C4.15 `briefing_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/briefing-contributors.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/briefing-contributors.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/briefing-contributors.test.ts` is the composition proof.

## C4.17 — Add playbook/module contributions plus email, SMS and push

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/briefing-playbooks.test.ts`.
- **F02** — `tests/core/briefing-playbooks.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/work live run. — screen file `app/(admin)/admin/work/page.tsx`.
- **F05** — `briefing.playbookSection`/`setSection` at /api/v1/briefing.playbookSection and /api/v1/briefing.setSection, MCP `briefing_playbookSection`/`briefing_setSection`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/briefing-playbooks.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/briefing-playbooks.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/briefing-playbooks.test.ts` is the composition proof.

## C4.18 — Add Gmail/Microsoft mail read and contact import as untrusted

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/mail-import.test.ts`.
- **F02** — `tests/core/mail-import.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/mail-import.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — N/A — autonomy write classes, not a new screen.
- **F05** — `connections.beginMailReadOAuth` at /api/v1/connections.beginMailReadOAuth, MCP `connections_beginMailReadOAuth`; callback /api/connections/mail-read/[provider]/callback. Import is `core.importConnectedMail` (system). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/mail-import.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/mail-import.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/mail-import.test.ts` is the composition proof.) #### Owner-facing self-builder

## C4.19 — Implement the content lane: owner brief → scoped proposal →

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/builder-content-lane.test.ts`.
- **F02** — `tests/core/builder-content-lane.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/work catalogue of tools. — screen file `app/(admin)/admin/work/page.tsx`.
- **F05** — `builder.propose`/`listProposals`/`getProposal`/`apply`/`reject`/`rollback`/`status` at /api/v1/builder.*, MCP `builder_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/builder-content-lane.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/builder-content-lane.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/builder-content-lane.test.ts` is the composition proof.

## C4.20 — Implement the code lane: isolated worktree, budget/permission

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0088_builder_code_lane.sql`; table invariants asserted in `tests/core/builder-code-lane.test.ts`.
- **F02** — `tests/core/builder-code-lane.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — injection hardening, not a screen.
- **F05** — `builder.proposeCode`/`deliverCode`/`rejectCode`/`listCodeProposals`/`getCodeProposal`/`codeStatus` at /api/v1/builder.*, MCP `builder_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/builder-code-lane.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/builder-code-lane.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/builder-code-lane.test.ts` is the composition proof.

## C4.21 — Keep `builder

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/builder-authority.test.ts`.
- **F02** — `tests/core/builder-authority.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/builder-authority.test.ts`.
- **F04** — /admin/inbox conversations. — screen file `app/(admin)/admin/inbox/page.tsx`.
- **F05** — N/A as a new family — `builder.*` stays a separately granted module from `agents.*` on the same /api/v1 and MCP catalogue.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/builder-authority.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/builder-authority.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/builder-authority.test.ts` is the composition proof.

## C4.22 — Expose the builder safely through admin, API and MCP and emit

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/builder-authority.test.ts`.
- **F02** — `tests/core/builder-authority.test.ts` — builder verbs dispatch under the same typed permission checks as every other service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/calendar begin-OAuth (C11.09 F04). — screen file `app/(admin)/admin/calendar/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `builder.*` plus `platform.source` at /api/v1/builder.* and /api/v1/platform.source, MCP `builder_*`/`platform_source`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/builder-authority.test.ts`.
- **F08** — `tests/core/builder-authority.test.ts` + `tests/core/builder-code-lane.test.ts` — source/audit provenance and code-lane coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — calendar OAuth is the same begin/callback path as mail-read. — `tests/core/builder-authority.test.ts`.

## C4.23 — Add a federated catalogue for shareable agent/playbook

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0089_catalogue.sql`; table invariants asserted in `tests/core/catalogue.test.ts`.
- **F02** — `tests/core/catalogue.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/catalogue.test.ts`.
- **F04** — N/A as a new screen — catalogue install reuses `agents.importPlaybook` on /admin/work/playbooks.
- **F05** — `catalogue.list`/`preview`/`install`/`sources` at /api/v1/catalogue.*, MCP `catalogue_*`; install reuses `agents.importPlaybook`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/catalogue.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/catalogue.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/catalogue.test.ts` is the composition proof.

## C5.01 — Land `none` plus real adapter contracts for payments, tax

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/edge-adapters.test.ts`.
- **F02** — `tests/core/edge-adapters.test.ts` — the adapter contract suite: capability discovery, honest disabled adapters and hostile-input refusal.
- **F03** — N/A — adapter seams for external edges; no contact/money records of their own (money convergence happens at the payment items).
- **F04** — /admin/invoices draft/issue/void. — screen file `app/(admin)/admin/invoices/page.tsx`.
- **F05** — N/A as a new HTTP family — `none` plus adapter contracts are used by `invoicing.*` (C5.05–C5.08); no agent calls an adapter directly.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/edge-adapters.test.ts`.
- **F08** — `tests/core/edge-adapters.test.ts` — the six-test contract/hostile suite the annotation names.
- **F09** — operator runbook `deploy/edge-adapters.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-edge-contracts.md` named in §43.
- **F12** — changeset `commerce-edge-contracts.md` landed with the rest of the spine. — `tests/core/edge-adapters.test.ts`.

## C5.02 — Implement tax zones and most-specific matching, categories

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0043_worried_shaman.sql`, `0044_nervous_maelstrom.sql`; table invariants asserted in `tests/core/money-arithmetic.test.ts`, `tests/core/invoicing.test.ts`.
- **F02** — `tests/core/money-arithmetic.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/money-arithmetic.test.ts`.
- **F04** — /admin/invoices tax evidence. — screen file `app/(admin)/admin/invoices/page.tsx`.
- **F05** — `invoicing.addTaxRate` and tax-zone services at /api/v1/invoicing.*, MCP `invoicing_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/money-arithmetic.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/money-arithmetic.test.ts`, `tests/core/invoicing.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/commerce-money.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/money-arithmetic.test.ts` is the composition proof.

## C5.03 — Implement exemptions, reverse charge, shipping tax, rounding

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0045_peaceful_puck.sql`; table invariants asserted in `tests/core/invoicing.test.ts`.
- **F02** — `tests/core/invoicing.test.ts` — exemption enforcement and immutable TaxLine snapshot behaviour on the typed invoicing service.
- **F03** — `tests/core/invoicing.test.ts` — tax and exemption state is contact-owned; merge-undo integration asserted.
- **F04** — /admin/payments record/refund. — screen file `app/(admin)/admin/payments/page.tsx`.
- **F05** — exemption/reverse-charge/shipping-tax services at /api/v1/invoicing.*, MCP `invoicing_*` (same family as C5.02, different verbs). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/invoicing.test.ts`.
- **F08** — `tests/core/invoicing.test.ts` + `tests/core/tax-templates.test.ts` — calculation explanations and template coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-money-foundation.md` named in §43.
- **F12** — changeset `commerce-money-foundation.md` landed with the rest of the spine. — `tests/core/invoicing.test.ts`.

## C5.04 — Ship and verify Canada, EU, UK, US, Australia and New Zealand

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/money-arithmetic.test.ts`.
- **F02** — `tests/core/money-arithmetic.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/money-arithmetic.test.ts`.
- **F04** — /admin/invoices credits. — screen file `app/(admin)/admin/invoices/page.tsx`.
- **F05** — N/A as a new route — CA/EU/UK/US/AU/NZ templates seed `invoicing.addTaxRate`; not a separate MCP family.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/money-arithmetic.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/money-arithmetic.test.ts`, `tests/core/invoicing.test.ts`, `tests/core/tax-templates.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-tax-templates.md` named in §43.
- **F12** — `tests/core/money-arithmetic.test.ts` is the composition proof.

## C5.05 — Implement invoice/line/payment/refund/credit-note state machines

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0043_worried_shaman.sql`, `0045_peaceful_puck.sql`; table invariants asserted in `tests/core/invoicing.test.ts`.
- **F02** — `tests/core/invoicing.test.ts` — quote/invoice state machines on the typed money boundary with stable errors.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/invoicing.test.ts`.
- **F04** — `/portal` customer invoice view. — `tests/core/invoicing.test.ts`.
- **F05** — `invoicing.createDraft`/`issue`/`void`/`issueCreditNote`/`listPayments` at /api/v1/invoicing.*, MCP `invoicing_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/invoicing.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/invoicing.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/invoicing.test.ts` is the composition proof.

## C5.07 — Implement Square, Mollie, Razorpay and Paystack/Flutterwave

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/payment-adapters.test.ts`.
- **F02** — `tests/core/payment-adapters.test.ts` — Square/Mollie/Razorpay/Paystack/Flutterwave behind the identical contract and contract tests.
- **F03** — N/A — same spine convergence as C5.06; no new spine surface of its own.
- **F04** — /admin/invoices/recurring schedules. — screen file `app/(admin)/admin/invoices/recurring/page.tsx`.
- **F05** — same invoicing checkout services as C5.06; Square/Mollie/Razorpay/Paystack/Flutterwave webhooks at /api/payments/webhooks/{square,mollie,razorpay,paystack,flutterwave}. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/payment-adapters.test.ts`.
- **F08** — `tests/core/payment-adapters.test.ts` — the shared contract suite.
- **F09** — operator runbook `deploy/commerce-payments.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-provider-parity.md` named in §43.
- **F12** — changeset `commerce-provider-parity.md` landed with the rest of the spine. — `tests/core/payment-adapters.test.ts`.

## C5.08 — Support deposits, balances, payment plans, tips, pay-what-you-

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0047_fantastic_miss_america.sql`; table invariants asserted in `tests/core/advanced-money.test.ts`.
- **F02** — `tests/core/advanced-money.test.ts` — deposits, payment plans and late fees through the typed invoicing boundary.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/advanced-money.test.ts`.
- **F04** — /admin/invoices/[id] payment plan/late fee; /admin/invoices/new deposit/balance; /admin/payments payouts (C11.09 F04). — screen files `app/(admin)/admin/invoices/[id]/page.tsx`, `app/(admin)/admin/invoices/new/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `invoicing.createDepositAndBalance`/`createPaymentPlan`/`assessLateFee`/`adjustCustomerBalance`/`recordProviderPayout` at /api/v1/invoicing.*, MCP `invoicing_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/advanced-money.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/advanced-money.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/commerce-money.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/advanced-money.test.ts` is the composition proof.

## C5.09 — Build product lifecycle for physical, digital, service

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0048_marvelous_morg.sql`; table invariants asserted in `tests/core/catalog.test.ts`.
- **F02** — `tests/core/catalog.test.ts` — the six-kind lifecycle service: kind lock, archive/restore transitions and refusal.
- **F03** — N/A — catalog lifecycle events ride the existing product spine; merge/audit behaviour proven in the catalog suites.
- **F04** — /admin/pos in-person collection. — screen file `app/(admin)/admin/pos/page.tsx`.
- **F05** — `catalog.createProduct`/`updateProduct`/`activateProduct`/`publishProduct`/`archiveProduct`/`restoreProduct` at /api/v1/catalog.*, MCP `catalog_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/catalog.test.ts`.
- **F08** — `tests/core/catalog.test.ts` + `tests/core/catalog-variants.test.ts` — lifecycle and variant coverage.
- **F09** — operator runbook `deploy/commerce-catalog.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-product-lifecycle.md` named in §43.
- **F12** — changeset `commerce-product-lifecycle.md` landed with the rest of the spine. — `tests/core/catalog.test.ts`.

## C5.10 — Build option types/values, reusable dimensions, generated

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0049_blue_naoko.sql`; table invariants asserted in `tests/core/catalog-variants.test.ts`.
- **F02** — `tests/core/catalog-variants.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/catalog-variants.test.ts`.
- **F04** — /admin/products catalog. — screen file `app/(admin)/admin/products/page.tsx`.
- **F05** — `catalog.createOptionType`/`addOptionValue`/`applyVariantMatrix`/`getProductVariants` at /api/v1/catalog.*, MCP `catalog_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/catalog-variants.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/catalog-variants.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/commerce-catalog.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-variant-matrices.md` named in §43.
- **F12** — `tests/core/catalog-variants.test.ts` is the composition proof.

## C5.11 — Build attributes/filtering/comparison, unlimited ordered media

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0050_classy_colleen_wing.sql`; table invariants asserted in `tests/core/catalog-merchandising.test.ts`.
- **F02** — `tests/core/catalog-merchandising.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/catalog-merchandising.test.ts`.
- **F04** — /admin/products/[id] variants. — screen file `app/(admin)/admin/products/[id]/page.tsx`.
- **F05** — `catalog.setProductAttribute`/`filterProductsByAttribute`/`compareProducts`/`attachProductMedia` at /api/v1/catalog.*, MCP `catalog_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/catalog-merchandising.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/catalog-merchandising.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/catalog-merchandising.test.ts` is the composition proof.

## C5.12 — Build product relations, bundle components, upsell/cross-sell/

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0051_absent_miracleman.sql`; table invariants asserted in `tests/core/catalog-relations.test.ts`.
- **F02** — `tests/core/catalog-relations.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/inventory stock. — screen file `app/(admin)/admin/inventory/page.tsx`.
- **F05** — relation/bundle/upsell services at /api/v1/catalog.*, MCP `catalog_*` (same family as C5.09–C5.11, relation verbs). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/catalog-relations.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/catalog-relations.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/catalog-relations.test.ts` is the composition proof.

## C5.13 — Build price lists, entries, audiences, customer groups

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/catalog-pricing.test.ts`.
- **F02** — `tests/core/catalog-pricing.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/catalog-pricing.test.ts`.
- **F04** — /admin/shipping zones. — screen file `app/(admin)/admin/shipping/page.tsx`.
- **F05** — price-list/audience services at /api/v1/catalog.*, MCP `catalog_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/catalog-pricing.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/catalog-pricing.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/catalog-pricing.test.ts` is the composition proof.

## C5.14 — Implement tiered and volume price breaks plus one deterministic

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/price-breaks.test.ts`.
- **F02** — `tests/core/price-breaks.test.ts` — typed-contract coverage with validation and refusal assertions; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/carts saved carts. — screen file `app/(admin)/admin/carts/page.tsx`.
- **F05** — `catalog.resolvePrice` plus price-break services at /api/v1/catalog.resolvePrice, MCP `catalog_resolvePrice`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/price-breaks.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/price-breaks.test.ts`, `tests/core/catalog-pricing.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/price-breaks.test.ts` is the composition proof.

## C5.15 — Complete service offerings, deposits, policies, forms, waivers

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0052_mysterious_talon.sql`; table invariants asserted in `tests/core/catalog-offerings.test.ts`.
- **F02** — `tests/core/catalog-offerings.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/catalog-offerings.test.ts`.
- **F04** — /admin/orders checkout. — screen file `app/(admin)/admin/orders/page.tsx`.
- **F05** — service-offering/deposit/waiver services at /api/v1/catalog.*, MCP `catalog_*`; intake forms stay `forms.*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/catalog-offerings.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/catalog-offerings.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-service-offerings.md` named in §43.
- **F12** — `tests/core/catalog-offerings.test.ts` is the composition proof.

## C5.16 — Implement append-only stock movements, multi-location balances

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0053_high_richard_fisk.sql`; table invariants asserted in `tests/core/catalog-inventory.test.ts`.
- **F02** — `tests/core/catalog-inventory.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/fulfillment shipments. — screen file `app/(admin)/admin/fulfillment/page.tsx`.
- **F05** — `catalog.recordStockMovement`/`adjustStock`/`transferStock`/`listInventory`/`listStockMovements` at /api/v1/catalog.*, MCP `catalog_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/catalog-inventory.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/catalog-inventory.test.ts` and `tests/core/cart-shared-stock.test.ts` — append-only movement/balance coverage plus aggregate photograph holds, owned-pointer refusal, expiry, checkout replay and separate physical shipments.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-inventory-ledger.md` named in §43.
- **F12** — `tests/core/catalog-inventory.test.ts` and `tests/core/cart-shared-stock.test.ts` prove stock composition through cart merge, order creation, payment and shipment; `deploy/cart-photo-stock-2026-11-11.md` records the finite qualification.

## C5.17 — Implement safety/reorder levels, incoming stock, backorders

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0054_ancient_steel_serpent.sql`; table invariants asserted in `tests/core/catalog-procurement.test.ts`.
- **F02** — `tests/core/catalog-procurement.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/catalog-procurement.test.ts`.
- **F04** — /admin/returns RMAs. — screen file `app/(admin)/admin/returns/page.tsx`.
- **F05** — `catalog.reserveStock`/`expireReservations`/`availability`/`listReservations` at /api/v1/catalog.*, MCP `catalog_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/catalog-procurement.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/catalog-procurement.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/catalog-procurement.test.ts` is the composition proof.

## C5.18 — Implement shipping zones, deterministic rate engine, packaging

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0055_puzzling_toad.sql`; table invariants asserted in `tests/core/shipping-quote.test.ts`.
- **F02** — `tests/core/shipping-quote.test.ts` — the deterministic rate engine boundary across zone/weight/dimensional quotes.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/promotions coupons. — screen file `app/(admin)/admin/promotions/page.tsx`.
- **F05** — `catalog.createShippingZone`/`quoteShipping`/`listShippingCatalog`/`addShippingRateBand` at /api/v1/catalog.*, MCP `catalog_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/shipping-quote.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/shipping-quote.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/shipping-quote.test.ts` is the composition proof.

## C5.20 — Build persistent/contact-attached carts, saved carts/wishlists

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0056_flippant_snowbird.sql`; table invariants asserted in `tests/core/catalog-carts.test.ts`, `tests/core/cart-access.test.ts`.
- **F02** — `tests/core/catalog-carts.test.ts` and `tests/core/cart-shared-stock.test.ts` — typed-service coverage including capability refusal, exact line selection and bounded aggregate holds.
- **F03** — `tests/core/merge-completeness.test.ts` checks reference registration; `tests/core/cart-shared-stock.test.ts` verifies guest/contact merges preserve photograph identities and compose stock through the actual parent transaction, including a contacts.merge-only staff actor whose direct stock mutation is refused.
- **F04** — Public cart and /admin/carts list/detail controls; `tests/browser/cart-shared-stock.spec.ts` changes the selected photograph through both shopper and owner forms and checks both identities at checkout.
- **F05** — Registered cart services at /api/v1/catalog.*, MCP `catalog_*`; quantity/removal accept optional lineId and refuse ambiguous variant-only changes. `tests/core/api.test.ts`, `tests/core/mcp.test.ts` and eight regenerated `tests/core/sdk-schema.test.ts` controls verify the shared contract.
- **F06** — Four actual English/Spanish/French/Arabic RTL photograph-cart journeys use keyboard controls at 320px with both-theme WCAG A/AA scans; English light and Arabic dark screenshots were inspected. `tests/browser/cart-shared-stock.spec.ts` records the scope; shared locale gates remain in force.
- **F07** — `tests/core/catalog-carts.test.ts`, `tests/core/cart-owned-reservation.test.ts` and `tests/core/cart-shared-stock.test.ts` cover ambiguous selection refusal, foreign/expired holds, concurrent mutation, merge, saved snapshots and checkout/cancellation replay.
- **F08** — `tests/core/catalog-carts.test.ts`, `tests/core/cart-access.test.ts`, `tests/core/cart-owned-reservation.test.ts` and ten new `tests/core/cart-shared-stock.test.ts` cases; the integrated stock/order/fulfillment/gallery/contact run passes 113 cases.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation, `deploy/spec-reconciliation.md` and `deploy/cart-photo-stock-2026-11-11.md`; changesets `cart-capability-authorization.md` and `cart-photo-stock-groups.md` record the changes.
- **F12** — `tests/core/cart-shared-stock.test.ts` composes guest/contact merges, saved carts, order/payment/shipment and restricted staff authority in the caller's transaction; ten actual browser journeys cover the new photo flow and adjacent existing cart/checkout controls.

## C5.21 — Build checkout identity/address, fulfillment, tax, discounts

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/catalog-carts.test.ts`.
- **F02** — `tests/core/catalog-carts.test.ts` — `catalog.checkoutCart` typed boundary: acceptedTerms, idempotency, retry and refusal.
- **F03** — `tests/core/catalog-carts.test.ts` — order+invoice created in one transaction on the contact spine.
- **F04** — N/A — money integer arithmetic, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — N/A — integer arithmetic, not a customer-data threat model.
- **F08** — `tests/core/catalog-carts.test.ts` — checkout identity/address/payment recovery coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — integer money arithmetic is the shared path, not a silo. — `tests/core/catalog-carts.test.ts`.

## C5.22 — Build order lifecycle, mixed physical/digital/service lines

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0056_flippant_snowbird.sql`; table invariants asserted in `tests/core/catalog-orders.test.ts`.
- **F02** — `tests/core/catalog-orders.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/catalog-orders.test.ts`.
- **F04** — /admin/payments provider status. — screen file `app/(admin)/admin/payments/page.tsx`.
- **F05** — `catalog.checkoutCart`/`payOrder`/`cancelOrder`/`getOrder`/`listOrders` at /api/v1/catalog.*, MCP `catalog_*`; `order.placed`/`paid`/`cancelled` fan out on the webhook bus. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/catalog-orders.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/catalog-orders.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/catalog-orders.test.ts` is the composition proof.

## C5.23 — Build coupons, gift cards/credit ledger, bundles, order bumps

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0058_silly_phalanx.sql`; table invariants asserted in `tests/core/promo-quote.test.ts`, `tests/core/catalog-promotions.test.ts`.
- **F02** — `tests/core/promo-quote.test.ts` — coupon/gift-card/offer rules on the typed quote boundary without parallel money paths.
- **F03** — `tests/core/promo-quote.test.ts` — gift-card credit converges through `applyCustomerBalance` on the spine.
- **F04** — customer gift-card/balance portal, not a new admin screen. — `tests/core/promo-quote.test.ts`.
- **F05** — `catalog.applyCouponToCart`/`applyGiftCardToInvoice` plus promotion services at /api/v1/catalog.*, MCP `catalog_*`; customer gift-card portal is HTTP, not a new MCP family. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/promo-quote.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/promo-quote.test.ts` — the promo/quote coverage the annotation names.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/promo-quote.test.ts` is the composition proof.

## C5.24 — Add in-person payment through capable adapters, including

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/pos-adapters.test.ts`.
- **F02** — `tests/core/pos-adapters.test.ts` — `invoicing.beginInPersonPayment`/`reconcileInPersonPayments` typed boundary for cash and Terminal.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/pos-adapters.test.ts`.
- **F04** — N/A — money convergence tests, not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `tests/core/pos-adapters.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/pos-adapters.test.ts`, `tests/core/invoicing-pos.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-pos.md` named in §43.
- **F12** — `tests/core/pos-adapters.test.ts` is the composition proof.

## C5.25 — Let a customer pay an issued invoice: a `/portal/invoices/[id]`

- **F01** — existing invoice, payment and encrypted mail-outbox tables; no schema migration. — `tests/browser/journeys.spec.ts`.
- **F02** — `customer-service.ts` provides typed customer-authorized reads and claim/provider/apply orchestration with short transactions. — `tests/browser/journeys.spec.ts`.
- **F03** — the linked contact, shared payment ledger, invoice view/email timeline, audit and mail outbox remain the single business record. — `tests/browser/journeys.spec.ts`.
- **F04** — owner email action, common customer invoice view, loading/error/ cancelled/closed states, offline instructions and explicit confirmation. — `tests/browser/journeys.spec.ts`.
- **F05** — six registered public/scoped services appear in HTTP, OpenAPI, MCP and the regenerated SDK; four internal phases remain inaccessible externally. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — en/es/fr, localized titles/returns/currency, keyboard skip links and WCAG AA checks at 390px in actual light/dark themes in `tests/browser/journeys.spec.ts`.
- **F07** — purpose-separated HMAC capabilities, retired paid/void links, seven-day minimal receipts, rate limits, stable checkout identities/URLs, and reconciliation before retrying old or changed-balance/provider attempts. — `tests/browser/journeys.spec.ts`.
- **F08** — 65 passing invoice/customer/ portal/mobile-link regressions plus 147 contract tests; browser evidence exercises issued email, session entry, offline receipt and token retirement. — `tests/browser/journeys.spec.ts`.
- **F09** — existing mail retry/observability and shared-table backup/export/ retention paths; no separate jobs or storage. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — existing adapter setup and manual default; unavailable-provider and unverified-money guidance. — `tests/browser/journeys.spec.ts`.
- **F11** — §4.3, generated SDK and `customer-invoice-payments.md` changeset. — `tests/browser/journeys.spec.ts`.
- **F12** — owner issue → encrypted invoice email → customer page → verified offline payment → paid history/confirmation; `mobile-screens.test.ts` covers the same localized invoice URL contract. Hosted-provider timeout, replay and settlement tests use adapter doubles; this evidence does not claim a live provider charge or completion of C10.26. — `tests/browser/journeys.spec.ts`.

## C5.26 — Build owner-configured calculators that compute only from inputs

- **F01** — `db/migrations/0016_calculators.sql` — `assumptions` is NOT NULL with a non-empty check, so a figure cannot be published without the caveats that produced it.
- **F02** — `tests/modules/calculators.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — No contact reference: a calculation stores nothing about who asked. `tests/core/merge-completeness.test.ts` enforces that by reflection.
- **F04** — /admin/calculators list and step builder — screen files `app/(admin)/admin/calculators/page.tsx` and `CalculatorBuilder.tsx`; public `calculator` block.
- **F05** — `calculators.create`/`update`/`publish`/`close`/`compute`/`getPublic` at /api/v1/calculators.*, MCP `calculators_*` — surface equivalence: `tests/core/api.test.ts`, `tests/core/sdk-schema.test.ts` and `tests/core/mcp.test.ts` (registry-derived).
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG A/AA over this item's surfaces in both themes in `tests/browser/calculators.spec.ts`.
- **F07** — `tests/modules/calculators.test.ts` covers a missing constant, a stale constant, out-of-bounds answers, division by zero and a closed calculator.
- **F08** — `tests/modules/calculators.test.ts` plus `tests/browser/calculators.spec.ts` — unit, service, database, permission, browser and accessibility coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared participation: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo and defaults ride `tests/core/seed-demo.test.ts`; this item ships no demo fixture of its own.
- **F11** — `deploy/spec-reconciliation.md` — the §-mapping for MASTER.md §4.18 and this item's §43 annotation; release note in `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/calculators.spec.ts` — a published rate, a figure, and the page falling silent when the rate is withdrawn.

## C6.01 — Build calendars for business, users and resources with timezone

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0085_calendars.sql`; table invariants asserted in `tests/core/calendars.test.ts`.
- **F02** — `tests/core/calendars.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/calendars per-service calendars. — screen file `app/(admin)/admin/calendars/page.tsx`.
- **F05** — `calendars.list`/`create`/`update`/`archive`/`setForService`/`forService` at /api/v1/calendars.*, MCP `calendars_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/calendars.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/calendars.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/calendars.test.ts` is the composition proof.

## C6.02 — Build normalized availability rules, opening hours, exceptions

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0086_availability.sql`; table invariants asserted in `tests/core/availability.test.ts`.
- **F02** — `tests/core/availability.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/availability.test.ts`.
- **F04** — /admin/calendars availability. — screen file `app/(admin)/admin/calendars/page.tsx`.
- **F05** — `availability.rules`/`setRules`/`addException`/`windows`/`copyDay` at /api/v1/availability.*, MCP `availability_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/availability.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/availability.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/availability.test.ts` is the composition proof.

## C6.03 — Implement the availability resolver for compound resources

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/resolver.test.ts`.
- **F02** — `tests/core/resolver.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/resolver.test.ts`.
- **F04** — /admin/appointments bookings. — screen file `app/(admin)/admin/appointments/page.tsx`.
- **F05** — `scheduling.slots` at /api/v1/scheduling.slots, MCP `scheduling_slots`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/resolver.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/resolver.test.ts`, `tests/core/service-composition.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/resolver.test.ts` is the composition proof.

## C6.04 — Enforce no-overlap/exclusion constraints in Postgres and prove

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/booking-concurrency.test.ts`.
- **F02** — `tests/core/booking-concurrency.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/booking-concurrency.test.ts`.
- **F04** — /admin/calendars/audiences audience links. — screen file `app/(admin)/admin/calendars/audiences/page.tsx`.
- **F05** — N/A as a new tool — overlap/exclusion is a Postgres constraint behind `bookings.create`.
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/booking-concurrency.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/booking-concurrency.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/booking-concurrency.test.ts` is the composition proof.

## C6.05 — Add booking audiences—public, token, tags and sign-in—with

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0090_booking_audiences.sql`; table invariants asserted in `tests/core/booking-audiences.test.ts`.
- **F02** — `tests/core/booking-audiences.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/booking-audiences.test.ts`.
- **F04** — public ICS `/ics/calendars/[token]`, not a new admin screen. — `tests/core/booking-audiences.test.ts`.
- **F05** — `audiences.create`/`link`/`rotateLink`/`setCalendars`/`setHours`/`setServices` at /api/v1/audiences.*, MCP `audiences_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/booking-audiences.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/booking-audiences.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/booking-audiences.test.ts` is the composition proof.

## C6.06 — Publish/import ICS and implement Google/Microsoft booking write

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/ics-and-writeback.test.ts`.
- **F02** — `tests/core/ics-and-writeback.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/ics-and-writeback.test.ts`.
- **F04** — /admin/calendars/waitlist. — screen file `app/(admin)/admin/calendars/waitlist/page.tsx`.
- **F05** — `calendars.issueFeed`/`feed`/`setIcsImport`/`revokeFeed` at /api/v1/calendars.*, MCP `calendars_*`; public ICS is `/ics/calendars/[token]` (not MCP). `bookings.ics` is MCP-excluded. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/ics-and-writeback.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/ics-and-writeback.test.ts`, `tests/core/migration-journal.test.ts`, `tests/core/route-boot.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/ics-and-writeback.test.ts` is the composition proof.) #### Bookings, rentals, and events

## C6.07 — Build booking create/hold/confirm/complete/cancel/no-show state

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/bookings.test.ts`.
- **F02** — `tests/core/bookings.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/bookings.test.ts`.
- **F04** — `/embed/booking` public booking. — `tests/core/bookings.test.ts`.
- **F05** — `bookings.create`/`setStatus`/`list`/`get` at /api/v1/bookings.*, MCP `bookings_*`; public widget is `/embed/booking`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/bookings.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/bookings.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/bookings.test.ts` is the composition proof.

## C6.08 — Add group bookings, waitlists/promotion, reschedule tokens

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0092_waitlists_and_policy.sql`; table invariants asserted in `tests/core/waitlists-and-policy.test.ts`.
- **F02** — `tests/core/waitlists-and-policy.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/waitlists-and-policy.test.ts`.
- **F04** — /admin/appointments/[id] reschedule/cancel. — screen file `app/(admin)/admin/appointments/[id]/page.tsx`.
- **F05** — `waitlist.join`/`offer`/`claim`/`list` plus `bookings.reschedule`/`addParticipant` at /api/v1, MCP `waitlist_*`/`bookings_*`. Token reschedule is MCP-excluded. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/waitlists-and-policy.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/waitlists-and-policy.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/waitlists-and-policy.test.ts` is the composition proof.

## C6.09 — Add intake forms, e-sign waivers/documents, reminders over

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0093_intake_waivers_reminders.sql`; table invariants asserted in `tests/core/intake-waivers-reminders.test.ts`.
- **F02** — `tests/core/intake-waivers-reminders.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/intake-waivers-reminders.test.ts`.
- **F04** — portal bookings, not a new admin screen. — `tests/core/intake-waivers-reminders.test.ts`.
- **F05** — `bookings.attachIntake`/`issueWaiver` plus `contracts.issueFromTemplate` at /api/v1; signing-link tokens are MCP-excluded. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/intake-waivers-reminders.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/intake-waivers-reminders.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/intake-waivers-reminders.test.ts` is the composition proof.

## C6.10 — Build rentals as resources plus catalog/inventory, availability

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0094_rentals.sql`; table invariants asserted in `tests/core/rentals.test.ts`.
- **F02** — `tests/core/rentals.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/rentals.test.ts`.
- **F04** — /admin/hire rentals. — screen file `app/(admin)/admin/hire/page.tsx`.
- **F05** — `rentals.quote`/`reserve`/`handOver`/`takeBack`/`setTerms`/`list` at /api/v1/rentals.*, MCP `rentals_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/rentals.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/rentals.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/rentals.test.ts` is the composition proof.

## C6.11 — Build events/classes with venue, sessions, seat inventory

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's original migration tag; paid admission's `event_registrations.invoice_id`/`hold_expires_at` and hold-sweep index land in `db/migrations/0052_event_paid_admission.sql`; invariants asserted in `tests/core/events.test.ts`.
- **F02** — `tests/core/events.test.ts` — event scheduling, paid registration, settlement, expiry and refund mutations through the typed service boundary.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/events.test.ts`.
- **F04** — /admin/events list/create plus the public registration form in the eventDetail block (`app/(public)/event-actions.ts`, `src/modules/events/blocks.tsx`). — screen file `app/(admin)/admin/events/page.tsx`.
- **F05** — `events.create`/`update`/`addSession`/`addTicket`/`register`/`list`/`publish` at /api/v1/events.*, MCP `events_*`; the settlement, hold-sweep and refund-cancellation phases (`events.confirmPaidRegistration`/`expireHeldRegistrations`/`cancelRegistrationForInvoice`) are system services, deliberately off every projection (`tests/core/internal-services.test.ts`). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools).
- **F06** — axe WCAG A/AA over the public index, the public event page with its registration form and result states, and both admin surfaces, in light and dark, in `tests/browser/events.spec.ts`; the form's strings ship in all four locales, held to ICU parity by `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts`.
- **F07** — `tests/core/events.test.ts` covers paid-hold refusal at check-in, lapsed/cancelled-hold checkout refusal, duplicate refusal and partial-payment containment; `tests/core/client-readiness-security.test.ts` keeps the legacy guards (foreign/inactive tickets, unverifiable paid rows refused at check-in); scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/events.test.ts` plus `tests/browser/events.spec.ts` — service, database and browser coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. The hold sweeper is the pg-boss job `events.expireHeldRegistrations` (`src/modules/events/jobs.ts`). Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — `src/modules/events/onboarding.ts` ships a demo class in en/fr/es, loaded, verified and purged by the tracked demo run; the class is paid, so its public page's form genuinely sells a seat.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/events.test.ts` is the composition proof.

## C6.12 — Build quote draft/send/view/negotiate/revise/expire/accept/

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0095_quotes.sql`; table invariants asserted in `tests/core/quotes.test.ts`.
- **F02** — `tests/core/quotes.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/quotes.test.ts`.
- **F04** — /admin/events/[id] tickets. — screen file `app/(admin)/admin/events/[id]/page.tsx`.
- **F05** — `quotes.create`/`setItems`/`send`/`revise`/`list`/`get` at /api/v1/quotes.*, MCP `quotes_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/quotes.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/quotes.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/quotes.test.ts` is the composition proof.

## C6.13 — Convert accepted quotes atomically into contracts, projects

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0098_quote_conversion.sql`; table invariants asserted in `tests/core/quote-conversion.test.ts`.
- **F02** — `tests/core/quote-conversion.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/quote-conversion.test.ts`.
- **F04** — /admin/quotes list/create. — screen file `app/(admin)/admin/quotes/page.tsx`.
- **F05** — `quotes.convert`/`setConversion`/`accept` at /api/v1/quotes.*, MCP `quotes_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/quote-conversion.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/quote-conversion.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/quote-conversion.test.ts` is the composition proof.

## C6.14 — Build contract/waiver templates, variables, click/e-sign

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0096_contract_templates.sql`; table invariants asserted in `tests/core/contract-templates.test.ts`.
- **F02** — `tests/core/contract-templates.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/contract-templates.test.ts`.
- **F04** — /admin/quotes/[id] convert-to-invoice (C11.09 F04). — screen file `app/(admin)/admin/quotes/[id]/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `contracts.issue`/`issueFromTemplate`/`sign`/`byToken` at /api/v1/contracts.*; token sign is MCP-excluded. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/contract-templates.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/contract-templates.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/contract-templates.test.ts` is the composition proof.

## C6.15 — Build project/work records linking contacts, services, quotes

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0097_projects.sql`; table invariants asserted in `tests/core/projects.test.ts`.
- **F02** — `tests/core/projects.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/projects.test.ts`.
- **F04** — /admin/agreements contracts. — screen file `app/(admin)/admin/agreements/page.tsx`.
- **F05** — `projects.create`/`link`/`forSubject`/`list`/`get` at /api/v1/projects.*, MCP `projects_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/projects.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/projects.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/projects.test.ts` is the composition proof.

## C6.16 — Build time entries against projects/bookings, rate resolution

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0099_time_entries.sql`; table invariants asserted in `tests/core/time-entries.test.ts`.
- **F02** — `tests/core/time-entries.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/time-entries.test.ts`.
- **F04** — /admin/agreements/[id] sign. — screen file `app/(admin)/admin/agreements/[id]/page.tsx`.
- **F05** — `time.log`/`start`/`stop`/`invoice`/`list`/`setRate` at /api/v1/time.*, MCP `time_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/time-entries.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/time-entries.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/time-entries.test.ts` is the composition proof.

## C6.17 — Build manual invoicing, recurring/payment-plan schedules

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0100_recurring_invoices.sql`; table invariants asserted in `tests/core/recurring-invoices.test.ts`.
- **F02** — `tests/core/recurring-invoices.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/recurring-invoices.test.ts`.
- **F04** — /admin/invoices/[id] chase reminders. — screen file `app/(admin)/admin/invoices/[id]/page.tsx`.
- **F05** — `invoicing.createDraft`/`createPaymentPlan`/`createSchedule`/`scheduleReminders`/`markOverdueSweep` at /api/v1/invoicing.*, MCP `invoicing_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/recurring-invoices.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/recurring-invoices.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/recurring-invoices.test.ts` is the composition proof.

## C6.18 — Extend core/locations service areas into an enforced coverage check

- **F01** — `db/migrations/0017_postal_service_areas.sql` — `service_areas_shape` widened so a `postal_codes` area must carry at least one code.
- **F02** — `tests/core/coverage.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — no contact reference: coverage is a property of a location, not a person, and `tests/core/merge-completeness.test.ts` enforces that by reflection.
- **F04** — /admin/locations service-area form gains the postcode list — screen file `app/(admin)/admin/locations/ServiceAreaForm.tsx`; public `coverageCheck` block.
- **F05** — `locations.checkCoverage` at /api/v1/locations.*, MCP `locations_*` — surface equivalence: `tests/core/api.test.ts`, `tests/core/sdk-schema.test.ts` and `tests/core/mcp.test.ts` (registry-derived).
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG A/AA over this item's surfaces in both themes in `tests/browser/calculators.spec.ts`.
- **F07** — `tests/core/coverage.test.ts` asserts the third answer: a radius or a named region returns `unconfirmed`, never `covered`.
- **F08** — `tests/core/coverage.test.ts` plus `tests/browser/calculators.spec.ts` — unit, service, database, permission, browser and accessibility coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared participation: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; this item ships no demo fixture of its own.
- **F11** — `deploy/spec-reconciliation.md` — the §-mapping for MASTER.md §4.18 and this item's §43 annotation; release note in `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/calculators.spec.ts` — a listed postcode, one outside, on a real page.

## C6.19 — Public self-serve booking

- **F01** — Additive customer identifiers and asset privacy backfill: `db/migrations/0022_customer_surfaces.sql`.
- **F02** — Typed shared services: `src/modules/catalog/public-booking.ts`; customer identity and refusal tests: `tests/modules/customer-surfaces.test.ts`.
- **F03** — Canonical contact, invoice, grant and share-policy composition: `tests/modules/customer-surfaces.test.ts`.
- **F04** — Human surface: `app/(public)/book/page.tsx`; browser evidence: `tests/browser/customer-surfaces.spec.ts`.
- **F05** — The service registry projects the same schemas and permissions to HTTP/MCP: `src/modules/catalog/public-booking.ts`, `packages/sdk/src/generated.ts`.
- **F06** — Four locale catalogs: `locales/en.json`, `locales/fr.json`, `locales/es.json`, `locales/ar.json`; runtime catalog gate: `tests/core/locale-quality.test.ts`.
- **F07** — Customer ownership, stale terms, duplicate reservations, payment-bound grants and private downloads: `tests/modules/customer-surfaces.test.ts`.
- **F08** — Database regressions: `tests/modules/customer-surfaces.test.ts`; browser forms: `tests/browser/customer-surfaces.spec.ts`.
- **F09** — Provider and deployment limitations remain explicit: `deploy/customer-surfaces-2026-10-07.md`; no mocked live-provider acceptance is claimed.
- **F10** — Configuration and customer entry points: `deploy/customer-surfaces-2026-10-07.md`.
- **F11** — Beta release notes: `CHANGELOG.md` (`scripts/generate-changelog.mjs`); scope and remaining acceptance: `deploy/customer-surfaces-2026-10-07.md`.
- **F12** — Composed software journeys: `tests/browser/customer-surfaces.spec.ts`, `tests/modules/customer-surfaces.test.ts`; actual provider acceptance remains open in `MASTER.md`.

## C7.01 — Build configurable lifecycle and deal pipelines, stages

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0101_pipelines.sql`; table invariants asserted in `tests/core/pipelines.test.ts`.
- **F02** — `tests/core/pipelines.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/pipelines.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — /admin/pipeline deals and lifecycle. — screen file `app/(admin)/admin/pipeline/page.tsx`.
- **F05** — `crm.listPipelines`/`savePipeline`/`createDeal`/`moveDeal`/`updateDeal`/`listDeals`/`lifecycleBoard` at /api/v1/crm.*, MCP `crm_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/pipelines.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/pipelines.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/pipelines.test.ts` is the composition proof.

## C7.02 — Build tasks attachable to any entity, assignment, due/reminder

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0102_tasks.sql`; table invariants asserted in `tests/core/tasks.test.ts`, `tests/core/record-trash.test.ts`.
- **F02** — `tests/core/tasks.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/tasks.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — /admin/tasks and /admin/trash?kind=tasks. — screen files `app/(admin)/admin/tasks/page.tsx`, `app/(admin)/admin/trash/page.tsx`.
- **F05** — `tasks.create`/`list`/`update`/`setStatus`/`remove`/`restore`/`purge` plus `projects.addTask` at /api/v1/tasks.* and /api/v1/projects.addTask, MCP `tasks_*`/`projects_addTask`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/tasks.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/tasks.test.ts`, `tests/core/record-trash.test.ts` — the item's unit/service/database coverage.
- **F09** — `tests/core/record-trash.test.ts` covers restore, privacy erasure, retention holds and merged ownership; `deploy/record-trash.md` covers recovery and the bounded daily purge. Other record families remain C11.14 work.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/tasks.test.ts` is the composition proof.

## C7.03 — Build notes with mentions, pinning, visibility, edit history and

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0103_notes.sql`; table invariants asserted in `tests/core/notes.test.ts`, `tests/core/record-trash.test.ts`.
- **F02** — `tests/core/notes.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/notes.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — shared `NotesPanel` on contact/entity records and /admin/trash?kind=notes. — screen file `app/(admin)/admin/trash/page.tsx`.
- **F05** — `notes.write`/`edit`/`pin`/`list`/`history`/`remove`/`restore`/`purge` at /api/v1/notes.*, MCP `notes_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/notes.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/notes.test.ts`, `tests/core/record-trash.test.ts` — the item's unit/service/database coverage.
- **F09** — `tests/core/record-trash.test.ts` covers restore, privacy erasure, retention holds and merged ownership; `deploy/record-trash.md` covers recovery and the bounded daily purge. Other record families remain C11.14 work.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/notes.test.ts` is the composition proof.

## C7.04 — Build the canonical segment query model, static/dynamic modes

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0104_segments.sql`; table invariants asserted in `tests/core/segments.test.ts`.
- **F02** — `tests/core/segments.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/segments.test.ts`.
- **F04** — /admin/segments save/preview (C11.09 F04). — screen file `app/(admin)/admin/segments/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `segments.save`/`preview`/`list`/`members`/`contains` at /api/v1/segments.*, MCP `segments_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/segments.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/segments.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/segments.test.ts` is the composition proof.

## C7.05 — Build transparent scoring rules with decay, reason display

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0105_scoring.sql`; table invariants asserted in `tests/core/scoring.test.ts`.
- **F02** — `tests/core/scoring.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/scoring.test.ts`.
- **F04** — /admin/scoring scores. — screen file `app/(admin)/admin/scoring/page.tsx`.
- **F05** — `scoring.rules`/`saveRule`/`why`/`for`/`award` at /api/v1/scoring.*, MCP `scoring_*` (`scoring.advance` is MCP-excluded). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/scoring.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/scoring.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/scoring.test.ts` is the composition proof.

## C7.06 — Build saved views with filters/columns/sort, ownership/sharing

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0106_saved_views.sql`; table invariants asserted in `tests/core/saved-views.test.ts`.
- **F02** — `tests/core/saved-views.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/saved-views.test.ts`.
- **F04** — /admin/inbox conversations. — screen file `app/(admin)/admin/inbox/page.tsx`.
- **F05** — `views.list`/`save`/`setDefault`/`remove` at /api/v1/views.*, MCP `views_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/saved-views.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/saved-views.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/saved-views.test.ts` is the composition proof.

## C7.07 — Build CSV import as map → validate → dry-run diff → commit →

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0107_contact_imports.sql`; table invariants asserted in `tests/core/contact-import.test.ts`.
- **F02** — `tests/core/contact-import.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/contact-import.test.ts`.
- **F04** — /admin/inbox assign/snooze/close. — screen file `app/(admin)/admin/inbox/page.tsx`.
- **F05** — `contactImports.begin`/`map`/`commit`/`revert`/`list`/`get` at /api/v1/contactImports.*, MCP `contactImports_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/contact-import.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/contact-import.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/contact-import.test.ts` is the composition proof.) #### Conversations and messaging

## C7.08 — Build canonical conversations/messages/deliveries threaded by

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0108_conversations.sql`; table invariants asserted in `tests/core/conversations.test.ts`.
- **F02** — `tests/core/conversations.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/conversations.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — /admin/inbox timeline. — screen file `app/(admin)/admin/inbox/page.tsx`.
- **F05** — `conversations.record`/`list`/`get`/`markRead`/`recordDelivery` at /api/v1/conversations.*, MCP `conversations_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/conversations.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/conversations.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/conversations.test.ts` is the composition proof.

## C7.09 — Build assign/snooze/close/unread/search/filter/bulk workflows

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0109_inbox_search.sql`; table invariants asserted in `tests/core/inbox.test.ts`.
- **F02** — `tests/core/inbox.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/inbox.test.ts`.
- **F04** — /admin/inbox search/bulk. — screen file `app/(admin)/admin/inbox/page.tsx`.
- **F05** — `conversations.assign`/`snooze`/`setStatus`/`reply`/`bulk`/`search`/`counts` at /api/v1/conversations.*, MCP `conversations_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/inbox.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/inbox.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/inbox.test.ts` is the composition proof.

## C7.10 — Build SMS adapter contract and at least one production adapter

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0110_messaging_numbers.sql`; table invariants asserted in `tests/core/sms.test.ts`.
- **F02** — `tests/core/sms.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/sms.test.ts`.
- **F04** — /admin/messaging numbers. — screen file `app/(admin)/admin/messaging/page.tsx`.
- **F05** — `messaging.sendSms`/`numbers`/`importNumbers` at /api/v1/messaging.*, MCP `messaging_*`; Twilio feedback is /api/sms/webhooks/twilio (not MCP). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/sms.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/sms.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/sms.test.ts` is the composition proof.

## C7.11 — Track 10DLC/toll-free/alphanumeric registration states and

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0111_number_registrations.sql`; table invariants asserted in `tests/core/sms-registration.test.ts`.
- **F02** — `tests/core/sms-registration.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/messaging registration. — screen file `app/(admin)/admin/messaging/page.tsx`.
- **F05** — `messaging.registrations`/`setRegistration`/`checkNumbers` at /api/v1/messaging.*, MCP `messaging_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/sms-registration.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/sms-registration.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/sms-registration.test.ts` is the composition proof.

## C7.12 — Enforce per-purpose/channel consent, STOP/START/HELP before all

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/sms-consent.test.ts`.
- **F02** — `tests/core/sms-consent.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/sms-consent.test.ts`.
- **F04** — /admin/messaging compliance events (C11.09 F04). — screen file `app/(admin)/admin/messaging/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `messaging.complianceEvents` plus the consent gate on `messaging.sendSms` at /api/v1/messaging.*, MCP `messaging_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/sms-consent.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/sms-consent.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/sms-consent.test.ts` is the composition proof.

## C7.13 — Enforce recipient-timezone quiet hours, frequency caps and

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/sms-policy.test.ts`.
- **F02** — `tests/core/sms-policy.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/sms-policy.test.ts`.
- **F04** — /admin/messaging quiet hours (C11.09 F04). — screen file `app/(admin)/admin/messaging/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `messaging.evaluateSmsPolicy`/`setWindow` at /api/v1/messaging.*, MCP `messaging_*` (quiet hours/caps before send). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/sms-policy.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/sms-policy.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/sms-policy.test.ts` is the composition proof.

## C7.14 — Add templates/locale variables, two-way keywords, booking

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0114_messaging_keywords_templates_mms.sql`; table invariants asserted in `tests/core/sms-templates.test.ts`.
- **F02** — `tests/core/sms-templates.test.ts` + `tests/core/sms-keywords.test.ts` — template variables, keyword actions and booking confirmation on the messaging service.
- **F03** — `tests/core/sms-templates.test.ts` — template/keyword evidence is contact-bound and idempotent.
- **F04** — /admin/messaging keyword rules (C11.09 F04). — screen file `app/(admin)/admin/messaging/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `messaging.keywordRules`/`createKeywordRule`/`updateKeywordRule`/`deleteKeywordRule`/`keywordEvents` at /api/v1/messaging.*, MCP `messaging_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/sms-templates.test.ts`.
- **F08** — `tests/core/sms-templates.test.ts`, `tests/core/sms-keywords.test.ts`, `tests/core/sms-consent.test.ts` — the messaging template/keyword/MMS coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `sms-templates-keywords-mms.md` named in §43.
- **F12** — changeset `sms-templates-keywords-mms.md` landed with the rest of the spine. — `tests/core/sms-templates.test.ts`.

## C7.15 — Add site live chat, assistant escalation and WhatsApp/Messenger

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0115_site_live_chat.sql`; table invariants asserted in `tests/core/site-chat.test.ts`.
- **F02** — `tests/core/site-chat.test.ts` — the cookie-bound chat transport and owner-reply refusal when no active browser exists.
- **F03** — `tests/core/site-chat.test.ts` — chat messages bind to the canonical contact conversation.
- **F04** — /admin/contacts/[id] notes. — screen file `app/(admin)/admin/contacts/[id]/page.tsx`.
- **F05** — `messaging.postSiteChat`/`getSiteChat`/`endSiteChat`/`escalateAssistantChat` at /api/v1/messaging.* plus /api/chat; MCP `messaging_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/site-chat.test.ts`.
- **F08** — `tests/core/site-chat.test.ts` + `tests/modules/assistant.test.ts` — live chat, escalation and assistant-channel coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `site-live-chat.md` named in §43.
- **F12** — changeset `site-live-chat.md` landed with the rest of the spine. — `tests/core/site-chat.test.ts`.

## C7.16 — Let owners opt selected signup flows into a skippable post-

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — the reviewed baseline folding the item's `0116_signup_contact_import` tag; policy tables asserted in `tests/core/signup-contact-import.test.ts`.
- **F02** — `tests/core/signup-contact-import.test.ts` — off-by-default owner-only policy, source/field/count snapshots and refusal.
- **F03** — `tests/core/signup-contact-import.test.ts` — per-row relationship undo and no-implied-consent on the contact spine.
- **F04** — contact timeline on /admin/contacts/[id]. — screen file `app/(admin)/admin/contacts/[id]/page.tsx`.
- **F05** — signup-contact OAuth callbacks at /api/connections/signup-contacts/[provider]/callback; claim/apply services are MCP-excluded (credential exchange). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/signup-contact-import.test.ts`.
- **F08** — `tests/core/signup-contact-import.test.ts` + `tests/core/contact-import.test.ts` — the import batches and consent proof.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `signup-contact-import.md` named in §43.
- **F12** — changeset `signup-contact-import.md` landed with the rest of the spine. — `tests/core/signup-contact-import.test.ts`.

## C7.17 — Adopt the C7.04 segment model as the audience for campaign

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0139_automation_entry_segment.sql`; table invariants asserted in `tests/modules/one-audience.test.ts`.
- **F02** — `tests/modules/one-audience.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/one-audience.test.ts`.
- **F04** — /admin/segments as the one 'who'. — screen file `app/(admin)/admin/segments/page.tsx`.
- **F05** — `segments.contains`/`members` at /api/v1/segments.contains and /api/v1/segments.members as the campaign audience (same C7.04 family). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/one-audience.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/one-audience.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/one-audience.test.ts` is the composition proof.

## C8.01 — Build projects/case studies with services, outcomes, metrics

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0117_project_case_studies.sql`; table invariants asserted in `tests/core/project-case-studies.test.ts`.
- **F02** — `tests/core/project-case-studies.test.ts` — publish/republish snapshot boundary with explicit reviewed state.
- **F03** — `tests/core/project-case-studies.test.ts` — client-publication permission evidence is contact-bound.
- **F04** — /admin/projects collections. — screen file `app/(admin)/admin/projects/page.tsx`.
- **F05** — `projects.create`/`publish`/`publicForService`/`list`/`get` at /api/v1/projects.*, MCP `projects_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/project-case-studies.test.ts`.
- **F08** — `tests/core/project-case-studies.test.ts` + `tests/core/projects.test.ts` — case-study blocks and the single Project record.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `project-case-studies.md` named in §43.
- **F12** — changeset `project-case-studies.md` landed with the rest of the spine. — `tests/core/project-case-studies.test.ts`.

## C8.02 — Build public portfolios and collections using CMS templates

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — the reviewed baseline folding the item's `0118_project_portfolios.sql` tag; collection tables asserted in `tests/core/project-portfolios.test.ts`.
- **F02** — `tests/core/project-portfolios.test.ts` — collection membership, ordering and publication boundary.
- **F03** — N/A — collections are CMS content; contact attribution lives on the Project record (C8.01).
- **F04** — /admin/projects/[id] tasks. — screen file `app/(admin)/admin/projects/[id]/page.tsx`.
- **F05** — `projects.createCollection`/`publishCollection`/`portfolioBrowse`/`listCollections` at /api/v1/projects.*, MCP `projects_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/project-portfolios.test.ts`.
- **F08** — `tests/core/project-portfolios.test.ts` — portfolio/collection surface coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `public-project-portfolios.md` named in §43.
- **F12** — changeset `public-project-portfolios.md` landed with the rest of the spine. — `tests/core/project-portfolios.test.ts`.

## C8.03 — Build private client galleries with PIN/magic-link/login access

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0119_client_galleries.sql`; table invariants asserted in `tests/core/client-galleries.test.ts`.
- **F02** — `tests/core/client-galleries.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/client-galleries.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — /admin/time time entries. — screen file `app/(admin)/admin/time/page.tsx`.
- **F05** — `galleries.create`/`inviteGuest`/`unlock`/`myGalleries`/`list` at /api/v1/galleries.*, MCP `galleries_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/client-galleries.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/client-galleries.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/client-galleries.test.ts` is the composition proof.

## C8.04 — Render watermarked variants, and make `download_policy` decide

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/media-watermark.test.ts`.
- **F02** — `tests/core/media-watermark.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/client-galleries.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — /admin/galleries list/create. — screen file `app/(admin)/admin/galleries/page.tsx`.
- **F05** — `media.backfillWatermarks` plus `galleries.downloadItem`/`viewItem` at /api/v1/media.backfillWatermarks and /api/v1/galleries.*, MCP `media_*`/`galleries_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/media-watermark.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/media-watermark.test.ts`, `tests/core/client-galleries.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/media-watermark.test.ts` is the composition proof.

## C8.05 — Add gallery proofing: `GallerySelection` favorites, selects and

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0121_gallery_selections.sql`; table invariants asserted in `tests/core/gallery-proofing.test.ts`.
- **F02** — `tests/core/gallery-proofing.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/gallery-proofing.test.ts`.
- **F04** — /admin/galleries/[id] proofing. — screen file `app/(admin)/admin/galleries/[id]/page.tsx`.
- **F05** — `galleries.setSelection`/`listSelections`/`clearSelection` at /api/v1/galleries.*, MCP `galleries_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/gallery-proofing.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/gallery-proofing.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/gallery-proofing.test.ts` is the composition proof.

## C8.06 — Add approval rounds over a selection set — the owner finalizes

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0122_gallery_rounds.sql`; table invariants asserted in `tests/core/gallery-rounds.test.ts`.
- **F02** — `tests/core/gallery-rounds.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/gallery-rounds.test.ts`.
- **F04** — `/embed/gallery/[slug]` public gallery. — `tests/core/gallery-rounds.test.ts`.
- **F05** — `galleries.submitRound`/`approveRound`/`reopenRound`/`listRounds` at /api/v1/galleries.*, MCP `galleries_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/gallery-rounds.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/gallery-rounds.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/gallery-rounds.test.ts` is the composition proof.

## C8.07 — Add archive/package delivery of a finished gallery and the

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0123_gallery_archives.sql`; table invariants asserted in `tests/core/gallery-archive.test.ts`.
- **F02** — `tests/core/gallery-archive.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — portal galleries, not a new admin screen. — `tests/core/gallery-archive.test.ts`.
- **F05** — `galleries.requestArchive` at /api/v1/galleries.requestArchive, MCP `galleries_requestArchive`; build is the `galleries.buildArchives` job. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/gallery-archive.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/gallery-archive.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/gallery-archive.test.ts` is the composition proof.

## C8.08 — Add print/digital gallery sales through catalog/cart/orders and

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0124_gallery_sales.sql`; table invariants asserted in `tests/core/gallery-sales.test.ts`.
- **F02** — `tests/core/gallery-sales.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/gallery-sales.test.ts`.
- **F04** — /admin/galleries/[id] price sheet through catalog. — screen file `app/(admin)/admin/galleries/[id]/page.tsx`.
- **F05** — `catalog.addCartItem` through the gallery price sheet at /api/v1/catalog.addCartItem, MCP `catalog_addCartItem`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/gallery-sales.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/gallery-sales.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/gallery-sales.test.ts` is the composition proof.

## C8.09 — Build review requests after purchases/bookings, moderation

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0125_reviews.sql`; table invariants asserted in `tests/core/reviews.test.ts`.
- **F02** — `tests/core/reviews.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/reviews.test.ts`.
- **F04** — /admin/reviews moderate/reply/request (C11.09 F04 sibling). — screen file `app/(admin)/admin/reviews/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `reviews.list`/`moderate`/`reply`/`request`/`submit`/`published` at /api/v1/reviews.*, MCP `reviews_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/reviews.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/reviews.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/reviews.test.ts` is the composition proof.

## C8.10 — Build the customer portal shell with magic-link/password auth

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/portal-shell.test.ts`.
- **F02** — `tests/core/portal-shell.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/portal-shell.test.ts`.
- **F04** — customer portal shell `/portal`. — `tests/core/portal-shell.test.ts`.
- **F05** — `portal.myProfile`/`updateMyProfile`/`myRecords` at /api/v1/portal.*, MCP `portal_*`; magic-link/password stay `auth.*` (MCP-excluded). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/portal-shell.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/portal-shell.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/portal-shell.test.ts` is the composition proof.

## C8.11 — Add portal quotes/contracts/invoices/payments, bookings/events/

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/portal-rooms.test.ts`.
- **F02** — `tests/core/portal-rooms.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/portal-rooms.test.ts`.
- **F04** — portal rooms for quotes/invoices/bookings. — `tests/core/portal-rooms.test.ts`.
- **F05** — portal rooms reuse `quotes.list`/`invoicing.*`/`bookings.myLinks` under the signed-in actor at /api/v1; no extra MCP family. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/portal-rooms.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/portal-rooms.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/portal-rooms.test.ts` is the composition proof.

## C8.12 — Build a CMS-backed help centre/knowledge base with categories

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0126_help_centre.sql`; table invariants asserted in `tests/modules/help-centre.test.ts`.
- **F02** — `tests/modules/help-centre.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/pages help categories and /admin/pages/[id] file-in-help-centre (C11.09 F04) — not a second CMS. — screen files `app/(admin)/admin/pages/page.tsx`, `app/(admin)/admin/pages/[id]/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `cms.helpCategories`/`helpArticles`/`searchHelp`/`fileHelpArticle`/`saveHelpCategory` at /api/v1/cms.*, MCP `cms_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/help-centre.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/help-centre.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/help-centre.test.ts` is the composition proof.

## C8.13 — Build documents/files shared to contacts/projects/portal with

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0132_documents.sql`; table invariants asserted in `tests/modules/documents.test.ts`.
- **F02** — `tests/modules/documents.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/modules/documents.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — /admin/documents share with contacts. — screen file `app/(admin)/admin/documents/page.tsx`.
- **F05** — `documents.save`/`share`/`open`/`list`/`export`/`revokeShare` at /api/v1/documents.*, MCP `documents_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/documents.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/documents.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/documents.test.ts` is the composition proof.

## C8.14 — Build owner-authored guided assessments

- **F01** — `db/migrations/0013_assessments.sql` — `assessment_responses.band_id` NOT NULL + RESTRICT makes an unauthored outcome unrepresentable; `assessment_bands_no_overlap` (EXCLUDE USING gist) makes two bands over one score impossible.
- **F02** — `tests/modules/assessments.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `registerContactReference` + `registerContactPrivacySource` for `assessment_responses`; asserted by `tests/core/merge-completeness.test.ts` and `tests/core/c11-14-retention.test.ts`.
- **F04** — /admin/assessments list, question builder, band and escalation editors — screen file `app/(admin)/admin/assessments/page.tsx`; public `assessment` block in `src/modules/assessments/block.tsx`.
- **F05** — `assessments.create`/`update`/`publish`/`close`/`respond`/`saveBand`/`saveEscalation` at /api/v1/assessments.*, MCP `assessments_*` — surface equivalence: `tests/core/api.test.ts`, `tests/core/sdk-schema.test.ts` and `tests/core/mcp.test.ts` (registry-derived).
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG A/AA over this item's surfaces in both themes in `tests/browser/assessments.spec.ts`.
- **F07** — `tests/modules/assessments.test.ts` covers permission, refusal, escalation override, idempotency and the concurrent double-post.
- **F08** — `tests/modules/assessments.test.ts` plus `tests/browser/assessments.spec.ts` — unit, service, database, permission, browser and accessibility coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared participation: `tests/core/record-participation.test.ts`.
- **F10** — `src/modules/assessments/onboarding.ts` ships a demo heating check in en/fr/es, loaded, verified and purged by the tracked demo run.
- **F11** — `deploy/spec-reconciliation.md` — the §-mapping for MASTER.md §4.18 and this item's §43 annotation; release note in `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/assessments.spec.ts` — refused for a gap, fixed, published, answered, escalated.

## C8.15 — Build as-of dated published facts with a correction ledger

- **F01** — `db/migrations/0014_attestations.sql` — `attestations_current_idx` allows one current fact per key and subject (COALESCE-based, so a business-wide figure is not exempt); `attestations_one_correction_idx` stops the ledger forking.
- **F02** — `tests/core/attestations.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — no contact reference: a published figure is about the business, not a person, and `tests/core/merge-completeness.test.ts` enforces that by reflection.
- **F04** — /admin/facts list and ledger — screen files `app/(admin)/admin/facts/page.tsx` and `[key]/page.tsx`; public `fact` block.
- **F05** — `attestations.record`/`correct`/`withdraw`/`current`/`history`/`list` at /api/v1/attestations.*, MCP `attestations_*` — surface equivalence: `tests/core/api.test.ts`, `tests/core/sdk-schema.test.ts` and `tests/core/mcp.test.ts` (registry-derived).
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG A/AA over this item's surfaces in both themes in `tests/browser/facts.spec.ts`.
- **F07** — `tests/core/attestations.test.ts` covers a backwards-dated correction, a lapsed fact, withdrawal, and the grant boundary both ways: a customer is refused, and a staff view grant reads the ledger while record/correct/withdraw are refused to it (owner publishes; staff read).
- **F08** — `tests/core/attestations.test.ts` plus `tests/browser/facts.spec.ts` — unit, service, database, permission, browser and accessibility coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared participation: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; this item ships no demo fixture of its own.
- **F11** — `deploy/spec-reconciliation.md` — the §-mapping for MASTER.md §4.18 and this item's §43 annotation; release note in `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/facts.spec.ts` — published, corrected, withdrawn, with the page falling silent.

## C8.16 — Build consent-gated progress and comparison media

- **F01** — `db/migrations/0015_media_consents.sql` — `media_consents` is append-only by construction; `project_files_series` ties a progress step to its series key. The old consent columns are kept, not dropped, per `tests/core/schema-compat-gate.test.ts`.
- **F02** — `tests/core/media-consent.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` and `tests/core/c11-14-retention.test.ts` — `media_consents` repoints on merge and registers export/erasure; erasure keeps the decisions and clears the free-text note.
- **F04** — /admin/projects/[id] records, withdraws and lists consent decisions, and authors a progress series — screen file `app/(admin)/admin/projects/[id]/page.tsx`.
- **F05** — `privacy.grantMediaConsent`/`withdrawMediaConsent`/`mediaConsent`/`mediaConsentHistory` at /api/v1/privacy.*, MCP `privacy_*` — surface equivalence: `tests/core/api.test.ts`, `tests/core/sdk-schema.test.ts` and `tests/core/mcp.test.ts` (registry-derived).
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG A/AA over this item's surfaces in both themes in `tests/browser/media-consent.spec.ts`.
- **F07** — `tests/core/media-consent.test.ts` asserts the grant survives withdrawal, lapsed consent reads as lapsed, and effect-time ordering cannot reinstate a withdrawal.
- **F08** — `tests/core/media-consent.test.ts` plus `tests/browser/media-consent.spec.ts` — unit, service, database, permission, browser and accessibility coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared participation: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; this item ships no demo fixture of its own.
- **F11** — `deploy/spec-reconciliation.md` — the §-mapping for MASTER.md §4.18 and this item's §43 annotation; release note in `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/core/media-consent.test.ts` — the hourly sweep takes published work offline when its permission stops standing.

## C8.17 — Session-bound customer records

- **F01** — Additive customer identifiers and asset privacy backfill: `db/migrations/0022_customer_surfaces.sql`.
- **F02** — Typed shared services: `src/core/portal/record-service.ts`; customer identity and refusal tests: `tests/modules/customer-surfaces.test.ts`.
- **F03** — Canonical contact, invoice, grant and share-policy composition: `tests/modules/customer-surfaces.test.ts`.
- **F04** — Human surface: `app/portal/(account)/records/[section]/[id]/page.tsx`; browser evidence: `tests/browser/customer-surfaces.spec.ts`.
- **F05** — The service registry projects the same schemas and permissions to HTTP/MCP: `src/core/portal/record-service.ts`, `packages/sdk/src/generated.ts`.
- **F06** — Four locale catalogs: `locales/en.json`, `locales/fr.json`, `locales/es.json`, `locales/ar.json`; runtime catalog gate: `tests/core/locale-quality.test.ts`.
- **F07** — Customer ownership, stale terms, duplicate reservations, payment-bound grants and private downloads: `tests/modules/customer-surfaces.test.ts`.
- **F08** — Database regressions: `tests/modules/customer-surfaces.test.ts`; browser forms: `tests/browser/customer-surfaces.spec.ts`.
- **F09** — Provider and deployment limitations remain explicit: `deploy/customer-surfaces-2026-10-07.md`; no mocked live-provider acceptance is claimed.
- **F10** — Configuration and customer entry points: `deploy/customer-surfaces-2026-10-07.md`.
- **F11** — Beta release notes: `CHANGELOG.md` (`scripts/generate-changelog.mjs`); scope and remaining acceptance: `deploy/customer-surfaces-2026-10-07.md`.
- **F12** — Composed software journeys: `tests/browser/customer-surfaces.spec.ts`, `tests/modules/customer-surfaces.test.ts`; actual provider acceptance remains open in `MASTER.md`.

## C8.18 - Freeholder Passport customer sign-in and global logout

- **F01** Passport storage and foreign keys in `db/migrations/0114_passport_sso.sql`.
- **F02** Typed owner operations in `src/core/passport/service.ts`.
- **F03** Verified customer linking through `src/core/contacts/service.ts`.
- **F04** Operator controls in `app/(admin)/admin/passport/page.tsx` and customer entry in `app/portal/login/page.tsx`.
- **F05** Trust operations require owner sessions and stay out of agent projections in `tests/core/internal-services.test.ts`.
- **F06** Translations in `locales/en.json`, `locales/fr.json`, `locales/es.json` and `locales/ar.json`.
- **F07** Session binding, replay and role isolation in `tests/core/passport-sso.test.ts`.
- **F08** Protocol and proxy tests in `tests/core/passport-probe.test.ts`.
- **F09** Scheduled retries and expiry in `src/core/jobs/core-jobs.ts`.
- **F10** Deployment and trust decisions in `docs/passport-sso.md`.
- **F11** Release notes in `CHANGELOG.md` generated by `scripts/generate-changelog.mjs`.
- **F12** PostgreSQL hub and spoke integration in `tests/core/passport-sso.test.ts`.

## C9.01 — Build visual trigger → condition → action automations over the

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0133_automations.sql`; table invariants asserted in `tests/modules/automations.test.ts`.
- **F02** — `tests/modules/automations.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/automations.test.ts`.
- **F04** — /admin/automations list/create. — screen file `app/(admin)/admin/automations/page.tsx`.
- **F05** — `automations.save`/`list`/`get`/`publish`/`triggers`/`verbs` at /api/v1/automations.*, MCP `automations_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/automations.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/automations.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/automations.test.ts` is the composition proof.

## C9.02 — Add delays, schedules, branches, loops with hard bounds

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0134_core_runs.sql`, `0135_automation_runtime.sql`; table invariants asserted in `tests/modules/automations-runtime.test.ts`.
- **F02** — `tests/modules/automations-runtime.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/automations-runtime.test.ts`.
- **F04** — /admin/automations/[id] graph editor. — screen file `app/(admin)/admin/automations/[id]/page.tsx`.
- **F05** — `automations.validate`/`versions`/`versionGraph`/`restoreVersion` at /api/v1/automations.*, MCP `automations_*` (graph persists through `automations.save`). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/automations-runtime.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/automations-runtime.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/automations-runtime.test.ts` is the composition proof.

## C9.03 — Enforce consent, quiet hours, budgets, approval requirements and

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/modules/automations-guardrails.test.ts`.
- **F02** — `tests/modules/automations-guardrails.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/automations-guardrails.test.ts`.
- **F04** — /admin/automations/[id] run list/kill (C11.09 F04). — screen file `app/(admin)/admin/automations/[id]/page.tsx`; caller greps in `tests/core/f04-remaining-screens.test.ts`.
- **F05** — `automations.checkGuardrails`/`runs`/`inspectRun`/`killRun` at /api/v1/automations.*, MCP `automations_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/automations-guardrails.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/automations-guardrails.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/automations-guardrails.test.ts` is the composition proof.

## C9.04 — Build newsletters, double-opt-in subscriptions, RFC 8058 one-

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0059_concerned_sumo.sql`; table invariants asserted in `tests/core/newsletters.test.ts`.
- **F02** — `tests/core/newsletters.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/newsletters.test.ts`.
- **F04** — /admin/newsletters subscriptions. — screen file `app/(admin)/admin/newsletters/page.tsx`.
- **F05** — `newsletters.create`/`subscribe`/`confirm`/`unsubscribe`/`list` at /api/v1/newsletters.*, MCP `newsletters_*`; public `/newsletters/confirm` and `/unsubscribe`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/newsletters.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/newsletters.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/newsletters.test.ts` is the composition proof.

## C9.05 — Build shared block-based templates for transactional, campaign

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0136_message_templates.sql`; table invariants asserted in `tests/modules/templates.test.ts`.
- **F02** — `tests/modules/templates.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/templates.test.ts`.
- **F04** — /admin/newsletters/templates. — screen file `app/(admin)/admin/newsletters/templates/page.tsx`.
- **F05** — `templates.list`/`save`/`render`/`slots` plus `cms.ensureTemplates` at /api/v1/templates.* and /api/v1/cms.ensureTemplates, MCP `templates_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/templates.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/templates.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/templates.test.ts` is the composition proof.

## C9.06 — Build broadcasts/segments, test sends, scheduling, provider

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0137_broadcasts.sql`; table invariants asserted in `tests/modules/broadcasts.test.ts`.
- **F02** — `tests/modules/broadcasts.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/broadcasts.test.ts`.
- **F04** — /admin/newsletters/broadcasts. — screen file `app/(admin)/admin/newsletters/broadcasts/page.tsx`.
- **F05** — `broadcasts.save`/`testSend`/`start`/`pause`/`resume`/`list`/`stats` at /api/v1/broadcasts.*, MCP `broadcasts_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/broadcasts.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/broadcasts.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/broadcasts.test.ts` is the composition proof.

## C9.07 — Complete the funnel from visit → lead → quote/booking/cart →

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/modules/funnel.test.ts`.
- **F02** — `tests/modules/funnel.test.ts` — funnel banding computed through the typed analytics service.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/funnel.test.ts`.
- **F04** — /admin/traffic/funnel. — screen file `app/(admin)/admin/traffic/funnel/page.tsx`.
- **F05** — `analytics.funnel`/`funnelDefinitions`/`identify` at /api/v1/analytics.*, MCP `analytics_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/funnel.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/modules/funnel.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/funnel.test.ts` is the composition proof.

## C9.08 — Build reporting saved views and the revenue/service/product/

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0138_report_views.sql`; table invariants asserted in `tests/modules/reporting.test.ts`.
- **F02** — `tests/modules/reporting.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/reporting.test.ts`.
- **F04** — /admin/reports. — screen file `app/(admin)/admin/reports/page.tsx`.
- **F05** — `reports.revenue`/`revenueBy`/`funnel`/`cohort`/`saveView`/`listViews` at /api/v1/reports.*, MCP `reports_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/reporting.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/reporting.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/reporting.test.ts` is the composition proof.) #### Referral, loyalty, subscriptions, and paywalls

## C9.09 — Build first-party attribution touches, codes, invitations

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0129_referrals_attribution.sql`; table invariants asserted in `tests/modules/referrals.test.ts`.
- **F02** — `tests/modules/referrals.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/referrals.test.ts`.
- **F04** — /admin/referrals attribution. — screen file `app/(admin)/admin/referrals/page.tsx`.
- **F05** — `referrals.recordTouch`/`issueCode`/`invite`/`codes`/`programs`/`saveProgram` at /api/v1/referrals.*, MCP `referrals_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/referrals.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/referrals.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/referrals.test.ts` is the composition proof.

## C9.10 — Build commission events, holdbacks, refund reversal, payout

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0131_commissions_payouts.sql`; table invariants asserted in `tests/modules/referrals-commission.test.ts`.
- **F02** — `tests/modules/referrals-commission.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/modules/referrals-commission.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — /admin/referrals/payouts. — `tests/modules/referrals-commission.test.ts`.
- **F05** — `referrals.buildPayoutBatch`/`approvePayoutBatch`/`markPayoutBatchPaid`/`payoutBatches`/`payoutBatchCsv` at /api/v1/referrals.*, MCP `referrals_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/referrals-commission.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/referrals-commission.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/referrals-commission.test.ts` is the composition proof.

## C9.11 — Build loyalty programs, accounts and append-only points ledger

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0127_loyalty.sql`; table invariants asserted in `tests/modules/loyalty.test.ts`.
- **F02** — `tests/modules/loyalty.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/modules/loyalty.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — /admin/loyalty ledger. — screen file `app/(admin)/admin/loyalty/page.tsx`.
- **F05** — `loyalty.saveProgram`/`enrol`/`adjustPoints`/`statement`/`myStatement` at /api/v1/loyalty.*, MCP `loyalty_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/loyalty.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/loyalty.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/loyalty.test.ts` is the composition proof.

## C9.12 — Build tiers/evaluation, rewards/redemption through normal money

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0128_loyalty_tiers_rewards.sql`; table invariants asserted in `tests/modules/loyalty-rewards.test.ts`.
- **F02** — `tests/modules/loyalty-rewards.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/loyalty-rewards.test.ts`.
- **F04** — /admin/loyalty tiers/rewards. — screen file `app/(admin)/admin/loyalty/page.tsx`.
- **F05** — `loyalty.saveTier`/`saveReward`/`redeem`/`reevaluateTier`/`tiers`/`rewards` at /api/v1/loyalty.*, MCP `loyalty_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/loyalty-rewards.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/loyalty-rewards.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/loyalty-rewards.test.ts` is the composition proof.

## C9.14 — Build entitlements/grants for subscriptions, passes, retainers

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0142_entitlements.sql`; table invariants asserted in `tests/core/entitlements.test.ts`.
- **F02** — `tests/core/entitlements.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/entitlements.test.ts`.
- **F04** — /admin/access entitlements. — screen file `app/(admin)/admin/access/page.tsx`.
- **F05** — `entitlements.save`/`grant`/`revoke`/`hasAccess`/`issuePass`/`issueUnlock` plus `subscriptions.grants` at /api/v1/entitlements.*, MCP `entitlements_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/entitlements.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/entitlements.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/entitlements.test.ts` is the composition proof.

## C9.15 — Build hard/soft/metered/registration paywalls, server-side

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0143_paywalls.sql`; table invariants asserted in `tests/core/paywalls.test.ts`.
- **F02** — `tests/core/paywalls.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/paywalls.test.ts`.
- **F04** — /admin/paywalls. — screen file `app/(admin)/admin/paywalls/page.tsx`.
- **F05** — `paywalls.evaluate`/`list`/`save` at /api/v1/paywalls.*, MCP `paywalls_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/paywalls.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/paywalls.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/paywalls.test.ts` is the composition proof.

## C9.16 — Build dunning retries, grace periods, consented notices, final

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0144_dunning.sql`; table invariants asserted in `tests/modules/subscriptions.test.ts`.
- **F02** — `tests/modules/subscriptions.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/subscriptions.test.ts`.
- **F04** — /admin/subscriptions dunning. — screen file `app/(admin)/admin/subscriptions/page.tsx`.
- **F05** — `subscriptions.advanceDunning`/`recoverDunning` at /api/v1/subscriptions.*, MCP `subscriptions_*`; notices ride `notifications.create`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/subscriptions.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/subscriptions.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/subscriptions.test.ts` is the composition proof.) #### Advertising, assistant, social, and sharing

## C9.17 — Build ad sizes/slots, breakpoint reservations, advertisers

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0130_ad_inventory.sql`; table invariants asserted in `tests/modules/ads.test.ts`.
- **F02** — `tests/modules/ads.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/ads.test.ts`.
- **F04** — /admin/ads inventory. — screen file `app/(admin)/admin/ads/page.tsx`.
- **F05** — `ads.saveAdvertiser`/`saveCampaign`/`saveLineItem`/`ensureSizes`/`adsTxt` at /api/v1/ads.*, MCP `ads_*`; public `/ads.txt`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/ads.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/ads.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/ads.test.ts` is the composition proof.

## C9.18 — Build house/sold creatives, money-path invoices, labelled

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/modules/ads-serving.test.ts`.
- **F02** — `tests/modules/ads-serving.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/ads-serving.test.ts`.
- **F04** — /admin/ads creatives. — screen file `app/(admin)/admin/ads/page.tsx`.
- **F05** — `ads.saveCreative`/`reviewCreative`/`invoiceCampaign`/`serve` at /api/v1/ads.*, MCP `ads_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/ads-serving.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/ads-serving.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/ads-serving.test.ts` is the composition proof.

## C9.19 — Build first-party impression/viewability/unique/click events

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0145_ad_stats.sql`; table invariants asserted in `tests/modules/ads-measurement.test.ts`.
- **F02** — `tests/modules/ads-measurement.test.ts` — ad measurement attribution through the typed service boundary.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/ads-measurement.test.ts`.
- **F04** — /admin/ads measurement. — screen file `app/(admin)/admin/ads/page.tsx`.
- **F05** — `ads.recordBeacon`/`recordClick`/`rollUpStats`/`campaignReport` at /api/v1/ads.*, MCP `ads_*`; public /api/ads/view. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/ads-measurement.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/modules/ads-measurement.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/ads-measurement.test.ts` is the composition proof.

## C9.20 — Support consent-gated third-party tags off by default and

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0146_ad_third_party.sql`; table invariants asserted in `tests/modules/ads-third-party.test.ts`.
- **F02** — `tests/modules/ads-third-party.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/ads third-party tags. — screen file `app/(admin)/admin/ads/page.tsx`.
- **F05** — consent-gated tags plus /api/ads/third-party-consent; campaign config stays `ads.*` at /api/v1/ads.*. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/ads-third-party.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/ads-third-party.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/ads-third-party.test.ts` is the composition proof.

## C9.21 — Build the optional front-site assistant with AI adapters

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0147_front_site_assistant.sql`; table invariants asserted in `tests/modules/assistant.test.ts`.
- **F02** — `tests/modules/assistant.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/assistant.test.ts`.
- **F04** — /admin/assistant. — screen file `app/(admin)/admin/assistant/page.tsx`.
- **F05** — `assistant.answer`/`settings`/`updateSettings`/`turns` at /api/v1/assistant.* plus /api/chat/assistant, MCP `assistant_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/assistant.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/assistant.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/assistant.test.ts` is the composition proof.

## C9.22 — Ground the assistant from published content/catalog/hours/

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0148_assistant_grounding.sql`; table invariants asserted in `tests/modules/assistant-grounding.test.ts`.
- **F02** — `tests/modules/assistant-grounding.test.ts` — assistant grounding reads through the typed boundary with refusal.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/assistant grounding. — screen file `app/(admin)/admin/assistant/page.tsx`.
- **F05** — `assistant.knowledgeList`/`saveKnowledge`/`reindex`/`setScope`/`scopes` at /api/v1/assistant.*, MCP `assistant_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/assistant-grounding.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/modules/assistant-grounding.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/assistant-grounding.test.ts` is the composition proof.

## C9.23 — Prevent invented price/availability, enforce refusals and

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0149_assistant_guardrails.sql`; table invariants asserted in `tests/modules/assistant-guardrails.test.ts`.
- **F02** — `tests/modules/assistant-guardrails.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/assistant-guardrails.test.ts`.
- **F04** — /admin/assistant guardrails. — screen file `app/(admin)/admin/assistant/page.tsx`.
- **F05** — refusals live inside `assistant.answer` at /api/v1/assistant.answer; `assistant.replied`/`assistant.refused` fan out on the webhook bus. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/assistant-guardrails.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/assistant-guardrails.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/assistant-guardrails.test.ts` is the composition proof.

## C9.24 — Build social OAuth/adapters for Instagram, Facebook, TikTok

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0150_social_profiles.sql`; table invariants asserted in `tests/modules/social.test.ts`, `tests/adapters/social-conformance.test.ts`.
- **F02** — `tests/modules/social.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/social connections. — screen file `app/(admin)/admin/social/page.tsx`.
- **F05** — `social.beginOAuth`/`completeOAuth`/`assignProfile`/`disconnectProfile` at /api/v1/social.*, MCP `social_*`; callback /api/social/[provider]/callback. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/social.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/social.test.ts`, `tests/adapters/social-conformance.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/social.test.ts` is the composition proof.

## C9.25 — Ingest owned posts/media into canonical packages with rights

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0151_social_ingest.sql`; table invariants asserted in `tests/modules/social-ingest.test.ts`.
- **F02** — `tests/modules/social-ingest.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/social-ingest.test.ts`.
- **F04** — /admin/social ingest. — screen file `app/(admin)/admin/social/page.tsx`.
- **F05** — `social.ingestProfile`/`packageList`/`draftFromPackage`/`interactionList` at /api/v1/social.*, MCP `social_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/social-ingest.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/social-ingest.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/social-ingest.test.ts` is the composition proof.

## C9.26 — Build multi-platform composer/cross-pollination from authored

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0152_social_composer.sql`; table invariants asserted in `tests/modules/social-composer.test.ts`.
- **F02** — `tests/modules/social-composer.test.ts` — the social composer boundary: draft, validate and refuse.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/social composer. — screen file `app/(admin)/admin/social/page.tsx`.
- **F05** — `social.composePackage`/`createVariants`/`schedulePublications`/`publicationCalendar` at /api/v1/social.*, MCP `social_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/social-composer.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/modules/social-composer.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/social-composer.test.ts` is the composition proof.

## C9.27 — Sync Google Business Profile posts/hours/reviews and attribute

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0153_social_gbp.sql`; table invariants asserted in `tests/modules/social-gbp.test.ts`.
- **F02** — `tests/modules/social-gbp.test.ts` — GBP location posting through the typed social boundary.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/social-gbp.test.ts`.
- **F04** — /admin/social GBP. — screen file `app/(admin)/admin/social/page.tsx`.
- **F05** — `social.syncGbp`/`attributionReport` plus `reviews.ingestExternal` at /api/v1/social.* and /api/v1/reviews.ingestExternal, MCP `social_*`/`reviews_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/social-gbp.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/modules/social-gbp.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/social-gbp.test.ts` is the composition proof.

## C9.28 — Build universal `ShareTarget`, native/channel intents, generated

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0155_share_targets.sql`; table invariants asserted in `tests/modules/share.test.ts`.
- **F02** — `tests/modules/share.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/share.test.ts`.
- **F04** — /admin/sharing. — screen file `app/(admin)/admin/sharing/page.tsx`.
- **F05** — `share.targetFor`/`shareVia`/`saveTarget`/`resolveLink`/`linkReport` at /api/v1/share.*, MCP `share_*`; public `/share` and `/s/[ref]`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/share.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/share.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/share.test.ts` is the composition proof.

## C9.29 — Let a client share their proofing gallery with a partner

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0159_client_gallery_partner_share.sql`; table invariants asserted in `tests/core/gallery-partner-share.test.ts`.
- **F02** — `tests/core/gallery-partner-share.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/gallery-partner-share.test.ts`.
- **F04** — gallery partner share, not a new admin screen. — `tests/core/gallery-partner-share.test.ts`.
- **F05** — `galleries.invitePartner`/`revokePartner` at /api/v1/galleries.invitePartner and /api/v1/galleries.revokePartner, MCP `galleries_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/gallery-partner-share.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/gallery-partner-share.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/gallery-partner-share.test.ts` is the composition proof.

## C9.34 — Let a prospect share a quote internally before accepting

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0160_quote_partner_links.sql`; table invariants asserted in `tests/core/quote-partner-share.test.ts`.
- **F02** — `tests/core/quote-partner-share.test.ts` — partner quote sharing through the typed contract boundary.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/quote-partner-share.test.ts`.
- **F04** — quote internal share, not a new admin screen. — `tests/core/quote-partner-share.test.ts`.
- **F05** — `quotes.invitePartner`/`revokePartner`/`byPartnerToken` at /api/v1/quotes.*; `quotes.byPartnerToken` is MCP-excluded. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/quote-partner-share.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/quote-partner-share.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/quote-partner-share.test.ts` is the composition proof.

## C9.35 — Build gift-card/registry-style sharing on products

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0161_product_gift_share.sql`; table invariants asserted in `tests/core/product-gift-share.test.ts`.
- **F02** — `tests/core/product-gift-share.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/product-gift-share.test.ts`.
- **F04** — gift-card/registry public share `/gifts`. — `tests/core/product-gift-share.test.ts`.
- **F05** — `catalog.shareWishlist`/`catalog.sendGiftCard` at /api/v1/catalog.*, MCP `catalog_*`; public `/gifts` plus plugin `giftRegistry.*` when installed. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/product-gift-share.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/product-gift-share.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/product-gift-share.test.ts` is the composition proof.

## C9.36 — Emit copy-paste embed codes for galleries, review walls

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/core/embeds.test.ts`.
- **F02** — `tests/core/embeds.test.ts` — embed rendering boundaries with stable error and refusal paths.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — copy-paste embeds `/embed/*`. — `tests/core/embeds.test.ts`.
- **F05** — `share.embedSnippet` at /api/v1/share.embedSnippet, MCP `share_embedSnippet`; public `/embed/*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/embeds.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/core/embeds.test.ts`, `tests/core/csp.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/embeds.test.ts` is the composition proof.

## C9.30 — Build frequency-capped popups, announcement/exit-intent surfaces

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0157_popups.sql`; table invariants asserted in `tests/modules/popups.test.ts`, `tests/core/cms-a11y.test.ts`.
- **F02** — `tests/modules/popups.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/popups.test.ts`.
- **F04** — /admin/popups. — screen file `app/(admin)/admin/popups/page.tsx`.
- **F05** — `popups.save`/`decide`/`capture`/`list`/`setStatus`/`performance` at /api/v1/popups.*, MCP `popups_*`; public /api/popups. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/popups.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/popups.test.ts`, `tests/core/cms-a11y.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/popups.test.ts` is the composition proof.

## C9.31 — Enable the social connection/onboarding surface in normal

- **F01** — No item-dedicated migration is named in §43; schema is owned per-module and applied through `db/migrations/0000_reviewed-baseline.sql` (reviewed baseline, C10.19); database coverage in `tests/modules/social-onboarding.test.ts`.
- **F02** — `tests/modules/social-onboarding.test.ts` — social account onboarding through the typed boundary; conformance in `tests/adapters/social-conformance.test.ts`.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — /admin/social onboarding. — screen file `app/(admin)/admin/social/page.tsx`.
- **F05** — `social.beginOAuth` plus onboarding `social.networks` at /api/v1/social.*, MCP `social_*` (same OAuth as C9.24, onboarding entry). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/social-onboarding.test.ts` covers validation and failure-mode refusal; scoped permission enforcement on the service boundary is proven for every service by `tests/core/api.test.ts` (C0.11 audit narrowing).
- **F08** — `tests/modules/social-onboarding.test.ts`, `tests/adapters/social-conformance.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/social-onboarding.test.ts` is the composition proof.

## C9.37 — Newsletter readiness and sending journey

- **F01** — No new migration. Newsletter, broadcast, consent and suppression tables already ship in `db/migrations/0000_reviewed-baseline.sql`; this change adds queries and screens on `src/modules/newsletters/schema.ts` and `src/core/mail/schema.ts`.
- **F02** — `tests/modules/broadcasts.test.ts` covers `broadcasts.audiencePreview` and the freeze-moment counts on `broadcasts.start`; `tests/core/newsletters.test.ts` covers resubscribe and the stored consent statement.
- **F03** — Marketing-email consent stays on the contact spine: the preview join and the send both use the latest granted unexpired record plus active suppression. `tests/modules/broadcasts.test.ts`, `tests/core/newsletters.test.ts`.
- **F04** — Compose `app/(admin)/admin/newsletters/broadcasts/page.tsx`, detail `app/(admin)/admin/newsletters/broadcasts/[id]/page.tsx`, template test-send `app/(admin)/admin/newsletters/templates/page.tsx`, guidance `app/(admin)/admin/settings/MailSettingsCard.tsx`, public subscribe `src/modules/newsletters/blocks.tsx`. Browser: `tests/browser/newsletters.spec.ts`.
- **F05** — `broadcasts.audiencePreview` and additive `broadcasts.start` / `mail.status` fields project through the registry to HTTP/MCP/SDK: `src/modules/newsletters/broadcast-service.ts`, `src/core/mail/service.ts`, `packages/sdk/src/generated.ts`. Surface equivalence: `tests/core/api.test.ts`, `tests/core/sdk-schema.test.ts`, `tests/core/mcp.test.ts`.
- **F06** — New copy in `locales/en.json`, `locales/es.json`, `locales/fr.json`, `locales/ar.json`. Catalog gate: `tests/core/i18n-gate.test.ts` and `tests/core/locale-quality.test.ts`. Axe on the changed screens: `tests/browser/newsletters.spec.ts`.
- **F07** — Unverified sender, empty audience, suppressed address, missing consent, archived wording and a statement posted without its box are refusals. `tests/modules/broadcasts.test.ts`, `tests/core/newsletters.test.ts`. Scoped permission enforcement for every service: `tests/core/api.test.ts`.
- **F08** — `tests/modules/broadcasts.test.ts`, `tests/core/newsletters.test.ts`, `tests/core/mail-ui.test.ts`, `tests/core/seed-demo.test.ts`, `tests/browser/newsletters.spec.ts`.
- **F09** — `assertMailReady` in `src/core/mail/service.ts` refuses a campaign with no delivering verified bulk sender. SMTP/HTTP doubles prove behavior; live inbox placement stays owner acceptance in `deploy/customer-surfaces-2026-10-07.md`. Product-wide export/restore/retention remains C11.14; shared audit/outbox participation: `tests/core/record-participation.test.ts`.
- **F10** — Demo letter, published issue and campaign template via ordinary services: `seed/demo/content.ts`, `src/modules/seed/service.ts`, `tests/core/seed-demo.test.ts`. Sender guidance is on the settings card: `app/(admin)/admin/settings/MailSettingsCard.tsx`.
- **F11** — Changeset `CHANGELOG.md` (`scripts/generate-changelog.mjs`). Annotation in `MASTER.md`. Reconciliation row in `deploy/spec-reconciliation.md`. Acceptance boundary: `deploy/customer-surfaces-2026-10-07.md`.
- **F12** — `tests/modules/broadcasts.test.ts` composes preview, freeze, consent and suppression. Owner path: `tests/browser/newsletters.spec.ts` (jobs off, so the batch itself stays in the vitest proof). Demo site: `tests/core/seed-demo.test.ts`.

## C9.38 — Public membership signup

- **F01** — No new migration. Plans, subscriptions, invoices and saved methods already ship in `db/migrations/0000_reviewed-baseline.sql`. `card_setup` is an unconstrained event kind on `src/modules/subscriptions/schema.ts`; its detail is the provider customer reference.
- **F02** — `tests/modules/subscription-billing.test.ts` covers the paused signup, the setup-fee invoice, card binding and the immediate trial. `tests/core/payment-adapters.test.ts` covers Stripe `createMethodSetup` and a setup-mode webhook.
- **F03** — The paused row, the setup-fee invoice, the saved method and the site grant stay on the contact spine. `src/modules/subscriptions/public-signup.ts`, `tests/modules/subscription-billing.test.ts`.
- **F04** — Public plans `app/(public)/memberships/page.tsx`, return `app/(public)/memberships/trial-return/page.tsx`, member profile `app/(public)/m/[handle]/page.tsx`, portal resume `app/portal/(account)/subscriptions/[id]/page.tsx`. Browser: `tests/browser/customer-surfaces.spec.ts`.
- **F05** — `subscriptions.beginTrialCardSetup` and `subscriptions.startCardTrial`, plus `cardSetup` on `subscriptions.join` and `subscriptions.mine`, project through the registry: `src/modules/subscriptions/public-signup.ts`, `packages/sdk/src/generated.ts`. Surface equivalence: `tests/core/api.test.ts`, `tests/core/sdk-schema.test.ts`, `tests/core/mcp.test.ts`.
- **F06** — New copy in `locales/en.json`, `locales/es.json`, `locales/fr.json`, `locales/ar.json`. Catalog gate: `tests/core/i18n-gate.test.ts` and `tests/core/locale-quality.test.ts`. Axe on the membership screen: `tests/browser/customer-surfaces.spec.ts`.
- **F07** — A cancelled signup, an older card, an unrelated card, a staff-saved card, and an adapter that cannot save one are refusals. `tests/modules/subscription-billing.test.ts`. A setup session is not a payment: `tests/core/payment-adapters.test.ts`. Scoped permission enforcement for every service: `tests/core/api.test.ts`.
- **F08** — `tests/modules/subscription-billing.test.ts`, `tests/core/payment-adapters.test.ts`, `tests/browser/customer-surfaces.spec.ts`.
- **F09** — The adapter double proves the handoff. Live recurring settlement stays owner acceptance in `deploy/customer-surfaces-2026-10-07.md`. Product-wide export/restore/retention remains C11.14; shared audit/outbox participation: `tests/core/record-participation.test.ts`.
- **F10** — What the customer is promised, and what a manual adapter cannot do: `deploy/customer-surfaces-2026-10-07.md`, `app/(public)/memberships/page.tsx`.
- **F11** — Changeset `CHANGELOG.md` (`scripts/generate-changelog.mjs`). Annotation in `MASTER.md`. Reconciliation row in `deploy/spec-reconciliation.md`. Acceptance boundary: `deploy/customer-surfaces-2026-10-07.md`.
- **F12** — `tests/modules/subscription-billing.test.ts` composes signup, consent, the saved card and the grant. The browser path in `tests/browser/customer-surfaces.spec.ts` proves an incapable adapter keeps the plan unavailable; the server default is manual, so that run does not render the save-card form.

## C9.32 — Build scheduled exports and the accounting export shapes

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0158_scheduled_exports.sql`; table invariants asserted in `tests/modules/reporting-exports.test.ts`.
- **F02** — `tests/modules/reporting-exports.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/reporting-exports.test.ts`.
- **F04** — /admin/reports/exports. — screen file `app/(admin)/admin/reports/exports/page.tsx`.
- **F05** — `reports.saveExport`/`runExport`/`listExports`/`downloadExport`/`deliverScheduledExports` at /api/v1/reports.*, MCP `reports_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/reporting-exports.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/reporting-exports.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/reporting-exports.test.ts` is the composition proof.

## C9.33 — Build the automatic subscription billing modes — `provider`

- **F01** — Migration `0162_subscription_billing.sql` (`payment_method_id`, `pending_plan_id`). — `tests/modules/subscription-billing.test.ts`.
- **F02** — Orchestrators `enroll`, `changePlan`, `chargePlatformInvoice`, `attachProviderSchedule`, `cancelAgreement` — claim/apply services, no provider I/O under a service transaction. — `tests/modules/subscription-billing.test.ts`.
- **F03** — Money is still `invoicing` (`source_type = 'subscription'`); merge already repoints `subscriptions.contact_id`. — `tests/modules/subscription-billing.test.ts`.
- **F04** — Admin /admin/subscriptions billing-mode and proration fields, stored-method enroll, per-subscriber plan change; portal change-plan beside click-to- cancel. — screen file `app/(admin)/admin/subscriptions/page.tsx`.
- **F05** — The same services are the HTTP/MCP surface. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/subscription-billing.test.ts`, Stripe adapter coverage in `tests/core/payment-adapters.test.ts`, transaction-boundary scan includes `billing.ts`.
- **F08** — `tests/modules/subscription-billing.test.ts`, `tests/core/payment-adapters.test.ts` — the item's unit/service/database coverage.
- **F09** — Apache-2.0 SPDX on the new files. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `subscription-billing.md` named in §43.
- **F12** — live provider settlement is C11.05, same honesty as C5.25 — user-facing copy is changeset `subscription-billing.md`. EN/FR/ES. — `tests/modules/subscription-billing.test.ts`.

## C10.01 — Enforce customization seams—database, plugins, configuration

- **F01** — N/A — no new tables.
- **F02** — N/A — no new tables.
- **F03** — N/A — no new tables.
- **F04** — Doctor, not a new admin screen (C10.11). — `tests/core/update-seams.test.ts`.
- **F05** — `platform.inspectSeams`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — doctor sentences are English operational copy.
- **F07** — anonymous callers refused; core edits are unsupported; production local-disk uploads fail. — `tests/core/update-seams.test.ts`.
- **F08** — `tests/core/update-seams.test.ts`, doctor ids in `tests/core/doctor.test.ts`.
- **F09** — doctor. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/customization-seams.md`, changeset `customization-seams.md`.
- **F12** — a plugin-dir edit does not change the core digest; a `src/` edit does. — `tests/core/update-seams.test.ts`.

## C10.02 — Implement semantic stable/security/edge channels and

- **F01** — N/A — tables are C10.11.
- **F02** — N/A — tables are C10.11.
- **F03** — N/A — tables are C10.11.
- **F04** — Doctor, not a new admin screen (C10.11). — `tests/core/update-release.test.ts`.
- **F05** — `platform.describeRelease`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — doctor sentences are English operational copy.
- **F07** — anonymous callers refused; a patch is not assumed compatible; security without CVSS is refused. — `tests/core/update-release.test.ts`.
- **F08** — `tests/core/update-release.test.ts`, doctor ids in `tests/core/doctor.test.ts`.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/release-channels.md`, changeset `release-channels.md`.
- **F12** — `canApplyFrom` uses minFromVersion, not the size of the version bump. — `tests/core/update-release.test.ts`.

## C10.03 — Publish signed `releases.json`, image digest/signature and

- **F01** — N/A — tables are C10.11.
- **F02** — N/A — tables are C10.11.
- **F03** — N/A — tables are C10.11.
- **F04** — Doctor, not a new admin screen (C10.11). — `tests/core/update-feed.test.ts`.
- **F05** — `platform.verifyReleaseFeed`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — doctor sentences are English operational copy.
- **F07** — anonymous callers refused; missing/tampered/unknown signatures refuse. — `tests/core/update-feed.test.ts`.
- **F08** — `tests/core/update-feed.test.ts`, doctor ids in `tests/core/doctor.test.ts`.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/release-feed.md`, changeset `signed-release-feed.md`.
- **F12** — a retiring key still verifies; an untrusted key does not. This is not unattended self-update — the daily check is C10.04. — `tests/core/update-feed.test.ts`.

## C10.04 — Build private daily update checks with jitter, no instance ID

- **F01** — N/A — tables are C10.11.
- **F02** — N/A — tables are C10.11.
- **F03** — N/A — tables are C10.11.
- **F04** — setup done + Doctor, not a new admin screen (C10.11). — `tests/core/update-check.test.ts`.
- **F05** — `platform.checkUpdates`, `platform.updateCheckPolicy`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — `setup.done.updateCheck` in en/es/fr. — `tests/core/update-check.test.ts`.
- **F07** — anonymous callers refused; off skips the GET; query parameters refused. — `tests/core/update-check.test.ts`.
- **F08** — `tests/core/update-check.test.ts`, doctor ids, `tests/core/outbox.test.ts` job registry.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/update-checks.md`, changeset `daily-update-check.md`.
- **F12** — the captured request has no instance identifier. This is not unattended apply — C10.06. — `tests/core/update-check.test.ts`.

## C10.05 — Build preflight: signatures, plugin compatibility, shadow-DB

- **F01** — N/A — tables are C10.11.
- **F02** — N/A — tables are C10.11.
- **F03** — N/A — tables are C10.11.
- **F04** — Doctor, not a new admin screen (C10.11). — `tests/core/update-preflight.test.ts`.
- **F05** — `platform.preflightUpdate`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — doctor sentences are English operational copy.
- **F07** — anonymous callers refused; unsigned feed fails; incompatible plugin is named. — `tests/core/update-preflight.test.ts`.
- **F08** — `tests/core/update-preflight.test.ts`, doctor ids.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/update-preflight.md`, changeset `update-preflight.md`.
- **F12** — shadow SQL `SELECT 1/0` fails migrations without touching `public`. This is not apply — C10.06. — `tests/core/update-preflight.test.ts`.

## C10.06 — Build snapshot → verify/pull → migrate → health/smoke → cutover

- **F01** — `update_snapshots`, `update_runs`, `release_notes`. — `tests/core/update-apply.test.ts`.
- **F02** — no `contact_id`. — `tests/core/update-apply.test.ts`.
- **F03** — N/A — no contact or money surface — operational records carry no contact_id, so there is nothing to repoint or converge.
- **F04** — list service, not a new admin screen (C10.11). — `tests/core/update-apply.test.ts`.
- **F05** — `platform.applyUpdate`, `platform.listUpdateRuns`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — note title is English operational copy.
- **F07** — anonymous refused; failed smoke rolls back and writes no note. — `tests/core/update-apply.test.ts`.
- **F08** — `tests/core/update-apply.test.ts`.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/update-apply.md`, changeset `update-apply.md`.
- **F12** — `failAt: "smoke"` yields `rolled_back`. — `tests/core/update-apply.test.ts`.

## C10.31 — Verified Docker host update lane

- **F01** — Root-private filesystem state and PostgreSQL dumps; no new application schema. `scripts/docker-updater.py`.
- **F02** — `src/core/update/host.ts` exposes bounded status/apply contracts over a private Unix socket.
- **F03** — N/A — infrastructure operations do not introduce another customer identity or contact record.
- **F04** — `app/(admin)/admin/updates/page.tsx` displays independent host status, limitations and an owner apply action.
- **F05** — Root CLI and systemd timer; browser controls intentionally excluded from API-key/MCP projections in `tests/core/internal-services.test.ts`.
- **F06** — Host card strings in en/fr/es/ar; operational CLI documentation is English. `locales/en.json`, `deploy/docker-selfhost/docker-updater/README.md`.
- **F07** — `tests/core/playground.test.ts` checks the fresh-owner-factor boundary. Python host drills prove refusal before cutover and verified recovery, including interrupted-run blocking.
- **F08** — Host state-machine tests plus a real isolated restored-backup rehearsal; the item stays open until live deployment and recovery evidence are recorded. `tests/host/test_docker_updater.py`, `.github/workflows/ci.yml`.
- **F09** — Real backups and exact configs retained with root-only access; operator retention policy required. `deploy/docker-selfhost/docker-updater/README.md`.
- **F10** — N/A — the public playground explicitly cannot operate the host updater; ordinary installations opt in separately.
- **F11** — `deploy/docker-selfhost/docker-updater/README.md` documents supported shape, scheduling, manual migration boundary and recovery.
- **F12** — Signature verification, restored-backup boot, unchanged-schema gate, maintenance and health-checked image recovery are composed by the host executor; no Docker socket in the web app. `scripts/docker-updater.py`.
## C10.07 — Enforce N-1 schema readability in migrations and prove update

- **F01** — N/A — no tables of its own — the schema state it reads belongs to the host's operational tables.
- **F02** — N/A — no typed service boundary of its own — it composes or validates existing services.
- **F03** — N/A — no contact or money surface — operational records carry no contact_id, so there is nothing to repoint or converge.
- **F04** — Doctor `update.n1`. — `tests/core/schema-compat-gate.test.ts`.
- **F05** — N/A — CI gate.
- **F06** — N/A — no human surface — operational or CI output only, so there is nothing to translate or scan.
- **F07** — compatible + acknowledged break refuses. — `tests/core/schema-compat-gate.test.ts`.
- **F08** — `tests/core/schema-compat-gate.test.ts`, `tests/core/upgrade-gate.test.ts`.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/n1-schema.md`, changeset `n1-schema.md`.
- **F12** — live `this-release.ts` reads as compatible. — `tests/core/schema-compat-gate.test.ts`.

## C10.08 — Build update policy/windows in business timezone, security-

- **F01** — `update_settings`. — `tests/core/update-policy.test.ts`.
- **F02** — no `contact_id`. — `tests/core/update-policy.test.ts`.
- **F03** — N/A — no contact or money surface — operational records carry no contact_id, so there is nothing to repoint or converge.
- **F04** — Doctor `update.policy`, not a new admin screen (C10.11). — `tests/core/update-policy.test.ts`.
- **F05** — the three services. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface — operational or CI output only, so there is nothing to translate or scan.
- **F07** — anonymous refused; paused/off/outside window do not auto-apply; stable needs approval under security-auto. — `tests/core/update-policy.test.ts`.
- **F08** — `tests/core/update-policy.test.ts`.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/update-policy.md`, changeset `update-policy.md`.
- **F12** — Tuesday 03:00 America/Vancouver is in-window, Monday is not. — `tests/core/update-policy.test.ts`.

## C10.09 — Build fork-lane upstream merge/worktree/gates/PR, drift and

- **F01** — no schema — drift is computed, never stored; `AvailableRelease` caching stays with C10.11. — `tests/core/update-fork.test.ts`.
- **F02** — `platform.forkStatus` / `openForkUpdate` are orchestrated, so no transaction is held across git or GitHub I/O. — `tests/core/update-fork.test.ts`.
- **F03** — N/A — no `contact_id`.
- **F04** — Doctor `update.fork`, not a new admin screen (C10.11). — `tests/core/update-fork.test.ts`.
- **F05** — the two services. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — operational copy is English.
- **F07** — anonymous refused; refs and remotes are validated before git is spawned with `shell: false`; the running tree is never written and the base branch is never pushed to. — `tests/core/update-fork.test.ts`.
- **F08** — `tests/core/update-fork.test.ts` proves the seam refusal, the channel- filtered security count, the abort-and-remove, and that no `commit` or `push` is ever run.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — a fork is not seeded.
- **F11** — `deploy/fork-lane.md`, changeset `fork-lane.md`.
- **F12** — a fork three commits ahead and two security releases behind reports "2 security releases behind — CVSS 8.1; this fork carries 3 commits of its own". — `tests/core/update-fork.test.ts`.

## C10.10 — Implement and continuously test target-specific update/

- **F01** — N/A — no schema change in this item.
- **F02** — no `contact_id`; `applyUpdate` was already orchestrated. — `tests/core/update-targets.test.ts`.
- **F03** — N/A — no contact or money surface — operational records carry no contact_id, so there is nothing to repoint or converge.
- **F04** — Doctor `update.target`, which warns when no recipe is declared because an update that swaps nothing still looks like it worked; the admin screen is C10.11. — `tests/core/update-targets.test.ts`.
- **F05** — `platform.describeUpdateTargets`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — no human surface — operational or CI output only, so there is nothing to translate or scan.
- **F07** — anonymous refused; an unknown recipe name resolves to the stub rather than a guessed strategy; a target with no rollback command refuses instead of pretending; since the 2026-09-21 readiness repair the gate also refuses a recipe with no `operations.backup`, a non-custom-format dump, a missing restore, or a restore that is not `pg_restore` into a database. — `tests/core/update-targets.test.ts`.
- **F08** — `tests/core/update-targets.test.ts` proves each recipe implements what it declares and that the embedded copy cannot drift from `recipe.yaml`.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/update-targets.md`, changeset `update-targets.md`.
- **F12** — `scripts/recipe-update-actions.mjs` runs once per target inside the recipe matrix, so §39.8's "a recipe without a tested update path is not Tier 1" is enforced on every PR; since the 2026-09-21 readiness repair the same per-target run also enforces the tested backup the repair requires (custom-format dump plus a `pg_restore` into a database), so a recipe cannot drop its backup and stay Tier 1 while nobody noticed.

## C10.11 — Build the update read model §39.10 specifies: cache the

- **F01** — `available_releases`, unique on version, with database checks repeating the feed parser's rule that a scored release names a band and an unscored one does not. — `tests/core/update-catalog.test.ts`.
- **F02** — no `contact_id`; the cache is written in a fresh transaction after `checkUpdates` finishes its network call, never one held across it. — `tests/core/update-catalog.test.ts`.
- **F03** — N/A — no contact or money surface — operational records carry no contact_id, so there is nothing to repoint or converge.
- **F04** — as a Doctor check "not a new admin screen (C10.11)". One item cannot be the deferred F04 of ten. The four parts are C10.11 and C10.20–C10.22; they keep those numbers because §43 identifiers are referenced from source, tests and the packaged template, and renumbering live IDs to make a document read in order trades a real breakage for a cosmetic one. They are printed here, in dependency order, rather than at the end of C10. — `tests/core/update-catalog.test.ts`.
- **F05** — `platform.updateStatus`, `platform.listAvailableReleases`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — operational copy.
- **F07** — anonymous refused; `unknown` is a distinct posture so an unchecked instance is never told it is up to date; a withdrawn CVSS is corrected by upsert rather than retained. — `tests/core/update-catalog.test.ts`.
- **F08** — `tests/core/update-catalog.test.ts`.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/update-status.md`, changeset `update-status.md`.
- **F12** — §39.11's rollback horizon is computed from the newest breaking release the instance has passed, and per-row applicability reuses C10.02's `canApplyFrom`. — `tests/core/update-catalog.test.ts`.

## C10.20 — Build the admin update surface §39.10 requires: a status line

- **F01** — no schema — reads C10.11's. — `tests/core/update-admin.test.ts`.
- **F02** — every action calls the existing services; the admin is a caller, never a shortcut. — `tests/core/update-admin.test.ts`.
- **F03** — N/A — no `contact_id`.
- **F04** — of C10.01–C10.10 is discharged, including the policy editor for C10.08's window, channel, pause and retention, and the fork lane's drift and missing-security view from C10.09. *(`app/(admin)/admin/updates/page.tsx` and `updateControlAction`. Status line tone follows posture, with `behind-security` in the danger colour and `unknown` shown rather than hidden.
- **F05** — unchanged — the same services the CLI (C10.21) and MCP (C10.22) will call. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — all strings in `en`/`es`/`fr`; colours are semantic tokens only, so it ships in light and dark; /admin/updates is in the real-browser accessibility sweep. — `tests/core/update-admin.test.ts`.
- **F07** — `requireStaffActor("platform")`; apply confirms before cutting over; pause and resume are the policy save with one field changed rather than a second write path. — `tests/core/update-admin.test.ts`.
- **F08** — `tests/core/update-admin.test.ts` and the a11y step.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — the no-deploy-target warning says plainly that an update would swap nothing. — `tests/core/update-admin.test.ts`.
- **F11** — `deploy/update-admin.md`, changeset `update-admin.md`.
- **F12** — the fork panel appears only on a git checkout, and the target panel marks which of the six recipes this instance is. — `tests/core/update-admin.test.ts`.

## C10.21 — Ship the `freeholder update` CLI: `--check`, `--preflight`

- **F01** — N/A — no schema change in this item.
- **F02** — orchestrated; the refusal is a `conflict` error, not a silent no-op. — `tests/core/update-cli.test.ts`.
- **F03** — N/A — no contact or money surface — operational records carry no contact_id, so there is nothing to repoint or converge.
- **F04** — the admin equivalent is C10.20. — `tests/core/update-cli.test.ts`.
- **F05** — this is the CLI surface; MCP is C10.22. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — operational copy in English.
- **F07** — scoped API key is the documented cron credential, so a monitoring key need not be able to cut a site over; TOTP supported for owner sessions. — `tests/core/update-cli.test.ts`.
- **F08** — `tests/core/update-cli.test.ts` pins every exit code and proves the CLI holds no database or deploy logic.
- **F09** — SPDX; built and linted with the other published packages. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — `packages/cli/README.md`.
- **F11** — changeset `update-cli.md`. — `tests/core/update-cli.test.ts`.
- **F12** — a rolled-back apply exits non-zero, so cron cannot mistake a reversal for a success. — `tests/core/update-cli.test.ts`.

## C10.22 — Expose the same services as MCP tools and add the §39.10

- **F01** — no new table; the topic `platform.securityUpdate` joins `NOTIFICATION_TOPICS`. — `tests/core/update-escalation.test.ts`.
- **F02** — the decision is pure and separately tested; delivery is one transaction. — `tests/core/update-escalation.test.ts`.
- **F03** — notifications resolve their recipient through the existing spine helper. — `tests/core/update-escalation.test.ts`.
- **F04** — the notification links to /admin/updates (C10.20). — screen file `app/(admin)/admin/updates/page.tsx`.
- **F05** — MCP tools plus the notification itself — the fourth §39.10 surface. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — N/A — operational copy.
- **F07** — a key scoped `platform.updateStatus` is refused `platform.applyUpdate`, so a monitoring key cannot cut a site over; escalation continues while updates are paused, because §39.6's pause was only safe on the condition the platform still says you are exposed. — `tests/core/update-escalation.test.ts`.
- **F08** — `tests/core/update-escalation.test.ts`.
- **F09** — SPDX; the job is observable and retryable like every other. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/update-escalation.md`, changeset `update-escalation.md`.
- **F12** — the key is bucketed by version and day, so an hourly job escalates once daily and a newer release still gets its own alarm. — `tests/core/update-escalation.test.ts`.

## C10.12 — Create the Expo/React Native package entirely against the

- **F01** — N/A — no schema change in this item.
- **F02** — discovery is a public route that says nothing a signed-out visitor could not read. — `tests/core/mobile-app.test.ts`.
- **F03** — N/A — the app holds no contact of its own; `DeviceToken` arrives with C10.14.
- **F04** — the screens are C10.13. — `tests/core/mobile-app.test.ts`.
- **F05** — the package is a client of the generated SDK and the existing HTTP API; no mobile-only endpoint was added beyond discovery itself. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — locale, currency and timezone come from the instance rather than the device. — `tests/core/mobile-app.test.ts`.
- **F07** — https enforced; a failed biometric locks the screen without signing out; an app newer than its instance is not locked out. — `tests/core/mobile-app.test.ts`.
- **F08** — `tests/core/mobile-app.test.ts`, which also asserts structurally that the package imports nothing but its own files and node builtins, so it cannot grow a rule that goes stale during store review.
- **F09** — SPDX; built, linted and artifact-gated with the other packages. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — `packages/mobile-app/README.md`.
- **F11** — changeset `mobile-app-package.md`; §35's MIT parenthetical corrected to Apache-2.0, which is what C0.10, `LICENSING.md` and the licence gate all require. — `tests/core/mobile-app.test.ts`.
- **F12** — the app's compatibility check and the server's `checkCompatibility` are asserted to agree. — `tests/core/mobile-app.test.ts`.

## C10.13 — Build the app's screen contracts, navigation and deep links

- **F01** — N/A — no schema change in this item.
- **F02** — no service changes — the contract names existing ones. — `tests/core/mobile-screens.test.ts`.
- **F03** — N/A — no contact or money surface — operational records carry no contact_id, so there is nothing to repoint or converge.
- **F04** — every screen carries a title and an empty-state key, so no screen can render blank; the views are C10.23/C10.24. — `tests/core/mobile-screens.test.ts`.
- **F05** — the contract *is* the agent-visible surface: `servicesUsed()` is exactly the scope an app's API key needs. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — locale prefixes are stripped, so `/fr/portal/...` and /portal/... are one destination. — `tests/core/mobile-screens.test.ts`.
- **F07** — a link resolves to a screen and one opaque parameter and nothing else — query strings are dropped, a link for another instance is refused rather than silently switching business, and non-http schemes are rejected. — `tests/core/mobile-screens.test.ts`.
- **F08** — `tests/core/mobile-screens.test.ts`, 26 tests, including one that checks every declared service against the generated SDK — it caught fourteen invented names in the first draft.
- **F09** — SPDX. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — changeset `mobile-screens.md`. — `tests/core/mobile-screens.test.ts`.
- **F12** — every push link round-trips through the resolver back to the screen that minted it. — `tests/core/mobile-screens.test.ts`.

## C10.23 — Stand up the runnable Expo application against the screen

- **F01** — N/A — no schema change in this item.
- **F02** — no services; the app calls /api/v1/<service>, the same surface the website, CLI and MCP use. — `tests/core/mobile-screens.test.ts`.
- **F03** — N/A — the app holds no contact of its own.
- **F04** — connect, home and catalog, each with loading, empty and error states, and cached content that says when it was fetched. The catalog and product contracts read `catalog.listVisibleProducts` and `catalog.resolveVisibleProduct`, the public projections: the first draft named `catalog.listProducts`, a registered name — so the C10.13 SDK check passed — and an owner-only service, so every customer would have seen the error state. `tests/core/mobile-screens.test.ts` now boots the registry and refuses a public screen that reads anything but a public or authenticated service; the same assertion must extend to the signed-in screens as C10.24 builds them, because four of their contracts have the same defect.
- **F05** — N/A — this is a human client of the existing agent surface.
- **F06** — locale, currency and timezone come from the instance; colours come from its semantic tokens, so a rebrand needs no store review. — `tests/core/mobile-screens.test.ts`.
- **F07** — the session is in the platform keychain via `expo-secure-store`, never JS-reachable storage. — `tests/core/mobile-screens.test.ts`.
- **F08** — `tests/core/mobile-app-shell.test.ts`, plus the app's own typecheck in CI.
- **F09** — one dedicated CI job, so the React Native graph is not billed to the other twenty. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — `apps/mobile/README.md`.
- **F11** — changeset `expo-customer-app.md`. — `tests/core/mobile-screens.test.ts`.
- **F12** — the tab bar renders `TAB_ORDER` filtered to screens that exist, so a tab never leads to a dead end. Store binaries are C10.16. — `tests/core/mobile-screens.test.ts`.

## C10.24 — Make the signed-in screen contracts true before building on

- **F01** — N/A — no schema.
- **F02** — existing platform permissions remain intact; contracts require customer-callable queries/mutations of the declared kind. — `tests/core/mobile-screens.test.ts`.
- **F03** — existing portal/contact services supply identity and records; no new customer model. — `tests/core/mobile-screens.test.ts`.
- **F04** — N/A — no new screen; existing home/catalog/tab copy resolves labels, and home reads the actual portal-room array.
- **F05** — N/A — no new platform API.
- **F06** — all contract title/empty keys plus shared loading/retry labels resolve in en/es/fr; generated app-only catalogs are checked against their source, with regional/default/unknown-key tests. No colors or accessibility roles change. — `tests/core/mobile-screens.test.ts`.
- **F07** — `useScreenWrite` checks the declared write and signed-in caller, refuses known-offline submissions before transport, and neither caches nor retries writes; duplicate taps are guarded. Read dependencies use stable caller values to avoid render/refetch loops. — `tests/core/mobile-screens.test.ts`.
- **F08** — 78 focused mobile/locale tests, Expo typecheck, package build and full fast gates; mobile audience and shell checks now run in the fast gates. — `tests/core/mobile-screens.test.ts`.
- **F09** — N/A — no jobs or persistent storage; gallery cache persistence and revocation remain C10.27. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — existing tabs display translated labels rather than keys; no new setup is required. — `tests/core/mobile-screens.test.ts`.
- **F11** — §35.1, both app READMEs, generator and `customer-mobile-contracts.md` changeset. — `tests/core/mobile-screens.test.ts`.
- **F12** — shell test restricts the write assertion to the shared helper and refuses direct transport from screens. Native screen/device journeys remain C10.25–C10.28; this item delivers their contract and write foundation. — `tests/core/mobile-screens.test.ts`.

## C10.29 — Supply C10.27's customer gallery foundation: a contact-bound

- **F01** — no schema changes; existing gallery/contact and guest/gallery/contact indexes support the query. — `tests/core/customer-galleries.test.ts`.
- **F02** — portal and API share that query; gallery login and image access keep the existing service authorization. — `tests/core/customer-galleries.test.ts`.
- **F03** — portal and API share that query; gallery login and image access keep the existing service authorization. — `tests/core/customer-galleries.test.ts`.
- **F04** — the generic portal supplies list, empty and failed-room states. — `tests/core/customer-galleries.test.ts`.
- **F05** — HTTP/OpenAPI/SDK and normal agent discovery expose the contact-bound query. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — en/es/fr room labels reuse the portal's semantic light/dark UI; browser assertions cover all six views. That browser audit found missing document titles on generic portal rooms; the shared page now generates its translated room title. — `tests/core/customer-galleries.test.ts`.
- **F07** — expired/revoked invitations disappear; explicit image bearer failure never falls back to cookies, and the slug is checked inside `viewItem`. Header-authenticated images are no-store; browser cookies retain the existing 60-second cache limit. — `tests/core/customer-galleries.test.ts`.
- **F08** — customer/owner-grant isolation, guest expiry, private image bytes, cookie precedence, wrong slug, hidden items, missing watermarks and expiry have integration tests; the browser journey follows portal → gallery → login. — `tests/core/customer-galleries.test.ts`.
- **F09** — no jobs or storage changes; existing gallery privacy, merge and retention apply. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — the website gets the same room before the native tab. — `tests/core/customer-galleries.test.ts`.
- **F11** — generated SDK, app README and changeset updated. The 17 focused tests in `tests/core/customer-galleries.test.ts` and `tests/core/portal-rooms.test.ts` passed, as did 190 required contract tests. Browser validation and the merge queue passed in PR #332, merged as `c786e7680acb4eb87a79109a661731f20e8bceee`.
- **F12** — customer/owner-grant isolation, guest expiry, private image bytes, cookie precedence, wrong slug, hidden items, missing watermarks and expiry have integration tests; the browser journey follows portal → gallery → login. — `tests/core/customer-galleries.test.ts`.

## C10.14 — Build push registration/preferences and booking, gallery

- **F01** — `device_tokens`, with `contract_version` so a push is never sent to a binary too old to open its own C10.13 deep link. — `tests/core/merge-completeness.test.ts`.
- **F02** — repointed in `contacts.merge`; the plain repoint is safe *because* the unique index is on the token alone, so the survivor cannot already hold the moved row. — `tests/core/merge-completeness.test.ts`.
- **F03** — registered for merge, export and erasure — export includes the token because it is the customer's, and erasure deletes rather than revokes because a revoked row still holds a way to reach their phone. `tests/core/merge-completeness.test.ts` failed on all three the moment the table appeared, which is what it is for.
- **F04** — `notifications.myDevices` lists which phones can reach a customer and never returns the token itself. — `tests/core/merge-completeness.test.ts`.
- **F05** — three services. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — the message is whatever the notification already localized. — `tests/core/merge-completeness.test.ts`.
- **F07** — revoke is scoped to the caller's own tokens, because a token is a bearer value and guessing one must not silence somebody else. — `tests/core/merge-completeness.test.ts`.
- **F08** — `tests/core/push-devices.test.ts`.
- **F09** — delivery skips are recorded, never faked. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no setup, seed or demo surface of its own — the capability runs against an already-configured instance.
- **F11** — `deploy/push-notifications.md`, changeset `push-notifications.md`.
- **F12** — the four topics join `NOTIFICATION_TOPICS` rather than forming a mobile-only list, so they reach email and in-app under the same per-topic preferences — "a push that says something the platform would not have emailed is a bug". Honest limit: no production push carrier is configured yet; the adapter seam reports itself unavailable. — `tests/core/merge-completeness.test.ts`.

## C10.15 — Implement `freeholder-app init`: pull branding, generate

- **F01** — N/A — no schema change in this item.
- **F02** — N/A — reads the public discovery document.
- **F03** — N/A — no contact or money surface — operational records carry no contact_id, so there is nothing to repoint or converge.
- **F04** — the command itself plus `packages/freeholder-app/README.md`.
- **F05** — N/A — operational CLI, not an agent tool; discovery is already public.
- **F06** — N/A — operational copy in English, like `freeholder update`.
- **F07** — https except loopback; logo GET is same-origin and 1 MiB-capped; no store secrets required or written. — `tests/core/freeholder-app-init.test.ts`.
- **F08** — `tests/core/freeholder-app-init.test.ts` with injected fetch (logo pixels, Bench tokens, env, non-JSON exit 2).
- **F09** — SPDX; built, linted and artifact-gated with the other packages. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — `packages/freeholder-app/README.md`, `apps/mobile/README.md`.
- **F11** — changeset `freeholder-app-init.md`. — `tests/core/freeholder-app-init.test.ts`.
- **F12** — packed `freeholder-app init` against an unreachable URL exits 3. Store binaries and review checklists remain C10.16. — `tests/core/freeholder-app-init.test.ts`.

## C10.16 — Continuously build iOS/Android against the demo contract and

- **F01** — N/A — no schema change in this item.
- **F02** — N/A — reads the public discovery document the app already parses.
- **F03** — N/A — no contact or money surface — operational records carry no contact_id, so there is nothing to repoint or converge.
- **F04** — the two store checklists. — `tests/core/mobile-store-gate.test.ts`.
- **F05** — N/A — operational CI, not an agent tool.
- **F06** — N/A — operational copy in English, like `freeholder update`.
- **F07** — the privacy manifest must match requested permissions; no tracking, no background location, no third-party analytics SDK. — `tests/core/mobile-store-gate.test.ts`.
- **F08** — `tests/core/mobile-store-gate.test.ts`.
- **F09** — the customer-app job, plus skippable `eas.yml`. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — `deploy/app-store-privacy.md`, `deploy/play-data-safety.md`, `apps/mobile/README.md`.
- **F11** — changeset `mobile-store-ci.md`. — `tests/core/mobile-store-gate.test.ts`.
- **F12** — every CI run exports iOS and Android against the demo contract. — `tests/core/mobile-store-gate.test.ts`.

## C10.19 — Collapse the migration chain into one reviewed baseline once

- **F01** — `db/migrations/0000_reviewed-baseline.sql` IS the reviewed baseline; `scripts/schema-baseline-identity.mjs` proves a fresh baseline apply is structurally identical to the pre-collapse chain via `tests/fixtures/c1019-chain.catalog`.
- **F02** — N/A — a migration-chain operation, not a service contract.
- **F03** — N/A — no spine touchpoint; it rewrites how schema is applied, not what records exist.
- **F04** — N/A — no new human surface; Doctor `update.n1` warns that rollback is a restore.
- **F05** — N/A — no new agent surface.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — `-- freeholder:schema-breaking` on the baseline plus `schemaRisk: "breaking"` in `src/core/update/this-release.ts`; the unattended updater refuses it.
- **F08** — `tests/core/schema-baseline-identity.test.ts` + `tests/core/migrate.test.ts` — baseline identity and migrate coverage.
- **F09** — `deploy/n1-schema.md`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `scripts/schema-baseline-identity.mjs` (and `tests/core/schema-baseline-identity.test.ts`) applies the chain from the git parent of the `0000_core-spine.sql` deletion and this baseline to empty databases, diffs catalogs after normalizing drizzle `*_id_*_id_fk` names, and compares against `tests/fixtures/c1019-chain.catalog`; `db:migrate` from empty; seed/demo load; §23 ownership drill still the restore path. Changeset `schema-baseline.md`.

## C11.01 — Prove site visitor → localized signup/page → optional consent-

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — public localized page, portal quote/agreement/invoice, admin inbox/task/quote/payments/contact/reports. — `tests/browser/c11-01-visitor-to-paid.spec.ts`.
- **F05** — `quotes.setConversion` via /api/v1, plus forms/chat/quotes/contracts/ invoicing. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — consent-safe import, C5.25 token, form stamp. — `tests/browser/c11-01-visitor-to-paid.spec.ts`.
- **F08** — `tests/browser/c11-01-visitor-to-paid.spec.ts`, `tests/core/signup-contact-import.test.ts` — the item's unit/service/database coverage.
- **F09** — mail outbox + invoice jobs. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — the Playwright chain. Hosted Stripe/PayPal settlement is not claimed; C5.25's manual/offline path is the customer pay step. — `tests/browser/c11-01-visitor-to-paid.spec.ts`.

## C11.02 — Prove product browse → variant/price/tax/stock → cart → mixed

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — not claimed as screens — this file is the catalog/invoicing services. — `tests/core/c11-02-catalog-journey.test.ts`.
- **F05** — catalog and invoicing services already in the contract. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — idempotent checkout, restock on RMA. — `tests/core/c11-02-catalog-journey.test.ts`.
- **F08** — `tests/core/c11-02-catalog-journey.test.ts` — the item's unit/service/database coverage.
- **F09** — existing fulfillment/refund jobs. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — the vitest chain. No public storefront cart UI; checkout is the catalog service. Manual adapter doubles stand in for live charges. — `tests/core/c11-02-catalog-journey.test.ts`.

## C11.03 — Prove service/event/rental discovery → real availability →

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — `tests/core/c11-03-booking-journey.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — not claimed as screens — `/embed/booking` remains a CTA. — `tests/core/c11-03-booking-journey.test.ts`.
- **F05** — bookings/waitlist/events/rentals/reviews/loyalty/invoicing. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — waitlist token is single-use; waiver is a signed snapshot. — `tests/core/c11-03-booking-journey.test.ts`.
- **F08** — `tests/core/c11-03-booking-journey.test.ts` — the item's unit/service/database coverage.
- **F09** — reminder job. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — the vitest chain. — `tests/core/c11-03-booking-journey.test.ts`.

## C11.04 — Prove phone/screen capture → interrupted/resumed Asset ingest →

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — capture page, gallery unlock. — `tests/browser/c11-04-capture.spec.ts`.
- **F05** — media/galleries/social/referrals services. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — capture session, gallery PIN, referral cookie claim. — `tests/browser/c11-04-capture.spec.ts`.
- **F08** — `tests/browser/c11-04-capture.spec.ts`, `tests/core/c11-04-gallery-social-journey.test.ts` — the item's unit/service/database coverage.
- **F09** — existing media/social jobs. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — the mixed chain. Remaining honesty: the Playwright Asset is not the printed one; live multi-network publish and shadow-media proof are not claimed. — `tests/browser/c11-04-capture.spec.ts`.

## C11.06 — Prove prompt → agent proposal → approval → safe service calls

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — `tests/core/c11-06-agent-journey.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — not claimed as screens. — `tests/core/c11-06-agent-journey.test.ts`.
- **F05** — agents and builder services. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — approval inbox once-only, code isolation, content rollback. — `tests/core/c11-06-agent-journey.test.ts`.
- **F08** — `tests/core/c11-06-agent-journey.test.ts` — the item's unit/service/database coverage.
- **F09** — run inspection. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — the vitest chain. GitHub PR delivery still needs a connected repository — remaining honesty, not a claimed hop. — `tests/core/c11-06-agent-journey.test.ts`.

## C11.07 — Prove connected mail/calendar → contact/busy time → scheduled

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — N/A — no service layer in this item — planning, legal or CI text, not a typed service.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — not claimed as screens. — `tests/core/c11-07-mail-calendar-journey.test.ts`.
- **F05** — connections/mail/playbook/briefing services. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/c11-07-mail-calendar-journey.test.ts` — untrusted `input_trust` handling (task inputTrust stays "untrusted") and the busy-union shape redaction (only {startsAt, endsAt}, no event titles).
- **F08** — `tests/core/c11-07-mail-calendar-journey.test.ts` — the item's unit/service/database coverage.
- **F09** — briefing assembly job. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — the vitest chain. OAuth/providers are mocked — no live Google/Microsoft session. — `tests/core/c11-07-mail-calendar-journey.test.ts`.

## C11.09 — Run every F01–F12 criterion across every core/module/plugin/

- **F01** — N/A — the matrix runs criteria across plan rows; it adds no schema.
- **F02** — N/A — not a service item.
- **F03** — `tests/core/record-participation.test.ts` — the spine-participation proof rows cite when they defer F09 to C11.14.
- **F04** — N/A — an evidence artifact, not a screen; per-row F04 cells cite the screens.
- **F05** — N/A — the audit of agent surfaces, not a new one; per-row F05 cells cite `tests/core/api.test.ts`, `tests/core/sdk-schema.test.ts` and `tests/core/mcp.test.ts`.
- **F06** — N/A — no human surface.
- **F07** — `scripts/f-matrix.mjs` + `tests/core/f-matrix.test.ts` — refuses empty cells, unresolvable citations and lazy N/A.
- **F08** — `tests/core/f-matrix.test.ts` — the matrix checker suite.
- **F09** — `scripts/f-matrix.mjs` runs inside `pnpm gates` (via `scripts/fast-gates.mjs`).
- **F10** — N/A — no owner/staff/customer UI.
- **F11** — `deploy/f-criteria-matrix.md` (this document) + changeset `f-matrix-2026-09-16.md`.
- **F12** — `tests/core/f-matrix.test.ts` — one call validates the matrix against the whole live plan, the tracked tree and the suite glob.

## C11.10 — Complete independent security review of auth, payments

- **F01** — N/A — a review item; it adds no schema.
- **F02** — N/A — it reviews existing services; the inventory is `security/independent-review-packet.md`.
- **F03** — N/A — no new spine surface.
- **F04** — N/A — no screen.
- **F05** — N/A — it reviews existing agent surfaces.
- **F06** — N/A — no human surface.
- **F07** — `security/project-audit-2026-09-13.md` — the 2026-09-13/14 findings and repairs (community identity, agent proposals, capture authorization, search scope, provider fixtures, notes visibility); the independent review itself remains open.
- **F08** — `tests/core/community-rooms.test.ts` + `tests/core/c11-14-search.test.ts` + `tests/core/plugin-provider-boundary.test.ts` + `tests/core/catalog-orders.test.ts` — the repaired regression suites.
- **F09** — N/A — a review-process item with no operational surface of its own.
- **F10** — N/A — no owner/staff/customer UI.
- **F11** — `security/independent-review-packet.md` — threat surfaces, existing tests and known residuals.
- **F12** — N/A — a review is not a composed product journey.

## C11.11 — Meet defined performance budgets on seeded small/medium/large

- **F01** — `tests/helpers/performance.ts` — the seeded fixture inserts and counts all five declared record families (the audit repair).
- **F02** — `scripts/performance-budgets.mjs` — the runner requires a disposable database and a passing seeded measurement.
- **F03** — N/A — measurement tooling; fixture rows are cleaned up, nothing joins the spine.
- **F04** — real headless-Chromium evidence over the deployed surface — the acceptance run's ROW GROUPS B–C in `deploy/perf-reference-run-2026-09-27.log`, summarised with the method in `deploy/performance-measurements.md`.
- **F05** — measured through the real HTTP API and login session the services expose (`/api/v1/contacts.list`, `/api/v1/reports.revenue`) — `deploy/perf-reference-run-2026-09-27.log` records the calls; `deploy/performance-measurements.md` the method.
- **F06** — N/A — no human surface.
- **F07** — no gate weakened, no budget raised, no secret printed; fail-closed rules kept (raw samples retained, discarded warm-ups named, measurement floor stated) — `deploy/performance-measurements.md` records the honest caveats, including the keystroke row and the 1.1ms search margin.
- **F08** — `tests/core/performance-measurement-families.test.ts` + `tests/core/performance-budgets.test.ts` — the measurement families and the runner's fail-closed clocks.
- **F09** — `deploy/perf-reference-run-2026-09-27.log` (the full operational log: commands, samples, percentiles, dataset proof, host config) + `deploy/performance-measurements.md`.
- **F10** — N/A — measurement tooling, not a setup surface.
- **F11** — `deploy/performance-measurements.md` + the §43 annotation this row transcribes.
- **F12** — Closed 2026-09-28: the reference-target acceptance run composes every §15.1 row over the full product stack on the real deploy recipe (public render, Core Web Vitals, admin, search, report, editor, queue, migration chain, cold boot) — `deploy/perf-reference-run-2026-09-27.log`; the spec-reconciliation gate's re-aiming arrived with this check (`tests/core/spec-reconciliation.test.ts`).

## C11.12 — Pass real-browser WCAG AA and complete keyboard workflows in

- **F01** — N/A — no database schema; the item ships a string catalog and messaging vocabulary.
- **F02** — `tests/core/sms-keywords.test.ts` — the keyword/consent service boundary refuses protected-word rules.
- **F03** — N/A — no contact, money or audit surface of its own.
- **F04** — `tests/browser/accessibility.spec.ts` — the Arabic catalog renders across the admin, storefront and portal surfaces the suite visits, with direction derived from the shipped catalog (the spec's "catalog-driven Arabic RTL" step).
- **F05** — N/A — verification of existing surfaces; no new agent capability.
- **F06** — `tests/core/i18n-gate.test.ts` — every key in every shipped locale including ar; `tests/core/locale-quality.test.ts`; axe WCAG over visited surfaces in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/sms-keywords.test.ts` — owner rules cannot shadow mandatory carrier words (`assertNotReserved` in `src/core/messaging/keywords.ts`); compliance replies stay non-configurable.
- **F08** — `tests/browser/accessibility.spec.ts` + `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts`.
- **F09** — `pnpm test:a11y` — the browser suite runs against the disposable database; `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts` run in the standard gates.
- **F10** — N/A — a verification item with no setup or demo surface of its own.
- **F11** — `locales/README.md` (AI-drafted-pending-review label) + changeset `arabic-rtl-catalog.md`.
- **F12** — `tests/browser/accessibility.spec.ts` — one browser run drives the Arabic-preferring journey from storefront through portal to the RTL admin.

## C11.13 — Complete failure drills for database/storage/mail/payment/SMS/

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — `tests/core/c11-13-failure-drills.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — N/A — drills are operational recovery, not a new screen; health/doctor/update-admin already surface outages.
- **F05** — N/A — not an agent capability; the same services agents already call are what fail and recover.
- **F06** — N/A — no human surface in this item — nothing to translate or scan.
- **F07** — the drills cover fail-closed adapter errors, idempotent duplicates, preserved ciphertext and automatic update rollback. — `tests/core/c11-13-failure-drills.test.ts`.
- **F08** — `tests/core/c11-13-failure-drills.test.ts` — the item's unit/service/database coverage.
- **F09** — the suite is the operational story. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — N/A — no owner/staff/customer UI in this item — no setup or help surface of its own.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — the vitest chain. Live provider accounts are not claimed. — `tests/core/c11-13-failure-drills.test.ts`.

## C11.15 — Remove every scaffold, placeholder, false-positive build

- **F01** — N/A — a cleanup item; it adds no schema.
- **F02** — N/A — it removes and gates rather than adding services.
- **F03** — N/A — no spine touchpoint.
- **F04** — N/A — it removes dead UI actions rather than adding screens.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface.
- **F07** — `tests/core/contract-evidence.test.ts` — a runner exit alone no longer proves a file ran (the audit repair).
- **F08** — `tests/core/contract-evidence.test.ts` + `tests/core/docs-availability.test.ts` + `tests/core/plan-gate.test.ts` — the gates that fail on missing, empty or skipped evidence files.
- **F09** — N/A — CI gate work with no runtime state.
- **F10** — N/A — no owner/staff/customer UI.
- **F11** — `MASTER.md` §43 annotation this row transcribes. — `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `scripts/fast-gates.mjs` — the contract suites compose in the gates run.

## C11.16 — Reconcile §§1–42 against implemented schema/services/UI and

- **F01** — `deploy/spec-reconciliation.md` — §§1–42 mapped against every `pgTable` (343 at reconciliation).
- **F02** — `deploy/spec-reconciliation.md` — the service registry mapping table.
- **F03** — N/A — a mapping item; no spine surface of its own.
- **F04** — N/A — not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface.
- **F07** — `tests/core/spec-reconciliation.test.ts` — refuses to pass while affirmative product work is incomplete (the audit repair).
- **F08** — `tests/core/spec-reconciliation.test.ts`.
- **F09** — N/A — a mapping document, not an operational surface.
- **F10** — N/A — no setup or demo surface.
- **F11** — `deploy/spec-reconciliation.md` + the §43 annotation this row transcribes.
- **F12** — Open — C3.13 and mobile acceptance remain incomplete, so the precondition test keeps the box open (`tests/core/spec-reconciliation.test.ts`).

## C11.17 — Run the full clean-room install, migration, test

- **F01** — N/A — a verification run, not product surface.
- **F02** — N/A — it runs the existing suite rather than adding services.
- **F03** — N/A — no spine touchpoint of its own.
- **F04** — N/A until the owner signs — not a screen.
- **F05** — N/A — not an agent capability.
- **F06** — N/A — no human surface.
- **F07** — N/A until the signed suite — safety claims are exactly what the run must prove.
- **F08** — `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs` run locally; the full command list is in the §43.1 clean-room row.
- **F09** — `deploy/spec-reconciliation.md` — the clean-room command list; `scripts/upgrade-gate.sh` is the upgrade gate.
- **F10** — N/A — no setup or demo surface.
- **F11** — `MASTER.md` §43.1 completion record (prepared 2026-09-13, unsigned). — `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — Open — the clean-room run is not yet executed with zero unexplained failures and the record is unsigned (`scripts/fast-gates.mjs` is the local half).


## C12.01 — Make members first-class accounts

- **F01** — `db/migrations/0025_members.sql`: member profiles, site membership rules and invitations, with handle, status and age-range constraints.
- **F02** — `tests/modules/members.test.ts`: typed services with permission refusals for anonymous joins, customers calling admin services and missing age confirmation.
- **F03** — `tests/modules/members.test.ts`: joining resolves the member's contact through `contacts.resolve` and links it to their user.
- **F04** — `tests/browser/members.spec.ts`: `/join`, `/portal/member` and `/admin/members` operated in a real browser.
- **F05** — `packages/sdk/src/generated.ts`: `members.*` projected to HTTP, the SDK and MCP from the service registry.
- **F06** — `tests/browser/members.spec.ts`: axe WCAG A/AA in light and dark on all three screens; strings in en, fr, es and ar (`locales/en.json`).
- **F07** — `tests/modules/members.test.ts`: rate limits, reserved and taken handles, invitation-bound joins, scoped admin services, required suspension reasons.
- **F08** — `tests/modules/members.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — no background jobs; membership is ordinary rows in the one database and rides existing backup and export.
- **F10** — N/A — demo members arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: join under an approval rule, edit the profile, approve, suspend with a reason, and the member sees the suspension.
## C12.02 — Ship public member profiles at /@handle

- **F01** — `db/migrations/0026_member_graph.sql`: per-field visibility, default post visibility, links, private account and indexing columns with checked values.
- **F02** — `tests/modules/member-graph.test.ts`: `members.profile` returns each field only to permitted viewers; `members.updateMe` validates links and visibilities.
- **F03** — N/A — profiles hang off the member's user, already linked to their contact in C12.01 (`tests/modules/members.test.ts`).
- **F04** — `tests/browser/members.spec.ts`: `/@handle` viewed anonymously and as a follower; privacy settings on `/portal/member`.
- **F05** — `packages/sdk/src/generated.ts`: `members.profile` and `members.updateMe` on HTTP, the SDK and MCP.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/@handle`; strings in en, fr, es and ar (`locales/en.json`).
- **F07** — `tests/modules/member-graph.test.ts`: private by default, field-level `canSee`, not-found for blocked viewers, opt-in indexing.
- **F08** — `tests/modules/member-graph.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work; profile state is ordinary rows in the one database.
- **F10** — N/A — demo members and profiles arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: a private profile hides the bio from strangers and shows it once the follow is approved.
## C12.03 — Build the social graph

- **F01** — `db/migrations/0026_member_graph.sql`: follows, friendships (one row per pair) and block/mute/restrict relations with not-self and ordering checks.
- **F02** — `tests/modules/member-graph.test.ts`: follow, request, approve, befriend, unfriend and relation services with refusals for inactive, anonymous and blocked callers.
- **F03** — N/A — graph edges join users, whose contacts were linked in C12.01 (`tests/modules/members.test.ts`).
- **F04** — `tests/browser/members.spec.ts`: profile buttons and `/portal/connections`.
- **F05** — `packages/sdk/src/generated.ts`: `members.follow`, `members.befriend`, `members.setRelation` and `members.connections` on HTTP, the SDK and MCP.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/connections`; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-graph.test.ts`: blocks hide both sides and end ties; mutes and restrictions stay private; only active members reach out; rate limits.
- **F08** — `tests/modules/member-graph.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work; edges are ordinary rows in the one database.
- **F10** — N/A — a seeded demo graph arrives with C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: request a follow and a friendship, approve both, then block and confirm the profile disappears.
## C12.04 — Build posts and feeds

- **F01** — `db/migrations/0027_member_posts.sql`: posts, comments, reactions, hashtags and mentions/tags with content, visibility, kind and status checks.
- **F02** — `tests/modules/member-posts.test.ts`: posting, editing, deleting, feeds, comments, reactions and tag consent with refusals for anonymous, non-authors and blocked members.
- **F03** — N/A — posts belong to members, whose contacts were linked in C12.01 (`tests/modules/members.test.ts`).
- **F04** — `tests/browser/members.spec.ts`: `/feed`, `/p/[id]`, `/tags/[tag]` and posts on `/@handle`.
- **F05** — `packages/sdk/src/generated.ts`: the twelve `members.*` post services on HTTP, the SDK and MCP.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on the feed and a post page; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-posts.test.ts`: visibility per post, blocks, mutes, restricted comments, public-only reposts, consent-gated tags, rate limits.
- **F08** — `tests/modules/member-posts.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work; posts are ordinary rows in the one database.
- **F10** — N/A — seeded demo posts arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: post with a hashtag and a mention, follow, react, comment, and open the hashtag page.
## C12.05 — Let members offer paid subscriptions to their own content

- **F01** — `db/migrations/0040_member_subscription_payouts.sql`: a payout's source is an order line or a subscription invoice, exactly one.
- **F02** — `tests/modules/member-subscriptions.test.ts`: plans, availability, access after the first payment, payouts, idempotency and refunds.
- **F03** — `tests/modules/member-subscriptions.test.ts`: subscribers are the contacts on the subscription, matched to their login.
- **F04** — `tests/browser/members.spec.ts`: Subscriptions on `/portal/listings` and Subscribe on `/@handle`.
- **F05** — `packages/sdk/src/generated.ts`: the four member plan services and `sellerUserId` on `subscriptions.publicPlans`.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on both pages; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-subscriptions.test.ts`: subscriber-only posts stay closed until paid; member plans stay off the site's list; payouts once.
- **F08** — `tests/modules/member-subscriptions.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — `src/modules/subscriptions/jobs.ts`: renewals and dunning bill member plans; each paid invoice records its payout.
- **F10** — N/A — demo subscriptions arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: offer, subscribe, pay, and see subscriber-only posts.

## C12.06 — Build direct messages

- **F01** — `db/migrations/0028_member_messages.sql`: conversations (one per direct pair), participants with request state, and sealed messages; read-receipt preference on profiles.
- **F02** — `tests/modules/member-messages.test.ts`: requests versus inbox, accept and decline, group conversations, unsend, and refusals for outsiders and blocked members.
- **F03** — N/A — participants are members whose contacts were linked in C12.01 (`tests/modules/members.test.ts`).
- **F04** — `tests/browser/members.spec.ts`: `/messages`, `/messages/[id]` and the profile's Message link.
- **F05** — `packages/sdk/src/generated.ts`: the nine `members.*` message services on HTTP, the SDK and MCP.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on a conversation and the requests folder; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-messages.test.ts`: participant-only access, no reply before acceptance, blocks close conversations, sealed bodies, reciprocal receipts.
- **F08** — `tests/modules/member-messages.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — `src/modules/members/messages.ts`: new-message notifications use core delivery and skip requests and muted conversations.
- **F10** — N/A — seeded demo conversations arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: a stranger's message arrives as a request, is accepted and answered, and one message is unsent.
## C12.07 — Build private WebRTC voice and video calls between two members

- **F01** — `db/migrations/0029_member_calls.sql`: calls with media and state checks, and signalling rows that are deleted once read.
- **F02** — `tests/modules/member-calls.test.ts`: who may ring whom, busy refusal, answering, one-time signals, missed calls and block refusal.
- **F03** — N/A — calls connect members whose contacts were linked in C12.01 (`tests/modules/members.test.ts`).
- **F04** — `tests/browser/member-calls.spec.ts`: `/call/[id]`, the profile's call buttons and the incoming-call bar.
- **F05** — `packages/sdk/src/generated.ts`: `members.startCall` on HTTP, the SDK and MCP; live-call services excluded from MCP because an agent cannot hold a microphone.
- **F06** — `tests/browser/member-calls.spec.ts`: axe on the incoming-call dialog; status announced through a live region; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-calls.test.ts`: connection-gated ringing, block refusal, participant-only signalling, signal deletion, short-lived TURN credentials with no third-party default.
- **F08** — `tests/modules/member-calls.test.ts` + `tests/browser/member-calls.spec.ts`.
- **F09** — `src/core/env.ts`: `TURN_URLS`, `TURN_SECRET` and `STUN_URLS` configure the site's own relay; missed calls notify through core delivery.
- **F10** — N/A — calls need two live people; the starter seed in C12.16 adds members who can be called (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/member-calls.spec.ts`: two real browser contexts ring, answer, connect peer to peer, mute and hang up.
## C12.08 — Build the member marketplace listings

- **F01** — `db/migrations/0030_member_listings.sql`: `products.seller_user_id`, market switches on member settings, and the listing review table.
- **F02** — `tests/modules/member-listings.test.ts`: creation through catalog services, review, storefront, archive and restore, and refusals.
- **F03** — N/A — sellers are members whose contacts were linked in C12.01 (`tests/modules/members.test.ts`).
- **F04** — `tests/browser/members.spec.ts`: `/portal/listings`, `/admin/members` review, `/market` and the profile shop.
- **F05** — `packages/sdk/src/generated.ts`: the six listing services and `catalog.marketListings` on HTTP, the SDK and MCP.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/listings` and `/market`; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-listings.test.ts`: market off by default, owner-only edits, review by default, and add-to-cart refused for member listings.
- **F08** — `tests/modules/member-listings.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work; listings are catalog rows plus a review row.
- **F10** — N/A — demo listings arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: list, review, approve, browse the market and shop, and confirm the listing cannot be added to a cart.
## C12.09 — Build multi-seller checkout and payouts

- **F01** — `db/migrations/0031_member_payouts.sql`: payout model, hold days, site fee and adapter settings; seller payout accounts; the per-line payout ledger with amount and state checks.
- **F02** — `tests/modules/member-payouts.test.ts`: gate refusals, ledger recording, release, payment, refund reversal, and model/provider validation.
- **F03** — N/A — the buyer is resolved through `contacts.resolve` by the existing checkout; sellers are members linked in C12.01 (`tests/modules/members.test.ts`).
- **F04** — `tests/browser/members.spec.ts`: `/portal/payouts` and the payout sections of `/admin/members`.
- **F05** — `packages/sdk/src/generated.ts`: the payout services on HTTP, the SDK and MCP.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/payouts`; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-payouts.test.ts`: seller gate, sealed payout details reconfirmed on change, model/provider compatibility, refunds after payout sent to review.
- **F08** — `tests/modules/member-payouts.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — `src/modules/members/jobs.ts`: `members.releaseDuePayouts` every 15 minutes; idempotent ledger rows from `catalog.orderPaid` and `refund.succeeded`.
- **F10** — N/A — demo sales and payouts arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/modules/member-payouts.test.ts` buys from two sellers through checkout and settlement; `tests/browser/members.spec.ts` turns a listing buyable by confirming payout details.
## C12.10 — Build buyer protection

- **F01** — `db/migrations/0032_member_buyer_protection.sql`: per-sale fulfilment, disputes with one open per sale, and sealed sale messages.
- **F02** — `tests/modules/member-protection.test.ts`: shipping, delivery confirmation, the thread, disputes, withdrawal and both resolutions, with role refusals.
- **F03** — `tests/modules/member-protection.test.ts`: the buyer is the contact on the order, matched to their user.
- **F04** — `tests/browser/members.spec.ts`: `/portal/sales`, `/portal/purchases`, the sale page, and disputes on `/admin/members`.
- **F05** — `packages/sdk/src/generated.ts`: the eleven buyer-protection services on HTTP, the SDK and MCP.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on the seller's and the buyer's sale pages; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-protection.test.ts`: sale visibility limited to buyer, seller and site; open disputes freeze release and payment.
- **F08** — `tests/modules/member-protection.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — no new background work; `members.releaseDuePayouts` skips disputed sales (`src/modules/members/payouts.ts`).
- **F10** — N/A — demo sales arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: the seller ships, both talk, and the buyer confirms delivery so the payout becomes due.
## C12.11 — Build reputation: buyer and seller reviews only after a

- **F01** — `db/migrations/0033_member_reviews.sql`: one review per author per sale, a direction, a 1–5 rating, a reveal time and one reply.
- **F02** — `tests/modules/member-reputation.test.ts`: completion gating, the double-blind reveal both ways, averages, and the single reply.
- **F03** — `tests/modules/member-reputation.test.ts`: the reviewed buyer is the order's contact, matched to their member profile.
- **F04** — `tests/browser/members.spec.ts`: the review card on the sale page and the reviews section on `/@handle`.
- **F05** — `packages/sdk/src/generated.ts`: the five reputation services on HTTP, the SDK and MCP.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on the buyer's sale page and the profile; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-reputation.test.ts`: only the two parties of a completed sale review it; hidden until both write or 14 days pass; only the subject replies, once.
- **F08** — `tests/modules/member-reputation.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — reveal is compared at read time (`src/modules/members/reputation.ts`), so there is no background work.
- **F10** — N/A — demo reviews arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: buyer and seller review each other, both reveal, the seller replies, and a visitor reads it on the profile.

## C12.12 — Build trust and safety: report anything into one moderation queue

- **F01** — `db/migrations/0034_member_reports.sql`: reports with one open report per reporter per thing, the excerpt the reporter saw, and the decision; reviews gain `hidden_at`.
- **F02** — `tests/modules/member-reports.test.ts`: reporting, grouping, removal, suspension and dismissal across posts, comments, messages and members.
- **F03** — N/A — reports concern members and their content, not contacts (`src/modules/members/reports.ts`).
- **F04** — `tests/browser/members.spec.ts`: `/report`, report links on posts, comments, messages, listings, reviews and profiles, and the queue on `/admin/members`.
- **F05** — `packages/sdk/src/generated.ts`: `members.report`, `members.reports`, `members.resolveReport` and `members.myReports` on HTTP, the SDK and MCP.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on the report page and the queue; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-reports.test.ts`: only what the reporter can see is reportable; only participants report messages; staff-only queue; a reason is required to remove or suspend; every decision is on the audit trail.
- **F08** — `tests/modules/member-reports.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — decisions are synchronous; there is no background work (`src/modules/members/reports.ts`).
- **F10** — N/A — demo reports arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: a member reports a spam post, staff remove it with a reason, and it is gone.

## C12.13 — Build member notifications

- **F01** — N/A — no new tables; member topics use core notifications, preferences and deliveries (`src/core/notifications/schema.ts`).
- **F02** — `tests/modules/member-notifications.test.ts`: notifications for each member activity, folding of reactions, and per-topic preferences.
- **F03** — N/A — recipients are member users already linked to contacts in C12.01 (`tests/modules/members.test.ts`).
- **F04** — `tests/browser/members.spec.ts`: `/portal/notifications` lists requests and saves per-topic settings.
- **F05** — `packages/sdk/src/generated.ts`: core `notifications.*` services expose the member topics on HTTP, the SDK and MCP.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/notifications`; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-notifications.test.ts`: silence from blocked and muted senders, no self-notifications, idempotent keys.
- **F08** — `tests/modules/member-notifications.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — `src/core/notifications/service.ts`: delivery, digests and retries use the existing notification outbox.
- **F10** — N/A — seeded demo activity arrives with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: follow and friend requests appear as notifications and a topic's email mode is changed.
## C12.14 — Expose every member capability and let members issue keys for their own agents

- **F01** — `db/migrations/0041_personal_api_keys.sql`: a key may act as one person, and such keys must expire.
- **F02** — `tests/core/personal-keys.test.ts`: acting as the member, scope limits, staff and human-review refusals, revocation.
- **F03** — N/A — keys belong to logins, not contacts (`src/core/apikeys/personal.ts`).
- **F04** — `tests/browser/members.spec.ts`: "Your agent" on `/portal/member`.
- **F05** — `packages/sdk/src/generated.ts`: every member service, and `apikeys.createMine`, `apikeys.mine`, `apikeys.revokeMine`.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/member`; strings in four locales (`locales/en.json`).
- **F07** — `tests/core/personal-keys.test.ts`: never beyond the person, never staff, never human-review, never key minting.
- **F08** — `tests/core/personal-keys.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work (`src/core/apikeys/personal.ts`).
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-vibe-coding.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: make a key, list its MCP tools, stop it.

## C12.15 — Guarantee member data rights

- **F01** — N/A — no new tables; the source covers the existing member tables (`src/modules/members/data-rights.ts`).
- **F02** — `tests/modules/member-data-rights.test.ts`: export contents and erasure, including the refusal while money is moving.
- **F03** — `tests/modules/member-data-rights.test.ts`: the request is about the member's contact and reaches their login.
- **F04** — `tests/browser/members.spec.ts`: "Your data" on `/portal/member` and the privacy centre it opens.
- **F05** — `packages/sdk/src/generated.ts`: the existing privacy request services carry member data.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/member`; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-data-rights.test.ts`: content erased, sent messages removed, sales books kept anonymously, unrevealed reviews never exported.
- **F08** — `tests/modules/member-data-rights.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — runs inside the existing privacy request (`src/core/privacy/service.ts`).
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: member pages request nothing from other origins, and data rights are one click from member settings.

## C12.16 — Make it a starter

- **F01** — N/A — no new tables; the fixture uses member, catalog and demo-run tables (`src/modules/members/demo.ts`).
- **F02** — `tests/modules/member-demo.test.ts`: the community loads, reads correctly and purges exactly.
- **F03** — N/A — demo members are logins, not contacts (`src/modules/members/demo.ts`).
- **F04** — `tests/modules/member-demo.test.ts`: Admin → Demo scenarios' `demo.load` and the member pages' services.
- **F05** — `packages/sdk/src/generated.ts`: the three demo fixture services.
- **F06** — `locales/en.json`: the outcome label and demo copy in English, French and Spanish.
- **F07** — `tests/core/demo-scenarios.test.ts`: tracked records only; purge leaves no demo logins.
- **F08** — `tests/modules/member-demo.test.ts` + `tests/core/demo-scenarios.test.ts`.
- **F09** — N/A — loads through the existing demo run (`src/core/demo/service.ts`).
- **F10** — `src/modules/members/onboarding.ts`: the community joins the Creator and Everything scenarios.
- **F11** — `deploy/members-vibe-coding.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/modules/member-demo.test.ts`: the Everything scenario loads the community into the feed, market and messages, then purges.

## C12.17 — Prove the whole member journey end to end

- **F01** — N/A — a proof item; no tables (`tests/browser/member-journey.spec.ts`).
- **F02** — `tests/load/members-load.test.ts`: feed and messaging latency budgets under load.
- **F03** — `tests/browser/member-journey.spec.ts`: the buyer is the contact on the order and its invoice.
- **F04** — `tests/browser/member-journey.spec.ts`: every member screen in the journey.
- **F05** — N/A — exercises existing services (`tests/browser/member-journey.spec.ts`).
- **F06** — N/A — accessibility is covered per screen in `tests/browser/members.spec.ts`.
- **F07** — `tests/browser/member-journey.spec.ts`: only buyer, seller and staff act at each step; moderation removes the post.
- **F08** — `tests/browser/member-journey.spec.ts` + `tests/load/members-load.test.ts`.
- **F09** — `tests/browser/member-journey.spec.ts`: payouts recorded by the events after payment.
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/member-journey.spec.ts`: join, connect, message, call across Chromium and Firefox, sell, pay out, review and moderate.

## C12.18 — Offer opt-in ActivityPub federation so members can follow

- **F01** — `db/migrations/0042_member_federation.sql`: site and member opt-in, actor keys, remote followers and the delivery queue.
- **F02** — `tests/modules/member-federation.test.ts`: signatures, opt-in, inbox, delivery, Undo and leaving.
- **F03** — N/A — remote followers are fediverse accounts, not contacts (`src/modules/members/federation/core.ts`).
- **F04** — `tests/browser/members.spec.ts`: the admin toggle on `/admin/members` and The fediverse on `/portal/member`.
- **F05** — `packages/sdk/src/generated.ts`: `members.setFederation`, `members.remoteFollowers` and `federation` on the rules.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/member`; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-federation.test.ts`: unsigned and wrong-actor activities refused; only public, non-adult posts leave (`src/modules/members/federation/signatures.ts`).
- **F08** — `tests/browser/members.spec.ts`.
- **F09** — `src/modules/members/jobs.ts`: `members.deliverFederation` every minute with backoff and an eight-attempt cap.
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/modules/member-federation.test.ts`: a local fake remote server follows, receives signed deliveries and verifies them.

## C12.19 — Offer members passkey-first sign-in

- **F01** — N/A — passkeys use the existing `webauthn_credentials` store (`src/core/auth/schema.ts`).
- **F02** — `tests/browser/members.spec.ts`: enrolment, sign-in and management through the real WebAuthn ceremonies.
- **F03** — N/A — sign-in concerns logins, not contacts (`app/portal/passkey-actions.ts`).
- **F04** — `tests/browser/members.spec.ts`: `/portal/login` and Passkeys on `/portal/member`.
- **F05** — `packages/sdk/src/generated.ts`: the existing `auth.*Passkey*` and `auth.*WebAuthn*` services.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/member`; strings in four locales (`locales/en.json`).
- **F07** — `tests/browser/members.spec.ts`: email stays a way in; adding or removing passkeys needs fresh proof (`src/core/auth/two-factor.ts`).
- **F08** — `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work (`app/portal/passkey-actions.ts`).
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: add a passkey, sign out, and sign back in with it.

## C12.20 — Give member profiles an avatar and optional profile sections

- **F01** — `db/migrations/0037_member_profile_avatar_sections.sql`: the avatar reference and profile sections with their own visibility.
- **F02** — `tests/modules/member-profile-sections.test.ts`: avatars, sections, audiences and pinned posts.
- **F03** — N/A — profile sections belong to members, not contacts (`src/modules/members/profile.ts`).
- **F04** — `tests/browser/members.spec.ts`: the editors on `/portal/member`, Pin to profile, and `/@handle`.
- **F05** — `packages/sdk/src/generated.ts`: the five profile services and `avatarUrl` on `members.profile`.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/member` and `/@handle`; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-profile-sections.test.ts`: only the member's own images; sections and pinned posts never shown beyond their audience.
- **F08** — `tests/modules/member-profile-sections.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work (`src/modules/members/profile.ts`).
- **F10** — N/A — demo profiles arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: upload a picture, add a followers-only section, pin a post, and check what a visitor sees.

## C12.21 — Let members attach images and video to posts, comments and messages

- **F01** — `db/migrations/0039_member_attachments.sql`: one parent per file, with alt text and order.
- **F02** — `tests/modules/member-attachments.test.ts`: ownership, single use, visibility on posts, comments and messages, and revocation.
- **F03** — N/A — attachments belong to members and their content (`src/modules/members/attachments.ts`).
- **F04** — `tests/browser/members.spec.ts`: the composer upload with a description, and the file on the post.
- **F05** — `packages/sdk/src/generated.ts`: `attachments` on posting, commenting and messaging, and `members.attachments`.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on the feed with a photo post; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-attachments.test.ts`: files are private and served only to people who can see their parent.
- **F08** — `tests/modules/member-attachments.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work (`app/member-files/[id]/route.ts`).
- **F10** — N/A — demo photos arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: a followers-only photo is served to its owner and followers only.

## C12.22 — Add web push for member notifications and quiet hours

- **F01** — `db/migrations/0038_web_push_quiet_hours.sql`: browser subscriptions, the sealed VAPID key pair, and quiet hours on notification settings.
- **F02** — `tests/core/web-push.test.ts`: encryption, VAPID, endpoint allowlist, delivery, abandoned subscriptions and quiet hours.
- **F03** — N/A — push subscriptions belong to logins (`src/core/notifications/schema.ts`).
- **F04** — `tests/browser/members.spec.ts`: "Notifications in this browser" and Quiet hours on `/portal/notifications`.
- **F05** — `packages/sdk/src/generated.ts`: the four Web Push services and quiet hours on `notifications.updateSettings`.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/notifications`; strings in four locales (`locales/en.json`).
- **F07** — `tests/core/web-push.test.ts`: only browser push services are reachable, payloads only readable by the browser, critical items never held.
- **F08** — `tests/core/web-push.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — `src/core/jobs/core-jobs.ts`: `core.deliverNotifications` releases held deliveries each minute.
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: the service worker loads and quiet hours are set and kept.

## C12.23 — Make member messages end-to-end encrypted by default with MLS

- **F01** — `db/migrations/0043_member_e2ee.sql`: devices, key packages, groups, rosters, the delivery log, and franking tags on messages.
- **F02** — `tests/modules/member-e2ee.test.ts`: real devices through the services, with the database searched for plaintext.
- **F03** — N/A — devices belong to members, not contacts (`src/modules/members/e2ee/service.ts`).
- **F04** — `tests/browser/members.spec.ts`: encrypted conversations, the report form, and devices on `/portal/member`.
- **F05** — `packages/sdk/src/generated.ts`: the eight device and delivery services, `encrypted`, `e2ee` and `franking`.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on an encrypted conversation; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-e2ee.test.ts`: exact-roster sends, removal, franking checks, plaintext refusal and agent refusal (`src/modules/members/e2ee/engine.ts`).
- **F08** — `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work; devices replenish their own key packages (`src/modules/members/e2ee/engine.ts`).
- **F10** — N/A — demo conversations stay encrypted at rest until members open them on a device (`src/modules/members/demo.ts`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: three browsers exchange, report, and add a late device.

## C12.24 — Add group voice and video calls through a self-hostable open-source SFU adapter

- **F01** — `db/migrations/0044_member_group_calls.sql`: group calls, who is in them, and control entries in the MLS log.
- **F02** — `tests/modules/member-group-calls.test.ts`: who may start, be rung and join; credentials; key delivery through MLS.
- **F03** — N/A — calls are between members, not contacts (`src/modules/members/group-calls.ts`).
- **F04** — `tests/browser/member-group-calls.spec.ts`: start, join, tiles and leave on `/call/group/[id]`.
- **F05** — `packages/sdk/src/generated.ts`: the six group call services, `members.sendCallKey` and `calls` on `members.e2eeSync`.
- **F06** — `locales/en.json`: strings in four locales; call controls are labelled buttons (`app/(public)/call/group/GroupCallRoom.tsx`).
- **F07** — `tests/browser/member-group-calls.spec.ts`: a device with the wrong key decodes nothing the SFU forwards (`tests/core/csp.test.ts` for the SFU origin).
- **F08** — `tests/browser/member-group-calls.spec.ts`.
- **F09** — N/A — no background work; calls end when everyone leaves (`src/modules/members/group-calls.ts`).
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/member-group-calls.spec.ts`: three browsers through a real LiveKit SFU.

## C12.25 — Let members offer bookable services on their own calendar

- **F01** — N/A — no new tables; members use calendars, offerings, audiences and the payout ledger (`src/modules/members/member-services.ts`).
- **F02** — `tests/modules/member-services.test.ts`: offering, hours, booking, payout and refusal when the member cannot be paid.
- **F03** — `tests/modules/member-services.test.ts`: the booker is the contact on the booking and its invoice.
- **F04** — `tests/browser/members.spec.ts`: "Let people book this", Bookings on `/portal/listings`, and Book on `/@handle`.
- **F05** — `packages/sdk/src/generated.ts`: the five member booking services and `sellerUserId` on `catalog.bookableServices`.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/listings` and `/book`; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-services.test.ts`: only the member's own live service; no bookings while they cannot be paid.
- **F08** — `tests/modules/member-services.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — `src/core/scheduling/reminders.ts`: booking reminders apply to members' bookings.
- **F10** — N/A — demo services arrive with the starter seed in C12.16 (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: list a service, open it for booking, and find times from the profile.

## C12.28 — Publish a prohibited-items policy

- **F01** — `db/migrations/0036_member_market_policy.sql`: the policy text and version on site settings, and each member's accepted version.
- **F02** — `tests/modules/member-listings.test.ts`: the starter policy, publishing versions, and acceptance before listing.
- **F03** — N/A — the policy concerns sellers, not contacts (`src/modules/members/policy.ts`).
- **F04** — `tests/browser/members.spec.ts`: `/market/policy`, the acceptance checkbox on `/portal/listings`, and the editor on `/admin/members`.
- **F05** — `packages/sdk/src/generated.ts`: `members.marketPolicy`, `members.updateMarketPolicy`, and `acceptPolicy` on `members.createListing`.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/market/policy`; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-listings.test.ts`: only staff publish; sellers cannot list without accepting the current version.
- **F08** — `tests/modules/member-listings.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work (`src/modules/members/policy.ts`).
- **F10** — N/A — seeds use the starter policy (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: a visitor reads the starter policy, staff publish a new one, and the seller is asked to accept it.

## C12.29 — Make adult content opt-in for adults and never shown to minors

- **F01** — `db/migrations/0035_member_adult_content.sql`: the site switch, the member opt-in with a check that only adults hold it, and adult flags on posts and listings.
- **F02** — `tests/modules/member-adult.test.ts`: the site switch, who may mark and opt in, and every post and listing read for each kind of viewer.
- **F03** — N/A — adult content concerns members and their content, not contacts (`src/modules/members/adult.ts`).
- **F04** — `tests/browser/members.spec.ts`: the switch on `/admin/members`, the opt-in on `/portal/member`, the composer checkbox and the 18+ badge.
- **F05** — `packages/sdk/src/generated.ts`: the new fields on `members.post`, `members.createListing`, `members.updateMe` and `members.updateSettings`.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on a profile showing an adult post; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-adult.test.ts`: minors, visitors and adults who have not opted in never receive adult posts or listings, nor mentions into them.
- **F08** — `tests/modules/member-adult.test.ts` + `tests/browser/members.spec.ts`.
- **F09** — N/A — filtering happens on every read; there is no background work (`src/modules/members/adult.ts`).
- **F10** — N/A — the switch is off in seeds and demos (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: the owner allows it, an adult posts, a minor and a visitor never see it, and another adult sees it after opting in.

## C12.31 — Add a community new-site preset

- **F01** — N/A — presets install through existing tables (`packages/templates/src/presets.ts`).
- **F02** — `tests/core/templates.test.ts`: the community preset's pages, product, email and links.
- **F03** — N/A — the preset creates no contacts (`packages/templates/src/presets.ts`).
- **F04** — `tests/core/templates.test.ts`: the installed home, guidelines, about and contact pages.
- **F05** — `packages/sdk/src/generated.ts`: `seed.installPreset` accepts `community`.
- **F06** — N/A — preset copy is the owner's starting text, edited in the builder (`src/modules/cms/templates.ts`).
- **F07** — `tests/core/templates.test.ts`: installs through ordinary services only.
- **F08** — `tests/core/templates.test.ts`.
- **F09** — N/A — no background work (`src/modules/seed/preset-install.ts`).
- **F10** — `packages/create-freeholder/src/index.ts`: `--preset community` for new sites.
- **F11** — `deploy/members-vibe-coding.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/core/templates.test.ts`: install and check the home links to join, the feed and the market.

## C12.32 — Let members follow fediverse accounts from here

- **F01** — `db/migrations/0048_member_remote_follows.sql`: accounts followed elsewhere and their public posts as text.
- **F02** — `tests/modules/member-federation.test.ts`: follow, accept, posts, Update, Delete, Block and Undo against a fake remote server.
- **F03** — N/A — remote accounts are not contacts (`src/modules/members/federation/following.ts`).
- **F04** — `tests/browser/members.spec.ts`: the follow form and list on `/portal/member`, and remote posts in `/feed`.
- **F05** — `packages/sdk/src/generated.ts`: `members.followRemote`, `unfollowRemote`, `remoteFollows`, `remoteFeed`.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on the feed; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-federation.test.ts`: nothing before Accept, only public posts, text only (`src/modules/members/federation/following.ts`).
- **F08** — `tests/browser/members.spec.ts`.
- **F09** — `src/modules/members/jobs.ts`: Follow and Undo through `members.deliverFederation`.
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/modules/member-federation.test.ts`: a local fake fediverse server end to end.

## C12.33 — Let members take their audience elsewhere and bring it here

- **F01** — `db/migrations/0049_member_fediverse_moves.sql`: aliases and the account a member moved to.
- **F02** — `tests/modules/member-federation.test.ts`: aliases, outgoing Move and incoming Move against a fake server.
- **F03** — N/A — remote accounts are not contacts (`src/modules/members/federation/following.ts`).
- **F04** — `tests/browser/members.spec.ts`: "Moving between accounts" on `/portal/member`.
- **F05** — `packages/sdk/src/generated.ts`: `members.setFediverseAliases`, `members.moveToRemote`, and the profile fields.
- **F06** — `tests/browser/members.spec.ts`: axe in light and dark on `/portal/member`; strings in four locales (`locales/en.json`).
- **F07** — `tests/modules/member-federation.test.ts`: moves only between accounts that name each other.
- **F08** — `tests/browser/members.spec.ts`.
- **F09** — `src/modules/members/jobs.ts`: Move, Follow and Undo through `members.deliverFederation`.
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/modules/member-federation.test.ts`: a fake fediverse server end to end.

## C12.34 — Bring earlier end-to-end encrypted history to a member's newly added device

- **F01** — `db/migrations/0047_member_history_transfers.sql`: requests from a device and sealed history for it.
- **F02** — `tests/modules/member-e2ee.test.ts`: request, approval, sealed transfer and acknowledgement.
- **F03** — N/A — history moves between one member's devices (`src/modules/members/e2ee/history.ts`).
- **F04** — `tests/browser/members.spec.ts`: asking on one browser, approving with the code on another, reading the earlier message.
- **F05** — `packages/sdk/src/generated.ts`: the six history services.
- **F06** — `locales/en.json`: strings in four locales; a native details disclosure (`app/(public)/messages/SecureConversation.tsx`).
- **F07** — `tests/modules/member-e2ee.test.ts`: only the member's devices see requests; forged requests are refused; nothing moves before approval.
- **F08** — `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work (`src/modules/members/e2ee/history.ts`).
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: two browsers of one member move history after approval.

## C12.35 — Let members verify the devices in an encrypted conversation

- **F01** — N/A — what a member has confirmed is kept on their device (`src/modules/members/e2ee/idb-store.ts`).
- **F02** — `tests/modules/member-e2ee.test.ts`: matching numbers, a change when a device joins, and confirmation.
- **F03** — N/A — devices belong to members, not contacts (`src/modules/members/e2ee/engine.ts`).
- **F04** — `tests/browser/members.spec.ts`: "Verify devices", the change notice and the safety number in two browsers.
- **F05** — N/A — computed on the device; no service changes (`src/modules/members/e2ee/engine.ts`).
- **F06** — `locales/en.json`: strings in four locales; a native details disclosure (`app/(public)/messages/SecureConversation.tsx`).
- **F07** — `tests/modules/member-e2ee.test.ts`: the list comes from the device's own MLS tree, so a device the server adds is visible.
- **F08** — `tests/browser/members.spec.ts`.
- **F09** — N/A — no background work (`src/modules/members/e2ee/engine.ts`).
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: two browsers show the same number after a device joins.

## C12.36 — Encrypt attachments end to end in encrypted conversations

- **F01** — `db/migrations/0046_member_sealed_blobs.sql`: encrypted files, their conversation and message.
- **F02** — `tests/modules/member-e2ee.test.ts`: round trip, ciphertext at rest, access, single use, unsend and purge.
- **F03** — N/A — files belong to members' messages, not contacts (`src/modules/members/sealed-blobs.ts`).
- **F04** — `tests/browser/members.spec.ts`: the encrypted file picker and the decrypted photo in another browser.
- **F05** — `packages/sdk/src/generated.ts`: `members.uploadSealedBlob` and `sealedFiles` on `members.sendEncrypted`.
- **F06** — `locales/en.json`: strings in four locales; files carry their description as alt text (`app/(public)/messages/SecureConversation.tsx`).
- **F07** — `tests/modules/member-e2ee.test.ts`: stored bytes are ciphertext; only people in the conversation can fetch them (`app/member-blobs/[id]/route.ts`).
- **F08** — `tests/browser/members.spec.ts`.
- **F09** — `src/modules/members/jobs.ts`: `members.purgeSealedBlobs` every ten minutes.
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/members.spec.ts`: a photo encrypted in one browser and opened in another.

## C12.37 — When someone leaves a conversation during its group call, remove them from the SFU room

- **F01** — `db/migrations/0045_member_call_key_generations.sql`: a key generation on each call and on each control entry.
- **F02** — `tests/modules/member-group-calls.test.ts`: leaving and device removal mid-call, against a recording SFU adapter.
- **F03** — N/A — calls are between members, not contacts (`src/modules/members/call-seats.ts`).
- **F04** — `tests/browser/member-group-calls.spec.ts`: "You are no longer in this call." and the remaining tiles.
- **F05** — `packages/sdk/src/generated.ts`: `generation` and `fresh` on `members.sendCallKey`; `generation` on sync calls.
- **F06** — `locales/en.json`: the new string in four locales (`app/(public)/call/group/GroupCallRoom.tsx`).
- **F07** — `tests/modules/member-group-calls.test.ts`: the leaver is disconnected and never receives the new key (`src/modules/members/call-seats.ts`).
- **F08** — `tests/browser/member-group-calls.spec.ts`.
- **F09** — `src/modules/members/manifest.ts`: `member.callSeatLost` handled after commit by `onCallSeatLost`.
- **F10** — N/A — no seed changes (`deploy/members-platform.md`).
- **F11** — `deploy/members-platform.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/browser/member-group-calls.spec.ts`: a member leaves mid-call through a real LiveKit SFU.

## C12.41 — Native FindMeStill Discovery v0.1 integration

- **F01** — `src/core/findmestill/schema.ts` + `db/migrations/0112_findmestill_desk_discovery.sql` + `db/migrations/0113_findmestill_cards_and_customer_links.sql`.
- **F02** — `src/core/findmestill/discovery.ts` + `src/core/findmestill/service.ts` + `tests/core/findmestill-discovery.test.ts` + `tests/core/findmestill-desk.test.ts`.
- **F03** — `src/core/findmestill/customer-links.ts` — registers private contact-link merge/undo and privacy export/erasure on the unified CRM spine.
- **F04** — `app/(admin)/admin/findmestill/page.tsx` + `app/(admin)/admin/findmestill/actions.ts` + `app/(admin)/admin/findmestill/DeskPublication.tsx` — pin, publish/unpublish, active desk grants, and private CRM/booking links.
- **F05** — `tests/core/internal-services.test.ts` + `tests/core/findmestill-desk.test.ts` — desk mutations stay internal (`external: false`, `agentCallable: false`, `stepUp: true`); public GET/HEAD reads through `app/api/findmestill/discovery/[identity]/route.ts`.
- **F06** — `locales/en.json` + `locales/fr.json` + `locales/es.json` + `locales/ar.json` + `tests/core/locale-quality.test.ts`.
- **F07** — `tests/core/findmestill-discovery.test.ts` + `tests/core/findmestill-desk.test.ts` + `tests/core/security-hardening.test.ts` — canonical RFC 7638 base64url IDs, pinned-predecessor fork rejection, independent desk/CRM/booking authorization, and strict public response headers.
- **F08** — `tests/core/findmestill-discovery.test.ts` + `tests/core/findmestill-desk.test.ts` — conformance against standalone Python-issued FindMeStill v0.1 fixtures, concurrent fork lock, and merge/undo/erasure.
- **F09** — `scripts/upgrade-gate.sh` + `src/core/findmestill/service.ts` — per-identity advisory locks, explicit publication semantics, and upgrade-gate schema continuity.
- **F10** — N/A — FindMeStill desks are explicit owner-verified signed identities, not seeded demo fixtures.
- **F11** — `README.md` + `CHANGELOG.md` + `MASTER.md` (`C12.41`) + `.changeset/v1-1-1-security-recovery-findmestill.md`.
- **F12** — `tests/core/findmestill-desk.test.ts` + `tests/core/merge-completeness.test.ts` — composes with contacts merge/undo, privacy export/erasure, scheduling bookings, and staff RBAC.

## C10.17 — v2-deferred (§43.18) — C10.17

- **F01** — N/A — no schema change in this item.
- **F02** — N/A — no new services or customer model; the SDK already enforces grants (`packages/sdk/test/generated.test.mjs`).
- **F03** — N/A — no new spine surface; the companion reuses contact/user linkage and existing lifecycle events.
- **F04** — `tests/core/mobile-screens.test.ts` — loading/empty/error/offline on every companion screen; physical camera, share-target and accessibility proof are v2-deferred (§43.18).
- **F05** — no new services or customer model; the SDK already enforces grants. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — `tests/core/mobile-app-shell.test.ts` — en/es/fr labels and semantic colours; native screen-reader and light/dark inspection is v2-deferred (§43.18).
- **F07** — `tests/core/mobile-screens.test.ts` — staff screens are audience-gated, customer tabs hide, ingest uses the website media pipeline; no mobile-only upload API.
- **F08** — `tests/core/mobile-screens.test.ts` + `tests/core/mobile-app-shell.test.ts` — contract, audience, ingest and shell tests.
- **F09** — N/A — no new jobs or storage — nothing new to model, expose or operate.
- **F10** — N/A — the website already has these owner surfaces (`tests/core/seed-demo.test.ts`).
- **F11** — app/package READMEs and changeset `owner-companion.md`. — `tests/core/mobile-screens.test.ts`.
- **F12** — `tests/core/mobile-app-shell.test.ts` — role detection, staff-only contracts and refused offline ingest are executable; a physical companion journey is v2-deferred (§43.18).

## C10.18 — v2-deferred (§43.18) — C10.18

- **F01** — N/A — no schema change in this item.
- **F02** — N/A — no new services — nothing new to model, expose or operate.
- **F03** — N/A — no new services — nothing new to model, expose or operate.
- **F04** — capture screen: consent, destination, queued/uploading/paused/failed/cancelled, pause/resume/cancel/retry, visible while offline; OS background upload (iOS BGTask / Android WorkManager) was not exercised on a device, so this checkbox stays open. — `tests/core/mobile-capture-batches.test.ts`.
- **F05** — N/A — no new services — nothing new to model, expose or operate.
- **F06** — en/es/fr; native screen-reader and light/dark inspection still required. — `tests/core/mobile-capture-batches.test.ts`.
- **F07** — staff-only; no mobile-only upload API; queue cannot flush as another account. — `tests/core/mobile-capture-batches.test.ts`.
- **F08** — package, shell, screen-contract and pipeline-equivalence tests, including reload-from-cache bytes. — `tests/core/mobile-capture-batches.test.ts`.
- **F09** — N/A — no new jobs — nothing new to model, expose or operate.
- **F10** — `/capture/[token]` already exists. — `tests/core/mobile-capture-batches.test.ts`.
- **F11** — app/package READMEs and changeset `mobile-capture-batches.md`. — `tests/core/mobile-capture-batches.test.ts`.
- **F12** — consent/offline- queue/pause/retry, session binding, persisted bytes and native≡phone Asset records are executable; a physical background-upload journey still needs an installed native build. — `tests/core/mobile-capture-batches.test.ts`.

## C10.25 — v2-deferred (§43.18) — C10.25

- **F01** — no schema change. — `tests/core/bookings.test.ts`.
- **F02** — `bookings.myLinks` has typed input/output, self-service scoping and an explicit ownership check even for privileged callers. — `tests/core/bookings.test.ts`.
- **F03** — existing contact/user linkage, booking lifecycle events and policy/money services are reused. — `tests/core/bookings.test.ts`.
- **F04** — loading, empty, failure, confirmation, pending and moved-link recovery paths are implemented; on-device interaction/accessibility proof remains outstanding, so this checkbox stays open. — `tests/core/bookings.test.ts`.
- **F05** — HTTP/OpenAPI/SDK expose the same query; capability links remain excluded from agent/MCP discovery. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — en/es/fr labels, native timezone-aware picking, locale/currency formatting and semantic colours; device screen-reader and light/dark inspection still required. — `tests/core/bookings.test.ts`.
- **F07** — own-link denial, uncached capabilities, session-isolated read caches, issuing-instance binding, offline refusal, cookie omission, explicit-credential precedence and cookie CSRF protection. — `tests/core/bookings.test.ts`.
- **F08** — service/HTTP/client/shell tests and native bundle checks. — `tests/core/bookings.test.ts`.
- **F09** — no new storage/jobs; existing booking privacy, backup and retention paths apply; CI now bundles both native platforms. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — existing booking records and policy drive the screens; two-factor accounts have an explicit web fallback. — `tests/core/bookings.test.ts`.
- **F11** — mobile READMEs, SDK, API auth description and changeset updated. — `tests/core/bookings.test.ts`.
- **F12** — real HTTP password sign-in → own profile/link → reschedule → new link → cancellation → revoked-session refusal is covered by `tests/core/bookings.test.ts`; device journey still pending.

## C10.26 — v2-deferred (§43.18) — C10.26

- **F01** — no schema changes. — `tests/core/customer-invoices.test.ts`.
- **F02** — authenticated `invoicing.customerInvoiceLink` reuses C5.25 ownership checks and returns only a payable invoice's browser capability; another contact, anonymous caller or unlinked owner is refused. — `tests/core/customer-invoices.test.ts`.
- **F03** — existing invoice, contact, payment and provider flow remain the source of truth. — `tests/core/customer-invoices.test.ts`.
- **F04** — list/detail loading, empty, failed room, stale read, unavailable payment, offline and browser-open failure states are implemented; physical-device interaction/accessibility proof remains, so this checkbox stays open. — `tests/core/customer-invoices.test.ts`.
- **F05** — HTTP/OpenAPI/SDK expose the query; capability retrieval is excluded from agent/MCP discovery. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — en/es/fr labels, currency exponents, business timezone, semantic colours and web return links; native screen-reader and light/dark inspection remain pending. — `tests/core/customer-invoices.test.ts`.
- **F07** — no app payment mutation, no session token in a URL, uncached invoice capabilities, same-origin browser handoff, and instance-bound app return links. Paid invoices produce no link. — `tests/core/customer-invoices.test.ts`.
- **F08** — customer invoice authorization/retirement tests, mobile contract/shell checks, currency rendering and browser return-link assertions. — `tests/core/customer-invoices.test.ts`.
- **F09** — no new jobs or storage; existing invoice privacy/backup/retention apply. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — manual providers show instructions rather than claiming payment; browser return and app foreground refresh always reread the ledger. — `tests/core/customer-invoices.test.ts`.
- **F11** — SDK, READMEs and changeset updated. — `tests/core/customer-invoices.test.ts`.
- **F12** — own session → invoice capability → anonymous browser invoice is service-tested; C5.25's browser journey checks return links in all three locales/both themes and on the receipt. Physical browser-to-app return still needs an installed native build. — `tests/core/customer-invoices.test.ts`.

## C10.27 — v2-deferred (§43.18) — C10.27

- **F01** — no schema or new services; the app is a client of the existing gallery and portal APIs. The contract still excludes owner-only `galleries.list` and `galleries.listSelections`. — `tests/core/client-galleries.test.ts`.
- **F02** — no schema or new services; the app is a client of the existing gallery and portal APIs. The contract still excludes owner-only `galleries.list` and `galleries.listSelections`. — `tests/core/client-galleries.test.ts`.
- **F03** — no schema or new services; the app is a client of the existing gallery and portal APIs. The contract still excludes owner-only `galleries.list` and `galleries.listSelections`. — `tests/core/client-galleries.test.ts`.
- **F04** — list and proofing screens have loading, empty, failed, offline and stale paths; expiry clears displayed photos while the screen stays open. Physical-device interaction and accessibility proof remains outstanding, so this checkbox stays open. — `tests/core/client-galleries.test.ts`.
- **F05** — no schema or new services; the app is a client of the existing gallery and portal APIs. The contract still excludes owner-only `galleries.list` and `galleries.listSelections`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — en/es/fr proofing labels and semantic colours; native screen-reader and light/dark inspection still required. — `tests/core/client-galleries.test.ts`.
- **F07** — 401/403/404 evict image bytes immediately; offline failures never renew the lease; sign-out cannot let a late image write refill the next account; proofing writes go through `writeThrough` and are never queued. — `tests/core/client-galleries.test.ts`.
- **F08** — focused mobile contract/shell/cache tests, Expo and package typechecks. — `tests/core/client-galleries.test.ts`.
- **F09** — no new jobs or storage; C10.30's vault holds the ciphertext. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — the website already has the room and proofing page. — `tests/core/client-galleries.test.ts`.
- **F11** — app/package READMEs and changeset `native-gallery-proofing.md`. — `tests/core/client-galleries.test.ts`.
- **F12** — lease expiry, denial eviction and refused offline writes are executable tests; a physical proofing journey still needs an installed native build. `TAB_ORDER` now includes invoices so that C10.26 tab is actually shown. — `tests/core/client-galleries.test.ts`.

## C10.28 — v2-deferred (§43.18) — C10.28

- **F01** — N/A — no schema change in this item.
- **F02** — customer reply is `authenticated` and ownership-checked; get is the existing query with a second audience. — `tests/core/mobile-app-shell.test.ts`.
- **F03** — contact/user linkage and `conversations.record` are reused. — `tests/core/mobile-app-shell.test.ts`.
- **F04** — loading/empty/failed/offline paths on the new screens; device interaction and accessibility proof remain outstanding, so this checkbox stays open. — `tests/core/mobile-app-shell.test.ts`.
- **F05** — HTTP/OpenAPI/SDK expose the mutation. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — en/es/fr labels and semantic colours; native screen-reader and light/dark inspection still required. — `tests/core/mobile-app-shell.test.ts`.
- **F07** — own-thread-only reply, no business `conversations.reply`, no email-footer unsubscribe, sign-out revokes a held device token, writes are live-only. — `tests/core/mobile-app-shell.test.ts`.
- **F08** — service/HTTP/client/shell tests. — `tests/core/mobile-app-shell.test.ts`.
- **F09** — N/A — no new storage or jobs — nothing new to model, expose or operate.
- **F10** — the website now has the same thread view. — `tests/core/mobile-app-shell.test.ts`.
- **F11** — app/package READMEs and changeset `customer-reply-and-account.md`. — `tests/core/mobile-app-shell.test.ts`.
- **F12** — HTTP customer reply and native 2FA client path are executable tests; a physical journey still needs an installed native build. — `tests/core/mobile-app-shell.test.ts`.

## C10.30 — v2-deferred (§43.18) — C10.30

- **F01** — no schema, service or permission changes; existing reads remain authoritative across web, HTTP and agent clients. — `tests/core/mobile-private-cache.test.ts`.
- **F02** — no schema, service or permission changes; existing reads remain authoritative across web, HTTP and agent clients. — `tests/core/mobile-private-cache.test.ts`.
- **F03** — no schema, service or permission changes; existing reads remain authoritative across web, HTTP and agent clients. — `tests/core/mobile-private-cache.test.ts`.
- **F04** — the existing native loading/stale/error states remain; private data is hidden while backgrounded and before an account/route transition can render an old result. Expiry clears it and triggers a fresh query. Uncached management links also follow session invalidation; the bookings profile uses the private lease so it does not block an offline cached list. Physical light/dark, screen-reader and foreground/cold-start checks remain pending. — `tests/core/mobile-private-cache.test.ts`.
- **F05** — no schema, service or permission changes; existing reads remain authoritative across web, HTTP and agent clients. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — the existing native loading/stale/error states remain; private data is hidden while backgrounded and before an account/route transition can render an old result. Expiry clears it and triggers a fresh query. Uncached management links also follow session invalidation; the bookings profile uses the private lease so it does not block an offline cached list. Physical light/dark, screen-reader and foreground/cold-start checks remain pending. — `tests/core/mobile-private-cache.test.ts`.
- **F07** — 401 invalidates the active session's entire cache; 403/404 evict the denied read. A late 401 from an old account cannot clear the new account. Failed requests never renew the private lease; cache failures never switch to plaintext. — `tests/core/mobile-private-cache.test.ts`.
- **F08** — `tests/core/mobile-private-cache.test.ts` covers exact expiry, encryption/tampering, denial bodies, delayed reads/writes, superseded keychain opens, cleanup failure and offline restart.
- **F09** — cache files are disposable, with no jobs or queued writes; public discovery may restore branding offline, but grants no extension to private read leases. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — the existing native loading/stale/error states remain; private data is hidden while backgrounded and before an account/route transition can render an old result. Expiry clears it and triggers a fresh query. Uncached management links also follow session invalidation; the bookings profile uses the private lease so it does not block an offline cached list. Physical light/dark, screen-reader and foreground/cold-start checks remain pending. — `tests/core/mobile-private-cache.test.ts`.
- **F11** — app/package READMEs and the changeset describe the policy. Local validation passed 219 required contract tests (25 files), 67 focused app/cache tests, native/root typechecks, the shared package build, lint after correcting a test-helper binding, and Android/iOS Hermes exports. PR #333 carries the implementation; the item remains open for the native-device evidence above. — `tests/core/mobile-private-cache.test.ts`.
- **F12** — `tests/core/mobile-private-cache.test.ts` covers exact expiry, encryption/tampering, denial bodies, delayed reads/writes, superseded keychain opens, cleanup failure and offline restart.

## C3.43 — v2-deferred (§43.18) — Isolate plugin code from core

- **F01** — `src/core/plugins/schema.ts`: v2-deferred (§43.18) — any isolation state a chosen design needs; MASTER §26 records sandboxing in-process JavaScript as a research problem, and no design is chosen yet.
- **F02** — `src/core/plugins/isolate.ts`: v2-deferred (§43.18) — today isolation is boot-time naming and disabling only.
- **F03** — `src/core/plugins/spine.ts`: v2-deferred (§43.18) — an isolated plugin still reaches the spine only through core services (§24 hard rules).
- **F04** — `app/(admin)/admin/plugins/page.tsx`: v2-deferred (§43.18) — the owner sees each plugin's isolation state.
- **F05** — `src/core/plugins/service.ts`: v2-deferred (§43.18) — isolation state reported by `plugins.get`.
- **F06** — `locales/en.json`: v2-deferred (§43.18) — isolation state copy.
- **F07** — `tests/core/plugins-lifecycle.test.ts`: v2-deferred (§43.18) — a hostile plugin cannot read core memory, secrets or the database outside its grants.
- **F08** — `tests/core/plugins-lifecycle.test.ts`: v2-deferred (§43.18) — isolation coverage once a design is chosen.
- **F09** — `src/core/plugins/isolate.ts`: v2-deferred (§43.18) — restart and failure handling for an isolated plugin process.
- **F10** — `deploy/performance-measurements.md`: v2-deferred (§43.18) — the §15.1 performance budgets still hold with isolation on.
- **F11** — `deploy/doc-claim-mapping.md`: strike S11 and MASTER §26 item 5 record it; deferred to v2 under §43.18 by owner decision 2026-11-05.
- **F12** — `tests/core/plugins-lifecycle.test.ts`: v2-deferred (§43.18) — an isolated plugin's service call through core, end to end.

## C1.08 — Build consent records, preference centre, data-access/export/

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0024_contact-privacy-rights.sql`; table invariants asserted in `tests/core/contact-privacy-rights.test.ts`, `tests/core/merge-completeness.test.ts`.
- **F02** — `tests/core/contact-privacy-rights.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/contact-privacy-rights.test.ts`, `tests/core/merge-completeness.test.ts` — spine wiring asserted (merge repoint + audit/timeline) for this item's records.
- **F04** — /admin/contacts/privacy access/export/erasure. — screen file `app/(admin)/admin/contacts/privacy/page.tsx`.
- **F05** — `contacts.createDataRequest`/`fulfillDataRequest`/`recordConsent` and `privacy.getMyProfile`/`createMyDataRequest`/`downloadMyDataRequestArtifact` at /api/v1/contacts.* and /api/v1/privacy.*; MCP `privacy_*`/`contacts_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/core/contact-privacy-rights.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/core/contact-privacy-rights.test.ts`, `tests/core/merge-completeness.test.ts` — the item's unit/service/database coverage.
- **F09** — operator runbook `deploy/privacy-rights.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/core/contact-privacy-rights.test.ts` is the composition proof.) #### Jobs, events, files, mail, and notifications

## C1.12 — Complete media support for video, audio and documents

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0029_closed_rockslide.sql`; table invariants asserted in `tests/core/media.test.ts`.
- **F02** — `tests/core/media.test.ts` — typed media service boundary: validation, quarantine, controlled downloads and refusal assertions against the live registry.
- **F03** — Physical operation ownership follows existing unified contacts. `src/core/media/writes/write-ownership.ts` records bounded pointer/hash merge witnesses; `write-privacy.ts` exports receipts and keeps original cleanup pending. New controls in `tests/core/media-write-recovery.test.ts` are in qualification.
- **F04** — /admin/media upload, trash, restore, purge (`app/(admin)/admin/media/page.tsx`) and /admin/media/recovery original-operation review (`app/(admin)/admin/media/recovery/page.tsx`). `tests/browser/media-storage-recovery.spec.ts` passes four local production-browser journeys: fresh verification, actual local absence, replacement multipart namespace refusal and keyboard confirmation; no live provider account acceptance is claimed.
- **F05** — `media.upload`/`beginUpload`/`completeUpload`/`abortUpload`/`trash`/`restore`/`purge` at /api/v1/media.* and /api/media/uploads; OpenAPI/SDK, MCP `media_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — `tests/browser/media-storage-recovery.spec.ts` checks the recovery screen in en/es/fr/ar at 320px in both themes, selected Axe WCAG rules, no horizontal overflow and Arabic RTL. Shared locale gates remain `tests/core/i18n-gate.test.ts` and `tests/core/locale-quality.test.ts`; this does not qualify every media surface.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/media.test.ts`.
- **F08** — `tests/core/media.test.ts` (46 tests: renditions, asset library, trash/restore/purge) + `tests/core/storage.test.ts` — the focused media/storage coverage the annotation counts.
- **F09** — operator runbook `deploy/media-lifecycle.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `media-lifecycle.md` named in §43.
- **F12** — changeset `media-lifecycle.md` landed with the rest of the spine. — `tests/core/media.test.ts`.

## C3.22 — Ship complete first-party WordPress REST/WXR and generic-site

- **F01** — `src/core/plugins/schema.ts` owns the existing import-run preview/checkpoint ledger; `db/migrations/0069_import_reader_privacy.sql` cleans legacy reader copies and enforces source review after uncertain erasure. Shared WordPress CMS records are qualified in `tests/core/wordpress-import-flow.test.ts`; nested levels/identities use `src/modules/cms/navigation-schema.ts` on existing section JSON.
- **F02** — `tests/core/import-crawl-flow.test.ts` covers stage lifecycle, caller permissions, unchanged-run CAS and retry; `tests/core/orchestration-permissions.test.ts` covers exact-verb phase authorization.
- **F03** — Shared service audit retains the original caller. Cached readers join the shared privacy/merge registry in `src/core/import/privacy.ts` and `tests/core/import-source-privacy.test.ts`; WordPress import resolves comment contacts through the shared spine; `tests/core/wordpress-import-flow.test.ts` covers composed records and rollback.
- **F04** — `app/(admin)/admin/imports/[id]/page.tsx` and `app/(admin)/admin/imports/ImportForms.tsx` read a public source or upload an export/ZIP, retaining explicit commit/reconcile/publish. Root conflicts accept the valid empty slug; archive reports list omitted files/media. The owner edits menu levels through `app/(admin)/admin/sections/[key]/SectionEditor.tsx`; translated warnings remain on the report. Full generic and hosted-builder parity remains partial.
- **F05** — `imports.previewFromUrl` joins existing `imports.*` on HTTP/MCP/SDK; private read/apply phases remain hidden. `tests/core/internal-services.test.ts`, `tests/core/sdk.test.ts`, `tests/core/api.test.ts`.
- **F06** — Public-source form labels/help in English, Spanish, French and Arabic. `tests/browser/import-nested-navigation.spec.ts` covers translated level controls, real owner save/audit, public nested lists, keyboard/bounds, both themes and private-target report warnings; `deploy/import-navigation.md` records limits. Unfinished source paths are not claimed.
- **F07** — `tests/core/import-crawl.test.ts` covers complete pagination, same-origin/robots, private/credentialed targets, encoding and byte/depth bounds; shared pinned transport enforces public DNS/IP and no redirects. `tests/core/orchestration-permissions.test.ts` covers identity, private phases, transactions and async lifetime. `tests/core/wordpress-import-flow.test.ts` covers draft/vetoed labels, original-nav ownership, owner copies and terminal replay; `tests/core/navigation-tree.test.ts` covers parent-preserving merge/removal.
- **F08** — `tests/core/importers.test.ts`, `tests/core/import-crawl.test.ts`, `tests/core/import-crawl-flow.test.ts`, `tests/core/wordpress-import-flow.test.ts`, `tests/core/wordpress-import-upload.test.ts`, `tests/core/navigation-tree.test.ts`, `tests/browser/import-nested-navigation.spec.ts`. Bounded ZIP and atomic media recovery: `tests/core/archive-import.test.ts`, `tests/core/archive-content.test.ts`, `tests/core/archive-import-flow.test.ts`, `tests/core/import-media-receipts.test.ts`, `tests/core/redirect-default-locale.test.ts`, `tests/browser/import-static-archive.spec.ts`.
- **F09** — `src/core/import/service.ts` retains import-run/media ownership and rollback; `tests/core/import-crawl-flow.test.ts` proves recovery ownership. Private source chunks enter the shared pending-object ledger before writes; durable deletion and the orphan sweep honor current retained-source ownership. `tests/core/import-source-object-cleanup.test.ts` covers provider failure, immutable retry, corruption and expiry. `deploy/import-source-storage.md` records the handoff and historical-inventory limit. Large-source resumption and full cross-target recovery remain open.
- **F10** — `app/(admin)/admin/imports/ImportForms.tsx` explains source URL, draft staging and limits; export upload remains available. `tests/browser/import-public-source.spec.ts` exercises owner creation and refusal in all four locales.
- **F11** — `MASTER.md` C3.22, `deploy/blog-wordpress-2026-11-07.md`, `deploy/import-navigation.md` and `deploy/static-archive-import.md` retain exact limits and unfinished criteria. Original ZIP cleanup/rebind and atomic Asset/receipt acceptance reuse the shared ownership ledger; this does not complete durable imports above the finite batch limits.
- **F12** — `tests/core/import-crawl-flow.test.ts` composes public REST discovery → draft → publish with original date → rollback. Generic content/media/SEO and feed dates compose through `tests/core/generic-import-flow.test.ts`; `tests/browser/import-generic-content.spec.ts` proves actual public redirects, fragment scrolling, translated source review and rollback. `deploy/generic-site-import.md` records finite limits and exact runs. Recorded HTTP fixtures are not live-source cutover acceptance.

Additional hosted media origins use the same run checkpoint and shared services,
with no new database or actor capability. `tests/core/import-approved-media.test.ts`
and `import-hosted-media-flow.test.ts` cover bounded exact origin approval,
unchanged page origin, stale/expanded snapshot refusal, fresh per-CDN robots,
actual typed assets and independent permission/receipt checks.
`tests/browser/import-hosted-media.spec.ts` covers the translated owner field,
320px bounds, both-theme Axe, keyboard, staging and truthful cancellation in all
four locales. `deploy/hosted-source-media.md` retains the actual-provider and
larger-source acceptance limits.

## C3.28 — Actual new Replit and Lovable launch acceptance

- **F01** — `deploy/agent-launch.md`: Pending — prove each business uses its own actual provider database and storage; no new multi-tenant model is authorized.
- **F02** — `deploy/agent-launch.md`: Pending — run each platform's real provisioning/deployment workflow with the owner after the C1.39/C3.27 tooling lands.
- **F03** — `deploy/agent-launch.md`: Pending — validate runtime service/worker readiness, storage delivery and backup/recovery on the actual targets.
- **F04** — `deploy/agent-launch.md`: Pending — owner claims the final HTTPS origin, completes passkey/recovery setup and reaches the working admin.
- **F05** — `deploy/agent-launch.md`: Pending — Replit Agent and Lovable must actually discover permitted MCP tools and execute a task in their own clients.
- **F06** — `deploy/agent-launch.md`: Pending — verify provider-facing prompts/configuration and the intended published site experience with the owner.
- **F07** — `deploy/agent-launch.md`: Pending — prove forbidden operations and credential isolation on the actual platforms, including server-side runtime integration if a Lovable app uses it.
- **F08** — `deploy/agent-launch.md`: Pending — verify the final owner and site surfaces on the deployed origins.
- **F09** — `deploy/agent-launch.md`: Pending — record provider-specific restart, secret persistence, backup/recovery and revocation evidence.
- **F10** — `deploy/agent-launch.md`: Pending — validate actual platform account/connector compatibility; local browser/CLI testing is not that evidence.
- **F11** — `deploy/agent-launch.md`: `MASTER.md` §43 C3.28 remains unchecked until both launches and their evidence are complete.
- **F12** — `deploy/agent-launch.md`: Pending — execute the end-to-end scenarios in `deploy/agent-launch.md` with the owner. No live platform success is claimed by this implementation.


## C3.29 — Keep living screenshots of every screen

- **F01** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F02** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F03** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F04** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F05** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F06** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F07** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F08** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F09** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F10** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F11** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).
- **F12** — `.github/workflows/screenshots.yml`: Partial (2026-10-16) — capture and branch publication are proven in CI on every push to main; the gallery publisher (`scripts/screenshots-gallery.mjs` + the workflow's `gallery` job) is proven end to end against a local instance (upload, dedup, publish, media-pipeline render, retire). Remaining: one live freeholder.ai run after the owner adds the scoped credential (`deploy/screenshots-gallery.md`).

## C3.31 — Offer Paradise Modern as one more transactional and bulk mail adapter

Legacy retention increment (2026-11-11): `deploy/mail-record-retention.md` and
`tests/core/mail-record-retention.test.ts` cover policy kinds, private receipts,
active blocks, ownership review, merge/undo, holds after anonymization, pending
physical outcomes, linked staff copies, retained minimal exports and old-writer
snapshot fences. Final actual-main composition passed 97 actual controls across
eight suites (including both system-refusal controls), no database skips,
SDK 8/audit 7 and full fast 373 plus one documented exclusion. Production scrub
passed 20,330 files / 242,435,915 bytes; four fresh-database locale 320px review
browsers passed in both themes with keyboard, Axe, bounds and service/audit checks.
Address generations, current supporting facts and original pending receipts
remain distinct; a completed replay cannot act on a new holder.
Protected [PR #672](https://github.com/CampDenman/freeholder/pull/672) merged
at `4039dfe6` after [its merge group](https://github.com/CampDenman/freeholder/actions/runs/43103837092)
passed. The required
transactional/SMTP physical-dispatch recovery, live-provider acceptance and
independent human review stay open before stable.

Physical-worker increment (2026-11-11, final qualification):
`deploy/mail-dispatch-recovery.md`, `tests/core/mail-dispatch-*.test.ts` and
the SMTP protocol/wire tests cover frozen original routes, physical admission,
no uncertain resend, fresh-human original-provider/stopped-caller evidence,
retained positive replies after failed local apply, holds and populated
prior-writer fences. Final actual-main targeted native 19 completed across one
fixture-only retry; the distinct observed-reply recovery case and live SDK 8
passed. Full fast 380 plus one documented exclusion and production scrub
20,353 files / 242,882,917 bytes passed. Four fresh-database owner journeys
passed in en/es/fr/ar at 320px in both themes, with keyboard, Axe, bounds,
private receipt omission and both unknown/retry and retained-positive flows.
English light and Arabic dark screenshots were inspected. Protected checks
remain required. A caller witness does not certify every HTTP operation
inside a carrier consent/retry protocol, nor live carrier acceptance.

- **F01** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F02** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F03** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F04** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F05** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F06** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F07** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F08** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F09** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F10** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F11** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.
- **F12** — `tests/core/paradise-mail.test.ts`: Pending — adapter wire shape, permission declaration, refusals before any request, consent recording, withdrawal mirror and sender verification are covered with mocked HTTP, and the delivery worker's declared basis plus the widened `db/migrations/0057_paradise_mail_provider.sql` constraint by `tests/core/mail-service.test.ts`; a live send of each kind against the provider has not been run.

## C3.32 — Add a measurement-provider category

- **F01** — N/A — no schema change: measurement keeps nothing in Freeholder's database; the conversion reads an accepted submission after commit (`src/modules/forms/conversion.ts`) and stores no address, browser or click ID.
- **F02** — `src/modules/analytics/measurement.ts` — `leadConversionTask` plans one conversion from a committed submission outside any service transaction; covered in `tests/core/measurement-provider.test.ts` and `tests/core/measurement-form-action.test.ts`.
- **F03** — N/A — measurement writes nothing to the contact spine; it reads the accepted submission's email and phone only to hash them for one conversion.
- **F04** — `app/(public)/AnalyticsConsentControl.tsx` — the privacy choice names the provider and lists what is sent, with an explicit allow; `tests/core/analytics-consent.test.ts` covers the markup and its accessibility gate.
- **F05** — N/A — visitor consent is a browser choice, not an API action; operators choose the provider by environment (`.env.example`, `deploy/paradise-modern.md`), like every other adapter.
- **F06** — `locales/en.json`, `locales/es.json`, `locales/fr.json`, `locales/ar.json` — `analytics.consent.allowWithMeasurement` and `analytics.consent.measurementExplanation`; `tests/core/locale-quality.test.ts`.
- **F07** — `tests/core/measurement-provider.test.ts`: Pending — explicit-allow gating, disabled policy, playground refusal, excluded private and payment pages (locale prefixes included), CSP edge origin only when allowed and never on admin, email and phone sent only as SHA-256 hashes. No real-browser run against a live edge host yet.
- **F08** — `tests/core/measurement-provider.test.ts`: Pending — the provider is faked at `setParadiseFetchForTests` for the conversion endpoint and its request body. No real-browser run against a live edge host yet.
- **F09** — N/A — no data is kept to export, back up or erase: Freeholder stores none of what it forwards, and the setting is listed in `src/core/portability/ownership-export.mjs`.
- **F10** — `app/(public)/form-actions.ts` — the conversion runs with `after()`, once the visitor's response is sent, and planning it can never delay or fail the enquiry; `tests/core/measurement-form-action.test.ts`.
- **F11** — `deploy/paradise-modern.md`, `deploy/analytics-governance.md`, `deploy/content-security-policy.md`, changeset `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/core/measurement-provider.test.ts` composes consent → layout scripts → CSP → form submission → hashed lead conversion; `tests/core/measurement-form-action.test.ts` composes the form action's wiring.

## C3.33 — Add a form-screening category

- **F01** — N/A — no schema change: the seal travels with the request and a screening outcome lands in the existing `form_submissions.spam_reasons` (`src/modules/forms/schema.ts`).
- **F02** — `src/modules/forms/service.ts` — `forms.submit` takes the optional sealed `screening` input and only adds a reason; covered in `tests/core/form-screening-lead-sink.test.ts` (blocked, allowed, trap reasons kept, unchecked).
- **F03** — N/A — screening never touches the contact spine: a quarantined submission creates no contact (`forms.submit` already skips `contacts.resolve` for suspected spam), and an allowed one takes the unchanged path.
- **F04** — `src/modules/forms/block.tsx` — `ProviderNotice` under every site form names the provider, what is sent and why; quarantined submissions surface in the existing review queue (`app/(admin)/admin/forms/[id]/page.tsx`). Render covered in `tests/core/form-screening-lead-sink.test.ts`.
- **F05** — `src/modules/forms/screening.ts` — an anonymous `forms.submit` through the public API or MCP carries no seal and is held as unchecked while screening is on; API keys, agents and signed-in callers are exempt; traps and the per-form rate limit apply to all; documented in `deploy/paradise-modern.md`; covered in `tests/core/form-screening-lead-sink.test.ts`.
- **F06** — `locales/en.json`, `locales/es.json`, `locales/fr.json`, `locales/ar.json` — `forms.public.notice.screening` in all four catalogs; `tests/core/locale-quality.test.ts`.
- **F07** — `tests/core/form-screening-lead-sink.test.ts`: Pending — HMAC seal bound to form and answers, expiry, no seal without `SESSION_SECRET` (fail closed), traps and a per-client budget before any provider call, add-only reasons, request body limited to form reference, client IP and multi-line text, playground refusal; `tests/core/long-running-service-boundary.test.ts` keeps the calls out of transactions. No live assessment against the provider yet.
- **F08** — `tests/core/form-screening-lead-sink.test.ts`: Pending — the provider is faked at `setParadiseFetchForTests` (allow, block, 503, malformed, unreachable); `tests/core/form-intake-screening.test.ts` covers the intake path. No live assessment against the provider yet.
- **F09** — N/A — screening keeps no state of its own: the per-client budget is an ordinary expiring `rate_limit_counters` row, and outcomes live in submissions the existing export and erasure already cover.
- **F10** — `src/adapters/form-screening/paradise.ts` — one call per anonymous site-form submission, a 4-second limit, skipped entirely when the traps fire or the client is over budget; asserted in `tests/core/form-screening-lead-sink.test.ts`.
- **F11** — `deploy/paradise-modern.md` (what is sent, why, fail-closed rules), `.env.example`, changeset `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/core/form-screening-lead-sink.test.ts` composes site form seal → `forms.submit` → quarantine queue and `forms.submitted` provenance; `tests/core/form-intake-screening.test.ts` composes the intake form with the same seal.

## C3.34 — Add a lead-sink category

- **F01** — N/A — no schema change: copies are outbox deliveries on the existing `forms.submitted` event (`src/core/events/schema.ts`), and the submission row is unchanged.
- **F02** — `src/modules/forms/lead-sink.ts` — core's `forms.submitted` listener `onFormSubmittedLeadSink` (`src/core/services.ts`); covered in `tests/core/form-screening-lead-sink.test.ts`.
- **F03** — N/A — the lead sink reads an accepted submission after commit and writes nothing to the contact spine; the contact was already resolved by `forms.submit`.
- **F04** — `src/modules/forms/block.tsx` — `ProviderNotice` lists what is copied and to whom; failed copies surface as dead letters on `app/(admin)/admin/jobs/outbox/page.tsx` for replay. Render covered in `tests/core/form-screening-lead-sink.test.ts`.
- **F05** — `src/modules/forms/service.ts` — `forms.submitted` carries `fromSiteForm`; API, MCP and owner entries are never copied; covered in `tests/core/form-screening-lead-sink.test.ts`.
- **F06** — `locales/en.json`, `locales/es.json`, `locales/fr.json`, `locales/ar.json` — `forms.public.notice.leadSink` in all four catalogs; `tests/core/locale-quality.test.ts`.
- **F07** — `tests/core/form-screening-lead-sink.test.ts`: Pending — separate switch, off by default; only accepted, site-form-sealed submissions; every failure throws with no visitor answer in the message; playground refusal. No live lead copy against the provider yet.
- **F08** — `tests/core/form-screening-lead-sink.test.ts`: Pending — the provider is faked at `setParadiseFetchForTests` (accept, 400, 503). No live lead copy against the provider yet.
- **F09** — `src/core/events/outbox.ts` — a failed copy retries with backoff and then dead-letters for 90 days, replayable from Jobs → Outbox; the submission itself is always kept in Freeholder.
- **F10** — N/A — the copy runs in the outbox worker after commit, never on the visitor's request; one HTTP call per accepted site-form submission.
- **F11** — `deploy/paradise-modern.md` (what is copied, why, failure handling), `.env.example`, changeset `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/core/form-screening-lead-sink.test.ts` composes site form seal → `forms.submit` → `forms.submitted` → `copySubmissionToLeadSink` → provider request.

## C3.35 — Ship a launch template and a private preview mode

- **F01** — N/A — no schema change: a launch spec writes through existing services (business profile, design tokens, forms, CMS pages and chrome), and private preview keeps no state beyond a signed cookie.
- **F02** — `src/modules/seed/launch.ts` — `launch.install` validates the spec, refuses a site with pages and installs in one transaction; covered in `tests/core/launch-template.test.ts`.
- **F03** — `src/modules/seed/launch.ts` — the offer-request, contact and call-request forms submit through `forms.submit`, which resolves the person onto the contact spine; covered in `tests/core/launch-template.test.ts`.
- **F04** — N/A — no new admin screen: the installed pages, forms and submissions are edited and reviewed in the existing CMS and forms screens; the gate's refusal page is `PREVIEW_REQUIRED_HTML` in `src/core/preview/private-preview.ts`.
- **F05** — `proxy.ts` — without a current signed cookie every public path answers 401, while admin, sign-in, setup and health stay open and an API request carrying its own `Authorization` is left to the API; covered in `tests/core/private-preview.test.ts`.
- **F06** — N/A — page copy comes from the spec in the business's own words; the refusal page is a fixed operator notice with no business content.
- **F07** — `tests/core/private-preview.test.ts`: Pending — tampered, expired, other-key and over-30-day tokens refused, same-site landing only, HttpOnly cookie, noindex on every response, robots disallow, sitemap refused. No hosted preview checked yet.
- **F08** — `tests/core/launch-template.test.ts`: Pending — §5 shape of the installed pages, required status copy, reserved slugs refused, install on real PostgreSQL. No hosted preview checked yet.
- **F09** — N/A — a launched site is an ordinary site: its pages, forms and submissions are covered by the existing export and erasure.
- **F10** — `src/core/preview/private-preview.ts` — the gate is one synchronous HMAC per request at the edge; installing is one transaction at boot.
- **F11** — `deploy/launch-template.md`, `.env.example`, `seed/launch/example.json`, changeset `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/core/launch-template.test.ts` composes spec → `launch.install` → published pages → `forms.submit`; `tests/core/private-preview.test.ts` composes operator link (`scripts/preview-link.mjs`) → proxy exchange → cookie → served page.

## C3.36 — Preview mail

- **F01** — `db/migrations/0060_mail_preview_outbox.sql` — `mail_deliveries.status` widens to `held` (re-added `NOT VALID`, then validated) and gains a nullable `hold_reason` (`recipient`, `cap`, `no_adapter`); additive, so the previous release still reads every pre-existing row (`src/core/mail/schema.ts`).
- **F02** — `src/core/mail/service.ts` — `sendMail` asks `previewMailHold` (`src/core/mail/preview.ts`) inside the staging transaction and stages a held message without a delivery job; `assertMailReady` passes transactional mail and refuses bulk on a preview; `deliverQueuedMail` never touches a held row; covered in `tests/core/preview-mail.test.ts`.
- **F03** — `src/core/mail/preview.ts` — "may receive preview mail" reads the contact spine (`contacts.email`), never a mail-private list of customers; `portal.requestSignIn` still resolves the customer through `contacts.resolve` before the link is staged; covered in `tests/core/preview-mail.test.ts`.
- **F04** — `app/(admin)/admin/mail/page.tsx` — the preview outbox lists held messages with their reason, the cap and the allow-list, and `app/(admin)/admin/mail/HeldMailReader.tsx` opens one on request (plain text, links clickable); linked from Settings while the site is a preview (`app/(admin)/admin/settings/page.tsx`). Light/dark tokens only.
- **F05** — `src/core/mail/preview.ts` — `mail.listHeld` needs mail view, `mail.openHeld` needs mail manage, writes an audit row, and is `agentCallable: false`, so no API key or MCP client can read a held sign-in link; anonymous and customer actors are refused; covered in `tests/core/preview-mail.test.ts`.
- **F06** — `locales/en.json`, `locales/es.json`, `locales/fr.json`, `locales/ar.json` — `mail.preview.*` and `mail.delivery.held` in all four catalogs; `tests/core/locale-quality.test.ts`.
- **F07** — `tests/core/preview-mail.test.ts`: Pending — allowed (owner allow-list, contact) versus held (stranger) recipients, the rolling cap, held while no adapter delivers, held messages never queued or lost, owner-only reading, bulk refused, behaviour unchanged without `FREEHOLDER_PREVIEW_KEY`. No sign-in link delivered on a hosted preview yet.
- **F08** — `tests/core/preview-mail.test.ts`: Pending — the delivering route is SMTP to an unresolvable host and no delivery job runs, so no provider is contacted. No live delivery through Paradise Modern on a hosted preview yet.
- **F09** — `src/core/mail/service.ts` — a held body lives only in the encrypted `mail_outbox` and `pruneExpiredMailOutbox` removes it after 30 days, keeping the held row (`readable: false`); covered in `tests/core/preview-mail.test.ts`.
- **F10** — `src/core/mail/preview.ts` — one indexed contact lookup and one counted query under a transaction-scoped advisory lock per preview message; nothing runs when `FREEHOLDER_PREVIEW_KEY` is unset.
- **F11** — `deploy/launch-template.md` ("Preview mail"), `.env.example`, changeset `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/core/preview-mail.test.ts` composes anonymous `portal.requestSignIn` → `requestCustomerMagicLink` → `sendMail` (held) → `mail.listHeld` → audited `mail.openHeld` returning the sign-in link.

## C3.37 — Service intake and delivery

- **F01** — `db/migrations/0058_service_intake_delivery.sql` — nullable `forms.intake` (jsonb) and `projects.delivery_note`; one project per submission is held by the existing `project_links` `form_submission` link plus a per-submission advisory lock in `projects.openFromIntake`.
- **F02** — `src/modules/projects/service.ts` — `projects.openFromIntake` (system-only, idempotent per submission) and `projects.deliver` (typed input/output, contact and status refusals, one transaction, replay without side effects); covered in `tests/core/service-intake-delivery.test.ts`.
- **F03** — `src/modules/forms/service.ts` — an intake opens its project only after `contacts.resolve` has put the sender on the spine, for accepted submissions only; `projects.deliver` writes the timeline (`project.completed`, `project.delivered`), the outbox events and a contact notification; covered in `tests/core/service-intake-delivery.test.ts`.
- **F04** — `src/modules/projects/portal.ts` — the customer's New, In progress and Delivered view with the delivery note and download links; owner Deliver and Start work on `app/(admin)/admin/projects/[id]/page.tsx`, intake title in `app/(admin)/admin/forms/FieldBuilder.tsx`.
- **F05** — `packages/sdk/src/generated.ts` — `projects.deliver` is in the generated SDK, OpenAPI and MCP catalog with the same scoped permission; an agent needs the `projects.deliver` scope (`tests/core/service-intake-delivery.test.ts`).
- **F06** — `locales/en.json` — `portal.project.*`, `projects.deliver.*`, `notifications.projectDelivered.*` and the builder's intake copy in all four catalogs; colours are semantic tokens only.
- **F07** — `tests/core/service-intake-delivery.test.ts`: Pending — spam opens nothing, a rescue opens once, another customer cannot download or open the project, customers, anonymous callers and unscoped agents are refused, a reassigned or contactless project is refused. No hosted preview checked yet.
- **F08** — `tests/core/service-intake-delivery.test.ts`: Pending — intake, spam, idempotency, portal labels, delivery and download, permission refusals and the launch template on real PostgreSQL. No browser run on a hosted preview yet.
- **F09** — N/A — projects, documents and notifications keep their existing export, erasure (the delivery note is cleared with the other client fields) and merge repointing; no new job.
- **F10** — `src/modules/seed/launch.ts` — a launched site's offer request is an intake by default, so the working flow needs no setup.
- **F11** — `deploy/launch-template.md` (intake and delivery section), changeset `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/core/service-intake-delivery.test.ts` composes `launch.install` → `forms.submit` → project → `projects.update` → `projects.deliver` → portal record → `documents.myDownload`.

## C3.38 — File fields in forms

- **F01** — `db/migrations/0059_form_submission_files.sql` — `form_submission_files` links a submission and field to the private asset; the unique asset index refuses reuse and the (submission, field) index keeps one file per question; schema in `src/modules/forms/schema.ts`.
- **F02** — `src/modules/forms/service.ts` — `forms.submit` checks each file answer (own form upload, ready and cleared, sniffed kind in `accept`, within `maxMb`, unattached) inside its transaction with the assets locked; `forms.openSubmissionFile` and `forms.listSubmissionFiles` are staff-scoped; field configs are refused by `fieldsSchema` in `src/modules/forms/fields.ts`; covered in `tests/modules/form-file-fields.test.ts`.
- **F03** — `src/modules/forms/service.ts` — the submission resolves its contact as before (or, with no email question, the signed-in customer's own contact), so the file reaches the timeline, conversation and merge through its submission; no new contact column.
- **F04** — `src/modules/forms/block.tsx` and `src/modules/forms/FileField.tsx` — the public question with upload progress, failure, remove and "Sign in to upload" states; `app/(admin)/admin/forms/[id]/page.tsx` and `app/(admin)/admin/projects/[id]/page.tsx` link each file through the original submission; `app/(admin)/admin/forms/files/[id]/route.ts` serves it to staff; the builder sets accepted kinds and the limit in `app/(admin)/admin/forms/FieldBuilder.tsx`.
- **F05** — `src/core/media/service.ts` — the existing resumable upload API takes `provenance.purpose: "form"`, so HTTP, SDK (`packages/sdk/src/generated.ts`) and MCP callers upload and submit through the same services and permissions as the form. `projects.get` composes `forms.listSubmissionFiles` only with the caller's own read authority; its additional `intakeFiles` projection has the same contract on every transport.
- **F06** — `locales/en.json` — every new string in en, fr, es and ar; the file input is labelled, its limits and status are announced through `aria-describedby` and a polite live region, and validity messages use the browser's own constraint validation; colours are existing semantic tokens. `tests/browser/intake-project-files.spec.ts` checks keyboard access and Axe in both themes on the project; browser accessibility on a hosted preview remains pending.
- **F07** — `tests/modules/form-file-fields.test.ts`: anonymous answers, other people's and library uploads, wrong sniffed kind, oversize and reuse refused; form uploads private from creation and unreadable to the public; project-only agents cannot see intake files, and other-contact links and erasure do not expose them. No hosted preview checked yet.
- **F08** — `tests/modules/form-file-fields.test.ts`: field config validation, accepted upload, wrong type, oversize, anonymous, another user's asset, scoped project reads, owner-only open and export on real PostgreSQL. `tests/browser/intake-project-files.spec.ts` qualifies the production build's owner view and private download; browser E2E against a hosted preview remains open.
- **F09** — `src/modules/forms/service.ts` — the `forms.submissions` privacy source covers `form_submission_files`: export lists each file's facts, erasure trashes the asset for immediate purge and removes the link; covered in `tests/modules/form-file-fields.test.ts`.
- **F10** — N/A — no setup step: a file question is added in the existing form builder, and a form without one behaves exactly as before.
- **F11** — `deploy/media-lifecycle.md` (limits, sign-in, privacy, owner/project access), changesets `CHANGELOG.md` (`scripts/generate-changelog.mjs`) and `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/modules/form-file-fields.test.ts` composes customer upload (`media.upload`) → `forms.submit` → project intake files → staff `forms.openSubmissionFile` → `forms.submissions` export and erasure. `tests/browser/intake-project-files.spec.ts` checks the owner link/download, anonymous refusal, quarantine and both themes.

## C3.39 — Launch spec version 2 for a working preview

- **F01** — N/A — no schema change: a version 2 spec writes through existing services (forms with the C3.37 intake and C3.38 file fields, CMS pages and chrome).
- **F02** — `src/modules/seed/launch.ts` — `launchSpecSchema` takes version 1 or 2; a version 2 spec must state accounts, intake and payments, and version 1 must not; covered in `tests/core/launch-template.test.ts`.
- **F03** — `src/modules/seed/launch.ts` — the onboarding form asks for name and email first and is an intake, so `forms.submit` resolves the contact and opens their project.
- **F04** — N/A — no new admin screen: the onboarding form, its submissions and the projects it opens use the existing forms, projects and portal screens.
- **F05** — `src/modules/seed/launch.ts` — file questions inherit C3.38's signed-in-only uploads; `/start` sends visitors to sign in first.
- **F06** — N/A — page copy comes from the spec in the business's own words.
- **F07** — `tests/core/launch-template.test.ts`: Pending — version rules, file and choice question checks, the payment note only on the payment step. No hosted preview checked yet.
- **F08** — `tests/core/launch-template.test.ts`: Pending — installing a version 2 spec on real PostgreSQL opens the onboarding intake. No hosted preview checked yet.
- **F09** — N/A — a launched site's records are ordinary forms, projects and documents, covered by the existing export and erasure.
- **F10** — N/A — installing is one transaction at boot; nothing runs per request.
- **F11** — `deploy/launch-template.md`, `seed/launch/example-v2.json`, changeset `CHANGELOG.md` (`scripts/generate-changelog.mjs`).
- **F12** — `tests/core/launch-template.test.ts` composes a version 2 spec → `launch.install` → `/start` page and onboarding intake form.

## C3.44 — WordPress-easy manual install on any host, native first, Docker optional

- **F01** — N/A — no schema change; media rows are unchanged and local-disk objects keep their storage keys as paths.
- **F02** — `src/adapters/storage/local-mode.ts`: one rule for the persistent local-disk mode, used by `src/adapters/storage/local.ts`, Doctor and the update screen and preflight; `tests/core/local-storage-mode.test.ts`, `tests/core/storage.test.ts`.
- **F03** — N/A — no contact or money record; media stays behind `authorizeObjectDelivery` in `app/media/[...key]/route.ts`.
- **F04** — N/A as a new screen — Doctor and `/admin/updates` report the storage mode; the operator surface is `deploy/linux/freeholder` (`status`, `backup`, `restore`, `update`, `rollback`, `domain`, `claim-link`).
- **F05** — `deploy/linux/install.sh`, `deploy/linux/freeholder` and `deploy/docker-selfhost/selfhost.sh` are the operator interfaces; no service change.
- **F06** — N/A — operator shell output in English; no product copy changed.
- **F07** — `tests/core/linux-install.test.ts` covers checksum-before-unpack, private secrets, safety backup before restore, and rollback of release and database after a failed update.
- **F08** — `.github/workflows/release-tarballs.yml` installs each tarball with `install.sh` on x64 and arm64 runners against real PostgreSQL, then backs up and restores it; `tests/core/deploy-recipe.test.ts` pins the Docker volume and backup service.
- **F09** — `deploy/linux/README.md` and `deploy/docker-selfhost/README.md`: nightly database and media backups with checksums, restore into a scratch database, the replaced database kept, and offsite copies.
- **F10** — N/A — local reads go through the existing `/media` route; no new per-request work.
- **F11** — `GETTING_STARTED.md`, `AGENTS.md`, `deploy/README.md`, `deploy/linux/README.md`; changeset `native-linux-install.md`.
- **F12** — `.github/workflows/release-tarballs.yml`: Pending — a release carrying the tarballs, then the documented steps on a fresh server (HTTPS, claim, publish, backup, restore).

## C3.45 — Managed PM-hosted preview assistant

- **F01** — N/A — no new Freeholder table; existing assistant settings/turns and canonical chat messages remain authoritative. PM owns the separate backend migration.
- **F02** — `src/modules/assistant/preview.ts`, `src/modules/assistant/service.ts`, `src/adapters/paradise/assistant.ts`; visitor binding, owner permission and budget behavior in `tests/modules/preview-assistant.test.ts`.
- **F03** — `src/modules/assistant/service.ts`, `src/modules/assistant/preview.ts`: text and explicitly browser-observed captions use existing conversation messages; actual managed list-price receipts settle the assistant turn meter. No invoice or consent is created by captions.
- **F04** — `app/(admin)/admin/assistant/page.tsx`, `src/modules/cms/blocks/PreviewAssistantCall.tsx`; Pending — real approved media and owner-control acceptance.
- **F05** — Registered `assistant.previewCall`, `assistant.managedDetails`, `assistant.syncManagedSettings`; HTTP uses the same service objects. `tests/core/registry-completeness.test.ts`, `tests/core/sdk.test.ts`.
- **F06** — Four shipped locales, `tests/core/i18n-gate.test.ts`, `tests/core/locale-quality.test.ts`; Pending — dedicated keyboard/axe proof of the call widget.
- **F07** — `tests/modules/preview-assistant.test.ts`: cross-visitor cookie binding, off/End, exact origins, unknown-charge holds and concurrent budget claims. No chatbot age gate.
- **F08** — `tests/modules/preview-assistant.test.ts`, existing `tests/modules/assistant.test.ts`, `tests/core/launch-template.test.ts`; native PostgreSQL and pinned shared transport/codec hashes.
- **F09** — `src/core/messaging/chat.ts`, `src/modules/assistant/preview.ts`: existing messaging privacy/retention spine applies; no separate transcript store. Pending — real call lifecycle and full product export/erase acceptance.
- **F10** — `deploy/managed-preview-assistant.md`; scoped server-side integration and explicit text fallback. No unrelated page opens worker origins.
- **F11** — `MASTER.md` C3.45 and `CHANGELOG.md` (`scripts/generate-changelog.mjs`); coordinated backend/consumer release order is documented.
- **F12** — `deploy/managed-preview-assistant.md`: Pending — protected exact-head CI, deployed compatible consumer/backend, text fallback, owner controls, approved media readiness, ordinary End, worker stop and one settlement. Sienna listening/asset clearance is still required.
## C3.46 — SEO-safe WordPress migration

- **F01** — Additive blog and reader-comment schema: `db/migrations/0061_blog_structure.sql`, `db/migrations/0062_blog_reader_comments.sql`.
- **F02** — Shared typed services: `src/modules/cms/blog-service.ts`, `src/modules/cms/blog-comments.ts`; refusal and published-only checks in `tests/core/blog-structure-comments.test.ts`.
- **F03** — Contact resolution, merge/undo, export and erasure: `src/modules/cms/blog-comments.ts`, `tests/core/blog-structure-comments.test.ts`; author contact details stay private.
- **F04** — Owner blog, taxonomy, author and moderation screens: `app/(admin)/admin/blog/page.tsx`, `app/(admin)/admin/blog/[kind]/page.tsx`, `app/(admin)/admin/blog/comments/page.tsx`.
- **F05** — Registry HTTP/MCP projections and generated SDK: `src/modules/cms/service.ts`, `packages/sdk/src/generated.ts`.
- **F06** — Four locale catalogs and semantic tokens: `locales/en.json`, `locales/fr.json`, `locales/es.json`, `locales/ar.json`; browser acceptance remains pending in `deploy/blog-wordpress-2026-11-07.md`.
- **F07** — Public email exclusion, moderated publication, honeypot, closed comments, contact merge and erasure: `tests/core/blog-structure-comments.test.ts`.
- **F08** — Migration/rollback regressions: `tests/core/wordpress-import-flow.test.ts`; parser regressions: `tests/core/wordpress-import.test.ts`; redirect projection: `tests/core/legacy-redirect-proxy.test.ts`.
- **F09** — Explicit operational limits, source crawl and cutover review: `deploy/blog-wordpress-2026-11-07.md`.
- **F10** — Bounded redirect lookup, no cookie forwarding and outage fallback: `src/core/seo/legacy-proxy.ts`, `tests/core/legacy-redirect-proxy.test.ts`; scale acceptance remains pending.
- **F11** — Release notes and qualified claims: `CHANGELOG.md` (`scripts/generate-changelog.mjs`), `deploy/blog-wordpress-2026-11-07.md`.
- **F12** — Partial software evidence: `tests/core/wordpress-import-flow.test.ts`, `tests/core/blog-structure-comments.test.ts`; deployment and source URL acceptance remain open in `deploy/blog-wordpress-2026-11-07.md`.

## C3.47 — Durable large-source import phases

- **F01** — `db/migrations/0073_import_source_graph.sql` normalizes source identities, entry ranges, bounded batches and shared file receipts. `tests/core/import-source-upgrade.test.ts` preserves populated ordinary previews/manifests through 72→73 and proves guarded root/child writer refusal. The opt-in `tests/fixtures/import-old-image.probe.ts` additionally passed against an actual older production artifact; its exact scope is recorded in `deploy/import-source-graph.md`.
- **F02** — `src/core/import/source-graph.ts`, `src/core/import/graph-batches.ts` and `src/core/import/graph-lifecycle.ts` reuse ordinary import/CMS services with static private parent phases and fresh current caller checks.
- **F03** — `src/core/import/privacy.ts` invalidates unfinished old source graphs during reader erasure. `tests/core/import-resumption-privacy.test.ts` proves late-result refusal and named raw-source holds through rollback. Historical reader-address ownership remains required under C2.29.
- **F04** — `app/(admin)/admin/imports/GraphImportControls.tsx` exposes pause, explicit continuation, reviewed conflicts and identical-source restore; `app/(admin)/admin/imports/[id]/page.tsx` renders bounded source/file windows. The actual 501-page owner journey passed in all four locales.
- **F05** — `src/core/import/graph-query.ts` adds a typed bounded public query alongside existing registry import operations. `src/core/import/graph-version.ts` binds mutations to the observed generation/source/plan revision; `packages/sdk/src/generated.ts` was regenerated through all eight live SDK controls on the composed schema.
- **F06** — `locales/en.json`, `locales/es.json`, `locales/fr.json` and `locales/ar.json` contain the saved-import labels. `tests/browser/import-source-resumption.spec.ts` passed all four locales at 320px with keyboard, Arabic RTL and both-theme Axe/overflow checks.
- **F07** — `tests/core/import-resumption-flow.test.ts`, `tests/core/import-resumption-media.test.ts` and `tests/core/import-authority-telemetry.test.ts` cover original key identity, revocation/expiry/scope fences, immutable manifests, resource bounds and shared receipt ownership. The native evidence and unfinished cases are recorded in `deploy/import-source-graph.md`.
- **F08** — `tests/core/wxr-index.test.ts`, `tests/core/wxr-source-offsets.test.ts`, `tests/core/import-resumption-flow.test.ts`, `tests/core/import-resumption-media.test.ts` and `tests/core/import-resumption-privacy.test.ts` exercise bounded parsing, independent processes, recovery and reversal. Corrected ownership and populated-upgrade controls pass on the composed schema, alongside 380 static contracts; exact results and earlier failures are recorded in `deploy/import-source-graph.md`. Protected qualification remains required.
- **F09** — `src/core/import/graph-read-recovery.ts` releases only a proven failed source-read lease. `src/core/import/media-receipts.ts` commits Asset, receipt and shared mapping atomically; uncertain physical PUT ownership and original storage namespace recovery remain required in the separate core-media lane.
- **F10** — `app/(admin)/admin/imports/GraphImportControls.tsx` explains saved progress, source restoration and total source/file budgets. A fresh authenticated request advances each phase; no stored credential or fabricated unattended actor is introduced.
- **F11** — `CHANGELOG.md` (`scripts/generate-changelog.mjs`) and `deploy/import-source-graph.md` identify the WXR increment, completed local qualification and required other adapters, protected checks, physical writes and actual acceptance. MASTER remains the sole product/status authority.
- **F12** — Actual local 501-page publication/rollback, cross-process indexing, media/menu recovery, stale review refusal and privacy/hold evidence are recorded in `deploy/import-source-graph.md`. This partial WXR evidence closes neither C3.22 nor C3.47 and supplies no independent review or stable release signature.


The uploaded static ZIP increment adds real original-file directory/range/digest
contracts (`archive-directory.ts`, `archive-index.ts`, `archive-graph-contract.ts`)
and reuses the existing schema73 graph, shared CMS/media services and exact live
parent context. Its actual 501-page native lifecycle passes with independent
indexing processes, shared media, explicit publication, recoverable rollback and
public image delivery refusal. The prepared-child identical-restore before/after
proof also passes on fresh normal0–79 while preserving its original checkpoint.
`deploy/import-source-graph.md` records the exact sources, failed attempts and
limits; `CHANGELOG.md` (`scripts/generate-changelog.mjs`) supplies the feature note. ZIP
privacy/hold/namespace controls now pass on normal0–79, including late erasure
refusal, exact named holds and same-key replacement-store refusal. Its current
Node22 production artifact passes the standard scrub, and all four actual
501-file owner-browser journeys pass at 320px with keyboard, both-theme Axe,
Arabic RTL, identical-source restoration, publication and rollback. Protected
qualification and the complete live-crawl adapter remain required. These additive ZIP proofs do not extend the earlier
WXR/REST browser evidence or close C3.47; durable live crawl and actual cutover
remain required.

## C5.06 — Implement manual/offline, Stripe and PayPal payment adapters

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0046_right_swordsman.sql`; table invariants asserted in `tests/core/payment-adapters.test.ts`.
- **F02** — `tests/core/payment-adapters.test.ts` — one typed adapter contract exercised across manual/Stripe/PayPal with signature, idempotency and overpay refusal.
- **F03** — `tests/core/payment-adapters.test.ts` — payments converge on the invoice spine transactionally.
- **F04** — /admin/invoices/tax zones/rates. — screen file `app/(admin)/admin/invoices/tax/page.tsx`.
- **F05** — `invoicing.beginPaymentCheckout`/`completePaymentCheckout`/`recordOfflinePayment` at /api/v1/invoicing.*, MCP `invoicing_*`; Stripe/PayPal feedback is /api/payments/webhooks/stripe and /api/payments/webhooks/paypal (not MCP). — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — service permission checks and destructive confirmation on the caller. — `tests/core/payment-adapters.test.ts`.
- **F08** — `tests/core/payment-adapters.test.ts` — the adapter contract suite the item names.
- **F09** — operator runbook `deploy/commerce-payments.md`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-payment-providers.md` named in §43.
- **F12** — changeset `commerce-payment-providers.md` landed with the rest of the spine. — `tests/core/payment-adapters.test.ts`.

## C5.19 — Implement shipments, split fulfillment, tracking, digital

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0057_rare_gladiator.sql`; table invariants asserted in `tests/core/catalog-fulfillment.test.ts`.
- **F02** — `tests/core/catalog-fulfillment.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/core/catalog-fulfillment.test.ts`.
- **F04** — Partial — `app/(admin)/admin/returns/page.tsx` offers separate original-provider processing and human-attested offline refund actions. Pending provider refunds keep the return open. Complete customer journeys remain open in `MASTER.md` C5.19.
- **F05** — `catalog.createFulfillment`/`shipFulfillment`/`grantDigitalFulfillment`/`requestReturn`/`listFulfillments` at /api/v1/catalog.*, MCP `catalog_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — Partial — `tests/core/catalog-fulfillment.test.ts` covers fresh human attestation, key/plugin refusal, reserved balances, original provider accounts, pending/unknown outcomes, definite-failure recovery without repaying successful installments, concurrent return rounding and quantity bounds. Complete mixed-payment/customer recovery remains open in `MASTER.md` C5.19.
- **F08** — `tests/core/catalog-fulfillment.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping). Changeset `commerce-fulfillment.md` named in §43.
- **F12** — Partial — `tests/core/catalog-fulfillment.test.ts` and `tests/core/c11-02-catalog-journey.test.ts` cover original offline refunds, full provider installment allocation, partial-success recovery, original-account feedback and concurrent discounted/taxed returns. `tests/browser/return-refund.spec.ts` proves human confirmation and seeded pending-to-confirmed provider returns at 320px in all four locales with keyboard submission and both-theme Axe scans. Mixed-payment/customer journeys and actual enabled-provider acceptance remain open in `MASTER.md` C5.19.

## C9.13 — Build plans, the subscription lifecycle and its events, trials

- **F01** — `db/migrations/0000_reviewed-baseline.sql` — reviewed baseline (C10.19) folding the item's migration tag `0140_subscriptions.sql`; table invariants asserted in `tests/modules/subscriptions.test.ts`.
- **F02** — `tests/modules/subscriptions.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — `tests/core/merge-completeness.test.ts` — merge repointing is enforced by reflection over every module's tables, so any contact reference this item stores is covered; its contact-facing behaviour is exercised in `tests/modules/subscriptions.test.ts`.
- **F04** — /admin/subscriptions plans. — screen file `app/(admin)/admin/subscriptions/page.tsx`.
- **F05** — `subscriptions.enroll`/`list`/`get`/`cancel`/`changePlan` at /api/v1/subscriptions.*, MCP `subscriptions_*`. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/subscriptions.test.ts` covers permission, refusal and recovery.
- **F08** — `tests/modules/subscriptions.test.ts` — the item's unit/service/database coverage.
- **F09** — N/A as C11.14 — this item uses the shared audit/outbox; product-wide export/restore/retention/erasure proof is still open. Shared audit/outbox participation it rides on: `tests/core/record-participation.test.ts`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/modules/subscriptions.test.ts` is the composition proof.

## C9.39 — Link in bio

- **F01** — No new migration and no new table. The page is a `pages` row from `db/migrations/0000_reviewed-baseline.sql`; the links are a Zod-validated `linkInBio` block in its `blocks` tree (`src/modules/linkinbio/links.ts`), with ids assigned on save; clicks are `analytics_events` rows.
- **F02** — `src/modules/linkinbio/service.ts` — typed inputs and outputs, strict destination and schedule validation, stable `validation`/`not_found`/`permission` errors, one transaction per edit composed through `cms.updatePage` with the version it read; covered in `tests/modules/linkinbio.test.ts`.
- **F03** — N/A — no contact column: a link-in-bio entry is page content, and a click is an anonymous analytics event that joins the contact spine only through analytics' existing `identify` backfill. Audit rows for every edit and the composed `cms.updatePage` row: `tests/modules/linkinbio.test.ts`.
- **F04** — `app/(admin)/admin/link-in-bio/page.tsx` — setup, add, edit, reorder, hide, schedule, remove with confirmation, profile and per-link clicks; the visual editor edits the same block (`app/(admin)/admin/BlockEditor.tsx`). Owner path in `tests/browser/journeys.spec.ts`.
- **F05** — `linkinbio.*` at `/api/v1/linkinbio.*` and MCP `linkinbio_*`, from the same registry (`packages/sdk/src/generated.ts`); MCP listing and destructive hint in `tests/modules/linkinbio.test.ts`; surface equivalence for every service in `tests/core/api.test.ts` and `tests/core/mcp.test.ts`.
- **F06** — `locales/en.json`, `locales/es.json`, `locales/fr.json`, `locales/ar.json`; token-only button styles and an axe pass on the rendered block in `tests/modules/linkinbio-links.test.ts`; `/links` and `/admin/link-in-bio` in both themes, keyboard and 320px reflow in `tests/browser/accessibility.spec.ts`.
- **F07** — `tests/modules/linkinbio.test.ts`: Pending — refused destinations (`javascript:`, schemes on page links, traversal), a hostile `from`, hidden, scheduled, expired and unavailable links answering 404 alike, removal only with confirmation, rate-limited public clicks, and customers, anonymous callers and narrow agents refused. No hosted site checked yet.
- **F08** — `tests/modules/linkinbio.test.ts` and `tests/modules/linkinbio-links.test.ts`: Pending — service, database, permission, MCP, rendering, scheduling, analytics and axe on real PostgreSQL; the browser journey and accessibility pass run in CI. No phone on a hosted site yet.
- **F09** — N/A — no job and no new store: links ride page rows and revisions, and clicks ride the analytics ledger, which already participate in export, retention and erasure (`tests/core/record-participation.test.ts`).
- **F10** — `seed/demo/content.ts` — the demo installs `/links` with six smart links, asserted live in `tests/core/seed-demo.test.ts`; the `page.link-in-bio` template is in `src/modules/cms/templates.ts`.
- **F11** — `deploy/link-in-bio.md`, changeset `CHANGELOG.md` (`scripts/generate-changelog.mjs`), `MASTER.md` §1, §3, §32 and the C9.39 annotation, reconciliation row in `deploy/spec-reconciliation.md`.
- **F12** — `tests/modules/linkinbio.test.ts` composes `linkinbio.setup` → `linkinbio.addLink` → `cms.publishPage` → `linkinbio.follow` → `analytics.track` → `linkinbio.report`; `tests/browser/journeys.spec.ts` follows a link from `/links` to a published page and hides it again.

## C10.32 — Optional hosted storage byte quotas

- **F01** — Durable object reservations and exact-namespace inventory ledger: `db/migrations/0063_storage_quota.sql`, `src/core/media/storage-quota-schema.ts`.
- **F02** — Short serialized reservations before provider I/O, with unknown outcomes retained: `src/core/media/storage-quota.ts`.
- **F03** — N/A — the per-site storage ledger adds no contact, customer, money, ownership or grant records; object reservations do not authorize payments.
- **F04** — Existing uploads use actionable storage-limit errors; no new owner claim or quota-reset screen: `src/core/media/storage-quota.ts`, `deploy/hosted-storage-quotas.md`.
- **F05** — Shared storage writes, deletes and derived objects use the same reservation adapter: `src/adapters/storage/index.ts`, `tests/core/storage-quota.test.ts`.
- **F06** — Partial, source only: storage errors remain in the existing English error path; this change adds no translated or independently accepted screen. `deploy/hosted-storage-quotas.md`.
- **F07** — Unknown inventory/provider outcomes remain reserved; malformed or partial inventory refuses initialization. `tests/core/storage-quota.test.ts`.
- **F08** — Real PostgreSQL concurrent reservation, rollback, restart and provider-failure controls: `tests/core/storage-quota.test.ts`.
- **F09** — Apache-2.0 source and the existing license gate: `LICENSING.md`, `scripts/license-headers.mjs`.
- **F10** — Opt-in host configuration preserves ordinary unmetered storage and seed behavior; it does not provision a bucket or key. `.env.example`, `deploy/hosted-storage-quotas.md`.
- **F11** — Changeset input and generated release-note output: `CHANGELOG.md` (`scripts/generate-changelog.mjs`), `CHANGELOG.md`; operator contract: `deploy/hosted-storage-quotas.md`.
- **F12** — OPEN: hosted build and actual upload/derived-object/delete/over-quota acceptance are required; source tests are not deployed acceptance. `MASTER.md`, `deploy/hosted-storage-quotas.md`.

## C10.33 — Durable deployment admission and resident jobs drain

- **F01** — Operation-owned durable holds and runtime acknowledgments: `db/migrations/0064_deployment_admission.sql`, `src/core/runtime/deployment-admission-schema.ts`.
- **F02** — Shared transaction admission, scoped continuation lifetime and exact operator custody: `src/core/runtime/deployment-admission.ts`, `scripts/deployment-admission.mjs`.
- **F03** — N/A — deployment maintenance creates no contact, ownership, API-key, payment or consent authority; existing member and group permissions remain in their shared services.
- **F04** — New call starts receive the normal actionable pause while End/signaling remain available: `deploy/hosted-deployment-admission.md`, `tests/core/jobs-cold-producer-postgres.test.ts`.
- **F05** — UI/HTTP/MCP keep the same shared services and transaction fence; no host-only bypass for accepted calls. `src/core/runtime/deployment-admission.ts`, `tests/core/deployment-admission-postgres.test.ts`.
- **F06** — Partial, source only: existing error paths receive the maintenance refusal; no new translated screen is claimed. `deploy/hosted-deployment-admission.md`.
- **F07** — Missing, foreign, stale or unhealthy runtime evidence retains the hold; released UUIDs cannot be reused. `tests/core/deployment-admission-postgres.test.ts`, `tests/core/deployment-cron-postgres.test.ts`.
- **F08** — Actual PostgreSQL admission/cron races and canonical pg-boss long-handler, dynamic queue, cold startup and resume controls: `tests/core/deployment-cron-postgres.test.ts`, `tests/core/jobs-deployment-pgboss.test.ts`, `tests/core/jobs-deployment-drain.test.ts`, `tests/core/jobs-cold-producer-postgres.test.ts`.
- **F09** — Apache-2.0 source, deterministic operator contract and normal license gate: `LICENSING.md`, `tests/core/deployment-operator.test.ts`, `scripts/license-headers.mjs`.
- **F10** — The resident module graph prepares its producer before a service transaction; an unprepared transactional queue caller refuses. Seed/manual preparation is explicit. `src/core/jobs/index.ts`, `deploy/hosted-deployment-admission.md`.
- **F11** — Changeset input and generated release-note output: `CHANGELOG.md` (`scripts/generate-changelog.mjs`), `CHANGELOG.md`; operator guidance: `deploy/hosted-deployment-admission.md`.
- **F12** — OPEN: normal hosted build, actual owned private/public cutover, accepted End/signaling continuity and healthy job resumption remain required. `MASTER.md`, `deploy/hosted-deployment-admission.md`.

## C11.05 — Prove subscription/pass/retainer → entitlement → server-side

- **F01** — N/A — no schema work in this item — it changes planning text, legal notices, CI or developer tooling, not tables.
- **F02** — `tests/core/c11-05-subscription-journey.test.ts` — typed-service coverage including permission and refusal assertions.
- **F03** — N/A — the item touches no contact, money or audit surface — nothing to wire into the spine.
- **F04** — not claimed as screens — portal services are what this file calls. — `tests/core/c11-05-subscription-journey.test.ts`.
- **F05** — subscriptions and entitlements. — surface equivalence: `tests/core/api.test.ts` (every service has an endpoint, spec schema is the validator), `tests/core/sdk-schema.test.ts` (generated client contract) and `tests/core/mcp.test.ts` (registry-derived MCP tools)..
- **F06** — Shared gates only, no per-item scan claimed: `tests/core/i18n-gate.test.ts` (every key in every shipped locale) + `tests/core/locale-quality.test.ts`; axe WCAG over the surfaces the browser suite visits in `tests/browser/accessibility.spec.ts`.
- **F07** — cancelMine/changeMine are session-bound to the caller's contact. — `tests/core/c11-05-subscription-journey.test.ts`.
- **F08** — `tests/core/c11-05-subscription-journey.test.ts` — the item's unit/service/database coverage.
- **F09** — dunning/renew jobs. — enforced in CI by `scripts/plan-gate.mjs` and `scripts/fast-gates.mjs`.
- **F10** — Partial, honestly labelled: site-wide demo, defaults and first-run guidance ride `tests/core/seed-demo.test.ts`; per-item contextual help is not separately evidenced.
- **F11** — `MASTER.md` §43 annotation this row transcribes + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — the vitest chain. **LIVE Stripe/PayPal settlement remains this item's remaining honesty** — adapter doubles and the manual ledger are what this proof runs; it is not a claimed hop and does not fake a live charge. — `tests/core/c11-05-subscription-journey.test.ts`.

## C11.08 — Prove both fresh install → role-guided productive demo and

- **F01** — N/A — the journey exercises existing tables; it adds no schema.
- **F02** — `tests/core/c11-08-install-update-journey.test.ts` — install, import, export, signed apply and rollback through the typed services.
- **F03** — `tests/core/c11-08-install-update-journey.test.ts` — imported pages and demo records land on the CMS/contact spine.
- **F04** — `tests/browser/demo-scenarios.spec.ts` — role-guided demo load/reload/reset/purge in the real browser.
- **F05** — `tests/core/c11-08-install-update-journey.test.ts` — ownership export and signed apply driven through the service layer.
- **F06** — N/A — exercises existing surfaces; no new strings of its own.
- **F07** — `tests/core/c11-08-install-update-journey.test.ts` — `failAt: "smoke"` rollback restores the original CMS page.
- **F08** — `tests/browser/demo-scenarios.spec.ts` + `tests/core/c11-08-install-update-journey.test.ts`.
- **F09** — `tests/core/ownership-export.test.ts` + `scripts/ownership-drill.mjs` — export/restore pair matrix; the second live Tier-1 restore ran 2026-09-28 (`deploy/c11-08-restore-summary.md`).
- **F10** — `tests/core/seed-demo.test.ts` — the role-guided demo IS the seeded first-run experience this item proves.
- **F11** — `MASTER.md` §43 annotation this row transcribes. — `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — Closed 2026-09-28: the live Tier-1 restore drill composes the full journey on a second instance — export → provision → `pg_restore` → doctor → served page (`deploy/c11-08-restore-summary.md`); the two suites above carry the remaining composed proof. (`tests/core/ownership-export.test.ts` is the export/restore matrix.)

## C11.14 — Verify every user-owned record participates correctly in

- **F01** — `tests/core/record-participation.test.ts` — every user-owned table registers its contact FK and privacy hooks; `db/migrations/0011_record_trash.sql` adds the shared `trashed_at` columns for the seven restored families.
- **F02** — `tests/core/c11-14-search.test.ts` — `search.query` is one grant-filtered read over registered scoped services (the audit-repaired scope escalation).
- **F03** — `tests/core/merge-completeness.test.ts` + `tests/core/record-participation.test.ts` — contact FKs are merge-repointed.
- **F04** — `app/(admin)/admin/trash/page.tsx` — a tab per family with view/manage-aware controls (/admin/search, /admin/retention from the earlier partial); `deploy/record-trash.md` is the runbook.
- **F05** — `cms.removePage`/`restorePage`/`purgePage`, `forms.*`, `popups.*`, `segments.*` and `views.*` pairs at /api/v1/*, OpenAPI and the regenerated SDK (`packages/sdk/src/generated.ts`); MCP included.
- **F06** — Host catalog gates `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts`; no per-item scan claimed.
- **F07** — `tests/core/record-trash-families.test.ts` — visibility, search exclusion, slug reservation, submissions-stay-live, hold protection manual and swept, step-up and typed confirmation, fail-closed consumers, personal trash and erasure non-resurrection.
- **F08** — `tests/core/record-trash-families.test.ts` + `tests/core/record-participation.test.ts` + `tests/core/c11-14-search.test.ts` + `tests/core/c11-14-retention.test.ts` + `tests/core/ownership-export.test.ts`.
- **F09** — `tests/core/record-trash-families.test.ts` + `src/core/jobs/core-jobs.ts` — `core.purgeExpiredWorkRecords` purges a bounded batch of every family's expired trash while preserving holds; `deploy/record-trash.md` documents operations and exclusions.
- **F10** — N/A — a verification item with no setup or demo surface of its own.
- **F11** — `deploy/record-trash.md` + `MASTER.md` §43 annotation this row transcribes.
- **F12** — `tests/core/record-trash-families.test.ts` — cross-family composition; `tests/browser/record-trash.spec.ts` drives the popup trash/restore journey in Chromium.

## C12.26 — Implement the Stripe Connect marketplace adapter for all three payout models

- **F01** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F02** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F03** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F04** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F05** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F06** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F07** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F08** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F09** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F10** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F11** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F12** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.

## C12.27 — Add marketplace payout adapters for providers other than Stripe

- **F01** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F02** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F03** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F04** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F05** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F06** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F07** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F08** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F09** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F10** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F11** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
- **F12** — `deploy/members-platform.md`: Pending — specified 2026-10-14; no implementation is claimed.
## C12.30 — Hash-match known abuse imagery on upload

- **F01** — Partial: `src/core/media/abuse-schema.ts` records a provider match, SHA-256 and upload linkage; the repair needs no schema change. Provider reporting integration remains open.
- **F02** — Partial: `tests/modules/member-abuse.test.ts` proves only the owner sees/records reports; unchecked files cannot suspend a member. Provider agreement and complete legal-reporting permissions remain open.
- **F03** — Partial: `src/core/media/abuse-evidence.ts` records shared assets and uploader identities; the members sweep links those records without another customer store. Live reporting remains open.
- **F04** — Partial: `app/(admin)/admin/members/page.tsx` records manual references; shared media quarantine/error recovery is exercised in PostgreSQL. Full configured-provider browser journeys remain open.
- **F05** — Partial: `src/core/media/service.ts` and `src/modules/members/abuse.ts` use shared services; no route-only mutation is added. End-to-end provider/reporting parity remains open.
- **F06** — Partial: `src/adapters/abuse-scan/photodna.ts` changes no UI or locale strings; full four-locale provider/reporting acceptance remains open.
- **F07** — `tests/adapters/abuse-scan.test.ts`, `tests/modules/member-abuse.test.ts`: malformed and unsupported checks stay quarantined without match evidence or suspension; genuine matches retain legal hold and owner-only reporting. Independent review remains C11.10.
- **F08** — `tests/adapters/abuse-scan.test.ts` and `tests/modules/member-abuse.test.ts`: thirteen recorded-HTTP adapter controls and four actual PostgreSQL upload/quarantine/recovery cases pass, including streamed response limits, UTF-8 and strict verdict typing. Actual provider acceptance remains open.
- **F09** — Partial: `src/core/media/abuse-evidence.ts` and `tests/modules/member-abuse.test.ts`: unchecked assets remain deletable/rescannable; confirmed matches remain under existing legal hold. Full retention/export/recovery and jurisdictional reporting proof remain open.
- **F10** — Pending: `tests/adapters/abuse-scan.test.ts` uses benign synthetic fixtures; approved provider integration still needs acceptance. No real abuse imagery or legal report is used in these tests.
- **F11** — Partial: changeset `photodna-unchecked-verdicts.md`, `MASTER.md` C12.30 and `security/independent-review-packet.md` record source evidence and limits. Provider agreement/reference and operational acceptance remain open.
- **F12** — Partial: `tests/modules/member-abuse.test.ts` covers actual shared upload → unchecked quarantine → no report/suspension → delete or successful rescan with synthetic images and mocked provider HTTP; live provider and legal-report submission remain open.
## C12.38 — Let sellers be the merchant of record

- **F01** — Partial — `db/migrations/0067_seller_merchant_policy.sql` preserves platform collection, separates transfer/charge readiness and adds private immutable invoice/agreement/payment routing; `db/migrations/0077_invoice_merchant_allocations.sql` adds original per-seller/site portions and normalized line bindings. Explicit77 rehearsal and missing predecessor/full-upgrade limits are in `deploy/merchant-invoice-portions-2026-11-11.md`; original provider integration limits remain in `deploy/seller-merchant-source-2026-11-10.md`.
- **F02** — Partial — `src/modules/invoicing/market-policy.ts`, `src/modules/invoicing/merchant/merchant-allocations.ts`, `src/modules/subscriptions/market-policy.ts` and `src/modules/members/market-merchant.ts` compose through shared services in the issuing/signup transaction; the full model remains disabled.
- **F03** — Partial — `tests/modules/member-merchant-policy.test.ts` and `tests/core/payment-provider-service.test.ts` retain canonical contacts, bind trial cards to the original account/provider and prevent duplicate direct earnings; `tests/modules/member-invoice-allocations.test.ts` proves one discounted buyer invoice with two original sellers/site and contact merge/undo. Original seller/shipping and anonymous settled-sale controls are in `tests/modules/member-payouts.test.ts` and `tests/modules/member-data-rights.test.ts`; `deploy/original-order-seller-2026-11-11.md` records their qualification. Complete buyer surfaces remain pending.
- **F04** — Partial — `tests/core/internal-services.test.ts` inventories private policy and orchestration phases; `src/modules/members/payouts.ts` still refuses owner activation of the incomplete model.
- **F05** — Partial — `tests/core/sdk.test.ts` checks live external discovery; private routing is not a buyer-selectable API field. Full direct payment flows remain pending in `deploy/seller-merchant-source-2026-11-10.md`.
- **F06** — Pending — seller invoice identity and complete four-locale/both-theme owner/buyer journeys are required by `deploy/seller-merchant-source-2026-11-10.md` before activation.
- **F07** — Partial — `tests/core/payment-provider-service.test.ts` exercises account/fee mismatch refusal, refund/dispute binding and ordinary response privacy; `tests/modules/member-merchant-policy.test.ts` covers scoped trials, actual recurring charge evidence and changed accounts. Signed Connect forwarding is covered in `tests/adapters/payout-providers.test.ts`. Independent review remains open.
- **F08** — Partial — `tests/modules/subscription-billing.test.ts` keeps pending and unknown charges unresolved for same-key recovery; `src/modules/invoicing/merchant/merchant-charge.ts` refuses unsupported methods and overlapping attempts. Full recovery journeys remain pending.
- **F09** — Partial — focused PostgreSQL and provider-edge commands and their limits are recorded in `deploy/seller-merchant-source-2026-11-10.md`; no live provider acceptance is claimed.
- **F10** — Pending — exact integer fee arithmetic is covered in `tests/adapters/payout-providers.test.ts`; direct-mode operating/load qualification remains open in `deploy/seller-merchant-source-2026-11-10.md`.
- **F11** — Partial — `CHANGELOG.md` (`scripts/generate-changelog.mjs`) and `CHANGELOG.md` (`scripts/generate-changelog.mjs`) describe the delivered protection and the disabled model; `deploy/seller-merchant-source-2026-11-10.md` lists the remaining full integration without new deferrals.
- **F12** — Partial — `tests/browser/merchant-trial.spec.ts` covers original-account card selection, keyboard submission, 320px, English/Spanish/French/Arabic RTL and both-theme accessibility with seeded setup. Complete seller/buyer invoice, refund, recurring and dispute browser/provider journeys remain required in `deploy/seller-merchant-source-2026-11-10.md`; internal controls do not close C12.38.

## C12.39 — Move end-to-end encryption from ts-mls to OpenMLS

- **F01** — `src/modules/members/e2ee/engine.ts` and `native/openmls/src/lib.rs` bind local versioned snapshots to the original group/device, preserve private history pins and retain the existing normalized delivery schema; no SQL migration or server-side private-key store is introduced. See `deploy/openmls-migration-2026-11-11.md`.
- **F02** — `src/modules/members/e2ee/service.ts` adds explicit same-membership refresh, current-device permission, epoch CAS, required pre-encryption delivery witnesses, bounded input/rate limits and creator receipts; the driver persists exact retry inputs and a bounded private outgoing journal before transport. `tests/modules/member-e2ee.test.ts` covers accepted-response loss, queue exhaustion, typed refusal and exact own-receipt recovery.
- **F03** — `src/modules/members/e2ee/service.ts` retains the shared service transaction/audit path. N/A — this cryptographic implementation replacement introduces no contacts or money mutations; existing message/report composition is exercised in `tests/modules/member-e2ee.test.ts`.
- **F04** — Existing device, conversation, verification, history, file and call UI uses the shared engine, with existing loading/joining/failure states. `tests/browser/member-openmls.spec.ts`, `tests/browser/members.spec.ts` and `tests/browser/member-group-calls.spec.ts` pass actual migration/history/file/media journeys; `deploy/openmls-migration-2026-11-11.md` records recovery and remaining review.
- **F05** — `src/modules/members/e2ee/service.ts` and `src/modules/members/e2ee/history.ts` keep identical human-session permissions on shared HTTP/SDK/MCP projections; device/key operations remain refused to agents. `tests/modules/member-e2ee.test.ts` proves refusal; `tests/core/sdk.test.ts` gates regenerated contract fidelity.
- **F06** — `tests/browser/member-openmls.spec.ts` passes keyboard send plus eight 320px English/Spanish/French/Arabic RTL × light/dark Axe and actual document/native-file-input bounds variants. Existing translated strings and tokens are retained; `tests/core/csp.test.ts` confines WebAssembly without JavaScript eval. Evidence: `deploy/openmls-migration-2026-11-11.md`.
- **F07** — `native/openmls/src/lib.rs`, `e2ee/authority.ts`, `authority-locks.ts`, `tests/core/openmls-legacy.test.ts`, `tests/core/openmls-wire.test.ts` and `tests/modules/member-e2ee.test.ts` cover actual-leaf/current-key authority, after-encryption privacy erasure, stable SQL lock ordering, erased-history pins, exact pending receipts, snapshot substitution, replay/ratchets, old-server refusal and cross-tab coordination; independent C11.10 review remains open in `security/independent-review-packet.md`.
- **F08** — Partial — fourteen native tests, `tests/core/openmls-legacy.test.ts`, `tests/core/openmls-wire.test.ts`, `tests/core/csp.test.ts`, `tests/modules/member-e2ee.test.ts` and `tests/modules/member-group-calls.test.ts` supply protocol/service evidence. Twenty-five actual browser/SFU journeys pass; final protected checks remain required in `deploy/openmls-migration-2026-11-11.md`.
- **F09** — `native/openmls/build.mjs` and `.github/workflows/ci.yml` gate pinned byte-identical runtime/license artifacts and RustSec. Existing public directory/ciphertext records retain site backup/erasure behavior; private client state stays local and history moves only through approval. `deploy/openmls-migration-2026-11-11.md` explains recovery and limits.
- **F10** — `deploy/members-platform.md` explains automatic identity-preserving upgrades, local-state loss and the unchanged compromised-server warning; the engine refuses corrupt state or unsupported cross-tab coordination instead of resetting an identity. `tests/core/openmls-wire.test.ts` and `tests/modules/member-e2ee.test.ts` cover these boundaries.
- **F11** — `deploy/openmls-migration-2026-11-11.md`, `native/openmls/README.md`, `deploy/members-platform.md`, `deploy/content-security-policy.md` and `CHANGELOG.md` (`scripts/generate-changelog.mjs`) describe the same delivered boundary and remaining acceptance.
- **F12** — `tests/modules/member-e2ee.test.ts` composes devices, moderated messages, sealed files and approved history; `tests/modules/member-group-calls.test.ts` composes rekeyed call control. `tests/browser/member-openmls.spec.ts`, `tests/browser/members.spec.ts` and `tests/browser/member-group-calls.spec.ts` pass actual browser/SFU integration. `deploy/openmls-migration-2026-11-11.md` retains the independent/protected acceptance limits.

## C12.40 — Renewal alerts

- **F01** — `src/modules/renewal-alerts/schema.ts`, `db/migrations/0111_renewal_alerts.sql`: additive forward migration, no change to existing tables. `tracked_subscriptions_due_idx(status, next_renewal_at)` covers the one documented query (the daily look-ahead); `renewal_alerts_subscription_renewal_key` is the one documented invariant — at most one alert per charge — enforced as a unique index rather than by application arithmetic.
- **F02** — `src/modules/renewal-alerts/service.ts`: five services with zod input and a declared `output` shape — `renewalAlerts.list` and `.get` (queries, `permission: "scoped"`, `selfService` naming the contact field) and `.trackMine`, `.updateMine`, `.untrackMine` (mutations, `permission: "authenticated"`, `writeClass: "write"`). Every write resolves the contact through `contactForActor` in `src/core/portal/service.ts` and scopes its `WHERE` by that contact, so there is no input that reaches another member's register; `tests/modules/renewal-alerts.test.ts` asserts no mutation accepts a `contactId` at all. `src/modules/renewal-alerts/jobs.ts` still claims the alert row and stages the message in one transaction, with the event reference as the mail idempotency key. `renewalAlerts.untrackMine` archives rather than deletes, so the append-only alert history survives it.
- **F03** — `src/modules/renewal-alerts/service.ts`: both `contact_id` columns register their merge repoint with undo capture and restore, and register export/erasure as `contact.renewalAlerts`. Proven by `tests/core/merge-completeness.test.ts`, which failed until both were declared. No module-private notion of "person": the register keys on `contacts`. No money, so money convergence does not apply; no timeline or outbox events are emitted yet.
- **F04** — `src/modules/renewal-alerts/portal.ts` registers the member's room through the C8.11 section registry in `src/core/portal/sections.ts`, so the list is `app/portal/(account)/[section]/page.tsx` and the record is `app/portal/(account)/records/[section]/[id]/page.tsx` — the same two pages every other room uses, not a hand-written twin. Empty, failed and loading states therefore come from those pages (`portal.room.empty`, `portal.room.failed`). The registry has no create verb, so exactly two bespoke screens exist: `app/portal/(account)/renewals/new/page.tsx` and `app/portal/(account)/renewals/[id]/edit/page.tsx`, sharing `app/portal/(account)/renewals/RenewalForm.tsx` and posting to `app/portal/(account)/renewals/actions.ts`; error states are `?error=amount|date|1` rendered as a `Callout`. The destructive path (stop warning me) is the generic record page's confirm-checkbox form wired to `act` in `portal.ts`. Added to core for this: an optional `add` descriptor on `PortalSection` (`src/core/portal/sections.ts`) rendered by the room page, because a register the member keeps themselves is the one room that needs a way in. Not proven: a browser or accessibility test over these three screens.
- **F05** — `src/modules/renewal-alerts/service.ts` exports all five services from its default array, so the HTTP, OpenAPI, SDK, MCP and webhook surfaces come from the service registry rather than from anything written here — and that is a committed artifact, not a claim: `packages/sdk/src/generated.ts` was regenerated by `pnpm sdk:generate` and now carries all five names in `SERVICE_NAMES`, their input/output types and the `api.renewalAlerts.*` methods. `tests/core/sdk.test.ts` and `tests/core/contract-projections.test.ts` refuse any drift between that file and the live registry, and both run only with a database, which is how the first push missed them. UI/agent parity holds by construction: `app/portal/(account)/renewals/actions.ts` calls `renewalAlerts.trackMine` and `.updateMine`, and `src/modules/renewal-alerts/portal.ts` calls `.list`, `.get` and `.untrackMine` — the same services an agent or API caller reaches, with no route-only mutation. The pages import `RENEWAL_CYCLES` from the service rather than the schema, which the `no-restricted-imports` rule (MASTER.md §15.5) enforces.
- **F06** — 30 keys added to all four catalogues (`locales/en.json`, `locales/es.json`, `locales/fr.json`, `locales/ar.json`, 8,890 keys each), which `tests/core/i18n-gate.test.ts` requires: every locale must translate every key or the catalogue is refused. No ICU arguments are used in them, so argument parity is trivially identical. `tests/core/locale-quality.test.ts` passes, so the three new screens use logical rather than physical direction utilities and read correctly in Arabic. Money is rendered by `minorToDecimal` and parsed by `decimalToMinor` from `src/adapters/payments/currency.ts` — the shared exponent rules, no float arithmetic (§15.4) — and `src/modules/renewal-alerts/jobs.ts` still formats against the currency stored on the row. Dates are carried as ISO-8601 into `formatCustomerValue` in `src/core/i18n/index.ts` so the page localises them. Still instance-level and not per-contact: the timezone the daily job fires in.
- **F07** — Partial: `src/modules/renewal-alerts/mail.ts` declares the message transactional with a named reason, and has deliberately no advertising slot — a paid placement would make it marketing, which requires opt-in and `List-Unsubscribe` a service notification does not carry. Erasure deletes rather than anonymises (`service.ts`), and the subscription name is escaped into the HTML part, proven in `tests/modules/renewal-alerts.test.ts`. Concurrency is fenced by the unique claim. Not covered: rate limits, and suppression-list and provider-failure behaviour against a real provider.
- **F08** — `tests/modules/renewal-alerts.test.ts`, 28 cases: renewal arithmetic (calendar months not 30-day strides, anchor independence, annual, custom interval, a nonsense interval that would otherwise hang, strict forward progress), the message (mandatory text part, "tomorrow" wording, HTML escaping, no advertising slot), the room (a section key the action route's `^[a-z]+$` will accept, the add link, active-only loading, cycle in the status slot, alert history answered from rows, the conditional interval and notes fields, the single offered action, refusal of an unoffered action, redirect to the room rather than the record that just left it) and the service contracts (declared outputs, self-service never on a mutation, no mutation accepting a contact id, notes excluded from audit input, non-integer minor units refused, lower-case currency normalised). `tests/core/merge-completeness.test.ts`, `registry-completeness`, `i18n-gate` and `locale-quality` all pass. Negative control recorded: deleting `import "./portal"` from `service.ts` fails 10 of the 28, so the registration is genuinely exercised rather than assumed. **Still not covered:** the database-backed path — the suite skips database tests when `TEST_DATABASE_URL` is unset rather than failing, so the look-ahead pass itself, the claim/suppression race and the staged send have no integration test, and the three new screens have no browser test.
- **F09** — Partial: `src/modules/renewal-alerts/jobs.ts` registers the pass with `defineJob` from `src/core/jobs/index.ts`, so it inherits that registry's retries, leases, dead-letter redrive and admin run views rather than adding a second scheduler, and it returns counts (`examined`, `rolledForward`, `alerted`, `failed`, `suppressed`) so a stalled pass is visible rather than silent. Both tables participate in export and erasure via `src/modules/renewal-alerts/service.ts`. Not proven: one observed real run, and participation in the backup/restore drill for the new tables.
- **F10** — Partial: the column defaults in `src/modules/renewal-alerts/schema.ts` and `db/migrations/0111_renewal_alerts.sql` (`alert_days` 3, `currency` USD, `cycle` monthly, `status` active) are now reachable without thinking about them — `app/portal/(account)/renewals/RenewalForm.tsx` pre-fills them and `tests/modules/renewal-alerts.test.ts` asserts the parsed defaults. Contextual help exists where the two non-obvious fields are (`renewals.form.intervalHint`, `renewals.form.firstChargeHint`, `renewals.form.alertDaysHint`). Still absent: any seed or demo data in `src/modules/seed/`, so a fresh instance shows an empty room until somebody adds a charge.
- **F11** — `CHANGELOG.md` (`scripts/generate-changelog.mjs`) and `MASTER.md` C12.40 agree with the code, including on what is still unfinished: the absent database-backed test, the absent browser test, and the fact that **no alert has been delivered by this code**. No separate operator doc is added, because the only operator-facing surface is the job in the existing pg-boss admin views (`src/core/jobs/index.ts`).
- **F12** — Partial: the member-facing journey now exists in code — add a charge (`app/portal/(account)/renewals/new/page.tsx`), see it with its next renewal (`src/modules/renewal-alerts/portal.ts`), correct it, and stop being warned — composed with the contact spine (`src/modules/renewal-alerts/service.ts`), the portal section registry (`src/core/portal/sections.ts`) and the mail outbox (`src/modules/renewal-alerts/jobs.ts` staging through `src/core/mail/service.ts` rather than reaching a provider). **It is not proven end to end, and no alert has been delivered by this code.** What that owes is named in F08: a database-backed test of the pass, and one observed real run.

## packages/cli — @freeholder/cli — freeholder update (check/preflight/apply/rollback)

- **F01** — N/A — the updater ships no schema; it applies the instance's own migration chain.
- **F02** — `tests/core/update-cli.test.ts` — preflight/apply/rollback verbs with refusal on failed preconditions.
- **F03** — N/A — no spine touchpoint; it orchestrates the host's migrate/smoke/cutover steps.
- **F04** — N/A — a terminal tool, not an admin screen.
- **F05** — N/A — a local operator CLI, not exposed over HTTP/MCP.
- **F06** — N/A — terminal output only.
- **F07** — `tests/core/update-cli.test.ts` + `tests/core/c11-13-failure-drills.test.ts` — interrupted-update rollback and failAt recovery drills.
- **F08** — `tests/core/update-cli.test.ts` — the CLI suite.
- **F09** — N/A — the package is itself operator tooling; its rollback evidence is its own suite.
- **F10** — `packages/cli/README.md` — operator usage documented.
- **F11** — `packages/cli/README.md` + `deploy/update-policy.md` — the update policy the CLI enforces.
- **F12** — `tests/core/c11-08-install-update-journey.test.ts` — install/update/rollback composes with the whole product.

## packages/create-freeholder — create-freeholder — npx installer/scaffolder

- **F01** — N/A — the installer creates a source project, not schema in this repository.
- **F02** — `tests/core/create-freeholder.test.ts` — scaffold/check/install/print-setup-URL verbs with environment validation and refusal.
- **F03** — N/A — no spine touchpoint; it prepares an empty instance.
- **F04** — N/A — a terminal tool, not an admin screen.
- **F05** — N/A — runs before any service exists; nothing to expose.
- **F06** — N/A — terminal output only.
- **F07** — `tests/core/create-freeholder.test.ts` — environment checks refuse unsafe installs instead of guessing.
- **F08** — `tests/core/create-freeholder.test.ts` — the installer suite.
- **F09** — N/A — a local scaffolding tool with no durable state of its own.
- **F10** — `packages/create-freeholder/README.md` — the npx workflow documented.
- **F11** — `packages/create-freeholder/README.md` + changeset `create-freeholder-setup.md`.
- **F12** — `tests/core/create-freeholder.test.ts` — scaffold-to-setup-URL end to end.

## packages/freeholder-app — freeholder-app — npx init: instance branding to store-ready app config

- **F01** — N/A — writes Expo config and assets, not database schema.
- **F02** — `tests/core/freeholder-app-init.test.ts` — the init boundary: pull branding, write icons/splash/metadata and an auditable config diff.
- **F03** — N/A — no spine touchpoint.
- **F04** — N/A — a terminal tool, not a screen.
- **F05** — N/A — local CLI, not an agent surface.
- **F06** — `packages/freeholder-app/src/branding.ts` + `tests/core/freeholder-app-init.test.ts` — locale-aware branding/metadata.
- **F07** — `tests/core/freeholder-app-init.test.ts` — refuses partial/invalid instance configuration rather than emitting a broken app.
- **F08** — `tests/core/freeholder-app-init.test.ts` — the init suite.
- **F09** — `scripts/package-artifact-gate.mjs` — packed, installed and exercised by `pnpm packages:verify`.
- **F10** — `packages/freeholder-app/README.md` — the npx init workflow.
- **F11** — `packages/freeholder-app/README.md` + changeset `freeholder-app-init.md`.
- **F12** — `tests/core/freeholder-app-init.test.ts` — pull → diff → store-ready output end to end.

## packages/mobile-app — @freeholder/mobile-app — white-label Expo/React Native customer app (v2-deferred device proof)

- **F01** — N/A — the app owns no schema; it is a client of the website APIs (§43.18).
- **F02** — N/A — no services of its own; writes go through the generated SDK under host permissions (§43.18).
- **F03** — N/A — no spine touchpoint of its own.
- **F04** — `tests/core/mobile-screens.test.ts` + `tests/core/mobile-app-shell.test.ts` — screen contracts for every tab; physical camera/screen-reader proof is v2-deferred (§43.18).
- **F05** — `packages/mobile-app/README.md` — the app calls only the generated SDK; the §43.18 quotes record that HTTP/OpenAPI/SDK expose every query it uses.
- **F06** — en/es/fr labels and semantic colours in `tests/core/mobile-app-shell.test.ts`; native screen-reader and light/dark inspection is v2-deferred (§43.18).
- **F07** — `tests/core/mobile-private-cache.test.ts` — session-bound encrypted cache, immediate denial eviction, no cross-account flush.
- **F08** — `tests/core/mobile-screens.test.ts`, `tests/core/mobile-app-shell.test.ts`, `tests/core/mobile-private-cache.test.ts`, `tests/core/mobile-capture-batches.test.ts`.
- **F09** — N/A — disposable on-device cache, no new jobs or storage (§43.18).
- **F10** — `packages/mobile-app/README.md` — the app is driven entirely by the generated SDK.
- **F11** — `packages/mobile-app/README.md` + changeset `mobile-app-package.md` + the §43.18 quotes.
- **F12** — `tests/core/mobile-capture-batches.test.ts` — native batch and app-free phone path create equivalent Assets; device journeys are v2-deferred (§43.18).

## packages/plugin-kit — @freeholder/plugin-kit — definePlugin authoring contract (MASTER.md §24, C3.08)

- **F01** — N/A — no schema of its own; plugins declare tables through per-plugin schema files (e.g. `plugins/community/schema.ts`) and the host's migration seam.
- **F02** — `packages/plugin-kit/src/contract.ts` + `tests/core/plugin-scaffold.test.ts` — the definePlugin contract a scaffolded plugin compiles against.
- **F03** — N/A — an authoring library; spine wiring is the host's job at load time.
- **F04** — N/A — an authoring library, not a screen.
- **F05** — `tests/core/plugin-contract.test.ts` — the contract that keeps host registry surfacing (HTTP/MCP) derived.
- **F06** — N/A — no human surface.
- **F07** — `tests/core/plugin-contract.test.ts` — permissions, compatibility and semver boundaries a plugin must declare.
- **F08** — `tests/core/plugin-scaffold.test.ts` + `tests/core/plugin-contract.test.ts` + `tests/fixtures/sample-plugin` round trip.
- **F09** — N/A — a dev library with no runtime state.
- **F10** — `packages/plugin-kit/README.md` + `packages/plugin-kit/src/scaffold.ts` — authors start from a working skeleton.
- **F11** — `packages/plugin-kit/README.md` + changeset `plugin-contract.md`.
- **F12** — `tests/core/plugin-scaffold.test.ts` — scaffold → load in the host harness end to end.

## packages/sdk — @freeholder/sdk — typed client generated from the live service registry

- **F01** — N/A — the client owns no schema; it is generated from the live registry (`scripts/generate-sdk.mjs`).
- **F02** — `scripts/generate-sdk.mjs` + `packages/sdk/src/generated.ts` — the typed client is generated from registry JSON Schema; `tests/core/sdk-generation.test.ts` fails if generation skips or goes stale.
- **F03** — N/A — a client only repoints HTTP calls; spine wiring lives server-side.
- **F04** — N/A — a library, not a screen.
- **F05** — `packages/sdk/test/generated.test.mjs` + `tests/core/sdk-schema.test.ts` — the SDK is itself the agent-surface artifact; every exported call shape is exercised.
- **F06** — N/A — no human surface.
- **F07** — `tests/core/sdk-generation.test.ts` — a stale or partially generated client fails the suite rather than shipping silently.
- **F08** — `tests/core/sdk-generation.test.ts` + `tests/core/sdk.test.ts` + `packages/sdk/test/generated.test.mjs`.
- **F09** — `scripts/package-artifact-gate.mjs` — the package is packed, installed and exercised by `pnpm packages:verify`.
- **F10** — `packages/sdk/README.md` — usage without repository knowledge.
- **F11** — `packages/sdk/README.md` + changeset `package-artifact-integrity.md`.
- **F12** — `tests/core/sdk-generation.test.ts` — live-registry generation round trip.

## packages/templates — @freeholder/templates — Bench-token business presets with full page/entity/email trees

- **F01** — N/A — presets are content, not tables; they bind to the CMS at install.
- **F02** — `tests/core/templates.test.ts` — preset trees validate against the typed CMS contract.
- **F03** — N/A — content presets carry no contact/money records of their own.
- **F04** — N/A — content, not a screen; the surfaces are the CMS (C2 rows).
- **F05** — N/A — no agent surface of its own.
- **F06** — `tests/core/templates.test.ts` — preset locale trees ship complete catalogs.
- **F07** — N/A — inert content trees; nothing executable to threaten.
- **F08** — `tests/core/templates.test.ts` + `tests/core/cms-templates.test.ts`.
- **F09** — N/A — disposable install-time content.
- **F10** — The package IS seed/demo content: `tests/core/templates.test.ts` proves a full business tree installs.
- **F11** — `packages/templates/README.md` + changeset `business-presets.md`.
- **F12** — `tests/core/cms-templates.test.ts` — presets bind to the host CMS end to end.

## plugins/community — community plugin — gated member spaces (audit-repaired identity boundary)

- **F01** — `plugins/community/schema.ts` + `db/migrations/0001_community_rooms.sql` — rooms/membership tables through the host baseline seam.
- **F02** — `tests/core/community-rooms.test.ts` — the typed service boundary: session-linked identity for reads, posts, moderation and reports.
- **F03** — `tests/core/community-rooms.test.ts` — membership repoints with contact merge on the spine.
- **F04** — Host-rendered public community pages; the gated journey is `tests/browser/first-party-plugins.spec.ts` ("gated communities use the signed-in member, never a supplied email").
- **F05** — Plugin services surface through the same registry derivation as core — `tests/core/api.test.ts` equivalence; service names in `plugins/community/service.ts`.
- **F06** — Host catalog gates `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts`; no per-item scan claimed.
- **F07** — `tests/core/community-rooms.test.ts` — the 2026-09-13 audit repair: forged email, signed-in outsider, anonymous moderator and member-impersonating-moderator refusals.
- **F08** — `tests/core/community-rooms.test.ts` — seven focused room/moderation tests.
- **F09** — N/A as C11.14 — plugin rows ride the host's retention/erasure seams; participation proof is product-wide (`tests/core/record-participation.test.ts`).
- **F10** — Partial, honestly labelled: rides the host demo (`tests/core/seed-demo.test.ts`); no plugin-specific seed claimed.
- **F11** — `plugins/community/manifest.ts` + `plugins/community/plugin.json` + `deploy/spec-reconciliation.md` (§-mapping).
- **F12** — `tests/browser/first-party-plugins.spec.ts` — anonymous caller, outsider and signed-in member post through the real form.

## plugins/gift-registry — gift-registry plugin — registry and gifting on the catalog spine

- **F01** — `plugins/gift-registry/schema.ts` + `db/migrations/0000_reviewed-baseline.sql` (plugin tables folded by the reviewed baseline, C10.19).
- **F02** — `tests/core/product-gift-share.test.ts` — registry services on the typed catalog boundary.
- **F03** — `tests/core/product-gift-share.test.ts` — gifts stay on the contact/invoice spine, no parallel money path.
- **F04** — Host storefront/registry pages; sharing surfaces proven by `tests/core/product-gift-share.test.ts`.
- **F05** — Registry surfacing via the host registry — `tests/core/api.test.ts` equivalence.
- **F06** — Host catalog gates `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts`; no per-item scan claimed.
- **F07** — `tests/core/product-gift-share.test.ts` — permission and refusal on registry reads/writes.
- **F08** — `tests/core/product-gift-share.test.ts` — the registry/gift suite.
- **F09** — N/A as C11.14 — rides the host's retention/erasure seams (`tests/core/record-participation.test.ts`).
- **F10** — Partial, honestly labelled: rides the host demo (`tests/core/seed-demo.test.ts`); no plugin-specific seed claimed.
- **F11** — `plugins/gift-registry/manifest.ts` + `plugins/gift-registry/plugin.json` + `deploy/spec-reconciliation.md`.
- **F12** — `tests/browser/first-party-plugins.spec.ts` — registry visible to visitors after owner setup.

## plugins/marketplace — marketplace plugin — channel sync with leased workers (audit-repaired claims)

- **F01** — `plugins/marketplace/schema.ts` + `db/migrations/0004_marketplace_channel_sync.sql` + `db/migrations/0007_marketplace_sync_lease.sql`.
- **F02** — `tests/core/marketplace-claims.test.ts` — the sync/claim boundary: expired workers cannot import or checkpoint another sync's work.
- **F03** — `tests/core/marketplace-claims.test.ts` — imported contacts/invoices/channel-orders atomically join the spine.
- **F04** — Host admin channel pages; `tests/browser/first-party-plugins.spec.ts` ("marketplace setup explains draft imports and refuses unconfigured access").
- **F05** — Channel services via the host registry — `tests/core/api.test.ts` equivalence; `plugins/marketplace/adapter.ts` + `plugins/marketplace/shopify.ts`.
- **F06** — Host catalog gates `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts`; no per-item scan claimed.
- **F07** — `tests/core/marketplace-claims.test.ts` + `tests/core/plugin-provider-boundary.test.ts` — exclusive claims, stale-checkpoint refusal, and no fabricated vendor state outside `NODE_ENV=test`.
- **F08** — `tests/core/marketplace-claims.test.ts` + `tests/core/plugin-provider-boundary.test.ts`.
- **F09** — N/A as C11.14 — rides the host's retention/erasure seams (`tests/core/record-participation.test.ts`).
- **F10** — Partial, honestly labelled: rides the host demo (`tests/core/seed-demo.test.ts`); no plugin-specific seed claimed.
- **F11** — `plugins/marketplace/manifest.ts` + `plugins/marketplace/plugin.json` + `deploy/spec-reconciliation.md`.
- **F12** — `tests/browser/first-party-plugins.spec.ts` — setup → draft import → refused unconfigured access.

## plugins/print-on-demand — print-on-demand plugin — Printify fulfillment (live adapter shipped after audit)

- **F01** — `plugins/print-on-demand/schema.ts` + `db/migrations/0003_print_on_demand_fulfillment.sql` + `db/migrations/0008_printify_live_fulfillment.sql`.
- **F02** — `tests/core/printify-fulfillment.test.ts` — paid catalog lines fulfilled through Printify with retry state preserved.
- **F03** — `tests/core/printify-fulfillment.test.ts` — fulfillment records bind to the order/invoice spine.
- **F04** — Host admin product-connection pages; `tests/browser/first-party-plugins.spec.ts` ("owner configures a Printify product and variant").
- **F05** — Fulfillment services via the host registry — `tests/core/api.test.ts` equivalence; `plugins/print-on-demand/printify.ts`.
- **F06** — Host catalog gates `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts`; no per-item scan claimed.
- **F07** — `tests/core/plugin-provider-boundary.test.ts` + `tests/core/printify-adapter.test.ts` — the audit repair: fixture adapters refuse outside `NODE_ENV=test`; live fulfillment errors stay retryable.
- **F08** — `tests/core/printify-adapter.test.ts` + `tests/core/printify-fulfillment.test.ts`.
- **F09** — N/A as C11.14 — rides the host's retention/erasure seams (`tests/core/record-participation.test.ts`).
- **F10** — Partial, honestly labelled: rides the host demo (`tests/core/seed-demo.test.ts`); no plugin-specific seed claimed.
- **F11** — `plugins/print-on-demand/manifest.ts` + `plugins/print-on-demand/plugin.json` + `deploy/spec-reconciliation.md`.
- **F12** — `tests/browser/first-party-plugins.spec.ts` — configure product and variant end to end.

## plugins/social-fixture — social-fixture plugin — honest test fixture provider for the social seam

- **F01** — N/A — the fixture holds no durable tables of its own.
- **F02** — `plugins/social-fixture/adapter.ts` — the fixture answers the same typed social contract as live providers.
- **F03** — N/A — no spine touchpoint; fixtures never write records.
- **F04** — N/A — a fixture provider, no human surface.
- **F05** — N/A — not exposed; it stands behind the social seam in tests only.
- **F06** — N/A — no UI.
- **F07** — `tests/core/plugin-provider-boundary.test.ts` — the boundary that keeps fixtures from fabricating state in any non-test environment.
- **F08** — `tests/core/social-http.test.ts` — the social seam exercised against the fixture.
- **F09** — N/A — no durable data, no jobs.
- **F10** — N/A — test tooling.
- **F11** — `plugins/social-fixture/manifest.ts` + `plugins/social-fixture/plugin.json` + `deploy/spec-reconciliation.md`.
- **F12** — `tests/core/social-http.test.ts` — fixture-backed social flows compose with the host.

## plugins/voice-video — voice-video plugin — private Daily rooms and verified recording access

- **F01** — `plugins/voice-video/schema.ts` + `db/migrations/0002_voice_video_rooms.sql` + `db/migrations/0009_daily_voice_video.sql`.
- **F02** — `tests/core/daily-adapter.test.ts` + `tests/core/daily-flow.test.ts` — the room/recording boundary on the typed contract.
- **F03** — `tests/core/daily-flow.test.ts` — room access and recording state stay contact-bound.
- **F04** — Host portal/admin room pages; `tests/core/portal-rooms.test.ts` proves rooms read through the same services as admin; `tests/browser/first-party-plugins.spec.ts` ("Daily setup refuses unconfigured rooms without reporting a live call").
- **F05** — Room services via the host registry — `tests/core/api.test.ts` equivalence; `plugins/voice-video/adapter.ts`.
- **F06** — Host catalog gates `tests/core/i18n-gate.test.ts` + `tests/core/locale-quality.test.ts`; no per-item scan claimed.
- **F07** — `tests/core/plugin-provider-boundary.test.ts` + `tests/core/daily-flow.test.ts` — verified recording access and no fabricated call state outside test.
- **F08** — `tests/core/daily-adapter.test.ts` + `tests/core/daily-flow.test.ts` + `tests/core/deferred-erasure.test.ts`.
- **F09** — N/A as C11.14 — rides the host's retention/erasure seams (`tests/core/record-participation.test.ts`).
- **F10** — Partial, honestly labelled: rides the host demo (`tests/core/seed-demo.test.ts`); no plugin-specific seed claimed.
- **F11** — `plugins/voice-video/manifest.ts` + `plugins/voice-video/plugin.json` + `deploy/spec-reconciliation.md`.
- **F12** — `tests/browser/first-party-plugins.spec.ts` — unconfigured rooms refuse honestly in the real browser.

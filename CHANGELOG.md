# Changelog

All notable changes to Freeholder are recorded as changesets and summarized
here. The heading version is the same string `package.json`, health, OpenAPI
and the SDK publish.

## 1.2.3

See the [release record](https://github.com/CampDenman/freeholder/releases) for published builds.

### Minor Changes

- Added end-to-end encrypted FindMeStill guest-to-desk private messaging so visitors can message a verified business desk directly in their browser without an account or phone number, and granted staff can decrypt and reply from their authorized desk device.
- Add FindMeStill Phase 2 private messaging and Phase 3 call foundations: client-encrypted voice notes and file attachments with post-reply guest unlock, zero-knowledge Encrypted Recovery Vault storage (`findmestill.recovery-vault.v1`), opt-in content-free email reply alerts, shared desk teammate thread assignment, FindMeStill Discovery v1.1 governance and locator publication, opt-in structured booking offer cards inside MLS, and always-relayed LiveKit E2EE call seats with opaque room and seat identifiers.
- Add FindMeStill Phase 3 private browser calls and Oblivious HTTP (OHTTP) privacy relay support: always-relayed LiveKit E2EE voice and video calls with in-MLS media key invitations, built-in OHTTP gateway (`GET /api/findmestill/ohttp/config`, `POST /api/findmestill/ohttp/gateway`) enforcing a strict public FindMeStill path allowlist with zero visitor IP forwarding, and pluggable external call/OHTTP service-provider relay configuration (`FINDMESTILL_CALL_RELAY_URL`, `FINDMESTILL_CALL_RELAY_KEY`, `FINDMESTILL_OHTTP_RELAY_URL`).

### Patch Changes

- Let owners pre-authorize specific routine autonomous actions (`untrustedWriteScopes` with one-click Admin UI presets and a per-run volume cap `maxUntrustedWritesPerRun`) that built-in agents may execute after reading visitor forms, comments, reviews, or inbox messages without poisoning empty checks, while keeping a hard approval floor on page/site edits, money movement, destructive actions, and platform configuration, blocking agent trust laundering, requiring publish scope before renaming a published page slug, and adding direct HTTP/MCP scope and prompt-injection regression tests.

## 1.2.2

See the [v1.2.2 release record](https://github.com/CampDenman/freeholder/releases/tag/v1.2.2) for published builds, container digests, and Linux tarballs.

### Patch Changes

- C1.38. Replace the demo studio phone number, street, region, and postal code with fully fictional New Vibe City values (555 Vibe Alley, Studio 0, New Vibe City, NVC 00000, +1 555-555-0142).

## 1.2.1

See the [v1.2.1 release record](https://github.com/CampDenman/freeholder/releases/tag/v1.2.1) for published builds, container digests, and Linux tarballs.

### Patch Changes

- C1.38. Commission custom pictures and videos from New Vibe City in the Freeholder demo. Meet Jess Rivera and the Arts District team, browse resident portraits and fine-art prints, and explore six months of studio work.

## 1.2.0

See the [release record](https://github.com/CampDenman/freeholder/releases) for published builds.

### Minor Changes

- C1.38. Explore Aurora Coast Photography in a new coastal theme, then follow six guided stops through the shared Freeholder admin. Tour progress stays in the current tab. C2.05 and C2.25. Format selected text, insert blocks between sections and publish from the sticky editor toolbar. The compact inspector and focus view keep the page in sight. C1.38. Browse an illustrated studio journal and explore six months of projects, equipment hire, client rewards, referrals, campaigns and client documents in the demo. C1.38 and C8.11. Browse a photographic studio storefront and preview a sample customer dashboard. Signed-in customers can submit and maintain case studies in the optional Built with Freeholder directory. Staff can feature or hide listings.
- C8.18. Connect independent sites with optional Freeholder Passport customer sign-in and network sign-out. Staff sign-in stays local.

## 1.1.1

See the [v1.1.1 release record](https://github.com/CampDenman/freeholder/releases/tag/v1.1.1) for published builds, container digests, and Linux tarballs.

### Patch Changes

- Harden Linux and Docker update/restore/rollback crash safety (`deploy/linux/freeholder`, `deploy/docker-selfhost/selfhost.sh`, and `deploy/docker-selfhost/infra/backup.sh`: strict `flock` serialization, pre-checkpoint quiescence across update/restore/rollback, `pg_restore --list` verification, explicit failure propagation with `EXIT/INT/TERM` restart traps, protected recovery backups, and `BACKUP_KEEP >= 1`), fail closed on missing `stepUp` security context, redact 2FA codes from audit logs, raise scrypt password hashing cost to OWASP-aligned `N=65536, r=8, p=2` with atomic compare-and-set rehash-on-login and dummy-hash timing equalization, omit `tokenHash` from `apikeys.create` output, use structured failure logging on payment webhooks, attest `install.sh` and its checksum alongside release tarballs, run the N-1 upgrade gate against stable `1.1.0`, and harden & announce native FindMeStill Discovery v0.1 integration (canonical RFC 7638 IDs, `unpublishDesk`, active desk grant listing, hardened `GET`/`HEAD` discovery responses, and §43 tracking under `C12.41`).

## 1.1.0

See the [v1.1.0 release record](https://github.com/CampDenman/freeholder/releases/tag/v1.1.0) for published builds, container digests, and Linux tarballs.

### Minor Changes

- **Code craft & modular architecture**: format 824 dense TypeScript modules with Prettier (`.prettierrc.json`), decompose the six largest core and admin modules (`media/service.ts`, `galleries/service.ts`, `BlockEditor.tsx`, `import/service.ts`, `invoicing/invoice-service.ts`, and `invoicing/payment-provider-service.ts`) into cohesive domain submodules behind backward-compatible barrel exports, and organize 495 flat modules across `invoicing/`, `subscriptions/`, and `media/` into clear domain subdirectories with zero breaking API, service, or migration changes.
- **Repository hygiene, slim scaffold & security patches**: retire the internal byte-hash provenance ledger and 584 unreferenced `deploy/` artifacts (-14 MB), slim `create-freeholder` to exclude internal tests, changesets, and audit ledgers (5,534 -> 2,811 scaffold files), curate `CHANGELOG.md` and `MASTER.md`, and patch `parse5` (`8.1.1`, GHSA-wp8c-jm64-5g84) and mobile `plist` (`5.2.2`, GHSA-rwwr-mcmf-whxp) with zero known advisories.

## 1.0.0

Initial stable public release of Freeholder — the open-source operating system
for a one-person business. See the
[v1.0.0 release record](https://github.com/CampDenman/freeholder/releases/tag/v1.0.0).

### Major Changes

- **Unified CRM spine & admin**: contacts, companies, notes, tasks,
  conversations, unified timeline, product-wide search, duplicate review with
  reversible merges, privacy export and erasure requests, retention policies,
  and append-only audit logs.
- **Public site, CMS & SEO/AEO**: visual block editor, pages, blog and
  comments, forms with lead recovery, popups, link-in-bio, help centre,
  multilingual locales with RTL support, structured data, XML sitemaps, and
  `llms.txt`.
- **Commerce, invoicing & subscriptions**: product catalog and variant matrix,
  cart and checkout, jurisdiction-aware tax, quotes, invoices, Stripe and
  manual payment adapters, recurring subscriptions, credit notes, refunds, and
  merchant payout accounting.
- **Booking, galleries, events & media**: availability scheduling, intake forms
  and waivers, client proofing galleries, digital and print delivery, event
  ticketing, sharp image rendition pipeline, and S3/R2/local object storage.
- **Email, broadcasts, automations & social**: transactional mail, unified
  message templates, audience segments, broadcasts, guardrailed automations,
  social composer and ingest, referrals, commissions, and loyalty rewards.
- **Security, MCP & self-hosting**: passkeys and session hardening, scoped
  staff RBAC, budgeted agent API keys, native MCP server, signed webhooks,
  OpenMLS end-to-end encrypted messaging, white-label Expo customer app,
  `create-freeholder`, `@freeholder/cli`, Docker/Linux/DigitalOcean/Railway/Render/Replit
  deploy recipes, and zero-downtime PostgreSQL migrations.

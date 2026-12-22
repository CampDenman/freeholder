# Changelog

All notable changes to Freeholder are recorded as changesets and summarized
here. The heading version is the same string `package.json`, health, OpenAPI
and the SDK publish.

## 1.1.0

See the [release record](https://github.com/CampDenman/freeholder/releases) for published builds.

### Minor Changes

- **Code craft & modular architecture**: format 824 dense TypeScript modules with Prettier (`.prettierrc.json`), decompose the six largest core and admin modules (`media/service.ts`, `galleries/service.ts`, `BlockEditor.tsx`, `import/service.ts`, `invoicing/invoice-service.ts`, and `invoicing/payment-provider-service.ts`) into cohesive domain submodules behind backward-compatible barrel exports, and organize 495 flat modules across `invoicing/`, `subscriptions/`, and `media/` into clear domain subdirectories with zero breaking API, service, or migration changes.
- **Repository hygiene, slim scaffold & security patches**: retire the internal byte-hash provenance ledger and 584 unreferenced `deploy/` artifacts (-14 MB), slim `create-freeholder` to exclude internal tests, changesets, and audit ledgers (5,534 -> 2,811 scaffold files), curate `CHANGELOG.md` and `MASTER.md`, and patch `parse5` (`8.1.1`, GHSA-wp8c-jm64-5g84) and mobile `plist` (`5.2.2`, GHSA-rwwr-mcmf-whxp) with zero known advisories.

### Patch Changes

- Harden Linux update/restore/rollback crash safety (`deploy/linux/freeholder` `flock` serialization, pre-update write quiescence, and protected recovery backups), fail closed on missing `stepUp` security context, redact 2FA codes from audit logs, raise scrypt password hashing cost with opportunistic rehash-on-login, omit `tokenHash` from `apikeys.create` output, use structured failure logging on payment webhooks, attest `install.sh` alongside release tarballs, and harden & announce native FindMeStill Discovery v0.1 integration (canonical RFC 7638 IDs, `unpublishDesk`, active desk grant listing, hardened `GET`/`HEAD` discovery responses, and §43 tracking under `C12.41`).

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

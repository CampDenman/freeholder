# Changelog

All notable changes to Freeholder are recorded as changesets and summarized
here. The heading version is the same string `package.json`, health, OpenAPI
and the SDK publish.

## 1.0.0

See the [release record](https://github.com/CampDenman/freeholder/releases) for published builds.

### Major Changes

- **Unified CRM spine & admin**: contacts, companies, notes, tasks, conversations, unified timeline, product-wide search, duplicate review with reversible merges, privacy export and erasure requests, retention policies, and append-only audit logs.
- **Public site, CMS & SEO/AEO**: visual block editor, pages, blog and comments, forms with lead recovery, popups, link-in-bio, help centre, multilingual locales with RTL support, structured data, XML sitemaps, and `llms.txt`.
- **Commerce, invoicing & subscriptions**: product catalog and variant matrix, cart and checkout, jurisdiction-aware tax, quotes, invoices, Stripe and manual payment adapters, recurring subscriptions, credit notes, refunds, and merchant payout accounting.
- **Booking, galleries, events & media**: availability scheduling, intake forms and waivers, client proofing galleries, digital and print delivery, event ticketing, sharp image rendition pipeline, and S3/R2/local object storage.
- **Email, broadcasts, automations & social**: transactional mail, unified message templates, audience segments, broadcasts, guardrailed automations, social composer and ingest, referrals, commissions, and loyalty rewards.
- **Security, MCP & self-hosting**: passkeys and session hardening, scoped staff RBAC, budgeted agent API keys, native MCP server, signed webhooks, OpenMLS end-to-end encrypted messaging, white-label Expo customer app, `create-freeholder`, `@freeholder/cli`, Docker/Linux/DigitalOcean/Railway/Render/Replit deploy recipes, and zero-downtime PostgreSQL migrations.

### Patch Changes

- Format dense TypeScript modules and tests consistently with Prettier, adding a repository `.prettierrc.json` configuration for clean code readability across `src/`, `app/`, `tests/`, and `scripts/`.
- Organize 495 flat modules across `src/modules/invoicing/`, `src/modules/subscriptions/`, and `src/core/media/` into cohesive domain subdirectories (`controlled/`, `credits/`, `legacy-bank/`, `merchant/`, `proration/`, `provider/`, `refunds/`, `tax/`, `multipart/`, `originals/`, `transfer/`, `writes/`).
- Decompose six large core and admin modules (`media/service.ts`, `galleries/service.ts`, `BlockEditor.tsx`, `import/service.ts`, `invoicing/invoice-service.ts`, and `invoicing/payment-provider-service.ts`) into cohesive domain submodules behind backward-compatible barrel exports.
- Curate `CHANGELOG.md` from concise domain release notes, slim the `create-freeholder` scaffold to exclude internal tests, changesets, and audit ledgers, and condense historical session diaries in `MASTER.md`.

# Freeholder

**The open-source operating system for a one-person business.**

Stop renting your business. Creators, freelancers, and small businesses today
duct-tape together a website builder, a storefront, a booking tool, a gallery
host, a CRM, an invoicing app, an email platform, and a social scheduler — each
one a monthly subscription, each one owning a silo of the same customer.

Freeholder replaces the rented stack with **one self-hosted, single-tenant
application** (Next.js + PostgreSQL + object storage) where every customer is
**one Contact record**: their bookings, orders, quotes, invoices, galleries,
portal messages, emails, and first-party analytics all live on one unified
timeline that you own outright.

- **Live site:** [freeholder.ai](https://freeholder.ai)
- **Live interactive demo:** [demo.freeholder.ai](https://demo.freeholder.ai/) *(shared hourly-resetting playground — use fictional data)*
- **Releases & container images:** [GitHub Releases](https://github.com/CampDenman/freeholder/releases) · `ghcr.io/campdenman/freeholder`
- **License:** [Apache-2.0](LICENSE)

---

## Quickstart

Pick the path that fits how you run servers. Every path runs the exact same
application and ends with a one-time owner claim link (`/setup#claim=…`).

### 1. Any Ubuntu/Debian server (no Docker, no Node required)

Installs the self-contained Linux release tarball, PostgreSQL, Caddy with
automatic HTTPS, systemd units, and nightly checksummed backups:

```sh
curl -fsSLO https://github.com/CampDenman/freeholder/releases/download/v1.1.1/install.sh
sudo sh install.sh                 # enter your domain, or press Enter for https://<ip>.sslip.io
sudo freeholder claim-link         # open once to create your owner account
sudo freeholder status             # verify health, HTTPS, storage, and backups
```

See [`deploy/linux/README.md`](deploy/linux/README.md) for S3 storage, offsite
backups, updates, and rollback.

### 2. Docker Compose (automatic HTTPS or localhost)

```sh
git clone --depth 1 --branch v1.1.1 https://github.com/CampDenman/freeholder.git
cd freeholder
deploy/docker-selfhost/selfhost.sh prepare --domain example.com   # or --localhost
deploy/docker-selfhost/selfhost.sh start
```

See [`deploy/docker-selfhost/README.md`](deploy/docker-selfhost/README.md) for
volumes, Spaces/S3 storage, backups, and upgrades.

### 3. DigitalOcean in one command

```sh
doctl auth init
npx @freeholder/cli launch --provider digitalocean --domain example.com --dry-run
npx @freeholder/cli launch --provider digitalocean --domain example.com
```

See [`deploy/digitalocean-droplet/README.md`](deploy/digitalocean-droplet/README.md)
and [`packages/cli/README.md`](packages/cli/README.md).

### 4. Scaffold a source project locally

```sh
npx create-freeholder my-business
```

Full walkthrough, hardware sizing, Replit/Railway/Render/App Platform recipes,
and AI coding-agent setup: [`GETTING_STARTED.md`](GETTING_STARTED.md) and
[`deploy/README.md`](deploy/README.md).

---

## What's inside

- **Website, Blog & Drag-and-Drop CMS** — pages, blog with WordPress WXR
  import, portfolio, design tokens, SEO-as-architecture (JSON-LD schema.org,
  canonical sitemaps, OG cards, 301 redirect tracking), and a built-in
  link-in-bio page on your own domain.
- **Unified CRM Spine** — contacts, organizations, canonical tags, typed custom
  fields, relationships, lifecycle stages, conflict-safe duplicate merge + undo,
  privacy export/erasure receipts, and a shared activity timeline written by
  every module.
- **Storefront & Commerce** — physical products, digital downloads, services,
  collections, coupons, gift cards, promotions, shipping/delivery quoting, and
  multi-provider payments (Stripe, PayPal, Square, Mollie, Razorpay, Paystack,
  Flutterwave) with integer minor-unit money handling across ISO-4217 currencies.
- **Quotes, Contracts & Invoicing** — negotiable proposals, e-signatures,
  deposits, payment plans, recurring invoices, refunds, and accounting exports.
- **Bookings, Rentals & Events** — availability rules, buffers, deposits,
  rescheduling, two-way Google/Outlook calendar sync, and ticketed events.
- **Client Galleries & Portal** — password/PIN galleries, proofing/selects,
  download tiers, watermarks, print sales, and a single passwordless client
  portal for every customer's quotes, invoices, bookings, galleries, and files.
- **Email, Broadcasts & Automations** — transactional email via your own
  Google/Outlook account or SMTP/provider adapter, newsletters, segmentation,
  drip automations, and an in-app notification inbox.
- **First-Party Privacy-First Analytics** — configurable consent modes, Core Web
  Vitals, UTM attribution, A/B experiments, reversible traffic-quality review,
  and visit → lead → quote → paid funnels joined directly to your CRM.
- **Internationalization** — default unprefixed locale plus prefixed locales,
  exhaustively ICU-checked English, French, Spanish, and Arabic (RTL) catalogs,
  and contact-preferred portal/email localization.
- **Community, Members & Federation** — member profiles, posts, encrypted
  direct/group messaging (OpenMLS), voice/video rooms, seller payouts, and
  signed ActivityPub federation.
- **Portable Contact Identity ([FindMeStill](https://findmestill.org))** —
  native support for the open, zero-dependency
  [FindMeStill Discovery v0.1](https://github.com/FreeholderApp/findmestill)
  protocol (`/admin/findmestill`, `/api/findmestill/discovery/[identity]`):
  verify and pin Ed25519-signed contact chains (`fms1-...`) that survive domain
  moves, explicitly publish or unpublish your business desk's signed discovery
  document, manage per-account desk grants, and link verified desks privately to
  CRM contacts and bookings (with full merge/undo and privacy-erasure support).
- **AI Assistant & Scoped MCP Server** — connect Claude, Codex, Cursor, or your
  own automation over Model Context Protocol (`/api/mcp`) with named, expiring,
  least-privilege API keys issued at `/admin/connect`.
- **Security & Ownership Built In** — scrypt passwords, mandatory 2FA for
  privileged roles (TOTP, WebAuthn passkeys, recovery codes), fresh step-up
  verification for critical actions, per-request CSP nonces, SSRF-hardened
  egress, fail-closed payment webhooks, encrypted credential storage, and
  verified database + media export/restore runbooks.

---

## Architecture

Freeholder is a **single-tenant toggleable monolith** (one deploy = one
business). Every feature module plugs into one service boundary (`defineService`)
so the admin UI, versioned HTTP API (`/api/v1/*`), generated TypeScript SDK
(`@freeholder/sdk`), OpenAPI spec, and MCP server enforce the exact same
authentication, scopes, rate limits, transactions, and audit log.

```
app/            Next.js App Router — public site, portal, admin, HTTP/MCP API
src/            Core spine, toggleable modules, adapters, MCP server
db/             PostgreSQL schema and reviewed SQL migrations
deploy/         Maintained deployment recipes and operational runbooks
packages/       Distributable npm packages (create-freeholder, @freeholder/cli, @freeholder/sdk, …)
plugins/        First-party portable plugins
native/openmls/ Reproducible Rust/WASM MLS messaging core
MASTER.md       Authoritative product specification and §43 completion checklist
```

## Status & specification

[`MASTER.md` §43](MASTER.md#43-product-completion-plan--the-live-checklist) is
the authoritative record of verified capabilities, operational runbooks, and any
remaining acceptance items (such as store-submitted mobile binaries or
provider-specific settlement drills). See [`SECURITY.md`](SECURITY.md) for the
vulnerability disclosure policy and supported versions, and
[`CHANGELOG.md`](CHANGELOG.md) for release notes.

## Contributing

Contributions are welcome under Apache-2.0 — including well-tested human and
AI-agent pull requests. Read [`CONTRIBUTING.md`](CONTRIBUTING.md),
[`AGENTS.md`](AGENTS.md), and [`CLAUDE.md`](CLAUDE.md) before opening a PR.

## Licensing & authorship

Freeholder-authored code and packages are licensed under **Apache-2.0** (see
[`LICENSE`](LICENSE) and [`LICENSING.md`](LICENSING.md)). Bundled third-party
assets retain their own license notices.

Freeholder was created, originally authored, and is owned and maintained by
**Tony Aly** ([tonyaly.com](https://tonyaly.com), `tony@paradisemodern.com`).
The canonical repository is hosted under `CampDenman/freeholder`. Contributors
retain their own copyright and contribute under Apache-2.0.

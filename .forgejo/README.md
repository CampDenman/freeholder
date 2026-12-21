<!-- Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0 -->
# `.forgejo/workflows` — self-hosted Forgejo CI and private deployment

GitHub keeps `.github/workflows` as the public pull-request gate. `.forgejo/workflows`
lets a self-hosted Forgejo mirror test the repository independently and run private
image-signing and deployment workflows without storing production SSH credentials
on public hosted runners.

## The shadowing rule

**`.forgejo/workflows/` shadows `.github/workflows/` on Forgejo.** When both
directories exist, Forgejo registers only `.forgejo/workflows`. A `.github`
workflow with no `.forgejo` twin is dormant on Forgejo while GitHub continues to
run `.github/workflows`.

## Workflow map

| `.github/workflows` | Twin here | Notes |
|---|---|---|
| `ci.yml` | `ci.yml` | Application gates, PostgreSQL-backed Vitest shards, dependency audit, and fail-closed `checks` fan-in |
| `security-scheduled.yml` | `security-scheduled.yml` | Scheduled dependency audit |
| `publish-image.yml` | `publish-image.yml` | Builds and signs an immutable digest with a repository-held cosign keypair for self-hosted mirrors |
| `deploy-demo.yml` | `deploy-demo.yml` | Private demo handover (`workflow_dispatch` / schedule) |
| `deploy-production.yml` | `deploy-production.yml` | Manual, explicitly confirmed production droplet deploy |

All external actions in `.forgejo/workflows` are pinned by full `https://data.forgejo.org/actions/...@<40-char-sha>` URLs and verified by `pnpm workflow:check`, and `pnpm` is activated via Corepack from `package.json`'s `packageManager` field.

## Secrets for `publish-image.yml`

Configure these repository secrets on your Forgejo instance (none are committed to
the repository; the workflow fails closed if any is missing):

| Secret | Purpose |
|---|---|
| `FORGE_API_TOKEN` | Reads `/actions/runs` to verify CI passed on the exact commit SHA |
| `FORGE_REGISTRY` | Registry host (e.g. `forge.example.com`) |
| `FORGE_REGISTRY_USER` / `FORGE_REGISTRY_TOKEN` | Registry credentials for `docker login` |
| `FORGE_IMAGE_REPOSITORY` | Image repository path (e.g. `forge.example.com/owner/freeholder`) |
| `FREEHOLDER_COSIGN_PRIVATE_KEY` / `FREEHOLDER_COSIGN_PASSWORD` | Signs the pushed digest |
| `FREEHOLDER_COSIGN_PUBLIC_KEY` | Verifies the signature in the same run |

Generate the signing keypair once on an operator workstation:

```sh
cosign generate-key-pair          # writes cosign.key (private) and cosign.pub
```

Store `cosign.key` and its password in the Forgejo secret store. Install `cosign.pub`
as `FREEHOLDER_COSIGN_PUBLIC_KEY` and on target hosts as `publisher.cosign_key`
for `scripts/docker-updater.py` (root-owned, not group-writable).

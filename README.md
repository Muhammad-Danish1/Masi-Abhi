# Masi Abhi

Verified domestic workers for Lahore — customer + worker mobile app, admin
dashboard and API. Product, business and design decisions live in
[`PROJECT_STATUS.md`](PROJECT_STATUS.md); the backend specification is in
[`docs/backend/`](docs/backend/).

## Repository

```
apps/
  web/        Next.js — admin dashboard + the whole API (Hono under /api)
  mobile/     Expo — one app for customers (/customer) and workers (/worker)
packages/
  contracts/  API endpoint contracts (zod) shared by server and apps
  api-client/ Typed fetch client built from the contracts
  core/       Pure business logic: money, Pakistan time, IDs, pricing rules
  db/         Drizzle schema, migrations, test-database harness
  i18n/       Roman Urdu (default), English, Urdu
  ui-tokens/  Design tokens from design-source/masi.css (web CSS + mobile theme)
  config/     Shared TypeScript and ESLint config
design-source/ The approved design (193 screens) — the reference for all UI
```

## Getting started

This branch supports local development. The mobile and admin sign-in flows use
local accounts. Payments, identity checks and messaging use simulated providers.
The API refuses to run with those providers in production. A production build
defaults to production settings. Set `APP_ENV=local` only for a local preview
with a disposable database.

Requirements: Node 22 (`.nvmrc`), pnpm 10 (`corepack enable`), Docker.

```bash
pnpm install
docker compose up -d db          # Postgres 17 + PostGIS for dev and tests
pnpm test                        # unit + database integration tests
pnpm dev                         # web on :3000, Expo dev server
```

Useful commands:

| Command                            | What it does                                      |
| ---------------------------------- | ------------------------------------------------- |
| `pnpm typecheck` / `lint` / `test` | Run across every package (Turborepo, cached)      |
| `pnpm format`                      | Prettier                                          |
| `pnpm db:generate`                 | New migration from schema changes (`packages/db`) |
| `pnpm db:migrate`                  | Apply migrations to `DATABASE_URL`                |
| `pnpm tokens:css`                  | Regenerate CSS variables after editing tokens     |

Tests that touch the database get their own freshly migrated database per
test file (cloned from a template), so they run in parallel without sharing
state. Point `TEST_DATABASE_URL` at any Postgres with PostGIS if you don't use
the compose service.

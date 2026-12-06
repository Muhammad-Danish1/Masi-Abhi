# Phase 3 report — backend modules ①–⑨

6 Dec 2026 · branch `claude/upbeat-goodall-hugr5b`

The whole backend in `docs/backend/` is built: every module has its tables,
business rules, typed API, background jobs and integration tests. Each module
spec ends with **Implementation notes (Phase 3)** for the decisions made while
building it, and what isn't done yet.

## In numbers

|                |                                                                                                    |
| -------------- | -------------------------------------------------------------------------------------------------- |
| Modules        | 9 (① – ⑨), one commit each                                                                         |
| Migrations     | 12 (`packages/db/migrations`)                                                                      |
| API endpoints  | ~300 typed contracts (`packages/contracts`)                                                        |
| Scheduled jobs | 14 (`apps/web/src/server/jobs/registry.ts`)                                                        |
| Tests          | 147 API integration tests on a real Postgres + PostGIS, 81 unit tests of the rules in `@masi/core` |
| Check          | `pnpm turbo run typecheck lint test`: 24/24 tasks pass                                             |

## What each module does

| #   | Module                             | Main pieces                                                                                                                                                                                          |
| --- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ①   | Identity, staff, settings, catalog | Phone OTP sign-in, one role per phone, staff roles and permissions, audit log, business settings, areas (PostGIS), services, packages and pricing, uploads, notifications engine, outbox             |
| ②   | Workers & verification             | Registration, documents, NADRA check, police certificate, guarantor, references, interview, levels 1–3                                                                                               |
| ③   | Monthly hiring                     | Request → 24 h shortlist of 3 → trial → agreement (model contract) → police registration → placement fee in 2 instalments, bring-your-own masi, invites                                              |
| ④   | Placement ops                      | Monthly check-in, leave, salary statements and payment, substitutes, bench and standby pay, replacement under guarantee, ending with notice, attendance bonus                                        |
| ⑤   | One-time bookings                  | Pricing, dispatch (auto and manual), offers, check-in by code or selfie, extensions, cash and online settlement, cancellations, no-shows, ratings                                                    |
| ⑥   | Money                              | Double-entry ledger, payments, wallet, payouts, dues, cash reconciliation, refunds and adjustments, plans and subscriptions, promo codes, referrals, advances                                        |
| ⑦   | Communication                      | Notification feed, chats per booking, placement and hiring request (phone numbers masked), masked calls, WhatsApp CRM, broadcasts with quiet hours                                                   |
| ⑧   | Support & safety                   | Tickets (TK/WR/IN), claims paid from the damage fund with the masi's share recovered in instalments, SOS with live location, suspensions and blacklists, daily fraud scan                            |
| ⑨   | Training, content, reports         | Courses, lessons and quizzes with certification, assigned courses with voice reminders, banners, FAQs, policy versions with re-acceptance, admin dashboard, CSV/PDF reports, scheduled report emails |

## Decisions worth knowing

- **Money** is stored in integer paisa. Every movement is one balanced ledger
  transaction. Wallets and dues can't go below zero.
- **Idempotency.** Every job and webhook is idempotent. Side effects
  (push, SMS, WhatsApp, calls, email, realtime) go through an outbox written in
  the same transaction, so a rollback never sends a message.
- **Rules live in `@masi/core`.** Pricing, salary, levels, quiet hours, quiz
  scoring and report schedules are pure functions with unit tests, and the
  apps can reuse them.
- **Times.** Times are stored in UTC. Days, schedules and reports use Pakistan
  time (PKT).
- **Security.** Row-level security is on for every table, and access goes
  through the API. Staff endpoints check permissions per role. Uploads are
  private and served through short-lived signed URLs.
- **Workers' safety comes first:**
  - A masi's reports are confidential.
  - A masi can block a household on the spot.
  - SOS reaches the safety team, her emergency contacts and the admin board at once.
  - A suspended masi can't go online.

## How to run

```bash
docker compose up -d db
```

```bash
pnpm install
```

```bash
pnpm db:migrate
```

```bash
pnpm dev
```

```bash
pnpm turbo run typecheck lint test
```

- The API is served by the web app under `/api`.
- Jobs are called at `POST /api/jobs/:name` with the `CRON_SECRET` bearer.
- Copy `apps/web/.env.example` to `apps/web/.env.local` first.

## Faked or waiting on vendors

All external services sit behind `apps/web/src/server/providers/types.ts`, and
**the app uses the fake implementations everywhere today**
(`providers/fakes.ts`), including in `pnpm dev`. Each one needs a vendor and a
real adapter:

| Provider                            | Waiting on                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| Payments                            | JazzCash and Easypaisa directly, or an aggregator; card tokenisation                    |
| Payouts                             | Bank or wallet disbursement agreement                                                   |
| SMS, WhatsApp, voice calls          | Provider choice; WhatsApp templates approved (`sos_alert`, `crm_reply`, `broadcast`, …) |
| Number masking                      | Pakistani virtual numbers                                                               |
| Identity                            | NADRA Verisys access                                                                    |
| PDF documents                       | Renderer and templates (agreement, salary statement, report)                            |
| Push, storage, realtime, auth admin | Supabase project (fits the stack; adapters still to write)                              |
| Maps / ETA                          | Uses distance × 1.4 today; Google or another provider later                             |

## Open items for Phase 4

- **No seed data yet.** The root `db:seed` and `db:reset` scripts point at
  scripts that don't exist. The plan is to seed from the design's sample data
  (Ayesha, Shazia, Sana, DHA Phase 5 …) at the start of Phase 4.
- **Business numbers still to set:** real prices, the placement fee,
  commission, standby pay and bonuses. Today they are sample values in
  settings, and staff can change them in the admin.
- **Small gaps** are listed under "Not yet" in each module's notes. For
  example:
  - Broadcast open tracking.
  - Two fraud rules: cash jobs without check-in, and duplicate CNIC (sign-up
    already refuses a duplicate CNIC).
  - Two needs-attention items on the dashboard: empty bench, and overdue
    police registration.
  - "Freezing" a booking on SOS.
- **Infrastructure:**
  - Supabase project and region.
  - Cron schedules for the 14 jobs.
  - Realtime authorization rules in `supabase/`.

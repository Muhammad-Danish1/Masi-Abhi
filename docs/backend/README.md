# Masi Abhi — Backend specification

Derived from the 193 approved screens in `design-source/` and the decisions in
[`PROJECT_STATUS.md`](../../PROJECT_STATUS.md). This is the contract for Phase 3
(backend) and Phase 4 (UI integration): every screen's data and every button's
action maps to an entity, a rule and an endpoint listed here.

| #   | Module                                                       | Screens (examples)                                                                                                                     |
| --- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| ①   | [Identity, staff, settings, catalog](01-platform.md)         | c-login, c-otp, s-role, c-profile-setup, c-address, a-login, a-2fa, a-staff, a-settings, a-services, a-areas                           |
| ②   | [Workers & verification](02-workers.md)                      | w-reg-\*, w-verify-status, w-sheet-interview, a-workers, a-worker-verify, a-worker-new, a-modal-reject                                 |
| ③   | [Monthly hiring](03-hiring.md)                               | c-hire-\*, c-matches, c-trial-book, c-cnic, c-agreement, c-bring-\*, w-monthly-offer, a-placements                                     |
| ④   | [After placement](04-placement-ops.md)                       | c-my-masi, c-sheet-leave/salary/substitute/fee, c-replacement\*, c-end-contract, w-attendance, w-leave, w-bench, a-attendance, a-bench |
| ⑤   | [One-time bookings](05-bookings.md)                          | c-onetime\*, c-finding, c-assigned, c-tracking, c-in-progress, c-job-done, c-rate, w-job-\*, w-checkin, a-bookings, a-dispatch         |
| ⑥   | [Money](06-money.md)                                         | c-wallet, c-checkout, c-payment-\*, c-plans, c-referral, w-earnings, w-withdraw, w-dues, w-advance, a-payments, a-promotions           |
| ⑦   | [Communication](07-communication.md)                         | c-chat, c-call, c-notifications, w-chat, a-crm, a-content (broadcast)                                                                  |
| ⑧   | [Support & safety](08-support-safety.md)                     | c-report, c-ticket, c-sos\*, w-report, w-sos\*, a-complaints, a-safety, a-fraud, a-modal-block                                         |
| ⑨   | [Training, content, reports](09-training-content-reports.md) | w-training, w-lesson, a-training, a-content-pages, a-reports, a-dashboard                                                              |
| —   | [Jobs, webhooks, providers](10-jobs-webhooks-providers.md)   | Everything that happens without a button press                                                                                         |

## Architecture recap

- One Hono API mounted in Next.js at `/api`. Mobile + admin both call `/api/v1/*`;
  third parties call `/api/webhooks/*`; Supabase Cron calls `/api/jobs/*`.
- Every endpoint is declared once in `packages/contracts` (method, path,
  audience, permission, zod input/output). The server registers it with
  `route()`; the mobile client calls it through `@masi/api-client`.
- Layers inside `apps/web/src/server`: `http` (routing, auth, errors) →
  `modules/<name>/` (`*.routes.ts` thin handlers → `*.service.ts` business
  operations in a transaction → `*.repo.ts` queries when shared) → `@masi/db`.
  Pure rules (pricing, salary, fees, levels, matching) live in `@masi/core` and
  are unit-tested without a database.
- Supabase provides Auth (phone OTP, staff email + MFA), Storage (private
  buckets, signed URLs) and Realtime (private broadcast). Clients use Supabase
  directly for exactly those three things; everything else goes through the API.

## Conventions

| Topic       | Rule                                                                                                                                                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IDs         | UUID (`gen_random_uuid()`). Human references (`MA-20481`, `PL-0944`, `TK-3381`, `WR-208`, `SOS-061`, `IN-114`, `RP-1093`, `MA-TX-50311`, `MA-PO-88214`, `WK-1874`, `CU-10482`) come from `counters` via `nextReference()`.                                    |
| Money       | Integer **paisa** everywhere (`*_paisa` columns, `*Paisa` JSON). Percentages in basis points (`bps`, 1500 = 15%). Never floats.                                                                                                                               |
| Time        | Instants are UTC `timestamptz`, ISO strings in JSON. Calendar days are Pakistan-local `YYYY-MM-DD`; times of day `HH:mm`. Pakistan is fixed UTC+5 (no DST). Weekdays ISO 1 = Pir (Mon) … 7 = Itwar (Sun).                                                     |
| Language    | `ur-Latn` (Roman Urdu, default), `en`, `ur`. Server-generated text (notifications, SMS) is rendered in the recipient's language; catalog content is stored as `{ "ur-Latn", "en", "ur" }`.                                                                    |
| Phones      | Stored E.164 (`+923001234567`). Responses show `0300 •••• 567` unless the caller owns the number or is staff with `phone.reveal` (audited).                                                                                                                   |
| CNIC        | Encrypted (AES-256-GCM, versioned key) + HMAC hash for duplicate/blacklist checks. Shown masked (`35202-•••••••-8`).                                                                                                                                          |
| Errors      | `{ error: { code, reason, message, details? } }`. `code` is generic (`validation_failed`, `not_found`, `conflict`, `precondition_failed`…); `reason` is the machine-specific cause (`booking.already_assigned`, `worker.dues_over_limit`) the apps switch on. |
| Lists       | App feeds: `?cursor=&limit=` → `{ items, nextCursor }` (keyset). Admin tables: `?page=&pageSize=` → `{ items, page, pageSize, total }`. Filters are query params.                                                                                             |
| Writes      | Every state change runs in one DB transaction; side effects (push, SMS, WhatsApp, realtime) are written to the `outbox` in the same transaction and delivered after commit.                                                                                   |
| Idempotency | Money-moving POSTs accept `Idempotency-Key`; provider callbacks are idempotent on the provider reference.                                                                                                                                                     |
| Audit       | Every staff mutation and every sensitive read (documents, real phone numbers) writes `audit_logs`.                                                                                                                                                            |
| Versioning  | `/api/v1`. Breaking changes get `/v2` routes; the app's minimum version is enforced via `GET /v1/app/config`.                                                                                                                                                 |
| Auth        | `Authorization: Bearer <Supabase access token>`. Role and status are read from `users` on each request (not JWT claims), so blocks apply immediately. Staff sessions must be MFA (`aal2`) in staging/production.                                              |

## Glossary

| Term                          | Meaning                                                                                            |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| Masi / worker                 | Domestic worker. Role `worker`.                                                                    |
| Baji / ghar wale              | The household employing a masi. Role `customer`.                                                   |
| Placement                     | A monthly hiring — from request, through shortlist and trial, to an active employment and its end. |
| Trial day                     | A paid 3-hour working day before hiring (`bookings.kind = trial`).                                 |
| Shortlist                     | 3 workers a hiring manager hand-picks (and confirms with) for a request, within 24 h.              |
| Qist                          | Instalment. The placement fee is paid in two.                                                      |
| Haazri / chhutti              | Attendance / leave.                                                                                |
| Police indraj                 | Registering the worker with Lahore Police at the customer's address (done by Masi Abhi, free).     |
| Bench                         | Level 2+ workers on paid standby who cover substitutes and replacements.                           |
| Substitute                    | A bench worker covering a single day for an absent monthly masi.                                   |
| Replacement                   | A new permanent masi when the current one leaves (free within the guarantee, 48 h SLA).            |
| Dues (company hissa)          | What a worker owes Masi Abhi after collecting cash for a job.                                      |
| Bring-own (apni masi laayein) | A customer brings their existing masi onto the platform (verification + indraj + agreement).       |
| Baji invite                   | The reverse: a worker invites another household she already works for.                             |
| Saheli referral               | A worker refers a friend; rewarded after the friend works 30 days.                                 |

## Decisions taken while writing this spec

The design leaves a few things open or slightly inconsistent. These are the
choices the backend implements (all can be changed in settings or one module):

1. **Salary formula** — `hours/day × round(days/week × 52 / 12) × Rs 192`, rounded to the nearest Rs 500, plus task add-ons (khana +3,000 part-time / +5,000 full-day & live-in; bachay +2,000; buzurg +3,000). Live-in is priced as full-day (8 h). Reproduces every number in the design (15,000 · 7,500 · 18,000 · 40,000).
2. **Verification levels** — L1 = CNIC/NADRA match + face match + age ≥ 18 + orientation/interview → one-time jobs. L2 = L1 + verified guarantor + 2 positive references → monthly, trial, bench. L3 = L2 + valid police certificate → children, elderly, live-in. A bring-own masi needs L1 (the customer already knows her).
3. **Placement fee** — 50% of the monthly salary in two equal qist: qist 1 at signing, qist 2 due on day 30 if the same masi is still working. If she leaves before day 30 and a replacement is made, qist 2 moves to the replacement and is due on its day 30; if the customer ends without replacement, qist 2 is waived.
4. **Cancellation** — free while no masi is assigned or more than 12 h before start; otherwise Rs 300, half to the assigned masi(s). For cash bookings the fee becomes a customer receivable collected at the next checkout.
5. **One-time worker pay** — fixed per package (stored on the package, e.g. Rs 2,800 × 2 for "poora ghar"); hourly services pay `price × (1 − commission 15%)`. Area multiplier and night/Sunday surcharge scale both price and pay. Promo discounts are borne by Masi Abhi, never by the masi.
6. **Cash jobs** — the lead masi collects all cash. Her dues increase by `cash − her own pay`; helpers are credited to their wallets. Dues auto-settle from later digital earnings; above Rs 1,500 the worker gets no new offers and payouts are held.
7. **Two kinds of advance** — a _household advance_ the customer gave her masi (recorded in the app, recovered from the next salary statement — the onboarding/"Meri Masi" sheet), and a _Masi Abhi advance_ (interest-free loan to the worker, up to Rs 5,000, recovered in 1–3 monthly qist from earnings that pass through the app; any shortfall becomes dues).
8. **Salary through the app** goes to the masi's wallet (minus any Masi Abhi advance qist) and is auto-withdrawn to her default payout account; "cash de diya" records the statement as paid without moving money.
9. **Substitutes** — free within the plan quota (Plus 2, Premium 4 days/month) and always free during a replacement under guarantee; otherwise charged at the one-time hourly rate (Basic customers can still get one). The bench masi is paid a substitute rate per hour by Masi Abhi.
10. **Check-in** — monthly: one tap within 40 m of the home, otherwise the customer's 4-digit code. One-time/trial/substitute: the start code, or selfie + 40 m geofence when the customer can't give the code.
11. **Attendance bonus** — Rs 1,000 from Masi Abhi for a month with no unexcused absence (`absent`); approved leave doesn't break it.
12. **Dispatch** — instant ("Abhi chahiye") bookings auto-dispatch: favourites first, then the best 3 nearby online L1+ workers per open slot, 45 s to accept. Scheduled bookings auto-dispatch with a 2-minute window unless `dispatch.auto` is off, in which case they wait in the admin dispatch queue.
13. **WhatsApp OTP** — Supabase's send-SMS hook delivers the code by SMS and WhatsApp together (the login toggle becomes a note, not a switch).
14. **Payouts** — worker withdrawals up to Rs 5,000 are auto-approved when the worker has no dues hold or fraud flag; larger ones wait for finance approval.

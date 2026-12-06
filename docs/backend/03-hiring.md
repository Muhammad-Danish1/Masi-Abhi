# ③ Monthly hiring

Screens: c-home (monthly card), c-service-detail, c-hire-type, c-hire-tasks,
c-hire-schedule, c-household, c-hire-prefs, c-hire-searching, c-matches,
c-sheet-filters, c-no-matches, c-worker-profile, c-reviews, c-sheet-call,
c-trial-book, c-cnic, c-checkout, c-booking-confirmed, c-trial-feedback,
c-agreement, c-placement-done, c-bring-masi, c-bring-status, c-bring-done,
c-invite-accept, w-monthly-offer, w-agreement, w-invite-accept,
w-invite-baji, a-placements, a-placement-detail, a-crm (create request).

## Entities

| Table                  | Key fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `placements`           | `reference` (PL-…), `kind` (`new`/`replacement`/`bring_own`), `status`, `customer_id`, `address_id`, `worker_id` (chosen/active), requirement (`work_type`, `tasks[]`, `weekdays[]`, `start_time`, `end_time`, `start_date`, preferences jsonb: experience, age band, languages, trained only, references verified), `salary_paisa` + `salary_breakdown` (frozen at request), `notes`, `source` (app/whatsapp/call/crm), `hiring_manager_id`, `shortlist_due_at`, `delayed_until` + `delay_message`, `replaces_placement_id`, `started_on`, `guarantee_until`, `ended_on`, `end_reason`, `ended_by` |
| `shortlist_candidates` | `placement_id`, `worker_id`, `match_score`, `distance_m`, `consent` (asked/agreed/declined), `note`, `sent_at`, `customer_action` (trial_booked/passed), `rank`                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `agreements`           | `placement_id`, `version`, `terms` jsonb (tasks, days, times, start date, salary, pay window, paid leaves, Eid leaves, per-day deduction, notice days, rights), `pdf_paths` {en, ur}, `customer_signed_at`, `worker_signed_at`, `status` (draft/partially_signed/signed/void)                                                                                                                                                                                                                                                                                                                       |
| `otp_challenges`       | `user_id`, `purpose` (agreement_sign), `subject_id`, `code_hash`, `expires_at` (10 min), `attempts` (max 5), `consumed_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `placement_fees`       | `placement_id`, `installment` (1/2), `amount_paisa`, `due_on`, `status` (scheduled/due/paid/waived/moved), `payment_id`, `waive_reason`                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `police_registrations` | `placement_id`, `worker_id`, `police_station`, `status` (pending/filed/registered/failed), `due_by`, `reference_no`, `filed_by`, `registered_on`                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `follow_up_calls`      | `placement_id`, `milestone` (day30/day60/day90/welfare), `party` (customer/worker), `due_on`, `status` (due/done/missed), `outcome` (ok/issue), `notes`, `done_by`                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `invites`              | `code`, `kind` (`bring_own`: customer → masi · `baji`: masi → household), `inviter_id`, `invitee_phone`, `invitee_name`, `placement_id`, `status` (sent/accepted/expired), `expires_at`                                                                                                                                                                                                                                                                                                                                                                                                             |

Trial days are `bookings` with `kind = trial` (see ⑤) linked to the placement.

## Status flow

```
new / replacement:
requested ──HM sends 3──► shortlist_sent ──customer books trial──► trial_scheduled
    │  (24 h SLA; "delay" keeps status,                 │ trial done + "Haan, hire"
    │   sets delayed_until = +48 h)                      ▼
    │                                    shortlist_sent ◄─ "Nahi" ── trial_completed
    │                                                    │ hire
    ▼                                                    ▼
 cancelled                                  agreement_pending ──both sign + qist 1 paid──► active ──► ended
bring_own:
invited ──masi accepts──► verifying (Center, needs L1) ──► agreement_pending ──sign + fee──► active ──► ended
```

## Rules

- **Fair salary** (`@masi/core` `monthlySalary`): `hours/day × round(days/week × 52/12) × fair rate`, rounded to Rs 500, plus task add-ons for the work type. The customer can't change it; the quote endpoint returns the breakdown shown on c-hire-prefs.
- **Who can be shortlisted:** approved, level ≥ 2 (≥ 3 if tasks include bachay/buzurg or work type is live-in), serves the address' area within her radius, available on the requested weekdays/times (minus active placements and "mere ghar"), not blocked by or blocking the customer, preferences satisfied (trained only, experience).
- **Match score** (0–100): skills 35 · distance 25 (≤ 1 km full, 5 km zero) · rating 20 (new workers 0.6) · timing fit 20. HM sees candidates ranked; the worker must agree (`consent = agreed`) before she can be sent.
- **Shortlist SLA** 24 h from request (`shortlist_due_at`); HM may mark delayed (c-no-matches) with suggestions; jobs alert at 20 h and breach.
- **Customer CNIC** must be verified (or pending with documents uploaded) before a trial can be booked; asked once (c-cnic).
- **Trial**: 3 h on a chosen date/time (≥ tomorrow, 08:00–15:00 starts), fee = service trial fee (Rs 1,500 default) paid 100% to the masi + platform fee; the masi accepts the trial offer (w-monthly-offer). Trial under a replacement is free (paid by Masi Abhi).
- **Hire** after trial → agreement generated from the requirement; both sign by OTP; customer pays qist 1 at signing; placement becomes `active` when both signatures and qist 1 are in. Start date from the requirement (moved to the next working day if passed).
- **Placement fee** = 50% of salary split in 2 (`splitEvenly`); qist 2 due day 30 if the same worker is active (see README decision 3). Bring-own: one fee of Rs 1,500 at signing, no qist 2, no shortlist, no trial; worker pays nothing.
- **On activation:** police registration (due in 3 days), follow-up calls for both parties at day 30/60/90 (monthly welfare call for live-in), guarantee until start + 90 days, attendance schedule starts, worker's other offers for the same slots are withdrawn.
- **Baji invite** (worker invites a household she already works for): sends a WhatsApp invite; when the household joins and activates a bring-own placement, the worker gets Rs 500.

## Endpoints

| Method & path                                                                | Who                 | Screens                              |
| ---------------------------------------------------------------------------- | ------------------- | ------------------------------------ |
| `POST /v1/customer/hiring/quote`                                             | customer            | c-hire-tasks/schedule/prefs (salary) |
| `POST /v1/customer/placements`                                               | customer            | c-hire-prefs "Request bhejein"       |
| `GET /v1/customer/placements`                                                | customer            | c-my-masi (list), c-home             |
| `GET /v1/customer/placements/:id`                                            | customer            | c-hire-searching, c-bring-status     |
| `GET /v1/customer/placements/:id/shortlist`                                  | customer            | c-matches                            |
| `POST /v1/customer/placements/:id/shortlist/refresh`                         | customer            | c-sheet-filters "Nayi shortlist"     |
| `PATCH /v1/customer/placements/:id`                                          | customer            | edit requirement (c-matches "Edit")  |
| `DELETE /v1/customer/placements/:id`                                         | customer            | cancel request                       |
| `GET /v1/customer/workers/:id` · `/reviews`                                  | customer            | c-worker-profile, c-reviews          |
| `GET /v1/customer/workers/:id/trial-slots`                                   | customer            | c-trial-book                         |
| `PUT /v1/customer/cnic`                                                      | customer            | c-cnic                               |
| `POST /v1/customer/placements/:id/trials`                                    | customer            | c-trial-book → c-checkout            |
| `POST /v1/customer/bookings/:id/trial-feedback`                              | customer            | c-trial-feedback                     |
| `GET /v1/customer/placements/:id/agreement`                                  | customer            | c-agreement                          |
| `POST /v1/customer/placements/:id/agreement/otp`                             | customer            | OTP for signing                      |
| `POST /v1/customer/placements/:id/agreement/sign`                            | customer            | "Sign & pay"                         |
| `POST /v1/customer/bring-own`                                                | customer            | c-bring-masi                         |
| `GET /v1/invites/:code`                                                      | any                 | c-invite-accept, w-invite-accept     |
| `POST /v1/invites/:code/accept`                                              | any                 | invite accept (either side)          |
| `GET /v1/worker/placements` · `/:id`                                         | worker              | w-jobs (monthly), w-job-detail       |
| `GET /v1/worker/placements/:id/agreement` · `POST .../otp` · `POST .../sign` | worker              | w-agreement                          |
| `POST /v1/worker/baji-invites`                                               | worker              | w-invite-baji                        |
| `GET /v1/admin/placements`                                                   | `placements.view`   | a-placements (kanban, KPIs)          |
| `GET /v1/admin/placements/:id`                                               | `placements.view`   | a-placement-detail                   |
| `POST /v1/admin/placements`                                                  | `placements.manage` | a-crm "Hiring request banayein"      |
| `PATCH /v1/admin/placements/:id`                                             | `placements.manage` | edit requirement, assign HM          |
| `DELETE /v1/admin/placements/:id`                                            | `placements.manage` | cancel while hiring (trial refunded) |
| `GET /v1/admin/placements/:id/suggestions`                                   | `placements.manage` | ranked candidates                    |
| `POST /v1/admin/placements/:id/candidates` · `PATCH .../:candidateId`        | `placements.manage` | add, consent result                  |
| `POST /v1/admin/placements/:id/shortlist/send`                               | `placements.manage` | "Shortlist bhejein"                  |
| `POST /v1/admin/placements/:id/delay`                                        | `placements.manage` | c-no-matches message                 |
| `PATCH /v1/admin/police-registrations/:id`                                   | `placements.manage` | indraj filed/registered              |
| `GET /v1/admin/follow-ups` · `POST /v1/admin/follow-ups/:id/complete`        | `placements.manage` | 30/60/90 calls                       |

## Implementation notes

Code: `apps/web/src/server/modules/hiring/`, tests in `hiring.test.ts` (17 end-to-end
cases through the typed client). Salary, matching weights, trial dates and fee
splits are pure functions in `packages/core/src/hiring.ts`.

- **Salary** (`salary.ts`): the base comes from the fair hourly rate × hours ×
  working days; every monthly service whose tasks were chosen adds its add-on for
  the work type (khana +Rs 3,000 part-time, set per service in a-services). The
  salary and its breakdown are frozen on the placement. Part-time over 8 h is
  refused (`hiring.too_long`). Monthly hires need level 2 (level 3 for live-in or
  sensitive tasks), via `hiringLevel`.
- **Request** (`requests.ts`): the least-loaded active hiring manager covering the
  area is assigned. Changing the work, days or times re-prices and restarts the
  search (candidates not yet shown are dropped; they agreed to the old terms); the
  start date, preferences and notes just update. "Nayi shortlist" marks the
  masiyan shown and not tried as `passed` and restarts the 24 h promise.
- **Matching** (`matching.ts`): one SQL query applies eligibility (approved, level,
  ≥ 1 task, work type, area or radius, not blocked, preferences, and free: no
  active or pending placement and no "mere ghar" home overlapping ±30 min, live-in
  taking the whole day); scoring is in JS (skills 35 · distance 25 · rating 20 ·
  timing 20). "Trained only" is stored but not enforced until ⑨ adds courses.
- **Shortlist**: only candidates who agreed can be sent, ranked in the order sent;
  the customer is notified. A delay extends the promise by `shortlistDelayHours`
  and shows the hiring manager's message and suggestions (c-no-matches).
- **Trials** (`trials.ts`): a trial is a booking of kind `trial` with
  `requestedWorkerId`. The booking engine calls the kind handler
  (`bookings/kinds.ts`, resolved lazily to keep the import cycle safe): the offer
  goes only to her, with hours to answer (until min(now + 12 h, start − 2 h)); if
  she declines, lets it expire, cancels or doesn't show, the trial is cancelled
  without a fee and refunded, her candidacy becomes `unavailable` and the request
  returns to `shortlist_sent`. Completion asks "hire karein?". The customer CNIC is
  required before the first trial (`policy.customerCnicForMonthly`); it is stored
  encrypted and `pending` until staff verify it (⑦). Trial ratings belong to the
  booking; the placement itself is rated when it ends (④).
- **Agreement** (`agreements.ts`): rendered in English and Urdu through the
  documents provider; a new version voids the previous one and recreates the unpaid
  fees. Each side signs with a 6-digit SMS code (`platform/otp.ts`: 10 min, 60 s
  resend limit, 5 wrong tries lock it). Qist 1 (or the bring-own fee) is due at
  signing; "Sign & pay" signs then starts a `placement_fee` payment, and a failed
  payment keeps the signature so the retry only pays. The placement starts
  (`activation.ts`) when both have signed and nothing is due at signing.
- **Start**: start date = the agreed date, or the next working day if that passed;
  guarantee window from settings; police indraj due in 3 days; 30/60/90-day calls
  for both sides (and monthly welfare calls for live-in); qist 2 dated start + 30;
  her other candidacies at clashing times are released; a baji invite bonus is paid
  to the masi's wallet once (`invite:{id}:bonus`).
- **Invites** (`invites.ts`): 8-character codes, valid 7 days, sent by WhatsApp.
  The invitee's phone must match the signed-in user. Bring-own goes to
  `verifying` until she is verified (the workers module advances it), otherwise
  straight to the agreement. Baji invites create a bring-own placement for the
  household when they accept with an address.
- **Jobs**: `hiring.sla` (every 15 min) warns the hiring manager 4 h before the
  promise and flags breaches for the board; `hiring.daily` makes qist 2 due (and
  notifies), marks calls not made within 7 days as missed, and expires invites (a
  bring-own request whose masi never joined is cancelled).
- **Not yet**: promos on placement fees; customer CNIC verification (⑦);
  replacement placements carry no fee schedule (④ handles moving qist 2).

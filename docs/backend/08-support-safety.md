# ⑧ Support & safety — tickets, claims, SOS, blocks, fraud

Screens: c-help, c-report, c-ticket, c-safety, c-sos-confirm, c-sos,
c-sheet-contact, w-help, w-report, w-sos-confirm, w-sos, a-complaints,
a-modal-refund (claims), a-safety, a-modal-incident, a-modal-block, a-fraud.

## Entities

| Table                 | Key fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tickets`             | `reference` (TK- customer, WR- worker, IN- staff incident), `raised_by`, `raiser_role`, `against_id`, `booking_id`, `placement_id`, `category` (theft/damage/misbehaviour/poor_work/late_no_show/harassment/overwork/not_paid/false_accusation/unsafe_home/payment/refund/payout/other), `description`, `voice_path`, `photo_paths[]`, `claim_paisa`, `confidential`, `block_requested`, `priority` (low/medium/high/critical), `status` (open/in_review/waiting_on_user/resolved/closed), `stage` (report/review/decision/payment), `team` (support/safety/finance), `owner_id`, `first_reply_at`, `resolved_at` |
| `ticket_messages`     | `ticket_id`, `author_id`, `author_role`, `body`, `attachments[]`, `internal`, `proposal` (e.g. "Rs 3,500 wallet mein — theek hai?") + `proposal_response`                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `sos_alerts`          | `reference` (SOS-…), `user_id`, `role`, `booking_id`, `placement_id`, `status` (active/acknowledged/resolved), `lat`, `lng`, `accuracy_m`, `contacts_notified[]`, `acknowledged_by/at`, `outcome` (false_alarm/real_safe/police_involved), `actions` (suspend other party, full day pay, wellbeing call), `report`, `resolved_by/at`                                                                                                                                                                                                                                                                              |
| `blocks`              | `user_id`, `scope` (suspend/blacklist), `reason` (harassment/fraud/theft/non_payment/fake_account/policy), `until` (null = permanent), `cancelled_bookings`, `identifiers_blocked`, `notified`, `note`, `created_by`, `lifted_by/at`                                                                                                                                                                                                                                                                                                                                                                              |
| `blocked_identifiers` | `kind` (cnic_hash/phone/device), `value`, `block_id`, `reason`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `user_blocks`         | `blocker_id`, `blocked_id` — a worker's "Is ghar mein dobara na bhejein" (and customer-side)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `fraud_rules`         | `code`, `params`, `enabled`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `fraud_flags`         | `rule_code`, `subject_ids[]`, `evidence`, `risk` (0–100), `status` (open/investigating/dismissed/actioned), `resolved_by`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## Rules

- **Tickets:** customer reports (c-report) create `TK-`; worker reports (w-report) create `WR-`, are confidential (the customer never sees who reported) and can block the household for her. Priority: harassment/unsafe/theft → critical/high; claim tickets go to finance after review. First-reply and 48 h resolution SLAs feed a-complaints KPIs.
- **Claims:** decided by finance (approve / partial / reject); money to the customer's wallet, funded by the damage fund and/or the masi (recovered in up to 5 qist as `claim_recovery`). Theft cover beyond that only via the Premium insurance partner.
- **SOS:** 3-second countdown in the app, then `POST /v1/sos`; notifies the safety team (realtime + call), the user's emergency contacts (SMS + WhatsApp with live location), freezes the related booking and puts the other party under review. Location pings every 10 s while active. Closing requires an outcome and next steps; "suspend customer" opens the block flow; "pay the full day" credits the masi (incident pay).
- **Blocks:** suspend 7/30 days or blacklist; optional cancel + refund of active bookings, block CNIC + phone (+ device) so no new account can be made, SMS to the user. Blocked users' API calls fail with `auth.blocked`; suspended workers can't go online.
- **Fraud rules** (daily scan + real-time hooks): inactivity after placement end while the masi's location stays at the household 7+ days (bypass) · phone number in chat · > 2 accounts on one device · cash jobs without check-in (3+/month) · 2+ refunds in 30 days · duplicate CNIC. Flags carry a risk score and evidence; actions: call, warn, suspend, merge/block.

## Endpoints

| Method & path                                                                          | Who                                      | Screens                                      |
| -------------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------- |
| `POST /v1/tickets` · `GET /v1/tickets` · `GET /v1/tickets/:id`                         | customer, worker                         | c-report, w-report, c-help, w-help, c-ticket |
| `POST /v1/tickets/:id/messages` · `POST /v1/tickets/:id/proposal`                      | customer, worker                         | c-ticket reply, "Haan, theek hai"            |
| `POST /v1/sos` · `POST /v1/sos/:id/locations` · `POST /v1/sos/:id/safe`                | customer, worker                         | c/w-sos                                      |
| `GET /v1/admin/tickets` · `GET /:id` · `PATCH /:id` · `POST /:id/messages`             | `complaints.view` / `complaints.respond` | a-complaints                                 |
| `GET /v1/admin/safety`                                                                 | `safety.manage`                          | a-safety (live SOS, incidents, blacklist)    |
| `POST /v1/admin/sos/:id/acknowledge` · `POST /v1/admin/sos/:id/close`                  | `safety.manage`                          | a-modal-incident                             |
| `POST /v1/admin/users/:id/blocks` · `POST /v1/admin/blocks/:id/lift`                   | `blocks.manage`                          | a-modal-block                                |
| `GET /v1/admin/fraud/flags` · `PATCH /:id` · `GET/PATCH /v1/admin/fraud/rules[/:code]` | `fraud.manage`                           | a-fraud                                      |

## Implementation notes (Phase 3)

Code: `apps/web/src/server/modules/support/`. Tests: `support.test.ts`.

- **Tickets** (`tickets.ts`): customers get `TK-…`, workers `WR-…`
  (confidential), SOS incidents `IN-…`. Priority and team come from the
  category (`@masi/core` `ticketPriority` / `ticketTeam`): harassment and unsafe
  home are critical and go to safety. The other party is worked out from the
  booking or placement the caller was part of. A masi's "don't send me there
  again" writes `user_blocks` at once, so dispatch and matching skip the home.
  The first public staff reply stops the 4 h clock (`first_reply_at`); a ticket
  is overdue past 4 h without a reply or 48 h unresolved. Internal notes never
  reach the user. A proposal waits on the user; accepting moves the ticket to
  "decision" for staff to act on.
- **Claims** (`claims.ts`, `POST /v1/admin/tickets/:id/claim`,
  `refunds.approve`): approve, part or reject. The customer's wallet is credited
  in one ledger transaction (`claim`) from `expense:damage_fund`, except the
  masi's share, which is booked to her `worker_advance` account and a
  `claim_recovery` advance recovered in 1–5 qist from the 1st of next month by
  the existing `advances.recover` job. She is told how much and over how long.
- **SOS** (`sos.ts`): one live alert per user; pressing again just updates the
  location. Emergency contacts get SMS + WhatsApp (`sos_alert`) with a map link;
  the safety team (super admins if none) gets a critical push + SMS + call; the
  a-safety board hears it on `staff:safety`. An `IN-` ticket against the other
  party is opened for the follow-up. Closing records the outcome and runs the
  next steps: a 7-day suspension of the other party (the block flow),
  incident pay to the masi from `expense:incident_pay`, a wellbeing-call note.
  A false alarm without a call resolves the incident ticket.
- **Blocks** (`blocks.ts`): sets `users.status` to `suspended`/`blocked`.
  A masi loses jobs she hasn't started (they go back to dispatch), pending
  offers and the online toggle; a household's upcoming bookings are cancelled
  without a fee. Identifiers (phone, CNIC hash, device fingerprints) are tied
  to the block and removed when it is lifted. Blacklisted users are signed out
  and get an SMS; suspended ones a notification with the end date. Suspended
  users can still sign in (wallet, help), but dispatch and matching skip them
  and a masi can't go online. `safety.daily` ends suspensions that are up.
- **Fraud** (`fraud.ts`): rules live in `fraud_rules` (created with defaults on
  first read) and can be tuned in a-fraud. `safety.daily` runs: phone in chat
  (≥ 1 in 30 days) · shared device (> 2 accounts) · bypass after end (placement
  ended ≥ 7 days ago, the masi's last location within 150 m of that home, no
  jobs and no new placement since) · repeat claims (≥ 2 approved in 30 days).
  A subject with an open or investigating flag isn't flagged twice.
- **Not yet**: "freeze the booking" on SOS is a link on the incident (staff
  decide on pay); the cash-without-check-in and duplicate-CNIC rules (duplicate
  CNICs are already refused by a unique index at sign-up); real-time fraud
  hooks (the scan is daily).

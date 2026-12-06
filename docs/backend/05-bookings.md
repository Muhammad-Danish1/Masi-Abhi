# ⑤ One-time bookings, trials & substitutes (booking engine)

Screens: c-onetime, c-onetime-checkout, c-sheet-promo, c-finding,
c-sheet-cancel, c-assigned, c-tracking, c-in-progress, c-job-done, c-rate,
c-bookings, c-booking-detail, c-favourites, w-home (offers), w-job-request,
w-sheet-decline, w-jobs, w-job-detail, w-navigate, w-checkin,
w-selfie-checkin, w-active-job, w-complete, w-rate-customer,
w-sheet-cancel-job, a-bookings, a-booking-detail, a-dispatch, a-modal-assign.

## Entities

| Table                 | Key fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bookings`            | `reference` (MA-…), `kind` (one_time/trial/substitute), `mode` (instant/scheduled), `status`, `customer_id`, `address_id` + snapshot (text, lat/lng, area_id), `placement_id`, `service_id`, `package_id`, `workers_required`, `scheduled_start`, `duration_minutes`, `instructions`, pricing snapshot (`subtotal_paisa`, `multiplier_bps`, `surcharge_paisa`, `platform_fee_paisa`, `discount_paisa`, `total_paisa`, `worker_pay_total_paisa`), `promo_id`, `payment_method`, `payment_status` (unpaid/paid/refunded/partially_refunded/cash_due/cash_paid), `start_code`, `extension_minutes`, `cancelled_by`, `cancel_reason`, `cancellation_fee_paisa`, `completed_at`, `cash_confirmed_by_customer_at` |
| `booking_items`       | `booking_id`, `package_id`, `name` (snapshot), `quantity`, `price_paisa`, `pay_per_worker_paisa`, `is_addon`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `booking_tasks`       | `booking_id`, `label`, `sort`, `done_at`, `done_by`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `booking_assignments` | `booking_id`, `worker_id`, `role` (lead/helper), `status` (assigned/en_route/arrived/working/completed/cancelled/no_show), `pay_paisa`, `eta_minutes`, `check_in_at`, `check_in_method`, `check_in_distance_m`, `check_out_at`, `cash_received` (null/true/false)                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `job_offers`          | `booking_id`, `worker_id`, `batch`, `expires_at`, `status` (pending/accepted/declined/expired/withdrawn), `decline_reason`, `responded_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `booking_events`      | `booking_id`, `type`, `actor_id`, `data`, `at` — the timeline on c-booking-detail and a-booking-detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `booking_extensions`  | `booking_id`, `minutes`, `price_paisa`, `pay_paisa`, `status` (requested/accepted/declined)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `location_pings`      | `worker_id`, `booking_id`, `sos_id`, `lat`, `lng`, `accuracy_m`, `at` (only during an active trip or SOS; pruned after 30 days)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ratings`             | `booking_id` / `placement_id`, `direction` (customer_to_worker/worker_to_customer), `rater_id`, `ratee_id`, `stars`, `tags[]`, `comment`, `tip_paisa`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `favourites`          | `customer_id`, `worker_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Status flow

```
pending_payment ─paid / cash chosen─► searching ─all slots accepted─► assigned ─first en route─► en_route
      │                                  │ no worker in time                                      │ start code / selfie
      └─ payment failed/expired ─► cancelled   └─► unfulfilled (refund)                in_progress ◄┘
                                                                                         │ last check-out
assigned / searching / en_route ─cancel─► cancelled                                     completed ─rated─► (rating stored)
```

## Rules

- **Price** (`@masi/core` `quoteOneTime`): items (package × workers if per-worker, add-ons) → × area multiplier → + night/Sunday surcharge → + platform fee → − promo (capped, never below the platform fee... discount can't exceed subtotal + fee) = total. Worker pay = package pay × multiplier (+ surcharge share), split per worker; hourly services pay `price × (1 − commission)`.
- **Slots:** scheduled starts every 2 h from 08:00 to 18:00, from 2 h ahead up to 14 days; instant only in areas with `instant_enabled` between 08:00 and 20:00, starts at now + ETA.
- **Dispatch:** see README decision 12. Eligible workers: approved, level ≥ 1 (≥ 2 for trial and substitute; ≥ 3 for bachay/buzurg tasks), online for instant, skill match, area/radius, no overlapping job, dues ≤ limit, not blocked by or blocking the customer. Ranked by distance, rating, reliability (accept rate), favourites first. Each offer has a TTL; when it expires or is declined the next candidate gets it. Declining never affects rating.
- **Start code:** 4 digits per booking, shown to the customer only; the worker enters it on arrival (or selfie + 40 m when the customer can't share it).
- **Tasks:** package checklist copied to `booking_tasks`; workers tick them off; customer sees progress.
- **Extension:** customer requests +1 h (Rs 600/h); worker accepts; adds to price and her pay.
- **Completion:** each worker checks out; the booking completes when all have. Digital → earnings credited to wallets. Cash → lead worker confirms "cash mil gaya", customer confirms "Cash de diya"; dues per README decision 6. Customer may switch to digital payment at completion.
- **Cancellation:** README decision 4. Worker cancelling an accepted job → re-dispatch and a reliability strike; no-show → re-dispatch, incident, customer notified.
- **Ratings:** customer rates (stars, tags, comment, tip 100% to the masi, add to favourites); worker rates the household (private; feeds the household's rating shown to workers); a worker can confidentially report and block the customer.
- **Unfulfilled:** if nobody accepts by start time (scheduled) or within 10 min (instant), the booking is `unfulfilled`, fully refunded, and appears in admin "needs attention" from 60 min before start.

## Endpoints

| Method & path                                                                      | Who               | Screens                                                                        |
| ---------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------ |
| `GET /v1/customer/bookings/slots`                                                  | customer          | c-onetime date/time                                                            |
| `POST /v1/customer/bookings/quote`                                                 | customer          | c-onetime total, c-onetime-checkout                                            |
| `POST /v1/customer/bookings`                                                       | customer          | "Booking confirm karein"                                                       |
| `GET /v1/customer/bookings?tab=upcoming                                            | active            | past`                                                                          | customer | c-bookings |
| `GET /v1/customer/bookings/:id`                                                    | customer          | c-finding, c-assigned, c-tracking, c-in-progress, c-job-done, c-booking-detail |
| `GET /v1/customer/bookings/:id/cancel-quote`                                       | customer          | c-sheet-cancel                                                                 |
| `POST /v1/customer/bookings/:id/cancel`                                            | customer          | c-sheet-cancel                                                                 |
| `POST /v1/customer/bookings/:id/extensions`                                        | customer          | c-in-progress "+ 1 ghanta"                                                     |
| `POST /v1/customer/bookings/:id/cash-paid`                                         | customer          | c-job-done "Cash de diya"                                                      |
| `POST /v1/customer/bookings/:id/rating`                                            | customer          | c-rate                                                                         |
| `GET/POST/DELETE /v1/customer/favourites[/:workerId]`                              | customer          | c-favourites, c-rate                                                           |
| `GET /v1/worker/offers` · `POST /v1/worker/offers/:id/accept` · `POST .../decline` | worker            | w-job-request, w-sheet-decline, w-monthly-offer                                |
| `GET /v1/worker/jobs?tab=today                                                     | upcoming          | monthly                                                                        | past`    | worker     | w-jobs |
| `GET /v1/worker/bookings/:id`                                                      | worker            | w-job-detail                                                                   |
| `POST /v1/worker/bookings/:id/en-route`                                            | worker            | w-navigate                                                                     |
| `POST /v1/worker/bookings/:id/check-in`                                            | worker            | w-checkin, w-selfie-checkin                                                    |
| `POST /v1/worker/bookings/:id/tasks/:taskId/done`                                  | worker            | w-active-job                                                                   |
| `POST /v1/worker/bookings/:id/extensions/:extId`                                   | worker            | accept/decline extra time                                                      |
| `POST /v1/worker/bookings/:id/check-out`                                           | worker            | w-complete                                                                     |
| `POST /v1/worker/bookings/:id/cash`                                                | worker            | w-complete "Haan, mil gaye"                                                    |
| `POST /v1/worker/bookings/:id/cancel`                                              | worker            | w-sheet-cancel-job                                                             |
| `POST /v1/worker/bookings/:id/rating`                                              | worker            | w-rate-customer                                                                |
| `POST /v1/worker/location`                                                         | worker            | live tracking pings                                                            |
| `PUT /v1/worker/online`                                                            | worker            | w-home / w-home-offline toggle                                                 |
| `GET /v1/admin/bookings` · `/:id`                                                  | `bookings.view`   | a-bookings, a-booking-detail                                                   |
| `POST /v1/admin/bookings`                                                          | `bookings.manage` | a-crm one-time                                                                 |
| `POST /v1/admin/bookings/:id/cancel`                                               | `bookings.manage` | Cancel / refund                                                                |
| `GET /v1/admin/dispatch`                                                           | `dispatch.manage` | a-dispatch queue                                                               |
| `GET /v1/admin/bookings/:id/suggestions`                                           | `dispatch.manage` | suggested masiyan                                                              |
| `POST /v1/admin/bookings/:id/assign`                                               | `dispatch.manage` | a-modal-assign (request or direct)                                             |
| `POST /v1/admin/bookings/:id/broadcast`                                            | `dispatch.manage` | "Sab ko request bhejein"                                                       |

Realtime: `booking:{id}` (status, assignment, location, task progress) for the
customer and assigned workers; `user:{workerId}` for new offers (plus the loud
job alarm push and optional WhatsApp alert).

## Implementation notes

Code lives in `apps/web/src/server/modules/bookings/`; pure pricing and slot rules in
`@masi/core` (`bookings.ts`).

- **Pricing** (`pricing.ts`, `quoteOneTime`): items × area multiplier, + surcharge
  (Sunday, or starting before 08:00 / ending after 20:00), + platform fee, − plan
  benefit (free or discounted deep clean), − promo. A typed code that fails returns
  `promoError` in the quote instead of failing it; with no code the automatic referral
  promo applies. Instant jobs start at now + 45 min. Add-on pay is shared across the
  team.
- **Placing** (`lifecycle.ts`, `placeBooking`): cash bookings go straight to
  `searching`; wallet / card / JazzCash bookings wait in `pending_payment` and the
  `booking` payment purpose starts the search when it settles. An abandoned payment
  closes the booking (`close.ts`); money that lands after a cancel goes to the wallet.
  Old receivables are collected with the next prepaid booking.
- **Dispatch** (`dispatch.ts`): `findCandidates` is one SQL query applying every
  eligibility rule — approved, level ≥ the service's, skills, area or radius, online
  with a fresh location (instant), no clashing job (±60 min), dues under the limit, no
  block in either direction, not already asked — ranked by favourite, distance and
  rating. Offers go out `batchSize` × open slots at a time; the `bookings.dispatch` job
  (every minute) expires them and sends the next batch. When nobody is left the booking
  drops off auto-dispatch and shows as _needs attention_ on a-dispatch, where staff can
  request one masi, assign her outright or broadcast to up to 50.
- **Team jobs**: the first to accept is the lead (start code, extensions, cash); the
  booking is `assigned` once every slot is filled and the remaining offers are
  withdrawn (`offer.taken`). Workers are always listed lead first.
- **On the day**: start trip → check-in (tap within range, the customer's 4-digit code,
  or a selfie) → tasks → check-out; the booking completes when the last masi checks
  out. Extensions are priced per masi-hour and need the lead's answer.
- **Settlement** (`settlement.ts`): prepaid jobs release escrow to each wallet (her
  dues are settled first, then advance qist); the commission goes to revenue. On cash
  jobs the lead's dues take the cash she collected less her own pay, helpers are paid
  from the company; "cash not received" turns the amount into a customer receivable.
  Tips are paid from the wallet on prepaid jobs and only recorded on cash jobs.
- **Cancelling**: free until 12 h before the start or while nobody is assigned; after
  that `cancellationFee` applies and is split between the assigned masiyan. Refunds go
  to the wallet. A masi cancelling earns a reliability strike and the booking is
  dispatched again; so does a no-show (`noShowAfterMinutes` after the start with no
  check-in). A search that finds nobody within 10 minutes (instant) or by the start
  time (scheduled) becomes `unfulfilled` and is refunded in full.
- **Deferred to ③/④**: FK links to placements, skipping masiyan on a placement shift
  when matching, and the trial work-type filter.

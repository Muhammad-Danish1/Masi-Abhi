# ① Identity, staff, settings & catalog

Screens: c-splash, c-language, c-login, c-otp, s-role, c-onboard-\*, c-profile-setup,
c-location, c-address, c-sheet-address, c-addresses, c-household, c-profile,
c-settings, c-modal-logout, c-modal-delete, c-legal, c-offline, w-settings,
a-login, a-2fa, a-forgot, a-staff, a-modal-invite, a-settings, a-services,
a-modal-service, a-areas, a-modal-area, c-services, c-service-detail, c-home.

## Entities

| Table                | Key fields                                                                                                                                                                                                                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`              | `id` (= Supabase `auth.users.id`), `role` (`customer`/`worker`/`staff`, null until chosen), `status` (`active`/`suspended`/`blocked`/`deleted`), `phone` (unique), `email`, `language`, `suspended_until`, `last_seen_at`, `deleted_at`                                                                                 |
| `user_settings`      | `user_id`, `prefs` jsonb: push, whatsapp updates, promos, location-match on check-in, voice help & speed, job alarm, WhatsApp job alerts, auto-offline at 21:00                                                                                                                                                         |
| `customer_profiles`  | `user_id`, `customer_number` (CU-…), `full_name`, `email`, `city`, `photo_path`, CNIC (`cnic_ciphertext`, `cnic_hash` unique, `cnic_last4`, `cnic_front_path`, `cnic_back_path`, `cnic_status` none/pending/verified/rejected, `cnic_verified_at`), `referral_code` unique, `referred_by`                               |
| `addresses`          | `customer_id`, `label` (ghar/office/other + custom name), `line1` (house/street), `area_text`, `landmark`, `area_id`, `lat`, `lng`, `location` (generated geography), `is_default`, household: `home_type` (house/portion/flat), `rooms`, `washrooms`, `family_members`, `children`, `elderly`, `pets`, `instructions`  |
| `staff_profiles`     | `user_id`, `full_name`, `email`, `staff_role`, `area_ids` (empty = all), `status` (invited/active/disabled)                                                                                                                                                                                                             |
| `staff_invites`      | `email`, `full_name`, `staff_role`, `token_hash`, `expires_at` (48 h), `invited_by`, `accepted_at`                                                                                                                                                                                                                      |
| `role_permissions`   | `staff_role`, `permission` — editable matrix (a-staff "Role: Support agent")                                                                                                                                                                                                                                            |
| `audit_logs`         | `actor_id`, `action`, `entity_type`, `entity_id`, `summary`, `metadata`, `ip`, `created_at`                                                                                                                                                                                                                             |
| `staff_notes`        | `entity_type` (customer/worker/placement/booking), `entity_id`, `author_id`, `body`                                                                                                                                                                                                                                     |
| `devices`            | `user_id`, `platform`, `push_token`, `app_version`, `fingerprint` (fraud: one device, many accounts), `last_seen_at`                                                                                                                                                                                                    |
| `emergency_contacts` | `user_id`, `name`, `relation`, `phone`, `is_primary`, `notify_on_sos`, `notify_on_arrival`                                                                                                                                                                                                                              |
| `settings`           | `key`, `value` jsonb, `updated_by` — typed by a zod schema in `@masi/core` (see below)                                                                                                                                                                                                                                  |
| `areas`              | `city`, `name`, `slug`, `status` (live/coming_soon/paused), `boundary` (geography polygon), `price_multiplier_bps`, `instant_enabled`, `waitlist_enabled`                                                                                                                                                               |
| `city_waitlist`      | `phone`, `city`, `area_text`, `created_at`                                                                                                                                                                                                                                                                              |
| `services`           | `code`, `name`/`summary`/`includes` (localized), `icon`, `tasks[]`, `offers_monthly`, `offers_one_time`, monthly add-ons per work type (`addon_part_time_paisa`, `addon_full_day_paisa`, `addon_live_in_paisa`), `min_level`, `required_course_id`, `trial_fee_paisa`, `hourly_rate_paisa` (one-time), `active`, `sort` |
| `packages`           | `service_id`, `code`, `name`/`description` (localized), `duration_minutes`, `workers`, `per_worker` (price scales with workers chosen), `price_paisa`, `payout_per_worker_paisa`, `is_addon`, `tasks[]` (checklist), `active`, `sort`                                                                                   |
| `centers`            | Masi Abhi Center: `name`, `address`, `lat`, `lng`, `hours`, `phone`                                                                                                                                                                                                                                                     |

### Tasks (shared vocabulary)

`jharu_pocha`, `dusting`, `washroom`, `bartan`, `kapre`, `istri`, `khana`,
`bachay`, `buzurg`, `deep_clean`, `event_help`. Worker skills, hiring
requirements and package checklists all use these codes.

### Settings (defaults from the design)

| Key                                 | Default                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| `policy.minWorkerAge`               | 18                                                                                    |
| `policy.replacementGuaranteeDays`   | 90                                                                                    |
| `policy.replacementSlaHours`        | 48                                                                                    |
| `policy.shortlistSlaHours`          | 24 (48 when delayed)                                                                  |
| `policy.freeCancellationHours`      | 12                                                                                    |
| `policy.customerCnicForMonthly`     | true                                                                                  |
| `policy.policeRegistrationDays`     | 3                                                                                     |
| `pricing.fairRatePerHourPaisa`      | 19 200                                                                                |
| `pricing.salaryRoundingPaisa`       | 50 000                                                                                |
| `pricing.placementFeeBps`           | 5 000                                                                                 |
| `pricing.bringOwnFeePaisa`          | 150 000                                                                               |
| `pricing.oneTimeCommissionBps`      | 1 500                                                                                 |
| `pricing.platformFeePaisa`          | one-time 15 000 · trial 20 000                                                        |
| `pricing.lateCancellationFeePaisa`  | 30 000 (worker share 5 000 bps)                                                       |
| `pricing.nightSundaySurchargeBps`   | 1 500 (start ≥ 20:00, < 07:00, or Itwar)                                              |
| `pricing.extensionPerHourPaisa`     | 60 000                                                                                |
| `pricing.substitutePayPerHourPaisa` | 27 000 (rounded to Rs 50)                                                             |
| `worker.duesLimitPaisa`             | 150 000                                                                               |
| `worker.advanceMaxPaisa`            | 500 000                                                                               |
| `worker.payoutAutoApproveMaxPaisa`  | 500 000                                                                               |
| `worker.attendanceBonusPaisa`       | 100 000                                                                               |
| `worker.centerFarePaisa`            | 30 000 · police certificate fee 50 000 (paid by Masi Abhi)                            |
| `bench.standbyPayPaisa`             | 30 000 / day · ratio 8–10 placements per bench masi · 2 declines / month              |
| `agreement.paidLeavesPerMonth`      | 2 · Eid leaves 3 · notice 7 days · salary window 1–5                                  |
| `dispatch.auto`                     | true · offer TTL instant 45 s, scheduled 120 s · batch 3                              |
| `referral.*`                        | customer 50 000 / 50 000 · saheli 100 000 / 50 000 after 30 days · baji invite 50 000 |
| `app.*`                             | min version 1.0.0 · maintenance off · helplines (customer, worker, safety)            |

## Rules

- **One phone, one role.** `POST /v1/me/role` succeeds only while `role` is null; changing it later is a staff action.
- A blocked phone or CNIC (`blocked_identifiers`) can't sign up or set a role (`auth.blocked`).
- Customer signup is 3 steps (profile → location → address); household details are asked at hiring step 4 and stored on the address.
- Only Lahore is live; any other city joins `city_waitlist`.
- Address → `area_id` by point-in-polygon; an address outside every live area is saved but monthly/one-time requests return `area.not_served`.
- Account deletion is refused while a salary statement, placement fee or dues is unpaid or the wallet has a balance (`account.has_open_balance`); otherwise the user is anonymised and `status = deleted`.
- Staff: email + password + MFA; invites expire after 48 h; disabling a staff member revokes their sessions.
- Price changes never alter existing bookings or placements (prices are snapshotted).

### Permissions

`dashboard.view` · `customers.view` · `customers.manage` · `workers.view` ·
`workers.verify` · `workers.manage` · `documents.view` · `phone.reveal` ·
`placements.view` · `placements.manage` · `bookings.view` · `bookings.manage` ·
`dispatch.manage` · `attendance.manage` · `bench.manage` · `payments.view` ·
`payouts.approve` · `refunds.approve` · `wallet.adjust` · `wallet.adjust_large` ·
`advances.approve` · `pricing.manage` · `promotions.manage` · `crm.use` ·
`complaints.view` · `complaints.respond` · `safety.manage` · `blocks.manage` ·
`fraud.manage` · `training.manage` · `content.manage` · `areas.manage` ·
`reports.view` · `staff.manage` · `settings.manage` · `audit.view`

Default roles: `super_admin` (all), `operations_manager` (all except staff,
settings, pricing, payouts, refunds, large wallet adjustments), `hiring_manager`,
`verification`, `support_agent`, `safety` (includes `phone.reveal`), `finance`.

## Endpoints

| Method & path                                                                                                                     | Who               | Screens                                              |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------- |
| `GET /v1/app/config`                                                                                                              | public            | c-splash, c-offline, maintenance                     |
| `GET /v1/me`                                                                                                                      | any               | app start, c-profile, w-profile                      |
| `POST /v1/me/role`                                                                                                                | any               | s-role                                               |
| `PATCH /v1/me/settings`                                                                                                           | any               | c-language, c-settings, w-settings                   |
| `POST /v1/me/devices` · `DELETE /v1/me/devices/:id`                                                                               | any               | push registration, logout                            |
| `DELETE /v1/me`                                                                                                                   | any               | c-modal-delete                                       |
| `GET/POST/PATCH/DELETE /v1/me/emergency-contacts[/:id]`                                                                           | any               | c-safety, c-sheet-contact, w-reg-personal            |
| `POST /v1/me/policy-acceptances`                                                                                                  | any               | c-legal, worker re-accept                            |
| `POST /v1/uploads`                                                                                                                | any               | every photo/voice/document upload (signed URL)       |
| `PUT /v1/customer/profile`                                                                                                        | customer          | c-profile-setup                                      |
| `GET/POST /v1/customer/addresses` · `PATCH/DELETE /:id` · `POST /:id/default`                                                     | customer          | c-address, c-addresses, c-sheet-address, c-household |
| `POST /v1/waitlist`                                                                                                               | any               | other city                                           |
| `GET /v1/customer/home`                                                                                                           | customer          | c-home                                               |
| `GET /v1/catalog/services` · `/:code` · `GET /v1/catalog/packages` · `GET /v1/catalog/plans`                                      | any               | c-services, c-service-detail, c-onetime, c-plans     |
| `GET /v1/content/policies/:kind` · `GET /v1/content/faqs`                                                                         | any               | c-legal, c-help, w-help                              |
| `POST /v1/staff-invites/:token/accept`                                                                                            | public            | invite email link                                    |
| `GET /v1/admin/staff` · `POST /v1/admin/staff/invites` · `PATCH /v1/admin/staff/:id`                                              | `staff.manage`    | a-staff, a-modal-invite                              |
| `GET/PUT /v1/admin/roles/:role/permissions`                                                                                       | `staff.manage`    | a-staff role editor                                  |
| `GET /v1/admin/audit-logs`                                                                                                        | `audit.view`      | a-staff audit log                                    |
| `GET/POST /v1/admin/notes`                                                                                                        | any staff         | customer/worker/placement notes                      |
| `POST /v1/admin/users/:id/reveal-phone`                                                                                           | `phone.reveal`    | audited                                              |
| `GET/PUT /v1/admin/settings`                                                                                                      | `settings.manage` | a-settings                                           |
| `GET/POST /v1/admin/areas` · `PATCH /:id`                                                                                         | `areas.manage`    | a-areas, a-modal-area                                |
| `GET /v1/admin/catalog` · `POST/PATCH /v1/admin/services[/:id]` · `POST/PATCH /v1/admin/packages[/:id]` · `PUT /v1/admin/pricing` | `pricing.manage`  | a-services, a-modal-service                          |

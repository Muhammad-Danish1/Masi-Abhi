# ② Workers & verification

Screens: w-onboard, w-reg-start, w-reg-personal, w-reg-cnic, w-reg-skills,
w-reg-work, w-reg-guarantor, w-reg-police, w-reg-area, w-reg-review,
w-verify-status, w-sheet-interview, w-reg-rejected, w-approved, w-profile,
w-availability, w-areas, a-workers, a-worker-verify, a-worker-detail,
a-worker-new, a-modal-reject, a-modal-interview, a-modal-training.

## Entities

| Table                 | Key fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `worker_profiles`     | `user_id`, `worker_number` (WK-…), `full_name`, `date_of_birth`, `home_address`, home `lat/lng`, `photo_path`, CNIC (ciphertext, hash, last4), `skills[]` (task codes), `experience` (`lt1`/`1_3`/`3_5`/`5_plus`), `languages[]`, `work_types[]` (`part_time`/`full_day`/`live_in`/`one_time`), `commute` (walk/rickshaw/bus/own), `intro_audio_path`, `intro_text`, `service_radius_km`, `level` (0–3), `verification_status`, `source` (app/center/bring_own/referral), `center_id`, `referred_by`, `referral_code`, `online`, `online_at`, last location (`last_lat/lng`, generated geography, `last_location_at`), `bench_enabled`, stats (`rating_avg`, `rating_count`, `jobs_completed`, `attendance_rate_bps`) |
| `worker_areas`        | `worker_id`, `area_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `worker_availability` | `worker_id`, `weekday`, `block` (`morning` 8–13 · `afternoon` 13–17 · `evening` 17–21), `available`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `worker_households`   | "Mere ghar" — households she works for outside the app: `label`, `area_text`, `weekdays[]`, `start_time`, `end_time` (blocks those slots)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `worker_busy_dates`   | `worker_id`, `date` ("Kal busy hoon")                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `worker_documents`    | `worker_id`, `kind` (cnic_front, cnic_back, selfie, photo, police_certificate, guarantor_cnic_front/back), `path`, `status` (uploaded/accepted/rejected), `rejection_reason`, `reviewed_by/at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `worker_contacts`     | `worker_id`, `kind` (guarantor/reference), `name`, `relation`, `phone`, guarantor CNIC (ciphertext/hash), `employer_area`, `years`, `call_status` (pending/verified/positive/negative/unreachable), `attempts`, `last_attempt_at`, `notes`, `recording_path`, `verified_by`                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `verification_checks` | `worker_id`, `kind` (documents, nadra, face_match, age, guarantor, references, police, interview, training), `status` (pending/in_progress/passed/failed/waived), `result` jsonb, `performed_by` (staff id or system), `completed_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `fix_requests`        | `worker_id`, `items` [{code, message}], `message`, `voice` flag, `created_by`, `resolved_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `interviews`          | `worker_id`, `mode` (center/video), `center_id`, `scheduled_at`, `interviewer_id`, `with_course_id` (in-person session), `status` (scheduled/completed/no_show/cancelled), `fare_paid_paisa`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `police_certificates` | `worker_id`, `source` (uploaded/arranged), `status` (requested/in_process/issued/rejected), `police_station`, `requested_at`, `eta`, `issued_on`, `valid_until`, `document_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## Verification pipeline

```
draft ──submit──► submitted ──staff opens──► in_review ──approve (≥ L1)──► approved
   ▲                                             │  │
   └────────── worker fixes ◄── needs_fix ◄──────┘  └──reject──► rejected (CNIC + phone blacklisted)
approved ──suspend──► suspended ──lift──► approved
```

Stages shown to staff (a-workers tabs): Documents → NADRA → Police → Guarantor →
References → Interview → Training → Approved. The **level** is derived, never
set by hand:

| Level | Requires                                                                        | Unlocks                                      |
| ----- | ------------------------------------------------------------------------------- | -------------------------------------------- |
| 1     | documents accepted, NADRA match, face match ≥ 80, age ≥ 18, interview completed | one-time jobs                                |
| 2     | L1 + guarantor verified + 2 positive references                                 | monthly work, trial days, bench              |
| 3     | L2 + police certificate issued and not expired                                  | children (bachay), elderly (buzurg), live-in |

Automatic checks on submit: age (< 18 → auto-reject and block CNIC, "policy"),
duplicate CNIC hash, blacklist (CNIC, phone, device), phone already used by
another account → risk checks shown on a-worker-verify.

Registration can be done by the worker in the app (8 steps, each saved as a
draft) or by staff at the Center (`a-worker-new`); a Center registration creates
the Supabase user by phone and sends an SMS link + voice call to install the app.
Masi Abhi pays the police certificate fee and the Center fare — the worker never pays.

## Endpoints

| Method & path                                                                                    | Who              | Screens                                                |
| ------------------------------------------------------------------------------------------------ | ---------------- | ------------------------------------------------------ |
| `GET /v1/worker/registration`                                                                    | worker           | w-reg-start, w-reg-review                              |
| `PUT /v1/worker/registration/personal`                                                           | worker           | w-reg-personal                                         |
| `PUT /v1/worker/registration/identity`                                                           | worker           | w-reg-cnic (CNIC, photos, selfie → face match)         |
| `PUT /v1/worker/registration/skills`                                                             | worker           | w-reg-skills                                           |
| `PUT /v1/worker/registration/work`                                                               | worker           | w-reg-work                                             |
| `PUT /v1/worker/registration/guarantor` · `POST/DELETE /v1/worker/registration/references[/:id]` | worker           | w-reg-guarantor                                        |
| `PUT /v1/worker/registration/police`                                                             | worker           | w-reg-police (upload or "Masi Abhi se banwayein")      |
| `PUT /v1/worker/registration/areas`                                                              | worker           | w-reg-area                                             |
| `POST /v1/worker/registration/submit`                                                            | worker           | w-reg-review                                           |
| `GET /v1/worker/verification`                                                                    | worker           | w-verify-status, w-reg-rejected, w-approved            |
| `GET /v1/worker/interview/slots` · `PUT /v1/worker/interview`                                    | worker           | w-sheet-interview                                      |
| `GET /v1/worker/profile`                                                                         | worker           | w-profile                                              |
| `GET/PUT /v1/worker/availability`                                                                | worker           | w-availability (grid, busy dates, households)          |
| `PUT /v1/worker/areas`                                                                           | worker           | w-areas                                                |
| `GET /v1/admin/workers`                                                                          | `workers.view`   | a-workers (queue/all/suspended/rejected, stage filter) |
| `GET /v1/admin/workers/:id`                                                                      | `workers.view`   | a-worker-detail                                        |
| `GET /v1/admin/workers/:id/verification`                                                         | `workers.verify` | a-worker-verify                                        |
| `POST /v1/admin/workers`                                                                         | `workers.manage` | a-worker-new (Center)                                  |
| `POST /v1/admin/workers/:id/documents/:docId/review`                                             | `workers.verify` | documents OK / reject                                  |
| `POST /v1/admin/workers/:id/nadra-check`                                                         | `workers.verify` | NADRA Verisys                                          |
| `POST /v1/admin/workers/:id/contacts/:contactId/result`                                          | `workers.verify` | guarantor/reference calls                              |
| `POST /v1/admin/workers/:id/interviews` · `POST /v1/admin/interviews/:id/complete`               | `workers.verify` | a-modal-interview                                      |
| `PUT /v1/admin/workers/:id/police-certificate`                                                   | `workers.verify` | police status                                          |
| `POST /v1/admin/workers/:id/approve`                                                             | `workers.verify` | Approve                                                |
| `POST /v1/admin/workers/:id/send-back`                                                           | `workers.verify` | a-modal-reject (fix)                                   |
| `POST /v1/admin/workers/:id/reject`                                                              | `workers.verify` | a-modal-reject (permanent)                             |
| `GET /v1/admin/documents/:docId/url`                                                             | `documents.view` | view CNIC/selfie (audited)                             |

Notifications: submitted, fix requested (app + SMS + optional voice), interview
booked/changed, approved ("Mubarak ho"), level up, police certificate issued.

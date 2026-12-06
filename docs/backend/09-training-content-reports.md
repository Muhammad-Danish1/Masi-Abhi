# ⑨ Training, content, dashboard & reports

Screens: w-training, w-lesson, a-training, a-modal-course, a-modal-training,
a-content-pages (banners, FAQs, policies), c-home banners, c-help/w-help FAQs,
c-legal, a-dashboard, a-reports, a-modal-report.

## Entities

| Table                | Key fields                                                                                                                                                                                                       |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `courses`            | `title` (localized), `skill` (task code), `format` (video/in_person/mixed), `required`, `badge_benefit_paisa`, `completion_bonus_paisa`, `languages[]`, `pass_mark` (70), `status` (draft/live/archived), `sort` |
| `lessons`            | `course_id`, `sort`, `title`, `duration_seconds`, `video_path`, `audio_paths` per language                                                                                                                       |
| `quiz_questions`     | `lesson_id`, `prompt` (localized), `audio_path`, `options` (localized[]), `correct_index`                                                                                                                        |
| `enrollments`        | `worker_id`, `course_id`, `source` (self/assigned/onboarding), `assigned_by`, `due_on`, `reason`, `voice_reminder`, `status` (enrolled/in_progress/passed/failed), `score`, `certified_at`                       |
| `lesson_progress`    | `enrollment_id`, `lesson_id`, `watched_seconds`, `completed_at`, `answers`, `correct`                                                                                                                            |
| `banners`            | `title`, `image_path`, `deep_link`, `starts_at`, `ends_at`, `status`, `impressions`, `clicks`                                                                                                                    |
| `faqs`               | `audience` (customer/worker), `question`/`answer` (localized), `audio_path`, `sort`, `published`                                                                                                                 |
| `policy_documents`   | `kind` (customer_terms/privacy/worker_rules), `version`, `content` (localized), `status` (draft/live), `requires_reacceptance`, `published_at`                                                                   |
| `policy_acceptances` | `user_id`, `document_id`, `accepted_at`                                                                                                                                                                          |
| `report_schedules`   | `report` (revenue/placements/workers/payouts/complaints/growth/daily_ops), `frequency`, `weekday`, `time`, `recipients[]`, `format` (pdf/csv), `active`, `next_run_at`, `last_sent_at`                           |

## Rules

- Courses: watching every lesson + quiz score ≥ pass mark → certified; certificates add a badge, unlock skill add-ons (e.g. nanny +Rs 2,000) and may pay a completion bonus. Required courses are part of onboarding.
- Staff can assign a course with a deadline and daily voice reminder (a-modal-training).
- A new policy version with `requires_reacceptance` makes `GET /v1/me` return `pendingPolicies`; the app blocks until accepted.
- Dashboard KPIs are computed from live tables (cached 60 s): active placements, today's bookings, month revenue by stream, verification queue (> 48 h), replacement SLA, open complaints, needs-attention list (SOS, replacements near SLA, shortlist SLA, empty bench, unassigned bookings, verification > 48 h, overdue police indraj, failed payouts), live counts, verification pipeline, demand vs supply by area, recent activity.
- Reports export CSV (PDF later via the document renderer) for a date range; schedules are sent by the hourly job.

## Endpoints

| Method & path                                                                                            | Who               | Screens                    |
| -------------------------------------------------------------------------------------------------------- | ----------------- | -------------------------- |
| `GET /v1/worker/courses` · `GET /v1/worker/courses/:id`                                                  | worker            | w-training                 |
| `POST /v1/worker/lessons/:id/progress` · `POST /v1/worker/lessons/:id/quiz`                              | worker            | w-lesson                   |
| `GET /v1/customer/banners`                                                                               | customer          | c-home                     |
| `GET /v1/admin/courses` · `POST` · `PATCH /:id` · lessons & questions CRUD                               | `training.manage` | a-training, a-modal-course |
| `POST /v1/admin/workers/:id/enrollments`                                                                 | `workers.manage`  | a-modal-training           |
| `GET/POST/PATCH /v1/admin/banners[/:id]` · `/faqs` · `/policies` · `POST /v1/admin/policies/:id/publish` | `content.manage`  | a-content-pages            |
| `GET /v1/admin/dashboard`                                                                                | `dashboard.view`  | a-dashboard                |
| `GET /v1/admin/reports/:report?from&to&format`                                                           | `reports.view`    | a-reports                  |
| `GET/POST/PATCH/DELETE /v1/admin/report-schedules[/:id]`                                                 | `reports.view`    | a-modal-report             |

## Implementation notes (Phase 3)

Code: `apps/web/src/server/modules/content/` (training, banners, FAQs,
policies) and `modules/reports/` (dashboard, reports, schedules). Tests:
`content/content.test.ts`; rules in `@masi/core` `training.ts`.

- **Courses** (`training.ts`): a masi is enrolled on the first lesson she
  opens (`onboarding` for required courses, `self` otherwise). A lesson counts
  as watched at 90%; progress never goes backwards. A lesson's quiz opens once
  it is watched; the last attempt counts. When every lesson is watched and
  every quiz answered she passes at the pass mark (default 70) or fails and
  can retake. Passing certifies her once: the course's skill is added to her
  profile (so matching and add-ons see it), the completion bonus is paid from
  `expense:bonuses`, and she is told. Staff author courses, lessons and
  questions (media from the public `content/` library); a course can't go live
  without a lesson.
- **Assignment**: a-modal-training sets source, deadline, reason and a voice
  reminder; `training.remind` (10:00) calls her once a day until she passes or
  the deadline passes (`reminded_on` keeps reruns from calling twice).
- **Banners**: live and inside their window; each load counts an impression,
  `POST …/click` a tap. **FAQs**: published, for the caller's role.
- **Policies**: versions per kind; publishing archives the live one. `/v1/me`
  returns `pendingPolicies`: live versions the user never accepted any version
  of, plus new versions published with "requires re-acceptance". Accepting an
  outdated version is refused.
- **Dashboard** (`dashboard.ts`): KPIs, needs-attention (SOS, replacement SLA
  within 12 h, shortlist SLA, bookings searching > 15 min, verification > 48 h,
  failed payouts, overdue complaints), live counts, verification pipeline,
  demand vs supply per live area (7 days), last 10 audit entries. Cached 60 s.
- **Reports** (`reports.ts`): revenue (per day and stream), placements,
  workers, payouts, complaints, growth and daily ops, for up to 366 days (PKT
  days). The file is stored in the private `documents` bucket (`reports/…`)
  as CSV, or PDF through the document renderer, and linked for an hour.
- **Schedules**: daily, weekly (on a weekday) or monthly (the 1st) at a PKT
  time; `reports.send` (hourly) emails the period just ended with a 7-day link.
- **Not yet**: empty-bench and overdue police registration in needs-attention;
  revenue charts beyond the per-stream totals; the PDF template itself (the
  renderer is a vendor stub).

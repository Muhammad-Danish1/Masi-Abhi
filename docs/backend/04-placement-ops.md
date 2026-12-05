# ④ After placement — attendance, leave, salary, substitutes, bench, replacement

Screens: c-my-masi, c-sheet-leave, c-sheet-salary, c-payment-success,
c-sheet-substitute, c-substitute-ok, c-replacement, c-replacement-status,
c-end-contract, c-sheet-fee, c-fee-paid, w-home (today), w-job-detail,
w-navigate, w-checkin, w-selfie-checkin, w-active-job, w-complete,
w-sheet-cancel-job, w-leave, w-attendance, w-bench, a-attendance, a-bench,
a-modal-assign (substitute).

## Entities

| Table                  | Key fields                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `attendance_days`      | `placement_id`, `worker_id`, `date`, `scheduled_start/end`, `status` (scheduled/present/late/absent/leave/holiday/substituted), `check_in_at`, `check_in_method` (tap/code/selfie), `check_in_distance_m`, `selfie_path`, `check_out_at`, `late_minutes`, `notice` (sick/emergency/late + at), `tasks_done` jsonb, `extra_work` (label, amount, cash received) |
| `leave_requests`       | `placement_id`, `worker_id`, `dates[]`, `reason` (sick/wedding_funeral/home/other), `note`, `voice_path`, `kind` (planned/same_day), `status` (pending/approved/rejected/notified/cancelled), `paid_days`, `unpaid_days`, `deduction_paisa`, `substitute_requested`, `decided_at`                                                                              |
| `household_advances`   | `placement_id`, `amount_paisa`, `given_on`, `method` (cash/app), `recovered_paisa`, `note` — advances the customer gives her masi                                                                                                                                                                                                                              |
| `salary_statements`    | `placement_id`, `month` (`YYYY-MM`), `base_paisa` (prorated), counts (scheduled, present, paid_leave, unpaid_leave, absent), `deductions_paisa`, `advance_recovery_paisa`, `bonus_paisa`, `net_paisa`, `status` (open/due/paid/paid_cash), `due_on`, `paid_at`, `payment_id`                                                                                   |
| `bench_schedules`      | `worker_id`, `weekday`, `start_time`, `end_time`, `area_ids[]`, `active`                                                                                                                                                                                                                                                                                       |
| `bench_shifts`         | `worker_id`, `date`, `start/end`, `area_id`, `status` (scheduled/on_duty/used/missed/off), `standby_paid`, `declines`                                                                                                                                                                                                                                          |
| `replacement_requests` | `reference` (RP-…), `placement_id`, `reason` (worker_left/not_satisfied/absent_3_days), `details`, `status` (open/worker_contacted/shortlist_ready/trial_scheduled/fulfilled/resolved/cancelled), `under_guarantee`, `sla_due_at`, `new_placement_id`, `owner_id`                                                                                              |

Substitutes are `bookings` with `kind = substitute`, `placement_id` and `date`
(see ⑤), so they reuse dispatch, start code, tracking and check-in.

## Rules

**Attendance**

- A day is scheduled when its weekday is in the agreement and the placement is active (created by the daily job, or on first check-in).
- Check-in (monthly): one tap within 40 m of the home (customer setting "location match" on), otherwise the customer's start code. Late = more than 15 min after start; no check-in 30 min after start → `absent`, customer offered a substitute.
- Worker's "Aaj nahi aa sakti": sick/emergency → same-day leave (`notified`), customer offered a substitute; "late" → customer told the new ETA.
- Check-out records the time; extra work (e.g. fridge, Rs 300) is either cash received or added to her wallet via the customer's next payment.

**Leave**

- 2 paid leave days per calendar month (agreement); further approved days are unpaid; per-day deduction = `round(salary / 30)` (Rs 600 on Rs 18,000).
- The customer approves or rejects; pending requests show in admin after 2 h.
- Absent without notice = unpaid + counts against the attendance bonus.

**Salary statement** (computed live for the current month, frozen at month end)

- `base` = salary, prorated by scheduled days in the first/last month.
- `deductions` = (unpaid leave + absent) × per-day rate.
- `advance_recovery` = outstanding household advances (customer may leave some for later).
- `net` = base − deductions − advance recovery + bonus. Due the last day of the month; pay window until the 5th; reminders the day before and on the due date; overdue alerts the hiring manager.
- Paid via app → masi's wallet (minus any Masi Abhi advance qist) and auto-withdrawal; "Cash de diya" → `paid_cash`, no money moves.

**Substitutes**

- Offered when leave is approved with "substitute bhejein", on same-day leave, or on a no-show.
- Candidate: on-duty bench worker in the area (L2+, nearest, free); she has 15 min to accept and 2 h to arrive.
- Price: free within the plan quota (Plus 2 / Premium 4 per month) or during a replacement under guarantee; else `hours × one-time hourly rate`. The bench masi earns `hours × substitute rate` (Masi Abhi pays).

**Bench**

- Opt-in for L2+ workers; weekly schedule → daily shifts. Standby pay Rs 300 per shift if she stayed on duty and answered calls; more than 2 declines in a month removes standby pay for the month.
- Admin target: 1 bench worker per 8–10 active placements per area (a-bench ratio).

**Replacement**

- Within guarantee (90 days from start, or any time on Plus/Premium): free, new trial free, same agreement terms and salary, 48 h SLA, interim substitute free.
- `not_satisfied` starts with a counselling call; it can be resolved without replacing.
- Confirmed `worker_left` ends the old placement and creates a `replacement` placement (status `requested`, shortlist SLA 24 h) linked to the request; qist 2 moves to it if unpaid.
- Outside the guarantee the customer is guided to a new request (normal fee).

**Ending a placement** (c-end-contract)

- With notice: last day = today + 7. Immediately: last day = today + 7 days' salary in lieu.
- Final amount = open statements + prorated current month − remaining household advances (+ notice pay). Guarantee stops; unpaid qist 2 before day 30 is waived. Customer rates the masi.

**Attendance bonus** — Rs 1,000 to the worker (paid by Masi Abhi) for each month with no `absent` day.

## Endpoints

| Method & path                                                                             | Who                 | Screens                               |
| ----------------------------------------------------------------------------------------- | ------------------- | ------------------------------------- |
| `GET /v1/customer/placements/:id/overview?month=`                                         | customer            | c-my-masi                             |
| `GET /v1/customer/placements/:id/attendance?month=`                                       | customer            | calendar                              |
| `POST /v1/customer/leave-requests/:id/decision`                                           | customer            | c-sheet-leave                         |
| `GET /v1/customer/placements/:id/salary/:month`                                           | customer            | c-sheet-salary                        |
| `POST /v1/customer/placements/:id/salary/:month/pay`                                      | customer            | c-sheet-salary → c-payment-success    |
| `POST /v1/customer/placements/:id/advances`                                               | customer            | record household advance              |
| `GET /v1/customer/placements/:id/substitute-offer?date=`                                  | customer            | c-sheet-substitute                    |
| `POST /v1/customer/placements/:id/substitutes`                                            | customer            | "Rubina ko bhejein" → c-substitute-ok |
| `POST /v1/customer/placements/:id/replacements`                                           | customer            | c-replacement                         |
| `GET /v1/customer/replacements/:id`                                                       | customer            | c-replacement-status                  |
| `GET /v1/customer/placements/:id/end-quote?mode=`                                         | customer            | c-end-contract                        |
| `POST /v1/customer/placements/:id/end`                                                    | customer            | "Kaam khatam karein"                  |
| `GET /v1/customer/placements/:id/fees` · `POST /v1/customer/placement-fees/:id/pay`       | customer            | c-sheet-fee → c-fee-paid              |
| `GET /v1/worker/today`                                                                    | worker              | w-home "Aaj ka kaam"                  |
| `POST /v1/worker/placements/:id/check-in`                                                 | worker              | w-checkin, w-selfie-checkin           |
| `POST /v1/worker/placements/:id/tasks`                                                    | worker              | w-active-job checklist                |
| `POST /v1/worker/placements/:id/check-out`                                                | worker              | w-complete                            |
| `POST /v1/worker/placements/:id/notice`                                                   | worker              | w-sheet-cancel-job                    |
| `POST /v1/worker/placements/:id/leave-requests` · `GET`                                   | worker              | w-leave                               |
| `GET /v1/worker/placements/:id/attendance?month=`                                         | worker              | w-attendance                          |
| `GET /v1/worker/bench` · `PUT /v1/worker/bench/schedule` · `PUT /v1/worker/bench/enabled` | worker              | w-bench                               |
| `GET /v1/admin/attendance/today`                                                          | `attendance.manage` | a-attendance (KPIs, exceptions)       |
| `GET /v1/admin/leave-requests`                                                            | `attendance.manage` | pending approvals                     |
| `GET /v1/admin/replacements` · `PATCH /v1/admin/replacements/:id`                         | `attendance.manage` | replacement queue                     |
| `POST /v1/admin/substitutes`                                                              | `attendance.manage` | assign a substitute                   |
| `GET /v1/admin/bench`                                                                     | `bench.manage`      | a-bench                               |
| `PUT /v1/admin/workers/:id/bench`                                                         | `bench.manage`      | put on / take off bench               |

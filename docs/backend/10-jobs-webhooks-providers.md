# Jobs, webhooks & providers

## Scheduled jobs (`POST /api/jobs/:name`, `Authorization: Bearer CRON_SECRET`)

Every job is idempotent (safe to run twice) and works in bounded batches.

| Job                     | Schedule (PKT) | What it does                                                                                                                                                    |
| ----------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `outbox.deliver`        | every minute   | Deliver pending push/SMS/WhatsApp/voice/email/realtime with backoff                                                                                             |
| `bookings.dispatch`     | every minute   | Expire job offers, send the next batch, mark bookings unfulfilled                                                                                               |
| `payments.expire`       | every minute   | Expire 2-minute wallet-app approvals; release reserved promos                                                                                                   |
| `placements.attendance` | every 5 min    | Late (> 15 min) alerts, no-show (> 30 min) → absent + substitute offer                                                                                          |
| `hiring.sla`            | every 15 min   | Shortlist promise: warn the hiring manager 4 h before, flag breaches on the board                                                                               |
| `sla.watch`             | every 15 min   | Replacement 48 h, police indraj 3 days, verification 48 h → alerts / needs-attention                                                                            |
| `bookings.reminders`    | every 15 min   | Trial/booking reminders (evening before, 1 h before)                                                                                                            |
| `hiring.daily`          | 06:00          | Qist 2 due (day 30), calls not made in 7 days → missed, invites expire                                                                                          |
| `placements.daily`      | 00:15, 06:00   | Close ended notices, lay out bench shifts, standby pay for yesterday, freeze last month's salary + reminders, overdue after the 5th, attendance bonus (1st–5th) |
| `placements.milestones` | 06:00          | Guarantee ended, placement anniversaries                                                                                                                        |
| `subscriptions.renew`   | 06:30          | Charge renewals, past_due → expired after 3 days, reset substitute days                                                                                         |
| `advances.recover`      | 07:00          | Recover due advance qist from wallets; shortfall at month end → dues                                                                                            |
| `broadcasts.send`       | every 5 min    | Scheduled broadcasts that are due, through the outbox (promo opt-outs skipped)                                                                                  |
| `safety.daily`          | 03:30          | End suspensions that are up; run the fraud rules (phone in chat, shared device, bypass after end, repeat claims)                                                |
| `training.remind`       | 10:00          | Daily voice reminder for assigned courses until passed or past the deadline                                                                                     |
| `reports.send`          | hourly         | Scheduled reports that are due: build, store and email a link                                                                                                   |
| `referrals.qualify`     | 07:30          | Saheli 30-day rule, pending customer referrals                                                                                                                  |
| `cleanup`               | 04:00          | Prune location pings (30 d), expired OTPs/idempotency keys, stale uploads                                                                                       |

## Webhooks (`/api/webhooks/*`)

| Path                 | From                      | Handling                                                          |
| -------------------- | ------------------------- | ----------------------------------------------------------------- |
| `auth/send-sms`      | Supabase Auth hook        | Verify hook signature; send the OTP by SMS + WhatsApp             |
| `payments/:provider` | JazzCash, Easypaisa, card | Verify signature; finalise payment by `provider_ref` (idempotent) |
| `payouts/:provider`  | payout provider           | Mark payout paid/failed; failed → wallet reversal                 |
| `whatsapp`           | WhatsApp Business API     | Inbound → CRM thread; delivery/read statuses → outbox             |
| `calls/:provider`    | number masking            | Call status, duration, recording                                  |

## Providers (interfaces; fake implementations until vendors are chosen)

| Interface        | Methods                                                                                                                                                          | Fake behaviour (local + tests)                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `PaymentGateway` | `charge({ method, amountPaisa, account, reference })` → `{ status, providerRef, expiresAt }`, `status(ref)`, `refund(ref, amount)`, `tokenizeCard`, `linkWallet` | Succeeds unless the amount ends in 13 paisa (fails) or account ends in `000` (expires); wallet-app methods await approval until confirmed |
| `PayoutGateway`  | `send({ account, amountPaisa, reference })`, `verifyAccount(account)` → title                                                                                    | Pays instantly; numbers ending `999` fail                                                                                                 |
| `Messaging`      | `sms(to, text)`, `whatsapp(to, template, params)`, `voice(to, text)`, `email(to, subject, body, attachments)`                                                    | Records messages in memory (tests read OTPs from here)                                                                                    |
| `Push`           | `send(tokens, { title, body, data, channel })`                                                                                                                   | Records                                                                                                                                   |
| `IdentityCheck`  | `verifyCnic({ cnic, name, dob })` → match details, `faceMatch(selfie, cnicFront)` → score                                                                        | CNIC ending `0` → mismatch; face score 96                                                                                                 |
| `CallMasking`    | `createSession(a, b, context)` → `{ virtualNumber, sessionId }`                                                                                                  | Returns `+92 42 1111 0000`-style numbers                                                                                                  |
| `Storage`        | `createUploadUrl(bucket, path, contentType)`, `createDownloadUrl(path, ttl)`, `exists(path)`                                                                     | In-memory object list                                                                                                                     |
| `Realtime`       | `broadcast(topic, event, payload)`                                                                                                                               | Records                                                                                                                                   |
| `Maps`           | `eta(from, to, mode)` → minutes, metres                                                                                                                          | Straight line × 1.4 at 18 km/h (rickshaw)                                                                                                 |
| `Documents`      | `renderPdf(template, data, language)` → path                                                                                                                     | Writes a placeholder                                                                                                                      |
| `AuthAdmin`      | `createPhoneUser(phone)`, `inviteStaff(email)`, `deleteUser(id)`, `signOut(userId)`                                                                              | In-memory                                                                                                                                 |

The `Authenticator` verifies Supabase JWTs (`SUPABASE_JWT_SECRET`, HS256 or
JWKS) and loads the principal (role, status, staff role, permissions, AAL)
from the database on every request.

## Storage buckets (Supabase, all private except `public`)

| Bucket      | Contents                                                     | Path                              |
| ----------- | ------------------------------------------------------------ | --------------------------------- |
| `identity`  | CNIC images, selfies, police certificates, guarantor CNIC    | `{userId}/{kind}/{uuid}.jpg`      |
| `media`     | profile photos, intro audio, chat voice notes, ticket photos | `{userId}/{purpose}/{uuid}.{ext}` |
| `documents` | agreement PDFs, receipts                                     | `{entity}/{id}/{name}.pdf`        |
| `public`    | banners, course videos/audio                                 | `content/{uuid}.{ext}`            |

Uploads: the app asks `POST /v1/uploads` for a signed URL (purpose decides
bucket, size and type limits), uploads directly, then sends the returned path in
the next API call; the server checks the path belongs to the caller and exists.

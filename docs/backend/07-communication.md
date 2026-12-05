# ⑦ Communication — notifications, chat, masked calls, CRM, broadcasts

Screens: c-notifications, w-notifications, c-chat, w-chat, c-call,
c-sheet-call, c-hire-searching (HM chat/call), a-crm, a-modal-call,
a-content (broadcast), c-settings / w-settings (preferences).

## Entities

| Table                       | Key fields                                                                                                                                                                                                                                                             |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversations`             | `kind` (booking/placement/hiring/support), `booking_id`, `placement_id`, `created_at`, `last_message_at`                                                                                                                                                               |
| `conversation_participants` | `conversation_id`, `user_id`, `role`, `last_read_at`, `muted`                                                                                                                                                                                                          |
| `messages`                  | `conversation_id`, `sender_id`, `kind` (text/voice/quick/system), `body` (phone numbers masked), `voice_path`, `voice_seconds`, `contained_phone`, `created_at`                                                                                                        |
| `masked_calls`              | `caller_id`, `callee_id`, `context_type/id`, `provider_session`, `virtual_number`, `status` (initiated/ringing/connected/completed/failed/missed), `duration_seconds`, `recording_path`, `started_at`, `ended_at`                                                      |
| `notifications`             | `user_id`, `type`, `title`, `body` (rendered in the user's language), `data` (deep link + ids), `actions` (e.g. leave approve), `read_at`, `created_at`                                                                                                                |
| `outbox`                    | `channel` (push/sms/whatsapp/voice/email/realtime), `recipient`, `template`, `payload`, `status` (pending/sent/failed/dead), `attempts`, `next_attempt_at`, `provider_message_id`, `error`, `created_at`                                                               |
| `broadcasts`                | `audience` (all_customers/customers_in_areas/all_workers/workers_inactive), `area_ids[]`, `inactive_days`, `channels[]`, `title`, `message`, `deep_link`, `scheduled_at`, `status` (draft/scheduled/sending/sent/cancelled), `estimated`, `sent_count`, `opened_count` |
| `crm_threads`               | `channel` (whatsapp/call), `phone`, `user_id`, `assignee_id`, `status` (open/pending/closed), `last_message_at`, `unread`, `preview`                                                                                                                                   |
| `crm_messages`              | `thread_id`, `direction` (in/out), `body`, `voice_path`, `transcript`, `staff_id`, `provider_message_id`, `created_at`                                                                                                                                                 |
| `call_logs`                 | `phone`, `user_id`, `direction` (incoming/outgoing/missed), `topic` (new_masi/booking_change/payment/complaint/rates), `notes`, `follow_up_at`, `ticket_id`, `staff_id`                                                                                                |

## Rules

- **Who can talk:** a customer and a worker share a conversation only while they have a booking (from assignment until 24 h after completion) or a placement (trial onwards, until 7 days after it ends). The hiring manager has a conversation with the customer for each request.
- **Masking:** phone numbers in chat text (Latin or Urdu digits) are replaced by `•••` and raise a fraud signal ("Number shared in chat"); calls go through the masking provider's virtual numbers and are recorded.
- **Notifications** are created by domain events through one function (`notify(userId, type, params)`), which renders the text in the user's language, stores the notification, and enqueues push (+ WhatsApp/SMS/voice where the type and the user's preferences allow). Workers' new-job pushes use the loud alarm channel; WhatsApp job alerts if enabled.
- **Outbox delivery** runs right after commit and every minute; exponential backoff, 6 attempts, then `dead` (visible in admin).
- **Broadcasts** respect opt-outs (promos) and quiet hours (21:00–08:00) except service notices.
- **CRM:** inbound WhatsApp messages and calls create/update a thread matched to a user by phone; staff reply via the WhatsApp provider; "Log a call" can open a ticket.

## Notification catalogue (main types)

Customer: shortlist ready / delayed · trial confirmed · trial reminder · masi
arrived (check-in) · masi late / absent → substitute · leave request · salary
due · qist 2 due · police indraj done · follow-up call · booking assigned /
en route / started / done · payment success / failed · refund · ticket reply ·
plan renewal · promo.

Worker: new job offer · monthly offer (trial) · hired → sign agreement ·
leave decided · payment received · rating received · dues reminder / over
limit · bench shift · substitute request · fix requested · interview booked ·
approved · advance decided · payout paid / failed · saheli bonus · training assigned.

## Endpoints

| Method & path                                                                                                               | Who              | Screens                               |
| --------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------- |
| `GET /v1/notifications` · `POST /v1/notifications/read`                                                                     | any              | c/w-notifications                     |
| `GET /v1/conversations` · `POST /v1/conversations`                                                                          | any              | open chat from booking/placement      |
| `GET /v1/conversations/:id/messages` · `POST` · `POST /v1/conversations/:id/read`                                           | any              | c-chat, w-chat                        |
| `POST /v1/calls`                                                                                                            | any              | c-call, c-sheet-call (masked session) |
| `GET /v1/admin/crm/threads` · `GET /:id` · `POST /:id/messages` · `PATCH /:id`                                              | `crm.use`        | a-crm                                 |
| `POST /v1/admin/call-logs`                                                                                                  | `crm.use`        | a-modal-call                          |
| `GET /v1/admin/users/lookup?phone=`                                                                                         | `crm.use`        | number → customer/worker              |
| `GET/POST/PATCH /v1/admin/broadcasts[/:id]` · `POST /:id/test` · `POST /:id/schedule` · `GET /v1/admin/broadcasts/estimate` | `content.manage` | a-content                             |

Realtime: `conversation:{id}` (new messages, typing) and `user:{id}`
(notification badge). Authorization is enforced by Supabase Realtime RLS
policies that check `conversation_participants` / booking assignments.

## Implementation notes

Built in `apps/web/src/server/modules/communication/` (contracts in
`packages/contracts/src/communication.ts`; masking and quiet hours in
`packages/core/src/communication.ts`).

- **Notifications** (`notifications.ts`): the feed already filled by `notify()`
  (since ①) is read newest first with keyset paging; marking read resets the
  badge counter from the feed itself, so it can't drift.
- **Chat** (`chat.ts`): one conversation per booking, per placement and per
  hiring request (customer ↔ hiring manager), unique in the database. Opening it
  syncs the participants to the booking's current team. Who may send is worked
  out live: booking — assigned onwards until 24 h after completion; placement —
  from the chosen masi until 7 days after it ends; hiring — while the request
  isn't cancelled. Numbers in Latin, Arabic or Urdu digits become `•••` and the
  message is flagged `contained_phone` (⑧'s fraud scan reads it). New messages
  publish on `conversation:{id}` and push to the others unless muted.
- **Masked calls**: `POST /v1/calls` opens a provider session for the two sides
  of an open chat; `/webhooks/calls/:provider` records ringing/connected/
  completed, duration and recording (idempotent on the session).
- **CRM** (`crm.ts`): `/webhooks/whatsapp` threads inbound messages by phone
  (deduplicated on the provider id) and matches the user; replies go out as the
  `crm_reply` WhatsApp template through the outbox; "Log a call" adds a call log
  (and a thread for the number); lookup shows the user's latest bookings and
  placements.
- **Broadcasts** (`broadcasts.ts`): drafts with a live audience estimate;
  scheduling a promotion inside 21:00–08:00 moves it to 08:00; `broadcasts.send`
  (every 5 min) fans out through the outbox, skipping people who turned promotions
  off (service notices go to everyone).
- **Not yet**: open tracking for broadcasts (`opened_count` waits on push
  receipts); typing indicators; voice-note transcripts in the CRM (vendor);
  opening a ticket from a call log (⑧ links `ticket_id`).

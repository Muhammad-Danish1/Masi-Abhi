# ⑥ Money — ledger, payments, wallet, payouts, dues, advances, refunds, plans, promos, referrals

Screens: c-checkout, c-sheet-payment, c-payment-approve, c-payment-failed,
c-payment-success, c-wallet, c-add-money, c-topup-done, c-add-method,
c-transactions, c-plans, c-plan-active, c-sheet-promo, c-referral,
w-earnings, w-withdraw, w-withdraw-done, w-payout-account, w-dues,
w-advance, w-transactions, w-refer, a-payments, a-modal-refund,
a-modal-wallet, a-promotions, a-modal-promo.

## Ledger (double entry)

Every movement of money is one `ledger_transactions` row with ≥ 2
`ledger_entries` whose amounts sum to zero (positive = debit). Balances are
cached on `ledger_accounts.balance_paisa`, updated in the same transaction
under a row lock; wallets can never go negative (check constraint).

| Account (owner)                               | Normal | Meaning                                                                                                       |
| --------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------- |
| `customer_wallet` (customer)                  | credit | Money we hold for the customer                                                                                |
| `customer_receivable` (customer)              | debit  | Customer owes us (late-cancel fee on cash)                                                                    |
| `worker_wallet` (worker)                      | credit | Withdrawable earnings                                                                                         |
| `worker_dues` (worker)                        | debit  | Company share of cash she collected                                                                           |
| `worker_advance` (worker)                     | debit  | Masi Abhi advance / claim recovery outstanding                                                                |
| `psp:jazzcash` · `psp:easypaisa` · `psp:card` | debit  | Money at the payment provider                                                                                 |
| `booking_escrow`                              | credit | Prepaid bookings not yet completed                                                                            |
| `payouts_in_transit`                          | credit | Withdrawals sent, not yet confirmed                                                                           |
| `revenue:*`                                   | credit | placement_fees, commission, platform_fees, subscriptions, cancellation_fees                                   |
| `expense:*`                                   | debit  | promotions, referrals, standby, bonuses, substitutes, replacements, worker_support, damage_fund, incident_pay |

Key postings:

| Event                            | Debit                                                    | Credit                                                                     |
| -------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------- |
| Prepaid booking paid             | psp / customer_wallet (total)                            | booking_escrow                                                             |
| Booking completed (digital)      | booking_escrow (total), expense:promotions (discount)    | worker_wallet (each pay), revenue:commission, revenue:platform_fees        |
| Booking completed (cash)         | worker_dues of lead (cash − her pay), expense:promotions | helpers' worker_wallet, revenue:commission, revenue:platform_fees          |
| Cancellation (prepaid)           | booking_escrow                                           | customer_wallet (refund), revenue:cancellation_fees, worker_wallet (share) |
| Placement fee qist               | psp / customer_wallet                                    | revenue:placement_fees (− promo via expense)                               |
| Salary via app                   | psp / customer_wallet                                    | worker_wallet (net), worker_advance (qist)                                 |
| Earnings credited, dues open     | worker_wallet                                            | worker_dues (auto-settle)                                                  |
| Wallet top-up                    | psp                                                      | customer_wallet                                                            |
| Withdrawal requested → paid      | worker_wallet → payouts_in_transit                       | payouts_in_transit → psp                                                   |
| Masi Abhi advance                | worker_advance                                           | psp (payout)                                                               |
| Standby / bonus / substitute pay | expense:*                                                | worker_wallet                                                              |
| Claim approved                   | expense:damage_fund, worker_advance (masi's part)        | customer_wallet                                                            |
| Subscription charge              | psp / customer_wallet                                    | revenue:subscriptions                                                      |
| Referral reward                  | expense:referrals                                        | customer_wallet / worker_wallet                                            |

## Entities

| Table                                                        | Key fields                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ledger_accounts` · `ledger_transactions` · `ledger_entries` | as above; transactions carry `kind`, `reference`, `subject_type/id`, `idempotency_key` (unique), `created_by`                                                                                                                                                                                                                                                                             |
| `payments`                                                   | `reference` (MA-TX-…), `payer_id`, `purpose` (booking/placement_fee/salary/topup/subscription/dues/receivable), `subject_id`, `amount_paisa`, `method` (jazzcash/easypaisa/card/wallet), `payment_method_id`, `status` (initiated/awaiting_approval/succeeded/failed/expired/refunded), `provider_ref`, `failure_reason`, `expires_at` (2 min for wallet-app approval), `idempotency_key` |
| `payment_methods`                                            | `customer_id`, `kind` (jazzcash/easypaisa/card), `label`, `masked`, `provider_token`, `expiry`, `is_default`, `status`                                                                                                                                                                                                                                                                    |
| `payout_accounts`                                            | `worker_id`, `kind` (jazzcash/easypaisa/bank), number (ciphertext + masked), `title`, `bank_name`, `title_matches_cnic`, `verified_at`, `is_default`                                                                                                                                                                                                                                      |
| `payouts`                                                    | `reference` (MA-PO-…), `worker_id`, `account_id`, `amount_paisa`, `purpose` (withdrawal/salary/advance), `status` (requested/held/approved/processing/paid/failed/rejected), `hold_reason`, `approved_by`, `provider_ref`, `failure_reason`, `paid_at`                                                                                                                                    |
| `refunds`                                                    | `payment_id`, `booking_id`, `amount_paisa`, `destination` (wallet/original), `reason`, `status`, `created_by`                                                                                                                                                                                                                                                                             |
| `wallet_adjustments`                                         | `user_id`, `direction` (credit/debit), `amount_paisa`, `reason`, `note` (shown to user), `status` (applied/pending_approval/rejected), `requested_by`, `approved_by`                                                                                                                                                                                                                      |
| `worker_advances`                                            | `worker_id`, `kind` (advance/claim_recovery), `amount_paisa`, `purpose`, `installments` (1–3, claims 5), `installment_paisa`, `recovered_paisa`, `status` (requested/approved/rejected/disbursed/repaying/repaid), `next_due_on`, `decided_by`                                                                                                                                            |
| `claims`                                                     | `ticket_id`, `booking_id`, `claimed_paisa`, `approved_paisa`, `decision` (approve/partial/reject), `company_paisa`, `worker_paisa`, `worker_installments`, `decided_by`                                                                                                                                                                                                                   |
| `plans`                                                      | `code` (basic/plus/premium), names, `monthly_paisa`, `yearly_paisa` (−15%), `benefits` (substitute days, unlimited replacement, deep-clean discount bps, free deep cleans, priority support, account manager, insurance cover)                                                                                                                                                            |
| `subscriptions`                                              | `customer_id`, `plan_id`, `period` (monthly/yearly), `status` (active/past_due/cancelled/expired), `current_period_start/end`, `cancel_at_period_end`, `payment_method_id`, `substitute_days_used`                                                                                                                                                                                        |
| `promo_codes`                                                | `code`, `kind` (percent/fixed), `value`, `max_discount_paisa`, `applies_to[]` (deep_clean/one_time/trial/placement_fee/plans), `audience` (all/new/referred), `first_order_only`, `per_customer_limit`, `total_limit`, `used_count`, `starts_at`, `ends_at`, `active`                                                                                                                     |
| `promo_redemptions`                                          | `promo_id`, `customer_id`, `subject_type/id`, `discount_paisa`, `status` (reserved/used/released)                                                                                                                                                                                                                                                                                         |
| `referrals`                                                  | `program` (customer/saheli/baji), `referrer_id`, `referee_id`, `status` (joined/qualified/rewarded/void), `qualifies_at`, reward amounts                                                                                                                                                                                                                                                  |
| `idempotency_keys`                                           | `user_id`, `key`, `request_hash`, `response`, `created_at`                                                                                                                                                                                                                                                                                                                                |

## Rules

- **Payment flow** (`/v1/payments`): create → provider charge. JazzCash/Easypaisa → `awaiting_approval` with a 2-minute window (c-payment-approve), webhook or poll ("Maine approve kar diya") finalises; expiry → c-payment-failed with retry/other method. Card → saved token, immediate. Wallet → immediate if balance suffices. On success the payment's purpose handler runs in the same transaction (activate booking, mark qist paid, credit wallet…).
- **Promos:** validated against audience, window, scope, limits; reserved at quote/booking, used on payment success, released on failure/cancel. REFER500-style auto promos apply to referred customers' first paid booking.
- **Wallet:** spendable for bookings, salary, fees, plans; top-up any amount Rs 100–50,000; refunds land here by default.
- **Withdrawals:** min Rs 500; to a verified payout account whose title matches the CNIC name; auto-approved up to the limit unless dues > limit or a fraud flag (then `held`); failed payouts return to the wallet.
- **Dues:** settled automatically from new digital earnings, or manually (wallet or JazzCash). Above the limit: no offers, can't go online for one-time jobs, payouts held.
- **Masi Abhi advance:** eligible when active ≥ 30 days, attendance ≥ 90% (30 days), rating ≥ 4.5 (or < 5 ratings), no open advance, dues ≤ limit. Up to Rs 5,000, 1–3 monthly qist from next month, 0% interest; finance decides within 24 h; disbursed as a payout. Recovery: withheld from salary paid via app and from wallet credits on/after each due date; shortfall at month end → dues.
- **Wallet adjustments** above Rs 1,000 need `wallet.adjust_large` approval.
- **Plans:** Basic free; Plus Rs 999/mo; Premium Rs 1,999/mo; yearly −15%. Auto-renew charges the saved method; failure → `past_due` for 3 days, then `expired`. Benefits apply immediately; substitute days reset each period.
- **Referrals:** customer — both get Rs 500 when the referee's first paid booking completes. Saheli — referrer Rs 1,000 + saheli Rs 500 after 30 working days. Baji invite — worker Rs 500 when the household activates.

## Endpoints

| Method & path                                                                                   | Who                     | Screens                                    |
| ----------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------ |
| `POST /v1/payments` · `GET /v1/payments/:id` · `POST /v1/payments/:id/confirm`                  | customer, worker (dues) | checkout, c-payment-approve/failed/success |
| `GET /v1/customer/wallet`                                                                       | customer                | c-wallet                                   |
| `GET /v1/customer/transactions`                                                                 | customer                | c-transactions                             |
| `POST /v1/customer/wallet/topups`                                                               | customer                | c-add-money → c-topup-done                 |
| `GET/POST/DELETE /v1/customer/payment-methods[/:id]` · `POST /:id/default`                      | customer                | c-add-method, c-sheet-payment              |
| `POST /v1/customer/promos/validate` · `GET /v1/customer/promos`                                 | customer                | c-sheet-promo                              |
| `GET /v1/customer/subscription` · `POST` · `DELETE`                                             | customer                | c-plans, c-plan-active                     |
| `GET /v1/customer/referrals`                                                                    | customer                | c-referral                                 |
| `GET /v1/worker/earnings`                                                                       | worker                  | w-earnings                                 |
| `GET /v1/worker/transactions`                                                                   | worker                  | w-transactions                             |
| `GET/POST/DELETE /v1/worker/payout-accounts[/:id]` · `POST /:id/default`                        | worker                  | w-payout-account                           |
| `POST /v1/worker/payouts` · `GET /v1/worker/payouts/:id`                                        | worker                  | w-withdraw → w-withdraw-done               |
| `GET /v1/worker/dues` · `POST /v1/worker/dues/settle`                                           | worker                  | w-dues                                     |
| `GET /v1/worker/advances/eligibility` · `POST /v1/worker/advances`                              | worker                  | w-advance                                  |
| `GET /v1/worker/referrals`                                                                      | worker                  | w-refer                                    |
| `GET /v1/admin/finance/summary`                                                                 | `payments.view`         | a-payments KPIs, money in, settlement      |
| `GET /v1/admin/payments`                                                                        | `payments.view`         | transactions tab                           |
| `GET /v1/admin/payouts` · `POST /:id/approve` · `/reject` · `/retry`                            | `payouts.approve`       | payout requests                            |
| `GET /v1/admin/dues`                                                                            | `payments.view`         | cash dues tab                              |
| `GET /v1/admin/refunds`                                                                         | `payments.view`         | refunds & claims                           |
| `POST /v1/admin/claims/:ticketId/decision`                                                      | `refunds.approve`       | a-modal-refund                             |
| `POST /v1/admin/users/:id/wallet-adjustments` · `POST /v1/admin/wallet-adjustments/:id/approve` | `wallet.adjust`         | a-modal-wallet                             |
| `GET /v1/admin/advances` · `POST /:id/decision`                                                 | `advances.approve`      | advance requests                           |
| `GET/POST/PATCH /v1/admin/promos[/:id]`                                                         | `promotions.manage`     | a-promotions, a-modal-promo                |
| `GET /v1/admin/plans` · `PATCH /v1/admin/plans/:id`                                             | `promotions.manage`     | plans                                      |
| `GET /v1/admin/referrals`                                                                       | `promotions.manage`     | referral program                           |

## Implementation notes

- **Ledger** (`modules/money/ledger.ts`): `post(tx, { kind, at, lines })` validates the
  lines balance (`@masi/core` `consolidateLines`), creates missing accounts, locks
  them in id order and updates the cached balances; non-negative accounts throw
  `wallet.insufficient_balance` / `ledger.insufficient_funds`. Postings with an
  `idempotencyKey` are applied once. `ledger_transactions.seq` orders postings made
  at the same instant.
- **Payments** (`payments.service.ts`): `startPayment(ctx, payer, { purpose, subjectId,
amountPaisa, source })` is the single checkout entry point. Each purpose has a handler
  in `purposes/` (`prepare` prices and locks the subject, `settle` returns the credit
  lines and runs the domain effect in the same transaction, `abandon` releases
  reservations). Only one `initiated`/`awaiting_approval` payment may exist per
  purpose + subject (`payment.in_progress`). The provider is called outside any DB
  transaction; its answer is applied idempotently, and callbacks re-read the status
  from the provider instead of trusting the body.
- **Idempotency**: endpoints declared `idempotent: true` replay the stored response for
  a repeated `Idempotency-Key` (the api-client sends it from `call(…, { idempotencyKey })`).
- **Feeds**: c-transactions = successful payments (however paid) + wallet movements
  that were not payments; w-transactions = one row per ledger transaction touching her
  wallet/dues/advance with the net change to each.
- **Cards** are tokenised at the provider through the API (the number is never stored
  or logged). Once a vendor is chosen, switch to the provider's client-side SDK so card
  numbers never reach our servers.
- **Plans** (`subscriptions.ts`, `subscriptions.service.ts`): Basic is the implicit
  plan (no row). Subscribing creates an `incomplete` subscription and a
  `subscription` payment; settling it activates the plan and cancels the previous
  one, crediting unused days (today counts as used) to the wallet. Renewals run in
  the `subscriptions.renew` job: charged from the wallet first, then the default saved
  method; a failure moves to `past_due` and expires after a 3-day grace.
  `cancelAtPeriodEnd` ends the plan at the next renewal run. A promo that would make a
  plan free is refused (`promo.not_applicable`).
- **Promos** (`promos.service.ts`): `quotePromo` checks window, scope, minimum order,
  audience (`new` = no successful payment yet, `referred` = has a referral) and limits;
  `reservePromo` holds a redemption while a payment is pending (released on failure or
  expiry) and `markPromoUsed` books the discount to `expense:promotions` on success.
- **Referrals** (`referrals.service.ts`): recorded at sign-up from `referralCode`.
  Customer referrals reward both wallets when module ⑤ calls `rewardReferral` after the
  friend's first paid booking; saheli referrals are checked nightly by
  `referrals.qualify` (days with earnings on the ledger; attendance joins once ④
  exists). Rewards are idempotent per referral.
- **Advances** (`advances.ts`, `advances.service.ts`): eligibility from
  `ADVANCE_RULES` (`@masi/core`); approval posts `advance_disbursed` and sends a payout.
  Qist fall due on the 1st of each month from the month after approval; each earning
  credit and the `advances.recover` job recover what is due from the wallet, and once a
  month has closed any shortfall for it moves to dues.
- **Jobs** run through `POST /jobs/:name` with `Authorization: Bearer $CRON_SECRET`
  (Vercel Cron / Supabase scheduler); see `jobs/registry.ts`.

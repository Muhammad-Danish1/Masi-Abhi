# Local development accounts

`pnpm db:reset` recreates the local database (`DATABASE_URL`, default
`postgres://postgres:postgres@localhost:5432/masi`), migrates it and seeds the
design's sample data. `pnpm db:seed` seeds an empty, migrated database.

Local sign-in replaces Supabase Auth (`APP_ENV=local`, no `SUPABASE_JWT_SECRET`):

| Who               | How                                                           |
| ----------------- | ------------------------------------------------------------- |
| Customer / worker | phone below → OTP **123456**                                  |
| Any new number    | any `03xx xxxxxxx` → OTP **123456** → fresh signup            |
| Staff (admin)     | email below → password **masi-admin-123** → 2-step **123456** |

Fake SMS/WhatsApp messages: `GET /api/dev/messages?to=03001234567`.
Approve a JazzCash/Easypaisa prompt: `POST /api/dev/payments/<providerRef>/resolve {"approved":true}`.
Uploads land in `apps/web/.data/storage`.

## Customers (a-customers)

| Name           | Phone        | Area        | Notes                                               |
| -------------- | ------------ | ----------- | --------------------------------------------------- |
| Ayesha Khan    | 0300 1234567 | DHA Phase 5 | CNIC verified, house 4 rooms                        |
| Bilal Ahmed    | 0321 1234889 | Askari 10   | English UI                                          |
| Sana Rafiq     | 0333 1234214 | Gulberg 3   | big household, pets                                 |
| Hina Nadeem    | 0345 1234671 | Cantt       | Urdu (RTL) UI, CNIC pending, terms not yet accepted |
| Usman Tariq    | 0301 1234330 | Johar Town  | English UI                                          |
| Maryam Kamal   | 0322 1234905 | Askari 11   |                                                     |
| Faisal Mehmood | 0300 1234118 | Model Town  | no CNIC                                             |
| Zara Hussain   | 0313 1234442 | DHA Phase 6 | **blocked** account                                 |

## Workers

| Name             | Phone        | Level | Status                         |
| ---------------- | ------------ | ----- | ------------------------------ |
| Shazia Bibi      | 0301 2345678 | 3     | approved, online               |
| Rukhsana Parveen | 0301 2345679 | 3     | approved, online (nanny)       |
| Nida Aslam       | 0301 2345680 | 2     | approved, online               |
| Nasreen Akhtar   | 0301 2345681 | 3     | approved (buzurg care)         |
| Fatima Bibi      | 0301 2345682 | 2     | approved (center sign-up)      |
| Zainab Naqvi     | 0301 2345683 | 1     | approved, one-time only        |
| Robina Iqbal     | 0301 2345684 | 2     | approved (brought by customer) |
| Kausar Bibi      | 0301 2345690 | 1     | in review — references         |
| Parveen Akhtar   | 0301 2345691 | 2     | in review — police             |
| Saima Noor       | 0301 2345692 | 0     | in review — NADRA              |
| Rubina Bibi      | 0301 2345693 | 0     | needs fix — CNIC blurry        |
| Tahira Shah      | 0301 2345694 | 0     | in review — guarantor          |
| Asma Javed       | 0301 2345695 | 0     | submitted — interview          |
| Nazia Fatima     | 0301 2345696 | 0     | rejected (under 18)            |

## Staff (one per role)

| Email              | Name         | Role               |
| ------------------ | ------------ | ------------------ |
| hina@masiabhi.pk   | Hina Malik   | super_admin        |
| omar@masiabhi.pk   | Omar Farooq  | operations_manager |
| hira@masiabhi.pk   | Hira Mushtaq | hiring_manager     |
| ahmed@masiabhi.pk  | Ahmed Raza   | verification       |
| sadia@masiabhi.pk  | Sadia Iqbal  | support_agent      |
| kamran@masiabhi.pk | Kamran Butt  | safety             |
| nadia@masiabhi.pk  | Nadia Sheikh | finance            |

Each module adds its sample rows (placements, bookings, wallet history,
tickets, courses …) to `apps/web/scripts/seed/` as its screens land.

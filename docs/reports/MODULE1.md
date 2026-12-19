# Module ① — Identity, settings & catalog: report

Branch `claude/nice-johnson-7dfi3j`. The module was built in three commits:

| Commit  | What it holds                                                          |
| ------- | ---------------------------------------------------------------------- |
| 24127bb | Step 3a: mobile component kit and admin theme                          |
| ffd010a | Step 3b: seed data, local dev auth, error messages                     |
| 77fc5c4 | Mobile customer and worker screens                                     |
| (this)  | Admin, app-wide blockers, fixes from the end-to-end run, tests, report |

Every screen calls the real API. There is no mock data in the app or the admin. The fake
providers (SMS, WhatsApp, payments, storage) stay, and the UI works fully with them.

---

## 1. Screens built

### Customer app

| Design board                         | Route                                             | Notes                                                                 |
| ------------------------------------ | ------------------------------------------------- | --------------------------------------------------------------------- |
| c-language                           | `/language` (also Settings → Zuban)               | 3 languages, Urdu is RTL with Nastaliq; voice-help toggle             |
| c-onboard-1..3                       | `/intro`                                          | swipeable, skippable                                                  |
| c-login / c-otp                      | `/login`, `/otp`                                  | WhatsApp copy of the code, resend timer, inline errors                |
| s-role                               | `/role`                                           | customer or worker; one role per number                               |
| policies                             | `/legal`, `/legal/accept`                         | must accept new versions before going on                              |
| c-setup (profile, location, address) | `/customer/setup/*`                               | photo, name, email, city (waitlist for cities not yet live), referral |
| c-home                               | `/customer`                                       | address chip, hero, quick actions, services                           |
| c-services / detail                  | `/customer/services`, `/customer/services/[code]` | filters, fair-salary tiers, one-time packages                         |
| c-address                            | `/customer/addresses`, `/new`, `/[id]`            | map pin, GPS, edit, delete, default                                   |
| c-profile / edit                     | `/customer/profile`, `/customer/profile-edit`     |                                                                       |
| c-settings                           | `/customer/settings`                              | language, notifications, privacy, delete account                      |
| blocked                              | `/blocked`, plus an inline OTP error              | helpline call                                                         |
| **new:** maintenance / force update  | overlay on every screen                           | driven by admin Settings → App                                        |
| **new:** offline                     | banner on every screen; cached data stays visible | screens move down to make room for it                                 |

### Worker app

| Design board | Route              |
| ------------ | ------------------ |
| w-onboard    | `/worker/onboard`  |
| w-profile    | `/worker/profile`  |
| w-settings   | `/worker/settings` |

The worker home, jobs and earnings tabs are placeholders. They arrive with modules ②–⑥.

### Admin

| Design board              | Route              | Notes                                                                                                                  |
| ------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| a-login                   | `/admin/login`     | expired-session and disabled-account notices                                                                           |
| a-2fa                     | `/admin/login/2fa` | 6 code boxes (paste, arrows, backspace); remember for 30 days                                                          |
| a-forgot                  | `/admin/forgot`    | always gives the same answer, so it can't be used to find staff emails                                                 |
| sidebar / shell           | `/admin/*`         | menu items depend on permissions; "No access" page; loading, error and 404 pages                                       |
| a-staff                   | `/admin/staff`     | team table, invite, change role, disable; role permission editor; audit log with masked IPs                            |
| a-modal-invite            | dialog             | role cards and area chips                                                                                              |
| a-settings                | `/admin/settings`  | policies, fair rate, bench ratio, integrations, app (min version, maintenance), helplines                              |
| a-services                | `/admin/services`  | monthly salary tiers, packages with inline prices, fees, area multipliers; changes are staged, then published together |
| a-modal-service / package | dialogs            | name and summary in 3 languages, tasks, add-ons, live margin                                                           |
| a-areas                   | `/admin/areas`     | city picker with waitlist counts, KPIs, areas table, pause/resume                                                      |
| a-modal-area              | dialog             | boundary from centre and radius, or pasted GeoJSON, with a live preview                                                |

## 2. Design changes and why

| Change                                                                                  | Why                                                                                                                                |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 2-step uses an authenticator app (TOTP), not SMS, so the "resend in 0:30" timer is gone | SMS codes for admins can be stolen with a SIM swap, and Supabase MFA is TOTP                                                       |
| "2-step" column removed from the team table, replaced by a footer note                  | 2-step is required for every staff member, so the column would always say "On"                                                     |
| Three policy toggles in Settings show as locked "Hamesha on" rules                      | There is no backend setting for them on purpose: CNIC checks, masked numbers and the SOS line must never be turned off             |
| Area supply status is worked out from approved worker counts; the ETA column is dropped | ETA needs dispatch data (module ⑤)                                                                                                 |
| The area dispatch chart is an empty state ("Dispatch ke saath aayega")                  | Same reason: it fills in with module ⑤                                                                                             |
| Area boundaries are drawn as centre + radius, or pasted as GeoJSON                      | There is no maps vendor yet; a polygon editor on a map comes with the maps key                                                     |
| Worker dues limit moved off the services page                                           | It is a worker policy (Settings), not a price                                                                                      |
| A brand pattern stands in for the login photo                                           | The photo was not in the design files                                                                                              |
| Salary tiers include the add-on in the total                                            | Customers see what they will actually pay                                                                                          |
| **New** maintenance and force-update screens in the app                                 | Admin Settings → App could set these, but the app ignored them. Helpline and safety numbers stay reachable while the app is closed |
| **New** offline banner pushes content down instead of covering the header               | It used to cover the screen title and back button                                                                                  |

## 3. Backend changes (contracts → core → service → tests)

- **Request scope** (`server/platform/request-scope.ts`): request ID and client IP via AsyncLocalStorage. Audit entries store the IP; the list masks it (`39.45.•.•`).
- **Staff** (`contracts/staff.ts`, `staff.service.ts`): `getPricing`; the audit entry carries `ip`; `applySettingsPatch` is shared so one transaction can change settings and pricing together.
- **Catalog** (`contracts/catalog.ts`, `catalog.service.ts`):
  - `publishCatalog` publishes price, switch and fee changes in one transaction, checks margins and writes readable audit lines (e.g. "Kitchen: price Rs 3000 → Rs 3200, switched off").
  - `listCities` returns each city with its waitlist count.
  - Areas now return worker and active placement counts.
- **Core**:
  - `monthlySalaryTiers` is shared by the app and the admin.
  - `STAFF_ROLE_LABELS`.
- **Dev auth**: staff password reset stand-in (`/dev/auth/staff/reset`).
- **Runtime**: one API app per process (`globalThis`), so admin pages, server actions and `/api` share the same settings cache and dev inbox.
- **Earlier commits**: account deletion check and delete endpoint, area centres and fair-salary pricing in the app config, waitlist cities.

All changes follow the existing patterns: `inTransaction`, audit, outbox and the ledger where money moves. Each has API tests.

## 4. Use cases, errors and fallbacks covered

**Auth and session**

- OTP: wrong or expired code, too many tries (shown with its friendly message), resend timer, WhatsApp copy.
- Session expiry: one silent refresh, then back to login with a notice.
- Cold-start token race fixed: a deep link or push tap opened before the stored session loaded used to make the first request without a token.
- Blocked account: inline message plus `/blocked`. Disabled staff go to login with `?disabled=1`.

**Routing**

- The gate covers deep links and the back button on every screen.
- Two dead ends found in the end-to-end run are fixed: "Jaari rakhein" on the language screen and "Skip" on the intro now move on (the gate allowed staying on those screens).

**App-wide states**

- Offline: a banner, cached query data stays visible, and an offline state where nothing is cached.
- Every request has a timeout (`network.timeout`) and a retry button.
- Loading skeletons on lists. Validation shown inline, plus field errors from the server.
- A friendly message for every one of the 304 `ApiError.reason` values in Roman Urdu, English and Urdu (RTL). A server test fails if a thrown reason has no message.
- Maintenance mode: full-screen cover that re-checks every minute; call-helpline button and safety number.
- Force update: store link and helpline. If the build doesn't report its version, the app is not blocked.

**Admin**

- Every action is permission-checked on the server, and the menu hides what you can't open.
- Confirmation before risky actions: changing a role, disabling staff, turning maintenance on, pausing an area, publishing.
- Double submits blocked while a request is pending.
- Unsaved-changes badge and Discard. The URL keeps search and paging.
- Sign-in deep links return to the requested page after 2-step. Only safe redirects are allowed: `/admin` paths, never the public pages.

**Permissions on the phone**

- Location (GPS pin) and notifications: denied and blocked states with an "Open settings" action.
- Profile photo: a denied permission shows a message, and the photo stays optional.

## 5. Tests

### Full gate: `pnpm turbo run typecheck lint test`

```
 Tasks:    24 successful, 24 total
@masi/web:test:          Tests  173 passed (173)      ← API and server, real Postgres
@masi/core:test:         Tests   82 passed (82)
@masi/mobile:test: Test Suites: 13 passed, 13 total
@masi/mobile:test: Tests:       72 passed, 72 total    ← screen and component tests
@masi/api-client:test:   Tests    8 passed (8)
@masi/contracts:test:    Tests    6 passed (6)
@masi/db:test:           Tests    4 passed (4)
@masi/i18n:test:         Tests    4 passed (4)
@masi/ui-tokens:test:    Tests    2 passed (2)
```

### Admin E2E (Playwright, against `pnpm db:reset` data)

```
  ✓  a-areas: adds an area with a boundary, then pauses and re-opens it
  ✓  a-areas: the city picker shows a waitlist city
  ✓  sign-in: a deep link asks to sign in, checks the password and 2-step, then returns there
  ✓  sign-in: "Wapas" on the 2-step screen abandons the half sign-in
  ✓  sign-in: password reset always answers the same and emails real staff
  ✓  sign-in: an expired session goes back to sign-in with a notice
  ✓  sign-in: roles only see what they may open
  ✓  a-services: stages price, switch and fee edits, then publishes them together
  ✓  a-services: creates a service and a package through the dialogs
  ✓  a-settings: edits policies and helplines, validates, saves and keeps them
  ✓  a-settings: maintenance mode asks first
  ✓  a-staff: invites a member, changes their role and the role's permissions, all audited
  ✓  a-staff: disables and re-enables a member; the super admin can't change themselves
  13 passed (32.5s)
```

### Tests added at the end of the module

- `blocker.test.tsx`: maintenance cover with helpline and re-check; update cover with store link; version comparison.
- `offline.test.tsx`: banner appears and screens move down by its height.
- `session.test.ts`: the token is read from storage on cold start.
- Language and intro screens go forward; the profile edit form fills in after a cold open.

### Mobile E2E (Maestro)

The flows are in `apps/mobile/.maestro/module1`:

- customer: sign-in, profile, addresses, settings, language switch
- worker: profile
- new number: role, policies, setup
- blocked account

They have **not run yet**, because no computer was connected to this session (see section 7). In their place, every app screen was driven through the Expo web build against the real API, at phone size. That run found and fixed the five bugs listed in section 4.

## 6. Screenshots

- **Admin vs design**: `docs/reports/module1/compare/*.jpg`, design on the left and the built page on the right: login, 2fa, forgot, staff, invite, settings, services, service dialog, areas, area dialog.
- **Admin (from the E2E run)**: `docs/reports/module1/admin/*.png`, including the error, no-access and unsaved states.
- **App (web build of the app, 390×844, real API and seed data)**: `docs/reports/module1/app/*.png`:
  - onboarding: language, intro, login, OTP, role, policies, setup profile
  - customer: home, profile, profile edit, settings, addresses, address editor, services, service detail, terms
  - worker: onboarding, profile, settings
  - states: blocked, maintenance, force update, offline, English profile
- **Emulator screenshots**: pending, see section 7.

## 7. Left over or blocked

| Item                                                                                                                             | Blocked on                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Maestro run and emulator screenshots                                                                                             | A connected computer. `list_computer_folders` returned nothing in this session. When it is connected, run the flows with Metro on port **8082**; the other project's Metro on 8081 and the emulator are not touched. Steps are in `apps/mobile/.maestro/README.md` |
| Real Supabase Auth (phone OTP, staff password and TOTP)                                                                          | Supabase project keys. Dev stand-ins with the same JWT shape are used now                                                                                                                                                                                          |
| Map tiles and drawing area polygons on a map                                                                                     | Maps vendor key                                                                                                                                                                                                                                                    |
| SMS, WhatsApp, payments, NADRA                                                                                                   | Vendor accounts. Fakes are wired in and Settings → Integrations shows each as "Setup baqi"                                                                                                                                                                         |
| Dispatch chart and area ETAs                                                                                                     | Module ⑤                                                                                                                                                                                                                                                           |
| Worker home, jobs and earnings tabs                                                                                              | Modules ②–⑥                                                                                                                                                                                                                                                        |
| Web preview only: Metro once inlined an old copy of `app.config` (version 0.1.0) into the web bundle until its cache was rebuilt | Doesn't affect native builds, which embed the config at build time                                                                                                                                                                                                 |

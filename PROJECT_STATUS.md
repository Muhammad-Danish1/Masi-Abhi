# Masi Abhi — Project Status

> Last updated: 5 December 2026 (tech stack + build plan)
> Ye file is liye hai ke jab bhi project dobara khulay, pata ho ke kya decide hua, kya ban chuka hai aur aage kya karna hai.

---

## 1. Project kya hai

**Masi Abhi** Pakistan ke liye ek platform hai jo ghar walon ko **verified masiyon / gharelu workers** se jorta hai.

- **Ek hi mobile app "Masi Abhi"** (Play Store / App Store pe ek listing) — signup ke waqt user chunta hai:
  - **"Mujhe masi chahiye"** → Customer side (ghar walon ke liye)
  - **"Mujhe kaam chahiye"** → Worker side (masiyon ke liye)
- **Admin Dashboard** — business chalane ke liye, web app (browser) *(design ho gaya — 22 Nov 2026)*
- **Shared Backend** — sab ko support karta hai *(abhi shuru nahi hua)*

```
Splash → Zuban (+ voice help) → Login → OTP → "Aap kya chahti hain?"
  ├── Mujhe masi chahiye → Onboarding → Profile → Location → Address → Customer Home   (signup sirf 3 qadam)
  │     ├── Monthly masi: Type → Kaam → Din/timing → Ghar ki details → Fair salary & pasand
  │     │       → Request mil gayi (hiring manager, 24h) → Shortlist (3 masiyan) → Trial book → CNIC → Checkout
  │     │       → Trial day → Agreement (fee ki 1st qist) → Placement → Meri Masi (police indraj, 30/60/90 din calls)
  │     └── Apni masi laayein: Form → Masi ko invite → Center verification → Police indraj → Agreement → Meri Masi
  └── Mujhe kaam chahiye → Worker onboarding → Registration (app ya Center pe) → Verification levels → Worker Home
```

---

## 2. Bunyadi faislay (decided)

| # | Faisla | Wajah |
|---|---|---|
| 1 | **Main business = Monthly hiring** (part-time, full day, live-in). One-time / instant booking secondary hai. | Pakistan mein masi aam taur pe mahine pe rakhi jati hai |
| 2 | **Trial day** har monthly hiring se pehle | Trust banane ke liye |
| 3 | **Replacement guarantee** — masi chhor jaye to 48 ghante mein nayi masi (placement ke 90 din tak) | Sab se bara selling point |
| 4 | **Fixed pricing — counter-offer NAHI** | Bahas aur confusion se bachne ke liye |
| 5 | **Dono taraf verification** — masi (CNIC/NADRA Verisys, police certificate, guarantor, references) aur customer (CNIC) | Dono ki hifazat |
| 6 | **Worker ki kam az kam umar 18 saal** (platform policy) | Child labour se bachao, legal safety |
| 7 | **Number masking** — call/chat Masi Abhi ke number se | Privacy + bypass kam karna |
| 8 | **Payments:** Cash + JazzCash + Easypaisa + card + wallet. Cash jobs ka company hissa worker ke wallet se "dues" ban kar katega | Pakistan cash economy |
| 9 | **WhatsApp** notifications aur support | Log app notifications kam dekhte hain |
| 10 | **Field Agent panel NAHI banana** | User ka faisla |
| 11 | **Customer App aur Worker App poori (full) banni hain**, phase-by-phase nahi | User ka faisla |
| 12 | **Worker App bhi Customer App wali style aur zuban (Roman Urdu/English)** mein. **Urdu (Nastaliq) sirf language option** ke taur pe. Har screen pe "Sunein" (voice) button | Kam parhi likhi masiyon ke liye madad |
| 13 | Attendance (OTP / location check-in), chhutti, salary hisaab, advance — sab app mein | Jhagre khatam |
| 14 | Worker welfare: advance (bina sood), training + certificates, attendance bonus | Masi platform se juri rahe |
| 15 | **Ek hi app, role signup pe** (22 Nov 2026). Splash, Zuban, Login, OTP shared; phir "Aap kya chahti hain?" screen. **Ek phone number = ek role**; badalna ho to support se. "Masi Abhi Partner" alag naam/app **nahi** | Ek Play Store listing, ek testing process, ek update (inDrive jaisa model) |
| 16 | Code mein: worker wala hissa alag module (lazy load) taa ke app halki rahe; worker ki permissions (background location, mic, loud job alert) **sirf worker role pe** maangi jayen; role ki hifazat backend pe | Customer pe faltu permissions na hon, data mix na ho |
| 17 | **Fair salary, fixed rate** — Rs 192/ghanta (Punjab minimum wage Rs 40,000 ÷ 208 ghante). 3 ghante roz ≈ Rs 15,000; full-time ≈ Rs 40,000; extra kaam (khana, bachay) ka add-on. Customer budget slider **nahi**, bargaining **nahi** (5 Dec 2026) | Kam salary = masi jaldi chhor deti hai; fair rate se retention aur masi ka bharosa |
| 18 | **Curated shortlist** — hiring manager 24 ghante mein **3 verified masiyan** bhejta hai (pehle unse baat karke, timing aur salary pe haan le kar). Customer khud 20 profiles browse nahi karta | Pakistan mein log "kisi jaanne wale" se masi lete hain — human touch trust banata hai |
| 19 | **Signup sirf 3 qadam** (Profile → Location → Address). **CNIC trial book karte waqt** (masi ghar aane se pehle, ek dafa). **Ghar ki details** ab hiring ka step 4/5 | Signup pe drop-off kam; verification wahan jahan wajah samajh aaye |
| 20 | **Placement fee 2 qist** — aadhi agreement pe, aadhi 30 din baad (agar masi tiki rahe) | Customer ka risk kam, hamara incentive sahi masi dena |
| 21 | **Masi kabhi paisa nahi deti** — police character certificate (Rs 500) Masi Abhi deta hai; Center aane ka kiraya (Rs 300) bhi | Masi ki taraf se bharosa aur supply |
| 22 | **Lahore Police maid registration (police indraj)** har placement pe Masi Abhi khud karwata hai, free | Qanooni zaroorat + customer ki hifazat — bara selling point |
| 23 | **Agreement = Punjab Domestic Workers Rules 2025 ka model contract** (Urdu + English), dono OTP se sign | Dono ke haqooq likhe hue, jhagre kam |
| 24 | **Verification levels** — L1: CNIC/NADRA → one-time kaam · L2: guarantor + references → monthly kaam · L3: police certificate → bachay / live-in | Masi jaldi kamana shuru kare, aur sensitive kaam pe poori verification |
| 25 | **Masi Abhi Center** — Bhatta Chowk / Charrar (DHA ke paas, masiyon ki basti). Walk-in registration, verification, orientation, training. App mushkil ho to Center ya call-back | Masiyan smartphone forms se ghabraati hain; supply wahi se aati hai |
| 26 | **Bench (standby masiyan)** — har 8–10 active placements pe 1 Level 2+ masi, roz ki standby pay. Substitute 2 ghante, replacement 48 ghante, khali waqt mein "Abhi chahiye" bookings | Replacement guarantee tabhi sachi hai jab masi tayyar ho |
| 27 | **"Apni masi laayein"** (customer apni maujooda masi ko laaye: verification + police indraj + agreement + attendance) aur ulta **"Baji ko invite karein"** (masi apne doosre ghar ko laaye) | Maujooda rishte platform pe aayen — bypass ki jagah growth |
| 28 | **Saheli referral** — masi ki saheli 30 din kaam kare to masi ko Rs 1,000 (saheli ko Rs 500) | Masiyan masiyon ki baat maanti hain — sasta aur bharosemand supply |
| 29 | **"Ek gali, kai ghar"** — masi ke apne ghar availability mein block; qareeb ki gali ka kaam suggest | Masi ki kamai barhe, safar kam |
| 30 | **Koi religion filter nahi.** Live-in ke liye: apna phone apne paas, hafte mein 1 chhutti, Masi Abhi ki welfare call | Insaaf aur hifazat; bad press se bachao |
| 31 | **30 / 60 / 90 din follow-up calls** (customer aur masi se alag alag) | Masla chhota ho to hi pakar lein |
| 32 | **Chori / nuqsan cover sirf insurance partner ke zariye** (Premium plan) | Khud claim ka risk na uthayein |
| 33 | Masi ke liye **WhatsApp job alerts**; monthly kaam pe haazri **1-tap** (code sirf one-time job ya location mismatch pe) | Kam data/phone wali masiyan; roz ka jhanjhat kam |
| 34 | **Launch Lahore se:** DHA pehle, phir Gulberg, Cantt/Askari, Johar Town, Model Town. "Abhi chahiye" (instant) shuru mein sirf DHA | Ek area mein density = jaldi shortlist + bench |

### Revenue model
- **Placement fee** — monthly hiring pe ek dafa (design mein: aadhi mahine ki salary, **2 qist**: agreement pe + 30 din baad)
- **Apni masi laayein** — ek dafa fee (design mein Rs 1,500, sample) — verification + police indraj + agreement
- **Subscription plans** — Basic (free), Plus (Rs 999/mo), Premium (Rs 1,999/mo) *(sample prices)*
- **One-time booking commission** — ~15% (design mein cash jobs pe 15% company hissa)

> Note: Design mein saare naam, prices, salary aur numbers **sample / dummy** hain. Asal rates abhi tay karne hain.

### Strategy — Lahore launch (5 Dec 2026)
Masiyan Lahore mein asal mein kaise kaam karti hain, aur doosre platforms kyun nakaam huay — us ke hisaab se approach:

**Doosre kyun nakaam huay (jin se bachna hai)**
- Placement ke baad customer aur masi **bypass** kar ke seedha deal kar lete thay → hum fee 2 qist mein lete hain, aur attendance, salary record, police indraj, substitute jaisi cheezein dete hain jo bypass karne pe khatam ho jaati hain
- **Self-serve marketplace** — customer ko profiles ki list de di, trust nahi bana → hum hiring manager se curated shortlist dete hain
- **Masi ko kam salary / masi se fees** → masi platform chhor deti hai → fair rate fix, masi se koi paisa nahi
- **Replacement ka wada, masi tayyar nahi** → bench model
- **Supply door se dhoondi** (sirf ads) → Center + saheli referral + "Apni masi laayein"
- **Har jagah ek saath launch** → density nahi bani → pehle sirf DHA, phir qareeb ke areas

**Lahore launch plan**
1. **DHA (Phase 5/6) pehle** — demand zyada, aur supply Bhatta Chowk / Charrar se qareeb
2. **Masi Abhi Center, Bhatta Chowk** — registration, verification, training; masi ka kiraya hum dein
3. **Supply pehle**: Center walk-ins + saheli referral + customers ki "Apni masi laayein" — launch se pehle ~1 bench masi har 8–10 expected placements
4. **Hiring managers** (shuru mein 1–2) — har request pe 24h mein 3 masiyon ki shortlist, WhatsApp pe updates
5. **Trust stack**: CNIC/NADRA → guarantor + references → police certificate; police indraj; model contract; 30/60/90 din calls
6. **Phir Gulberg, Cantt/Askari, Johar Town, Model Town** — har naye area mein pehle bench aur hiring manager, phir marketing

---

## 3. Design — kahan hai

- **Live design canvas (private):** https://claude.ai/artifact/5Kj3Ht7usAGPVBKC4xpnLR
  - Pages: **Shared start + Customer App**, **Worker App**, **Admin Dashboard**, **Design System**
  - Har artboard pe **Play** button — buttons agli screen pe le jaate hain (clickable prototype)
  - Share karna ho to page ke **Share** menu se
- **Local copy of design source:** [`design-source/`](design-source/)
  - `masi.css` — poora design system (tokens + components)
  - `*.dc.html` — har screen ki HTML (c- = customer, w- = worker, `Main.dc.html` = design system sheet)
  - `canvas.json` — canvas layout aur screen titles

### Design system (code mein isi ko follow karein)
| Cheez | Value |
|---|---|
| Primary (teal) | `#0E5A52` · soft `#E3F0ED` · on-teal `#13685F` |
| Accent (marigold) | `#F4B03E` · soft `#FDF1DC` |
| Ink / Muted | `#14211F` / `#5B6764` |
| Background / Line | `#FAF7F2` / `#E8E2D8` |
| Success / Danger / Info | `#1E7A46` / `#C8372D` / `#1F6FB2` |
| Font | **Plus Jakarta Sans** (Urdu option: Noto Nastaliq Urdu) |
| Type scale | 28 / 22 / 17 / 15 / 14 / 13 / 12 / 11 |
| Spacing | 4px grid · 4, 8, 12, 16, 20, 24, 32 |
| Radius | 10 · 14 (inputs/buttons) · 18 (cards) · 22–26 (hero) · 28 (sheets/modals) |
| Screen | 390 × 844 · side gutter 20 |
| App bar / Tab bar | 76 / 80 high |
| Buttons | 52 default · 56 large · 40 small · 32 xs |
| Icons | Lucide style, 24 grid, 2px stroke |

---

## 4. Screens — kya ban chuka hai (193 artboards)

### Shared start — 5 screens (canvas page "Shared start + Customer App", row 1)
Splash, Zuban (+ voice help), Login (phone), OTP, **"Aap kya chahti hain?"** (role select)

### Customer side — 85 screens
1. **Onboarding:** 3 onboarding slides (+ "Masi ne invite bheja hai?" link), Profile setup (signup 1/3)
2. **Account setup:** Location permission (2/3), Address — map pin (3/3) → seedha Home
3. **Home & Discovery:** Home (+ "Masi pehle se hai? Yahan laayein" card), Address sheet, Notifications, All services + search, Service detail
4. **Monthly hiring (5 steps + curated shortlist):** Type (part-time/full-day/live-in), Kaam, Din & timing, Ghar ki details (4/5), Fair salary & pasand (5/5, fixed salary breakdown), Request mil gayi (hiring manager + 24h timeline), Shortlist — 3 masiyan (hiring manager ka note), Sheet — shortlist badlein, Masi profile, All reviews, Shortlist mein der (state)
5. **Trial, payment & placement:** Masked call/chat sheet, Trial date & time, CNIC verification (trial se pehle), Checkout, Payment method sheet, JazzCash approval, Trial confirmed, Trial feedback, Digital agreement (model contract, police indraj clause, fee 2 qist), Placement confirmed (+ police indraj, 30/60/90 calls, Plus offer), Masked call screen, Payment success (salary), Payment failed
6. **One-time booking:** Package & time, Checkout, Promo sheet, Finding masi, Masi assigned, Live tracking + start OTP, Kaam jaari, Kaam mukammal + payment, Rating & tip, Cancel sheet
7. **Bookings:** List, Detail + receipt
8. **Meri Masi:** Dashboard (attendance calendar, hisaab, kaghzat: police indraj + agreement + 30 din call + fee ki 2nd qist), Chhutti request sheet, Salary sheet, Replacement request, Replacement status, Chat, Contract khatam, **Masi nahi aayi — substitute sheet** (bench se, 2 ghante), **Substitute pakka**, **Placement fee qist 2 sheet** (30 din + call ke baad), **Qist 2 ada (fee poori)**
9. **Wallet & plans:** Wallet, Add money, Subscription plans, Favourites, Add card / wallet form, All transactions, **Wallet top-up success**, **Plus plan active**
10. **Safety & support:** SOS active, Report/claim, Help center, Complaint ticket, Safety center & contacts, SOS countdown modal, Emergency contact sheet
11. **Profile & settings:** Profile, Saved addresses, Refer & earn, Settings, Logout modal, Delete account modal, No internet (state), Terms & privacy (shared — worker bhi yahi use karta hai)
12. **Apni masi laayein (naya):** Form + fayde (police indraj, agreement, attendance, substitute; masi se koi paisa nahi), Onboarding status (invite → haan → Center verification → police indraj → agreement), Masi Abhi pe aa gayi (+ Plus offer), **Masi ka invite** (masi ne Baji ko bulaya — fee Rs 1,500, Center ka chakkar nahi)

### Worker side — 55 screens
1. **Onboarding:** Worker onboarding (role select ke baad), **Invite mila** (Baji ne "Apni masi laayein" se bulaya — kaam/salary wohi, masi se koi fees nahi, kiraya Rs 300 hum dete hain)
2. **Registration (8 steps):** Overview (+ Center help, call-back), Personal info, CNIC & selfie, Skills, Kaam ki qisam & salary, Guarantor & references, Police certificate (fees Masi Abhi deta hai), Areas & timing, Review & submit
3. **Verification:** Status timeline + verification levels (L1/L2/L3, interview Center Bhatta Chowk pe), Approved, Needs fix (state), Interview time sheet
4. **Home & jobs:** Home (online, + saheli referral card), Home (offline), Notifications, New job request, Decline sheet, Monthly job offer + trial, Hired — agreement sign, Mera kaam, Job detail, **Bench / standby** (Rs 300 roz standby pay, substitute request, bench ke qawaid)
5. **Active job:** Navigate, Check-in (monthly 1-tap; code sirf one-time / location mismatch), Selfie check-in, Checklist, Job complete + cash, Rate customer, Chat, "Aaj nahi aa sakti" sheet
6. **Schedule:** Availability (+ mere ghar, apne gharon ka time block, "isi gali mein aur kaam"), Service areas, Chhutti request, Meri haazri, Baji ko invite karein (naya)
7. **Earnings:** Kamai, Withdraw, Withdraw success, Company dues, Advance request, All transactions, Payout account form
8. **Training & reviews:** Training, Lesson + quiz, Meri ratings
9. **Safety & profile:** SOS countdown modal, SOS, Report (khufia), Help, Profile & documents (+ referral, Baji invite), Settings (+ WhatsApp job alerts), Saheli ko laayein — Rs 1,000 (naya)

### Admin Dashboard — 47 artboards (canvas page "Admin Dashboard")
Desktop web app · 1440 wide, fluid (phone pe sidebar upar stack hota hai) · shared sidebar component `a-sidebar.dc.html` (har page `<dc-import name="a-sidebar" active="...">` se lagata hai)
1. **Login & overview:** Admin login, 2-step verification, Forgot password, Dashboard (6 KPIs, bookings chart, revenue-by-stream chart, needs-attention, live map, verification funnel, demand vs supply, activity)
2. **People:** Customers list, Customer detail, Workers & verification queue, Worker verification review (NADRA, docs, guarantor/references calls, police, risk checks), Worker detail, Modal — send back / reject
3. **Operations:** Placements pipeline (kanban: New → Shortlist → Trial → Agreement → Active → Replacement; 24h shortlist SLA timers), **Bench — standby masiyan** (area-wise ratio, aaj ke substitutes, bench ke qawaid), One-time bookings, Dispatch (manual, map + suggested masiyan), Modal — assign, Attendance & replacement (no-shows, late, leave approvals, replacement SLA, substitute pool)
4. **Money:** Payments & payouts (payout queue, cash dues, refunds), Modal — refund/claim, Services, pricing & commission (salary guide, packages, fees, area multiplier), Promotions, plans & referrals
5. **Support & safety:** Call center / WhatsApp CRM (inbox + booking on behalf), Complaints & disputes, Safety/SOS & blacklist (live SOS panel), Fraud & bypass detection (flags + rules)
6. **Content & admin:** Training content, Areas & coverage (demand vs supply chart), Notifications & content (broadcast composer), Banners/FAQs/policy versions, Reports (exports + scheduled emails), Staff, roles & audit log, Settings (policies, integrations, helplines)
7. **Detail pages & forms:** Booking detail (timeline, tasks, payment), Placement detail (shortlist builder — fair rate pe "haan", + police indraj, fee qist aur 30/60/90 din calls), Register worker (Center form + source / referral code / kiraya)
8. **Modals:** Block/suspend/blacklist, Wallet adjust, Service/package, Promo code, Staff invite/role, Area add (map polygon), Close SOS/incident report, New course, Schedule report, Log a call, Interview slot, Assign training (+ pehle wale: Send back/reject, Assign masi, Refund/claim)

Chart colors (colourblind-safe, validated): `#008A78` teal · `#C9790E` amber · `#5B6FD6` indigo. Admin UI zuban: English + Roman Urdu mix.

### A-to-Z audit (5 Dec 2026 — doosra round)
- 193 artboards · 0 broken links · 0 overlapping frames · har button ka agla screen sahi context ka (salary receipt sirf salary ke liye, plan/top-up/fee ke apne success screens)
- Har phone screen ki height asli content ke hisaab se (viewer mein naap kar): koi content footer/tab bar ke neeche nahi chhupa, khali jagah nahi
- Naye entry points: customer + worker notifications mein shortlist tayyar/der, police indraj, fee qist 2, bench, saheli bonus, profile fix; onboarding mein invite links
- Har purani "budget/bargaining" wording hata di — sab jagah fair salary (Rs 192/ghanta), 24h shortlist, fee 2 qist, Center Bhatta Chowk
- Jaan boojh kar alag "state" screen sirf: No internet (app khud dikhati hai)

### Flow audit (5 Dec 2026)
- 184 artboards · 0 broken links · 0 overlapping frames · har naya screen kisi screen se linked
- Jaan boojh kar alag "state" screens: Shortlist mein der, No internet, Registration needs fix

### Flow audit (23 Nov 2026 — teeno apps)
- 178 artboards · 0 broken links · 0 dead-end screens · 0 overlapping frames
- Har screen Splash (app) ya Admin login se reachable; sirf `a-sidebar` (component) aur 3 "state" screens (No matches, No internet, Registration needs fix) jaan boojh kar alag
- Jo buttons abhi bhi kisi screen pe nahi jaate wo **in-place actions** hain (call/WhatsApp kholna, share, copy, CSV/PDF download, toggle, approve, reply) — inke liye alag screen ki zaroorat nahi
- Edit profile = wahi registration/profile form "edit mode" mein (customer: Profile setup, worker: Personal info step)

---

## 5. Tech stack (faisla — 5 Dec 2026)

### Architecture
```
Expo app (customer + worker, ek hi app)
   │  login (phone OTP), realtime, file upload (signed URL) ──► Supabase (Auth, Realtime, Storage)
   ▼
Next.js app (apps/web) — full stack ─────────────────────────► Supabase Postgres (+ PostGIS)
   • /api/v1/*      mobile API (Hono, Next.js route ke andar)
   • /admin         admin dashboard
   • /api/webhooks  JazzCash, Easypaisa, WhatsApp, Supabase SMS hook
   • /api/jobs      scheduled jobs (Supabase Cron se call)
```
- **Main rule:** har write aur saari business logic Next.js API se guzarti hai. App Supabase se seedha sirf 3 kaam karti hai: login, realtime, file upload.
- API versioned hai (`/api/v1`) taa ke purani app versions chalti rahein. Supabase Edge Functions **nahi** — backend Next.js hai.
- Permission checks **services layer** mein (routes aur admin Server Actions dono wahi services call karte hain).

| Layer | Choice |
|---|---|
| Repo | pnpm workspaces + Turborepo (monorepo) |
| Language | TypeScript (strict) everywhere — 6.0.x (typescript-eslint abhi 7.x support nahi karta) |
| Web | Next.js App Router · Tailwind + shadcn/ui · TanStack Table · shadcn charts |
| API | Hono, ek Next.js route (`app/api/[[...route]]/route.ts`) mein mounted · zod contracts (`packages/contracts`) se typed client |
| Admin data | Server Components + Server Actions → same services layer |
| DB | Supabase Postgres + PostGIS · Drizzle ORM (sirf server) · drizzle-kit migrations |
| Mobile | Expo + Expo Router · dev builds (Expo Go nahi) · EAS Build / Submit / Update |
| Mobile UI | **React Native StyleSheet + apna typed component kit** (`masi.css` tokens se, 1:1) · @gorhom/bottom-sheet · FlashList. NativeWind / Reusables **nahi** |
| Fetching & forms | TanStack Query · react-hook-form + zod (web + app) |
| Auth | Supabase Auth — phone OTP (customer, worker) · email + password + MFA (staff) · OTP SMS "Send SMS hook" se apne endpoint pe (local SMS / WhatsApp) |
| Realtime | Supabase Realtime (private Broadcast channels): chat, job offers, live tracking, SOS, admin live map |
| Files | Supabase Storage — private buckets, short-lived signed URLs, app seedha upload karti hai |
| Jobs | Supabase Cron → `/api/jobs/*` (24h shortlist SLA, 48h replacement, qist 2, 30/60/90 calls, salary reminders, bench) |
| Maps | Google Maps Platform |
| Push | expo-notifications (FCM/APNs), Next.js se bheje jaate hain |
| Zuban | `packages/i18n` — Roman Urdu (default), English, Urdu (RTL) — ek shared typed string catalog (server + app) |
| Monitoring | Sentry (errors), PostHog (analytics + feature flags) |
| Tests | Vitest (business rules + API, real Postgres + PostGIS), Playwright (admin), Maestro (app) |
| Hosting | Vercel (functions Supabase wale region mein), Supabase Cloud, EAS |

### Masi Abhi ke khaas technical faislay
1. **PostGIS** pehle din se — 5 km matching, area polygons, 40 m check-in geofence, "isi gali mein kaam".
2. **Role** (customer / worker / staff) aur status har request pe DB se parha jata hai (JWT claim nahi) — block / suspend foran lagu hota hai.
3. **CNIC** app layer mein encrypt (AES-256-GCM) + HMAC hash (duplicate CNIC pakarne ke liye). Documents sirf private storage mein; staff ka asal number dekhna audit log mein.
4. **Paisa = double-entry ledger** — wallet, worker dues, advance, payouts, fee qist, refunds. Raqam hamesha **integer paisa** mein (kabhi decimal nahi). Payment callbacks idempotent.
5. **Bahar ki services interface ke peeche** (payment, payout, SMS/WhatsApp, NADRA, number masking, push, storage, realtime). Abhi **fake versions** chalte hain; vendor tay hone pe asal plug in — business code nahi badalta.
6. **Ek app, do roles:** native permissions poori app ke liye declare hoti hain; location sirf active trip pe (foreground). Background location ki Play Store declaration se bachne ki koshish.
7. **Urdu:** RTL ke liye `marginStart/End` (left/right nahi); Nastaliq ke liye alag line height; Urdu PDF agreement HTML → PDF se.
8. **"Sunein":** fixed text ki audio pehle se bana kar cache; phone ki TTS sirf fallback.
9. **Region:** Vercel functions aur Supabase ek hi region mein (Lahore se latency naap kar — Mumbai / Singapore / Frankfurt). CNIC data Pakistan se bahar rakhne ka qanooni check.

### Repo structure
```
apps/web          Next.js — admin + API + webhooks + jobs + invite deep links
apps/mobile       Expo — app/(auth), app/(customer), app/(worker)
packages/core     business rules (pure TS): salary, fee qist, cancellation, dues, status flows
packages/contracts zod schemas + har API endpoint ki definition
packages/db       Drizzle schema, migrations, seed (design ka sample data)
packages/ui-tokens masi.css ke tokens → web CSS variables + mobile theme
packages/i18n     strings (Roman Urdu, English, Urdu)
packages/api-client typed client (mobile ke liye)
packages/config   shared tsconfig, eslint, prettier
docs/backend      backend spec (screens → data → API)
design-source     design (jaisa hai)
```

## 6. Build plan (agreed — 5 Dec 2026)

| Phase | Kaam |
|---|---|
| 0 · Docs | Tech stack + ye plan is file mein |
| 1 · Setup | Monorepo, Next.js + shadcn (Masi theme), Expo (route groups, fonts, tokens), Postgres + PostGIS, Drizzle, Hono + auth middleware, shared packages, CI |
| 2 · Backend spec | 193 screens → entities, status flows, rules, endpoint list (`docs/backend`) |
| 3 · Backend | Module-wise (tables + rules + API + tests): ① Auth, roles, staff, audit, settings, areas, services & pricing ② Workers & verification ③ Monthly hiring ④ Placement ke baad (attendance, chhutti, salary, substitute, bench, replacement) ⑤ One-time bookings ⑥ Paisa (ledger, payments, wallet, payouts, dues, advance, refunds/claims, plans, promos, referrals) ⑦ Communication (notifications, chat, calls, CRM) ⑧ Support & safety (tickets, SOS, blacklist, fraud) ⑨ Training, content, reports |
| 4 · UI + integration | Pehle component kit + shadcn theme; phir isi module order mein app + admin screens API se jor kar; zaroorat pe backend badlein. Emulator Phase 4 mein |

**Status (6 Dec 2026):** Phase 0–3 mukammal · agla Phase 4 (UI + integration). Report: `docs/PHASE3_REPORT.md`.

Qawaid: design ka sample data hi seed data (Ayesha, Shazia, Sana, DHA Phase 5…) · fake providers jab tak vendor tay na ho · har flow ke API tests · design mein badlao sirf app theme ke andar.

---

## 7. Abhi tak kya NAHI hua (next steps)

- [x] **Admin Dashboard design** — 22–23 Nov 2026 (46 artboards)
- [x] **Tech stack ka faisla** — 5 Dec 2026 (section 5)
- [x] **Database design + backend (Phase 3)** — 6 Dec 2026: 9 modules, 12 migrations, ~300 endpoints, 14 jobs, 228 tests (`docs/PHASE3_REPORT.md`)
- [ ] Vendors tay karna: payment (JazzCash/Easypaisa seedha ya aggregator), payout agreement, SMS + WhatsApp provider, number masking (Pakistani virtual numbers), NADRA Verisys access, region (latency test)
- [ ] Asal **pricing, placement fee, commission %** tay karna
- [ ] Asal photos / brand logo (abhi illustrated placeholders hain; JazzCash/Easypaisa ke logo "JC"/"EP" text hain)
- [ ] Customer + Worker App + Admin ki **coding** (design → code) — Phase 1–4 (section 6)
- [ ] **Masi Abhi Center** ki jagah (Bhatta Chowk / Charrar) aur timing final karna
- [ ] Lahore Police maid registration (police indraj) ka process / portal confirm karna
- [ ] Bench masi ki **standby pay** (design mein Rs 300 / din sample) aur hiring manager team (shuru mein 1–2) tay karna
- [ ] Theft / damage cover ke liye **insurance partner**
- [ ] Punjab Domestic Workers Rules 2025 ke model contract ka asal text lawyer se check karwana

### Admin Dashboard modules (agreed — sab design ho gaye)
Dashboard & analytics · Customer management · Worker management & verification pipeline (Documents → NADRA → Police → Guarantor → References → Interview → Training → Approved) · Hiring/placement pipeline · Booking management · Dispatch (manual pehle) · Attendance & replacement management · Services & pricing · Payments, payouts & cash reconciliation · Promotions, subscriptions & referrals · Call center / WhatsApp CRM · Complaints, disputes & claims · Safety & incidents · Fraud/bypass detection · Training content · Areas & coverage · Notifications & content · Reports · Staff roles, permissions & audit log

### Shared backend modules (agreed)
Auth & roles · Hiring & placement engine · Booking engine · Matching & dispatch · Pricing & commission · Payment engine (cash ledger, JazzCash, Easypaisa, card, wallet) · Subscription billing · Attendance engine · Notifications (push, SMS, WhatsApp, voice) · Number masking · Location & maps · Verification (NADRA Verisys) · Reviews · Support & disputes · Training · Localization (Roman Urdu / Urdu / English) · Media storage (encrypted) · Analytics · Fraud detection · Audit logs

---

## 8. Changelog
- **6 Dec 2026** — **Phase 3 backend mukammal**: modules ①–⑨ (identity/staff/catalog, workers & verification, monthly hiring, placement ops, one-time bookings, money, communication, support & safety, training/content/reports). Har module: tables + rules + API + integration tests. Sab vendors fake providers ke peeche. Tafseel `docs/PHASE3_REPORT.md`.
- **5 Dec 2026** — **Tech stack + build plan** (section 5, 6): Next.js full stack (Hono API) + Expo + Supabase + Drizzle + PostGIS, mobile UI StyleSheet + apna component kit, fake providers jab tak vendor tay na hon, phases 0–4.
- **5 Dec 2026** — **A-to-Z audit (teeno apps).** 9 naye screens: worker — Invite mila (Baji ki taraf se), Bench / standby; customer — Masi ka invite, Masi nahi aayi → substitute sheet, Substitute pakka, Placement fee qist 2 sheet, Qist 2 ada, Wallet top-up success, Plus plan active. Galat raaste theek: "Plus lein" aur "Paise daalein" salary receipt pe ja rahe thay. Purani wording theek (budget, "8 masiyan mil jayengi", live-in Rs 28,000 → Rs 40,000). Admin: Placements mein "Apni masi" request card, CRM mein 30 din follow-up call. `g14` spacing class CSS mein missing thi (19 screens) → add. 73 phone screens ki height content ke mutabiq (5 screens mein content footer ke neeche chhup raha tha).
- **5 Dec 2026** — **Lahore strategy ke hisaab se flow update** (decisions 17–34). Customer: signup 3 qadam (CNIC trial se pehle, Ghar ki details hiring step 4/5), budget slider ki jagah fixed fair salary, "Masiyan dhoondein" ki jagah "Request bhejein" → Request mil gayi (hiring manager, 24h) → Shortlist of 3, filters ab "shortlist badlein", agreement mein model contract + police indraj + masi ke haqooq + fee 2 qist, Placement done aur Meri Masi pe police indraj / follow-up / 2nd qist, Home pe "Apni masi laayein", Premium ka chori cover insurance partner se. Worker: registration pe Center help + call-back, police certificate free, verification levels, Center Bhatta Chowk, monthly 1-tap check-in, availability mein "mere ghar" + "isi gali mein kaam", WhatsApp job alerts. Admin: sidebar mein Bench, placements pe 24h SLA, placement detail pe follow-ups, register worker pe source/referral/Center, dashboard pe naye "needs attention" items. **6 naye screens:** C12.1–C12.3 Apni masi laayein, W6.5 Baji ko invite karein, W9.7 Saheli ko laayein, A3.2 Bench. Total 184 artboards.
- **23 Nov 2026** — **Admin dashboard visual QA** (har page + modal ka screenshot check): toggles tables mein sirf dot dikh rahe thay → fix; map par avatar khinch rahe thay (admin + customer Finding/Tracking/Assigned) → fix; Dispatch ka selected card toota hua tha (`.sel` class clash) → admin dropdown class ab `.dd` / `.dd-lg` / `.dd-sm`; tables ka text toot raha tha / columns kat rahe thay → Bookings, Payments, Attendance, Training, Fraud, Safety, Complaints, Worker verify ki tables compact (2-line cells); panels ke neeche corners (`.list.flush`), Placements kanban ab screen mein fit, Customer detail profile layout, sidebar labels chhote. Canvas heights measured values pe set. Naye CSS helpers: `.dd`, `.list.flush`, `td.wr`.
- **23 Nov 2026** — Poora audit (customer, worker, admin): 26 missing screens add kiye — apps: Terms/privacy, Add card/wallet, Emergency contact, Transactions (dono), Selfie check-in, Interview sheet, Payout account; admin: 2-step, Forgot password, Booking detail, Placement detail, Register worker, Banners/FAQs, 12 modals. Total 178 artboards.
- **22 Nov 2026** — **Admin Dashboard design mukammal** (28 artboards, naya canvas page "Admin Dashboard", `masi.css` mein admin layout classes add).
- **22 Nov 2026** — Faisla: **ek hi app**, role signup pe. Shared start (Splash → Zuban → Login → OTP → Role) banaya, worker ke duplicate Splash/Zuban/Login/OTP hataye, "Partner" branding hataya. Flow audit: 0 broken links, poori app ek Splash se reachable.
- **21 Nov 2026** — Concept review, modules final, Field Agent hataya, full Customer + Worker App design (127 screens) + design system, flow audit + 16 missing screens add kiye.

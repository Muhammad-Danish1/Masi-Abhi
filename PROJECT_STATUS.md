# Masi Abhi — Project Status

> Last updated: 21 November 2026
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
            ├── Mujhe masi chahiye → Customer onboarding → Profile/CNIC/Address/Ghar → Customer Home
            └── Mujhe kaam chahiye → Worker onboarding  → 8-step registration → Verification → Worker Home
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

### Revenue model
- **Placement fee** — monthly hiring pe ek dafa (design mein: aadhi mahine ki salary)
- **Subscription plans** — Basic (free), Plus (Rs 999/mo), Premium (Rs 1,999/mo) *(sample prices)*
- **One-time booking commission** — ~15% (design mein cash jobs pe 15% company hissa)

> Note: Design mein saare naam, prices, salary aur numbers **sample / dummy** hain. Asal rates abhi tay karne hain.

---

## 3. Design — kahan hai

- **Live design canvas (private):** https://claude.ai/artifact/5Kj3Ht7usAGPVBKC4xpnLR
  - Pages: **Customer App**, **Worker App**, **Design System**
  - Har artboard pe **Play** button — buttons agli screen pe le jaate hain (clickable prototype)
  - Share karna ho to page ke **Share** menu se
- **Local copy of design source:** [`docs/design-source/`](design-source/)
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

## 4. Screens — kya ban chuka hai (178 artboards)

### Shared start — 5 screens (canvas page "Shared start + Customer App", row 1)
Splash, Zuban (+ voice help), Login (phone), OTP, **"Aap kya chahti hain?"** (role select)

### Customer side — 75 screens
1. **Onboarding:** 3 onboarding slides, Profile setup
2. **Account setup:** CNIC verification, Location permission, Address (map pin), Ghar ki details
3. **Home & Discovery:** Home, Address sheet, Notifications, All services + search, Service detail
4. **Monthly hiring:** Type (part-time/full-day/live-in), Kaam, Din & timing, Budget & preference, Matching loader, Matches list, Filters sheet, Masi profile, All reviews, No matches (state)
5. **Trial, payment & placement:** Masked call/chat sheet, Trial date & time, Checkout, Payment method sheet, JazzCash approval, Trial confirmed, Trial feedback, Digital agreement, Placement confirmed, Masked call screen, Payment success, Payment failed
6. **One-time booking:** Package & time, Checkout, Promo sheet, Finding masi, Masi assigned, Live tracking + start OTP, Kaam jaari, Kaam mukammal + payment, Rating & tip, Cancel sheet
7. **Bookings:** List, Detail + receipt
8. **Meri Masi:** Dashboard (attendance calendar, hisaab), Chhutti request sheet, Salary sheet, Replacement request, Replacement status, Chat, Contract khatam
9. **Wallet & plans:** Wallet, Add money, Subscription plans, Favourites, Add card / wallet form, All transactions
10. **Safety & support:** SOS active, Report/claim, Help center, Complaint ticket, Safety center & contacts, SOS countdown modal, Emergency contact sheet
11. **Profile & settings:** Profile, Saved addresses, Refer & earn, Settings, Logout modal, Delete account modal, No internet (state), Terms & privacy (shared — worker bhi yahi use karta hai)

### Worker side — 51 screens
1. **Onboarding:** Worker onboarding (role select ke baad)
2. **Registration (8 steps):** Overview, Personal info, CNIC & selfie, Skills, Kaam ki qisam & salary, Guarantor & references, Police certificate, Areas & timing, Review & submit
3. **Verification:** Status timeline, Approved, Needs fix (state), Interview time sheet
4. **Home & jobs:** Home (online), Home (offline), Notifications, New job request, Decline sheet, Monthly job offer + trial, Hired — agreement sign, Mera kaam, Job detail
5. **Active job:** Navigate, Check-in (customer OTP), Selfie check-in, Checklist, Job complete + cash, Rate customer, Chat, "Aaj nahi aa sakti" sheet
6. **Schedule:** Availability, Service areas, Chhutti request, Meri haazri
7. **Earnings:** Kamai, Withdraw, Withdraw success, Company dues, Advance request, All transactions, Payout account form
8. **Training & reviews:** Training, Lesson + quiz, Meri ratings
9. **Safety & profile:** SOS countdown modal, SOS, Report (khufia), Help, Profile & documents, Settings

### Admin Dashboard — 46 artboards (canvas page "Admin Dashboard")
Desktop web app · 1440 wide, fluid (phone pe sidebar upar stack hota hai) · shared sidebar component `a-sidebar.dc.html` (har page `<dc-import name="a-sidebar" active="...">` se lagata hai)
1. **Login & overview:** Admin login, 2-step verification, Forgot password, Dashboard (6 KPIs, bookings chart, revenue-by-stream chart, needs-attention, live map, verification funnel, demand vs supply, activity)
2. **People:** Customers list, Customer detail, Workers & verification queue, Worker verification review (NADRA, docs, guarantor/references calls, police, risk checks), Worker detail, Modal — send back / reject
3. **Operations:** Placements pipeline (kanban: New → Shortlist → Trial → Agreement → Active → Replacement), One-time bookings, Dispatch (manual, map + suggested masiyan), Modal — assign, Attendance & replacement (no-shows, late, leave approvals, replacement SLA, substitute pool)
4. **Money:** Payments & payouts (payout queue, cash dues, refunds), Modal — refund/claim, Services, pricing & commission (salary guide, packages, fees, area multiplier), Promotions, plans & referrals
5. **Support & safety:** Call center / WhatsApp CRM (inbox + booking on behalf), Complaints & disputes, Safety/SOS & blacklist (live SOS panel), Fraud & bypass detection (flags + rules)
6. **Content & admin:** Training content, Areas & coverage (demand vs supply chart), Notifications & content (broadcast composer), Banners/FAQs/policy versions, Reports (exports + scheduled emails), Staff, roles & audit log, Settings (policies, integrations, helplines)
7. **Detail pages & forms:** Booking detail (timeline, tasks, payment), Placement detail (shortlist builder), Register worker (office form)
8. **Modals:** Block/suspend/blacklist, Wallet adjust, Service/package, Promo code, Staff invite/role, Area add (map polygon), Close SOS/incident report, New course, Schedule report, Log a call, Interview slot, Assign training (+ pehle wale: Send back/reject, Assign masi, Refund/claim)

Chart colors (colourblind-safe, validated): `#008A78` teal · `#C9790E` amber · `#5B6FD6` indigo. Admin UI zuban: English + Roman Urdu mix.

### Flow audit (23 Nov 2026 — teeno apps)
- 178 artboards · 0 broken links · 0 dead-end screens · 0 overlapping frames
- Har screen Splash (app) ya Admin login se reachable; sirf `a-sidebar` (component) aur 3 "state" screens (No matches, No internet, Registration needs fix) jaan boojh kar alag
- Jo buttons abhi bhi kisi screen pe nahi jaate wo **in-place actions** hain (call/WhatsApp kholna, share, copy, CSV/PDF download, toggle, approve, reply) — inke liye alag screen ki zaroorat nahi
- Edit profile = wahi registration/profile form "edit mode" mein (customer: Profile setup, worker: Personal info step)

---

## 5. Abhi tak kya NAHI hua (next steps)

- [x] **Admin Dashboard design** — 22–23 Nov 2026 (46 artboards)
- [ ] **Tech stack ka faisla** (mobile: Flutter / React Native? backend? database?)
- [ ] **Database design** — user ne kaha tha abhi nahi
- [ ] Asal **pricing, placement fee, commission %** tay karna
- [ ] Asal photos / brand logo (abhi illustrated placeholders hain; JazzCash/Easypaisa ke logo "JC"/"EP" text hain)
- [ ] Customer + Worker App ki **coding** (design → code)

### Admin Dashboard modules (agreed — sab design ho gaye)
Dashboard & analytics · Customer management · Worker management & verification pipeline (Documents → NADRA → Police → Guarantor → References → Interview → Training → Approved) · Hiring/placement pipeline · Booking management · Dispatch (manual pehle) · Attendance & replacement management · Services & pricing · Payments, payouts & cash reconciliation · Promotions, subscriptions & referrals · Call center / WhatsApp CRM · Complaints, disputes & claims · Safety & incidents · Fraud/bypass detection · Training content · Areas & coverage · Notifications & content · Reports · Staff roles, permissions & audit log

### Shared backend modules (agreed)
Auth & roles · Hiring & placement engine · Booking engine · Matching & dispatch · Pricing & commission · Payment engine (cash ledger, JazzCash, Easypaisa, card, wallet) · Subscription billing · Attendance engine · Notifications (push, SMS, WhatsApp, voice) · Number masking · Location & maps · Verification (NADRA Verisys) · Reviews · Support & disputes · Training · Localization (Roman Urdu / Urdu / English) · Media storage (encrypted) · Analytics · Fraud detection · Audit logs

---

## 6. Changelog
- **23 Nov 2026** — **Admin dashboard visual QA** (har page + modal ka screenshot check): toggles tables mein sirf dot dikh rahe thay → fix; map par avatar khinch rahe thay (admin + customer Finding/Tracking/Assigned) → fix; Dispatch ka selected card toota hua tha (`.sel` class clash) → admin dropdown class ab `.dd` / `.dd-lg` / `.dd-sm`; tables ka text toot raha tha / columns kat rahe thay → Bookings, Payments, Attendance, Training, Fraud, Safety, Complaints, Worker verify ki tables compact (2-line cells); panels ke neeche corners (`.list.flush`), Placements kanban ab screen mein fit, Customer detail profile layout, sidebar labels chhote. Canvas heights measured values pe set. Naye CSS helpers: `.dd`, `.list.flush`, `td.wr`.
- **23 Nov 2026** — Poora audit (customer, worker, admin): 26 missing screens add kiye — apps: Terms/privacy, Add card/wallet, Emergency contact, Transactions (dono), Selfie check-in, Interview sheet, Payout account; admin: 2-step, Forgot password, Booking detail, Placement detail, Register worker, Banners/FAQs, 12 modals. Total 178 artboards.
- **22 Nov 2026** — **Admin Dashboard design mukammal** (28 artboards, naya canvas page "Admin Dashboard", `masi.css` mein admin layout classes add).
- **22 Nov 2026** — Faisla: **ek hi app**, role signup pe. Shared start (Splash → Zuban → Login → OTP → Role) banaya, worker ke duplicate Splash/Zuban/Login/OTP hataye, "Partner" branding hataya. Flow audit: 0 broken links, poori app ek Splash se reachable.
- **21 Nov 2026** — Concept review, modules final, Field Agent hataya, full Customer + Worker App design (127 screens) + design system, flow audit + 16 missing screens add kiye.

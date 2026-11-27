# Codifykit Sales Tracker: Build Plan

**Version:** 1.0 · 27 Nov 2026
**Approved design:** files in `design/screens/N*.dc.html`. The online canvas is https://claude.ai/artifact/W1kr46yru6AwwN6P7kLQK6 (private to the owner).
**Budget:** ₹0 a month, using free tiers only.

---

## 1. Product summary

Codifykit hires sales executives who phone potential clients ("leads"). This system:

1. Lets the **Admin or a Head upload leads** from a CSV or Excel export, and **assign** them to executives.
2. **Notifies** each executive in the app when they get new leads.
3. Gives the executive a **call script** for each lead (problems found, services to pitch, opening line), plus one-tap Call, WhatsApp, Instagram and Website buttons.
4. **Tracks every call and its duration in minutes.**
   - On Android, the duration is read from the phone's own call log, so it's **verified**.
   - On the iPhone web app, the duration is **estimated**.
5. **Forces an outcome after every call.** Follow-ups get reminders.
6. Shows **daily targets** to executives, and gives Admin and Heads **live dashboards and reports**.

### Roles

| Role | Where they work | Can do |
|---|---|---|
| **Admin** | Website | Everything in the organisation: create and disable heads and executives, set the organisation default target, see all teams, settings, audit log |
| **Head** | Website | Only their own team: create executives, upload and assign leads, set team or individual targets, reports, reset passwords for their team |
| **Executive** | Mobile app (Android APK / iPhone PWA) | Their own leads, calls, outcomes, follow-ups and stats |

- There's **no sign-up** anywhere. Accounts are made only by Admin or a Head.
- The Admin account is made once by a setup script (Phase 1).

---

## 2. Tech stack (all free)

| Layer | Choice | Notes |
|---|---|---|
| API | Cloudflare Workers + **Hono** + zod | Free plan: 100k requests/day, about 10 ms CPU per request |
| Database | **Cloudflare D1** (SQLite) | Free plan: 5 GB per account, 500 MB per database. Errors (not bills) when you go over the limit |
| Scheduled jobs | **Workers Cron Triggers** | Daily summary, idle checks, missed follow-ups, auto-reassign |
| Website | **React + Vite + TS** on **Cloudflare Pages** (`*.pages.dev`) | Admin/Head site, plus the executive PWA under `/m` |
| Admin lock | **Cloudflare Zero Trust Access** (free under 50 users) | Put it in front of the admin site |
| Bot protection | **Cloudflare Turnstile** | On both login forms |
| Android app | **Expo (React Native) + TypeScript**, with a custom native module | Shared as an APK; no Play Store needed |
| iPhone | **PWA** (same React app, `/m` routes) | Add to Home Screen; web push on iOS 16.4 and newer |
| Push (Android) | **Expo Push Service** (free) using FCM credentials | Worker → `https://exp.host/--/api/v2/push/send` |
| Push (iPhone PWA) | **Web Push (VAPID)** sent from the Worker | Use a Workers-compatible web-push library |
| Email summary | **Resend free tier** (optional) | Daily 19:00 IST summary |
| APK hosting | **GitHub Releases** | The in-app "update available" check reads the latest release |
| Excel/CSV parsing | **SheetJS (xlsx)** + **Papaparse** in the browser | No file storage needed, which is why we skip R2 |
| Phones | **libphonenumber-js** | Normalise numbers to E.164 (+91) |
| Charts (web) | Hand-built SVG/CSS bars to match the design, or `visx` | Keep the bundle small |
| Animations | Web: CSS + Canvas 2D. App: **react-native-reanimated** + **react-native-svg** (+ **@shopify/react-native-skia** for the grid) | All free |

**Never:** turn on R2, add a payment card, or click "Upgrade" in Cloudflare or Firebase.

---

## 3. Design system (from the approved New style)

Font: **Outfit** (Google Fonts), weights 300, 400, 500, 600 and 700. Big numbers use weight 200–300.

```ts
// packages/shared/src/tokens.ts
export const color = {
  ink: '#0E0E10',          // text, tab bar
  inkSoft: '#34343E',
  muted: '#6A6A72',        // secondary text (passes 4.5:1 on white)
  bg: '#F4F4F2',           // app/page background
  bgOuter: '#E9E9E6',      // web outer frame
  surface: '#FFFFFF',
  surface2: '#F6F6F4',
  line: '#ECECEA',
  // brand blues
  blue: '#2E3CFF',         // primary accent, primary buttons
  blueTop: '#4A57FF',      // button gradient top
  blueDeep: '#2430D9', blueNight: '#0F1660', blueInk: '#1A2390',
  periwinkle: '#6670FF',
  lav: '#DCDDFB', lavSoft: '#E8EAFF', lavMid: '#B9BEFF', lavBar: '#C9CDFF',
  // accent
  orange: '#FF804A',       // login grid shapes, small accent dots
  // status
  mint: '#8BEFA9', mintSoft: '#DDF7E8', mintInk: '#0F6B37', mintInkDeep: '#0B4A26',
  amberSoft: '#FFEBCF', amberInk: '#7A4A00',
  redSoft: '#FFE0DC', redInk: '#A1261C', red: '#F0574A', redChip: '#FFB4AC',
};
export const radius = { chip: 8, field: 999, card: 24, panel: 26, frame: 32, hero: 28, pill: 999 };
export const shadow = {
  primary: '0 10px 24px rgba(46,60,255,.32)',
  tabbar: '0 10px 24px rgba(14,14,16,.25)',
};
export const gradient = {
  primaryButton: 'linear-gradient(180deg,#4A57FF 0%,#2E3CFF 100%)',
  heroMesh: 'radial-gradient(90% 90% at 0% 0%,#B9BEFF 0%,rgba(185,190,255,0) 70%), radial-gradient(80% 90% at 100% 100%,#DCDDFB 0%,rgba(220,221,251,0) 70%), #EEF0FF',
  loginBlue: 'radial-gradient(80% 60% at 0% 0%,#4A57FF 0%,rgba(74,87,255,0) 70%), radial-gradient(70% 70% at 100% 100%,#0F1660 0%,rgba(15,22,96,0) 75%), #2430D9',
};
```

### Status colours (use them the same way everywhere)

| Status | Background | Text |
|---|---|---|
| New | `#EFEFEC` | `#34343E` |
| Call back / No answer | `amberSoft` | `amberInk` |
| Interested | `lavSoft` | `#2430D9` |
| Meeting set | `mintSoft` | `mintInk` |
| Won | `mint` | `mintInkDeep` |
| Not interested / Wrong number | `redSoft` | `redInk` |

### Recurring components (build once, in `apps/web/src/ui` and `apps/mobile/src/ui`)
- **PrimaryButton:** pill shape, 56–60 px tall, blue gradient, white text (weight 500), `shadow.primary`.
- **PillInput:** pill shape, 54 px tall, white background, icon on the left.
- **SegmentedControl:** grey track `#E9E9E6`; the selected segment is white with a soft shadow.
- **StatusChip:** see the table above.
- **ScoreBadge:**
  - 70 or more: black background, white text.
  - 40–69: `lav` background, `blueInk` text.
  - Below 40: `#F1F1EE` background.
- **FloatingTabBar (app):** black pill, 64 px tall, 18 px from the bottom edge. The active tab is a 48 px white circle with a dark icon. Tabs: Today · Leads · Follow-ups · My stats.
- **NavPills (web):** a row of white pills. The active pill is `blue` with white text.
- **Card:** white, radius 24–26, no border. On a grey page use `surface`; inside a card use `surface2` / `bg`.

### Motion (see the design files)
- **App startup** (`NAppSplash`): a 4.2 s loop in the design. In the app, play it **once** (about 2.8 s), then go to Login or Today.
  - The flat black mark becomes a thick 3D shape: 14 layers spaced along the Z axis, black on the front and back, white edges.
  - It tumbles on `lav` → `blue` (with a white flash) → `periwinkle` backgrounds, then lands flat on white with a small wobble.
  - Then the wordmark wipes in, followed by "Every call counts."
  - **RN implementation:** Reanimated shared value driving `perspective`, `rotateX/Y/Z` and `scale` on a stack of `react-native-svg` paths, each offset by a small `translateZ` (or a fake depth offset). Use `withSequence` and `withTiming` with the design's cubic-beziers. Skip it if Reduce Motion is on.
- **Login grid** (`NWebLogin`, `NAppLogin`):
  - A grid of small "×" marks on the blue panel, faintly twinkling white.
  - **Orange** "×" marks form three shapes in a loop of 6 s each, cross-fading between them:
    1. a diagonal band sweeping across
    2. the Codifykit logo (sampled from the SVG path into a grid mask)
    3. rings rippling out from the logo centre
  - The canvas is masked so it fades out behind the headline.
  - Web: Canvas 2D (the code is in the design file's script; copy it).
  - App: `@shopify/react-native-skia` with the same maths.
  - Draw a static frame when Reduce Motion is on.

---

## 4. Business rules (final)

### 4.1 Day and targets
- **A day is 00:00:00–23:59:59 in Asia/Kolkata (IST, UTC+05:30).** Store timestamps in UTC. Work out `day_ist = date(started_at + 5h30m)` and save it on every call row, so queries stay cheap.
- **There are no working hours.** A call made at any time of the 24 hours counts for that day.
- **The daily minimum target** is set by Admin or Head. The organisation default is **10 calls/day**.
  - Lookup order: **executive override → team (head) override → organisation default**.
  - Each level can optionally also set a minimum number of connected calls and a minimum number of talk minutes.
    - Talk minutes count only verified (Android) minutes.
    - iPhone users are judged on calls only.
  - A change applies from the **next IST day**, unless the setter ticks "apply today".
- **Target status** on any given day:
  - **Hit:** calls ≥ the minimum, and every other set minimum is also met.
  - **Close:** calls ≥ 70% of the minimum.
  - **Missed:** below that, once the day has ended.
  - During the day, show **On track / Behind** using `calls ÷ min` compared with the share of the day that has passed.

### 4.2 What counts as a call
- A call **counts** when it's dialled **from the app** to an **assigned lead's number**.
- On Android, a call made from the normal phone dialler to an assigned lead's number also counts; the background call-log sync finds it.
- A call is **Connected** if `duration_sec > 0`, and **Not connected** if it is 0.
- Calls to numbers that aren't assigned leads are **ignored**. They're never uploaded, to protect privacy.

### 4.3 Anti-cheating (final list)
1. Calls of 0 seconds count as not connected.
2. More than 5 calls a day under 10 seconds marked as connected outcomes → the call is **flagged** on the dashboard.
3. Outcome **Interested / Meeting / Won is blocked** when the call lasted 0 s. The UI explains why.
4. Positive outcomes need **notes of at least 15 characters**.
5. **One phone per account.** The device ID is bound at first login, and the Admin or Head can unlink it.
6. Every call carries a **source**: `android_calllog` (verified) or `pwa_estimate` (estimated).
7. ~~Calls outside working hours aren't counted~~: **removed**. The whole 24-hour day counts.

### 4.4 Outcomes (required after every call)

| Outcome | Required extra | Effect |
|---|---|---|
| Interested | Follow-up date and time | Lead → Interested, reminder scheduled |
| Call back later | Date and time | Lead → Call back, reminder scheduled |
| Not interested | Reason (Price / Has an agency / Not needed / Other) | Lead closed |
| Not picked / Busy | none | Lead → No answer, automatic retry reminder after 2 h, up to 3 attempts |
| Wrong number | none | Lead flagged for the head to fix |
| Meeting / Won | Date (for a meeting) | Lead → Meeting set or Won; the head gets a notification |

### 4.5 Alerts
- **Idle alert:** sent to the head when an executive has made no calls for 45 minutes.
  - It only fires during the alert window the admin sets (default 10:00–19:00 IST).
  - The window **only controls notifications**. It never affects counting.
- **Missed follow-up:** a reminder that's 15 minutes overdue → the lead turns red and the head is notified.
- **Behind target:** at 15:00 IST, executives below 50% of their minimum get a push notification.
- **Daily summary:** at 19:00 IST, sent to the admin and heads by email (Resend) and shown in the dashboard.

---

## 5. Lead import (CSV / Excel)

### 5.1 Supported format (`design/sample/export-sample.csv`)
The header row is matched **case-insensitively**. Unknown columns are kept in `extra_json`.

| CSV column | DB field | Notes |
|---|---|---|
| Score | `score` (int 0–100) | |
| Business | `business_name` | required |
| Category | `category` (niche) | |
| Area | `area` | |
| Phone | `phone_raw`, `phone_e164` | required. Normalise with libphonenumber-js, default region IN |
| Phone type | `phone_type` (Mobile/Landline) | Landline → WhatsApp button turned off |
| Call | ignored | We build `tel:` ourselves |
| WhatsApp | `whatsapp_url_template` | Replace the exporter's name; see 5.3 |
| Problems | `problems` (JSON array) | Split on `; ` |
| Services to pitch | `services` (JSON array) | Split on `, ` |
| Opening line | `opening_line_template` | See 5.3 |
| Status | `status` | Map New / Call back / No answer / Interested / Meeting set / Won / Not interested |
| Follow-up date | `follow_up_at` | Date only → 11:00 IST that day |
| Attempts | `attempts` | |
| Notes | `notes` | |
| Email | `email` | |
| Website | `website` | |
| *(optional)* Instagram | `instagram` | Handle or URL |
| *(optional)* Facebook | `facebook` | |
| *(optional)* WhatsApp number | `whatsapp_e164` | If different from Phone |
| *(optional)* Google Maps / Maps link | `maps_url` | |
| *(optional)* Niche | `category` | Overrides Category if both are present |

### 5.2 Import flow (`NUpload` design)
1. The file is parsed **in the browser**: Papaparse for CSV, SheetJS for xlsx/xls. Show the detected format ("Codifykit export format · 17 columns matched").
2. Validate each row:
   - Phone required and valid → otherwise **Error**.
   - Phone already exists in the org → **Duplicate**, skipped. If it's in the same file, keep the first copy.
3. Show summary chips (new / call back / interested / won / not interested / landlines / errors) and a preview **sorted by score, highest first**.
4. Choose how to assign:
   - **Split evenly, best score first** (round-robin on leads sorted by score)
   - **Pick executives by hand**
   - **By area or category** (map values → executives)
5. Options (all on by default):
   - Keep statuses, follow-ups and attempts from the file
   - Skip Won and Not interested
   - Personalise the opening line and WhatsApp text with each executive's name
   - Send the push notification now
6. `POST /api/imports` with the parsed rows (chunks of 500 rows) → the server validates again, inserts with `db.batch()`, and creates the assignments → sends push.
7. Record an `imports` row (file name, counts, by whom) for the audit log.

### 5.3 Personalisation
- In the import screen, **"Name to replace"** is detected automatically: the most common word after "This is " or "I'm " in the opening lines (for example "Rahul").
- Stored templates replace it with `{{exec_first_name}}`.
- The app shows the text with the assigned executive's first name. It's re-rendered if the lead is reassigned.

---

## 6. Database (D1) schema

`apps/api/migrations/0001_init.sql`:

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE orgs (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE teams (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES orgs(id),
  name TEXT NOT NULL, head_user_id TEXT, created_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES orgs(id),
  team_id TEXT REFERENCES teams(id),
  role TEXT NOT NULL CHECK (role IN ('admin','head','exec')),
  full_name TEXT NOT NULL, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT NOT NULL, pass_salt TEXT NOT NULL, pass_iter INTEGER NOT NULL DEFAULT 100000,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  totp_secret TEXT,                       -- admin/head 2FA
  device_id_hash TEXT, device_label TEXT, device_bound_at TEXT,
  platform TEXT CHECK (platform IN ('android','ios_pwa','web')),
  is_active INTEGER NOT NULL DEFAULT 1,
  failed_logins INTEGER NOT NULL DEFAULT 0, locked_until TEXT,
  consented_at TEXT,                      -- tracking consent (DPDP)
  last_login_at TEXT, created_by TEXT, created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK (kind IN ('web','app')),
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, ip TEXT, ua TEXT
);

CREATE TABLE leads (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, team_id TEXT,
  business_name TEXT NOT NULL, category TEXT, area TEXT,
  phone_raw TEXT, phone_e164 TEXT NOT NULL, phone_type TEXT,
  whatsapp_e164 TEXT, email TEXT, website TEXT, instagram TEXT, facebook TEXT, maps_url TEXT,
  score INTEGER NOT NULL DEFAULT 0,
  problems TEXT NOT NULL DEFAULT '[]', services TEXT NOT NULL DEFAULT '[]',
  opening_line_template TEXT, whatsapp_text_template TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN
    ('new','call_back','no_answer','interested','meeting','won','not_interested','wrong_number')),
  attempts INTEGER NOT NULL DEFAULT 0, notes TEXT, extra_json TEXT,
  assigned_to TEXT REFERENCES users(id), assigned_by TEXT, assigned_at TEXT,
  import_id TEXT, last_called_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (org_id, phone_e164)
);
CREATE INDEX idx_leads_assignee ON leads(assigned_to, status, score DESC);
CREATE INDEX idx_leads_team ON leads(team_id, status);

CREATE TABLE calls (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, user_id TEXT NOT NULL, lead_id TEXT NOT NULL,
  phone_e164 TEXT NOT NULL,
  started_at TEXT NOT NULL, duration_sec INTEGER NOT NULL DEFAULT 0,
  day_ist TEXT NOT NULL,                         -- 'YYYY-MM-DD' in IST
  source TEXT NOT NULL CHECK (source IN ('android_calllog','pwa_estimate')),
  device_call_id TEXT,                           -- Android CallLog _ID, for dedupe
  outcome TEXT CHECK (outcome IN ('interested','call_back','not_interested','not_picked','wrong_number','meeting','won')),
  reason TEXT, notes TEXT, follow_up_at TEXT,
  flagged TEXT, created_at TEXT NOT NULL,
  UNIQUE (user_id, device_call_id)
);
CREATE INDEX idx_calls_user_day ON calls(user_id, day_ist);
CREATE INDEX idx_calls_org_day ON calls(org_id, day_ist);
CREATE INDEX idx_calls_lead ON calls(lead_id, started_at DESC);

CREATE TABLE follow_ups (
  id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, user_id TEXT NOT NULL,
  due_at TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('call_back','interested','retry','meeting')),
  done_at TEXT, missed_notified_at TEXT, created_from_call TEXT, created_at TEXT NOT NULL
);
CREATE INDEX idx_fu_user_due ON follow_ups(user_id, done_at, due_at);

CREATE TABLE targets (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('org','team','user')), scope_id TEXT NOT NULL,
  min_calls INTEGER NOT NULL DEFAULT 10, min_connected INTEGER, min_talk_minutes INTEGER,
  effective_from TEXT NOT NULL,                  -- IST day
  set_by TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX idx_targets_scope ON targets(scope, scope_id, effective_from DESC);

CREATE TABLE push_tokens (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('expo','webpush')),
  token TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (user_id, token)
);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL, title TEXT, body TEXT,
  data_json TEXT, read_at TEXT, created_at TEXT NOT NULL
);

CREATE TABLE imports (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, team_id TEXT, file_name TEXT, by_user TEXT NOT NULL,
  total INTEGER, inserted INTEGER, duplicates INTEGER, errors INTEGER, options_json TEXT, created_at TEXT NOT NULL
);

CREATE TABLE target_results (            -- one row per exec per closed IST day
  user_id TEXT NOT NULL, day_ist TEXT NOT NULL, min_calls INTEGER NOT NULL,
  calls INTEGER NOT NULL, connected INTEGER NOT NULL, talk_sec_verified INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('hit','close','missed')), PRIMARY KEY (user_id, day_ist)
);
CREATE TABLE settings (org_id TEXT PRIMARY KEY, json TEXT NOT NULL);   -- alert window, quiet hours, flags
CREATE TABLE audit_log (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, actor_id TEXT, action TEXT NOT NULL,
  target_type TEXT, target_id TEXT, meta_json TEXT, ip TEXT, created_at TEXT NOT NULL
);
CREATE INDEX idx_audit_org ON audit_log(org_id, created_at DESC);
CREATE TABLE rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start TEXT NOT NULL);
```

**IDs:** ULIDs, generated in the Worker.

---

## 7. API (Hono on Workers)

- Base path: `/api`. Requests and responses are JSON. Errors look like `{ error: { code, message } }`.
- **Auth:**
  - Web: an HttpOnly `Secure` `SameSite=Strict` cookie.
  - App/PWA: `Authorization: Bearer <token>`.
  - Tokens are 32 random bytes. Only their SHA-256 hash is stored.
  - Web sessions last 12 h. App sessions last 30 days and slide.
- **Middleware:** `requireAuth`, then `requireRole('admin'|'head'|'exec')`, then `scopeGuard`. The scope guard makes sure every lead, user or call that's touched belongs to the caller's organisation and, for a head, to the caller's team.

### Auth
| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/auth/login` | all | `{username,password,turnstileToken,totp?,deviceId?,platform}`. Lock for 15 min after 5 failures. Executives: bind the device on first login, reject a different device |
| POST | `/auth/logout` | all | |
| POST | `/auth/change-password` | all | Required when `must_change_password` is set |
| GET | `/me` | all | Profile + effective target + flags |
| POST | `/me/push-token` | exec | Expo or web-push subscription |

### Users and teams
| Method | Path | Who |
|---|---|---|
| GET/POST | `/users` | admin (all), head (own team; can only create `exec`) |
| PATCH | `/users/:id` | admin/head (scoped): name, team, role (admin only), active |
| POST | `/users/:id/reset-password` | admin/head → returns a one-time temporary password (format `XXX-XXX-XXX`) |
| POST | `/users/:id/unlink-device` | admin/head |
| POST | `/users/:id/revoke-sessions` | admin/head |
| GET/POST/PATCH | `/teams` | admin |

### Leads and imports
| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/imports` | admin/head | `{fileName, options, rows[]}` in chunks of 500 rows or fewer |
| GET | `/leads` | all (scoped) | Filters: status, assignee, q, area, category, min_score, cursor. Exec: only their own |
| GET | `/leads/:id` | scoped | Includes call history and the rendered opening line for this user |
| PATCH | `/leads/:id` | admin/head; exec (notes only) | |
| POST | `/leads/assign` | admin/head | `{leadIds[], mode:'even'|'manual'|'by_field', ...}` |
| POST | `/leads/auto-reassign/run` | cron only | Leads untouched for N days (setting) → spread across the team |

### Calls and follow-ups
| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/calls/start` | exec | `{leadId}` → `{callId, startedAt}`. The app opens the dialler next |
| POST | `/calls/:id/complete` | exec | `{durationSec, source, deviceCallId?, outcome, reason?, notes?, followUpAt?}`. Applies the §4.3/§4.4 rules on the server |
| POST | `/calls/sync` | exec (Android) | Batch of call-log entries for assigned lead numbers only. Upsert by `(user_id, device_call_id)` |
| GET | `/follow-ups` | exec (own), head/admin (scoped) | `?range=missed|today|upcoming` |
| POST | `/follow-ups/:id/done` | exec | |

### Targets, dashboards and reports
| Method | Path | Who |
|---|---|---|
| GET | `/targets/effective?userId=` | all (scoped) |
| PUT | `/targets` | admin (org/team/user), head (own team/users) |
| GET | `/dashboard/live` | admin/head: KPIs, per-exec today, who's on a call (a `calls/start` with no `complete` in the last 10 min), alerts |
| GET | `/reports?from&to&teamId` | admin/head: calls by hour, outcome reasons, services wanted, leaderboard, funnel |
| GET | `/reports/export.csv` | admin/head |
| GET | `/stats/me?range=week` | exec |
| GET | `/audit` | admin |
| GET/PUT | `/settings` | admin: alert window, idle minutes, auto-reassign days, summary email recipients |

### Cron (`wrangler.toml`)
Cron runs in UTC, so the IST times are written in UTC:

```toml
[triggers]
crons = ["*/15 * * * *", "30 13 * * *", "30 9 * * *", "35 18 * * *"]
```

- `*/15`: idle checks (inside the alert window), missed follow-ups (15 min overdue), retry reminders.
- `30 13 * * *` (19:00 IST): daily summary.
- `30 9 * * *` (15:00 IST): behind-target nudges.
- `35 18 * * *` (00:05 IST): close the previous IST day (store a daily `target_results` snapshot), then auto-reassign.

### Free-plan limits to respect
- Workers Free: **100,000 requests a day** and **about 10 ms CPU per request**. Keep handlers light, and do PBKDF2 only at login.
- D1 Free: **50 queries per Worker invocation**, plus daily read and write row limits. Going over returns **errors, not bills**.
  - Use indexes, `LIMIT` and cursors.
  - Pre-aggregate the dashboard with one query per widget.

---

## 8. Android app: call tracking (Expo)

### 8.1 Setup
- Expo, latest SDK, with a **development build** (`npx expo prebuild`). It can't be Expo Go, because of the native module.
- **Permissions:** `READ_CALL_LOG`, `READ_PHONE_STATE`, `CALL_PHONE`, `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`.
- **Distribution:** a signed release APK on GitHub Releases. Not on the Play Store, because Google restricts the call-log permission.

### 8.2 Native module `modules/call-log` (Kotlin, Expo Modules API)
```
getCallsSince(sinceMs: number, numbers: string[]): Promise<Array<{id:string, number:string, date:number, duration:number, type:number}>>
```
- Query `CallLog.Calls.CONTENT_URI` with `DATE >= since` and `TYPE = OUTGOING_TYPE`. Normalise each number to E.164 (IN) and keep only numbers in the given list.
- Never return or upload numbers that aren't assigned leads.

### 8.3 Call flow
1. The executive taps **Call now**. `POST /calls/start` → save `{callId, leadId, phone, tappedAt}` locally (MMKV) → `Linking.openURL('tel:' + e164)`.
2. When the app becomes active again (AppState), run `getCallsSince(tappedAt - 5s, [phone])` and take the newest match.
3. Open the **After the call** screen (`NAppOutcome`) with the verified duration, then `POST /calls/:id/complete`.
4. If there's no match (the call was cancelled), show duration 0 / "Not connected".
5. **Background sync**, using expo-background-task / WorkManager every 15 min: `getCallsSince(lastSync, assignedNumbers)` → `POST /calls/sync`.
6. **Offline:** queue requests in MMKV and retry with backoff. The UI updates straight away.

### 8.4 Other app features
- **Login:** username and password + device binding (`expo-application` Android ID, hashed with SHA-256 on the server).
- **Push:** `expo-notifications`. Tapping a notification deep-links to the lead.
- **Local reminders:** follow-ups are scheduled as local notifications at `due_at`, and re-synced on app start.
- **WhatsApp:** `https://wa.me/<e164 without +>?text=<rendered>`. Hidden for landlines.
- **Instagram and website:** open in the browser.
- **In-app update check:** compare `/api/app/version` (latest GitHub release) with `expo-application` `nativeApplicationVersion` → "Update available" sheet.

---

## 9. iPhone PWA (`apps/web`, routes `/m/*`)
- Same screens as the app, built with React. It needs a manifest, a service worker, and icons from `design/assets`.
- **Install prompt page:** "Open in Safari → Share → Add to Home Screen".
- **Calls:** `<a href="tel:+91...">`.
  - On tap: `POST /calls/start` and save `tappedAt`.
  - On `visibilitychange` → visible: `estimate = now - tappedAt - 8s` (ring allowance), floored at 0, capped at 2 h.
  - Store it as `source = 'pwa_estimate'` and show it as "Estimated".
- **Web Push:** iOS 16.4 and newer, only after the app is added to the Home Screen. Ask for permission after the first login.
- **Reminders:** web push sent by the server at `due_at` (cron every 15 min, so up to 15 min late; say so in the UI).

---

## 10. Security checklist
- [ ] Cloudflare Access policy on the admin site's hostname (only approved emails). The PWA routes `/m` and the API stay public, but they need app auth.
- [ ] Turnstile on both login forms, checked on the server.
- [ ] PBKDF2 hashing. Accounts lock after 5 failed logins. Rate-limit `/auth/login` by IP and by username.
- [ ] TOTP 2FA for admin and heads (RFC 6238, using WebCrypto HMAC-SHA1).
- [ ] Forced password change on first login. The temporary password is shown once.
- [ ] Every query is scoped by `org_id`, and for heads by `team_id`. There are unit tests for every route showing a head can't reach another team's data.
- [ ] CSP headers on Pages. No inline scripts except the hashed SW registration.
- [ ] Every admin and head write action goes to the audit log.
- [ ] No call audio, and no call-log numbers apart from assigned leads.
- [ ] Executives are told in writing that their calls are tracked (India DPDP Act, 2023). Show a consent screen on first login and store `consented_at`.

---

## 11. Phases

Each phase ends with **acceptance checks**. Don't move on until they pass.

### Phase 0: Repo and tooling (½ day)
- pnpm monorepo: `apps/api`, `apps/web`, `apps/mobile`, `packages/shared`. Use TS strict, ESLint and Prettier.
- `packages/shared`: tokens (§3), zod schemas, `istDay(date)`, `istNow()`, `normalizePhone()`, `renderTemplate()`.
- Wrangler config with D1 binding `DB` and local D1. Turn on `nodejs_compat` only if a library needs it.
- Load the Outfit font, and copy the logos into `apps/web/public` and `apps/mobile/assets`.
- **Accept:**
  - `pnpm dev` runs all three apps.
  - `pnpm test` passes, with sample tests for `istDay` (23:59 IST vs 00:01 IST) and `normalizePhone`.

### Phase 1: API foundation and auth (2–3 days)
- Migration `0001_init.sql`.
- Seed script `pnpm seed:admin` creates the org, the default target (10), settings and the admin (temporary password printed once).
- Auth endpoints, sessions, PBKDF2, lockout, Turnstile check, TOTP setup and verify, device binding, `must_change_password`, audit log.
- Users and teams CRUD with scope guards. Temporary password generator.
- **Accept:**
  - The admin can log in with 2FA and create a head.
  - The head creates an executive.
  - The executive logs in on device A, and is **rejected on device B** until it's unlinked.
  - A head **cannot** list another team's users (test).

### Phase 2: Website shell and login (2 days)
- Vite + React + React Router + TanStack Query. Component kit from §3.
- **Login page:** an exact match of `NWebLogin.dc.html`:
  - Blue panel with the animated "×" grid (orange shapes, 18 s loop, masked behind the text)
  - Admin/Head switch, 2FA field, Turnstile
- **App shell:** an exact match of the `NDashboard` header: live bar, nav pills (Dashboard · Leads & upload · Team · Targets · Reports), alerts bell, avatar.
- Change-password page.
- **Accept:**
  - Lighthouse accessibility score ≥ 95.
  - The layout matches the design at 1440 px and still works at 390 px (things stack).

### Phase 3: Lead import and assignment (3 days)
- **Upload page:** matches `NUpload.dc.html`. Covers all of §5: parsing, detection, validation, duplicates, summary chips, preview, assign modes, options and personalisation.
- `POST /imports` in chunks, `POST /leads/assign`, Leads list page (filters, search, bulk reassign).
- **Accept:**
  - Importing `design/sample/export-sample.csv` gives **14 rows** with these status counts: New 6, Call back 1, No answer 1, Interested 1, Meeting set 1, Won 3, Not interested 1.
  - Landlines: 2, with WhatsApp turned off.
  - Skipping Won and Not interested leaves **10 open**.
  - Even split across 3 executives → 4 / 3 / 3, by score.
  - Opening lines show each executive's name instead of "Rahul".

### Phase 4: Android app core (5–6 days)
- Expo app with a dev build.
- **Screens:**
  - Startup animation (`NAppSplash`, played once)
  - Login (`NAppLogin`, with the Skia "×" grid)
  - Consent
  - Today (`NAppToday`)
  - My leads (`NAppLeads`, stage filters with counts)
  - Lead detail (`NAppLead`: pipeline steps, script, problems, pitch chips, Call / Follow-up bar)
  - After the call (`NAppOutcome`, every rule in §4.4)
  - Follow-ups (`NAppFollowups`)
  - Floating black tab bar
- Native call-log module and the full call flow (§8.3), background sync, offline queue.
- **Accept, on a real Android phone:**
  - A call of 1m 30s to a lead shows **1m 30s verified**.
  - A cancelled call shows 0 s / not connected.
  - "Interested" is blocked on a 0 s call.
  - A call made from the normal dialler to a lead's number shows up within 15 min.
  - A call to a non-lead number is never sent to the server.

### Phase 5: Targets, notifications and follow-ups (3 days)
- Targets page in the New style, based on the layout in `old-first-draft/Targets.dc.html`:
  - Organisation default (admin), team and executive overrides (head)
  - Defaults to **10 calls**; minimum connected and minimum minutes are optional
  - "Apply today" checkbox
  - 7-day hit/miss dots
- Effective-target lookup (§4.1). The executive's Today card shows `calls / min` and On track / Behind.
- Expo push + web push. Notification types: new leads, follow-up due (local), missed follow-up (head), idle (head, alert window only), behind target (15:00), deal or meeting (head).
- Cron jobs (§7).
- **Accept:**
  - A target set by the head shows in the app the next IST day, or immediately with "Apply today".
  - Calls at **23:50 IST** count for that day, and calls at **00:10 IST** count for the next day.
  - There's no working-hours filter anywhere.

### Phase 6: Dashboard, team and reports (3–4 days)
- **Dashboard:** matches `NDashboard.dc.html`: live bar, executives list with the selected executive's sparkline, KPIs with changes, calls-by-hour stacked bars (blue = connected, `lavBar` = not connected), pipeline, alerts. Refreshes every 30 s with TanStack Query.
- **Team / Executive profile:** matches `NExec.dc.html`: reset password, unlink phone, log out everywhere, set target, export, disable, plus the editable account form.
- **Reports** in the New style, based on `old-first-draft/Reports.dc.html`: best calling hours, why leads say no, what interested leads want, leaderboard, funnel, CSV export.
- **Flags view:** short calls and "positive outcome on 0 s" attempts.
- **Accept:**
  - Each dashboard widget uses 1 D1 query.
  - The page loads in under 1.5 s on 4G.
  - The numbers match a manual SQL check.

### Phase 7: iPhone PWA (3 days)
- `/m` routes reuse the app screens (React versions), plus the install guide, service worker, web push, estimated call duration (§9), and "Estimated" badges.
- My stats page (New style, from `old-first-draft/AppStats.dc.html`): rank, streak, calls per day, results.
- **Accept:**
  - On an iPhone with iOS 16.4 or newer: install it, log in, receive a push, make a call → an estimated duration is recorded.
  - iPhone executives are judged on calls only.

### Phase 8: Hardening, pilot and launch (2–3 days)
- Security checklist (§10) fully ticked. Rate limits. CSP. Error tracking with Workers logs (free).
- Load test: 50 executives × 100 calls/day, simulated, to stay inside the free limits.
- Dark mode (optional): the app tokens have a dark set (`old-first-draft/App*Dark.dc.html` shows the idea).
- Pilot with 2–3 executives for a week, then fix what comes up.
- **Deploy:**
  - `wrangler deploy` (API, crons)
  - `wrangler pages deploy` (web)
  - Signed APK on GitHub Releases
  - A one-page install guide for executives (Android: allow "Install unknown apps"; iPhone: Add to Home Screen)

---

## 12. Definition of done (whole project)
- Every screen in `design/screens/N*.dc.html` is built and matches visually: same font, colours, radii and spacing.
- All rules in §4 are enforced **on the server** (not just in the UI), with tests.
- It's ₹0/month: no R2, no paid APIs, no card on file.
- The admin can do everything without touching code: add people, upload CSVs, assign, set targets, reset passwords, unlink phones, export reports.

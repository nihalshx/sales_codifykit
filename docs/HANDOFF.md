# Handoff — Codifykit Sales Tracker (state on 2 December 2026)

Read this after `CLAUDE.md` and before changing anything. It records what is live, how it is wired,
what was changed and why, the traps already hit, and what is left to do. Personal details (emails,
account IDs) are deliberately not in this public repository — they are in the private notes the
owner keeps outside it.

---

## 1. What is live

| What | Where | Notes |
| --- | --- | --- |
| Admin / head website | https://codifykit-sales.pages.dev | Cloudflare Access email code first (3 approved emails), then username + password + TOTP |
| iPhone app (PWA) | https://codifykit-sales.pages.dev/m/ | Safari → Share → Add to Home Screen. Open to executives (Access bypass) |
| API | same origin, `/api/*` | Worker `codifykit-sales-api`, reached only through the website (service binding); no `workers.dev` URL |
| Android app | https://github.com/nihalshx/sales_codifykit_Releases/releases/latest/download/codifykit-sales.apk | Current **v1.0.3** (versionCode 4). Stable file name on every release |
| Releases repo (public) | https://github.com/nihalshx/sales_codifykit_Releases | Holds the APK releases; a showcase site may be built there later |
| Code repo | https://github.com/nihalshx/sales_codifykit | Public today; the owner plans to make it private |

**Confirmed on real devices / live data (as of 2 Dec 2026):**

- Android v1.0.3 opens on an OPPO F19 Pro+ (CPH2213, Android 13) — the app's own startup report
  arrived (`first screen shown`, 3.7 s), and the executive `demo` signed in on it after the Turnstile
  fix (28 Nov, 11:07 UTC). One call was logged.
- 94 leads imported through the website. Admin and one head (`hanna`) signed in with 2FA; the second
  head has not signed in yet.
- **No teams exist yet** — heads and the executive are not in a team (see open items).

The production deploy branch is **`claude/relaxed-galileo-eakvjf`** (not `main`). Every push to it
redeploys the API (Workers Builds) and the website + iPhone app (Pages Git integration).

---

## 2. Architecture

pnpm monorepo, `node-linker=hoisted`, TypeScript everywhere.

```
apps/api      Cloudflare Worker (Hono 4) + D1 (SQLite). Routes in src/routes/*, cron in src/cron.ts,
              migrations in migrations/ (0001_init, 0002_lighter_indexes). Vitest with
              @cloudflare/vitest-plugin (47 tests).
apps/web      React 19 + Vite 7 + React Router 7 + TanStack Query → Cloudflare Pages.
              Pages Function functions/api/[[path]].ts forwards /api/* to the Worker (service
              binding "API"). Playwright smoke tests in e2e/ (5). postbuild copies the Expo web
              export into dist/m and writes the Turnstile site key into dist/turnstile.html.
apps/mobile   Expo SDK 58, React Native 0.88.1, React 19.3, expo-router, Reanimated 4.7 +
              react-native-worklets 0.13, Skia 2.14. Same code exported to web for the iPhone app.
              Native Kotlin module modules/call-log (reads call durations of assigned numbers only).
packages/shared  zod schemas (src/schemas.ts), types, design tokens, IST date utils, phone utils.
              `@ck/shared/app` is the light entry for the phone app (no zod, no phone metadata).
design/       Approved designs (N*.dc.html), logos, references, tokens, sample CSV.
docs/         BUILD_PLAN.md (spec), DEPLOY.md, INSTALL.md, SECURITY.md, this file.
```

Key flows:

- **Auth:** PBKDF2-SHA256 100k, sessions hashed in D1. Website: HttpOnly SameSite=Strict cookie +
  origin check (CSRF). App: bearer token, one phone per executive (device binding). Admin/heads need
  TOTP (secrets AES-GCM encrypted with `DATA_KEY`). Lockout after 5 wrong attempts. Turnstile on
  both logins, fail-closed in production. Executives can't use the website; admins can't use the app.
- **Turnstile on Android:** the app shows a WebView of `/turnstile.html` (site page), which posts the
  token back. The site key is injected at build by `apps/web/scripts/postbuild.mjs` (from the env or
  `apps/web/.env.production`).
- **Scoping:** every query is scoped by organisation, and by team for heads (`lib/scope.ts`).
- **Targets:** executive → team → org, default 10 calls per IST calendar day.
- **Push:** iPhone = Web Push (VAPID, free). Android = Expo push service → Firebase FCM V1.
- **Crons (UTC):** `*/15` reminders/idle, `30 9` (15:00 IST nudges), `30 13` (19:00 IST summary),
  `35 18` (00:05 IST day close).
- **Phone diagnostics:** `POST /api/app/log` (public, rate-limited, Worker log only). The app sends
  uncaught JS errors, a splash that had to be skipped, and the first start of each version. Read them
  in Cloudflare → Workers & Pages → codifykit-sales-api → Logs (search `app_log`).
- **Update check:** `GET /api/app/version` reads the latest tag from the
  `github.com/<GITHUB_REPO>/releases/latest` redirect (not the rate-limited API), cached 1 h
  (5 min when none).

---

## 3. Infrastructure inventory (names, not secrets)

**Cloudflare (free plan, ₹0)**

- Worker `codifykit-sales-api` — Workers Builds from this repo, deploy command
  `cd apps/api && npx wrangler deploy`, branch `claude/relaxed-galileo-eakvjf`, root `/`,
  env `NODE_VERSION=22`. Uses the account's existing build token "codifykit build token".
- Worker secrets: `DATA_KEY` (encrypts 2FA secrets — **never rotate without re-encrypting**),
  `VAPID_PRIVATE_KEY`, `TURNSTILE_SECRET`. Optional: `RESEND_API_KEY`, `EXPO_ACCESS_TOKEN`.
  Public values (D1 id, VAPID public key, `GITHUB_REPO`) are in `apps/api/wrangler.jsonc`.
- D1 `codifykit-sales` (APAC), migrations tracked in `d1_migrations`.
- Pages project `codifykit-sales` — Git integration, root dir `apps/web`, build command
  `cd ../.. && pnpm --filter @ck/mobile build:web && pnpm --filter @ck/web build`, output `dist`,
  previews off. `apps/web/wrangler.jsonc` is the source of truth (service binding `API`), so
  dashboard env vars are ignored; public build settings live in `.env.production` files.
- Turnstile widget "Codifykit Sales", domain `codifykit-sales.pages.dev`, site key in
  `apps/web/.env.production` and `apps/mobile/.env.production`.
- Zero Trust Access: identity provider "Email code" (one-time PIN).
  - App "Codifykit Sales — admin website (approved emails)": `codifykit-sales.pages.dev` and
    `*.codifykit-sales.pages.dev`, policy Allow for the approved emails, 24 h session.
  - App "Codifykit Sales — executive apps and API (open)": Bypass for `/m`, `/api`, `/turnstile`,
    `/turnstile.html`, `/turnstile.js`, `/turnstile.css`, `/sw.js`. **Any new public path must be
    added here** (Pages serves `x.html` at `/x`, so add both).

**GitHub (`nihalshx/sales_codifykit` → Settings → Secrets and variables → Actions)**

- Secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
  `ANDROID_KEY_PASSWORD`, `GOOGLE_SERVICES_JSON`, `RELEASES_TOKEN` (fine-grained, only the releases
  repo, Contents read/write, ~1 year — renew before it expires).
- Variables: `EXPO_PUBLIC_API_URL` = `https://codifykit-sales.pages.dev`,
  `RELEASES_REPO` = `nihalshx/sales_codifykit_Releases`.
- Workflows: `ci.yml` (lint, typecheck, tests, build, Playwright on every push),
  `android-apk.yml` (build/sign/publish), `android-smoke.yml` (emulator test, see §5).

**Firebase:** project `codifykit-sales`, Android app `com.codifykit.sales` (release-key SHA-1
registered). `google-services.json` is **not** committed (comes from the secret).
**Expo:** project `codifykit-sales` (ID in `apps/mobile/app.config.ts`), FCM V1 service-account key
uploaded under Credentials → Android.

**Android signing key:** `codifykit-release.jks`, alias `codifykit`. The owner holds the file and
password; GitHub has them as secrets. **If it is lost, installed phones can't take updates** (users
would have to uninstall and reinstall).

---

## 4. Releasing the Android app

1. Bump `version` **and** `versionCode` in `apps/mobile/app.config.ts` (and `version` in
   `apps/mobile/package.json`). versionCode must always increase.
2. Push. Optionally run **Actions → Android smoke test** first (see §5).
3. **Actions → Android APK → Run workflow**, input `version` = `v1.0.4` (must match app.config).
   The workflow builds (~14 min with cache), signs with the release key and creates the release +
   tag in `RELEASES_REPO` with `codifykit-sales-vX.Y.Z.apk` and `codifykit-sales.apk`.
   (Claude Code sessions here could push branches but not tags, hence the manual-run path.)
4. Phones see "Update available" within an hour (version check cache).

Build settings that matter (`.github/workflows/android-apk.yml`): ARM only
(`-PreactNativeArchitectures=arm64-v8a,armeabi-v7a`), free-disk + 8 GB swap step, no `--parallel`,
Gradle cache, 90-minute limit. R8 minification is **off** (`expo-build-properties`), with keep rules.

## 5. Testing

- `pnpm lint && pnpm test` before every commit (CLAUDE.md rule). `pnpm typecheck` too.
- Web smoke: `cd apps/web && npx playwright test --trace off`.
- **Android smoke test** (`android-smoke.yml`, manual): builds an x86_64 release, runs it on an
  Android 14 emulator **with animations on**, keeps screenshots (2/6/15/45 s), logcat and frame
  stats, and prints fatal errors + `APP IS RUNNING`/`NOT RUNNING`. The app also posts its startup
  report to `/api/app/log`, visible in the Worker logs.

---

## 6. History of the work

**Phases 0–8 (27 Nov 2026)** — built to `docs/BUILD_PLAN.md`: monorepo and tooling; API + auth
(PBKDF2, TOTP, sessions, lockout, scoping tests); website shell and login; CSV/Excel lead import
and assignment; calls, outcomes, call-log sync and follow-ups; Android app (Expo) and iPhone web app
from the same code; targets, push and crons; live dashboard, team profiles, reports, settings;
iPhone polish; hardening, Playwright smoke tests, deploy docs.

**28 Nov 2026 — design polish, deploy, Android launch**

- Startup animation rebuilt as a real 3D solid (shared scene `apps/mobile/src/ui/splashScene.ts`:
  extruded mark, keyframed spin, perspective, back-face culling, smooth shading on the C, two-tone
  flats). iPhone: HTML-first canvas (`splash.js`, runs before app JS) + Apple launch images for 12
  iPhone sizes, tap to skip, reduced-motion fade. Android: same scene with Skia on the UI thread.
- Polish: Android haptics, 16 px inputs (no iPhone zoom), skeleton rows on Leads/Team.
- Deployed with the Cloudflare connector: D1 created + migrated, admin seeded, secrets generated
  inside Cloudflare, Turnstile widget, Workers Builds + Pages Git integration (auto deploy).
- Security: 16 KB cap on `/auth/*` bodies (test added); Cloudflare Access on the admin site.
- Android pipeline: Firebase project + app, Expo project, release-key signing, publish to the
  separate public releases repo, manual-run releases with version check.
- Releases: v1.0.0 → v1.0.1 → v1.0.2 → v1.0.3. Blue app icon (white mark on the brand gradient,
  `scripts/make-icons.cjs`).

**Bugs found and fixed (root causes)**

1. *App closed instantly (v1.0.0/1.0.1):* R8 shrinking removed `WorkDatabase_Impl.<init>` (WorkManager
   via expo-background-task) → `NoSuchMethodException` at startup. Fix: minify off + keep rules.
2. *App closed ~5 s after opening (v1.0.2):* worklet `facesAt(…, size = SPLASH.size)` — on the UI
   runtime a worklet's captured values are bound inside the body, after default parameters are
   evaluated → `ReferenceError: Property 'SPLASH' doesn't exist` on the first splash frame. Fix:
   no defaults that read module values in worklet parameter lists. The first emulator test missed
   it because system animations were off (the splash jumped to its end).
3. *v1.0.3 hardening:* JS-thread safety timer (app opens even if the animation never reports
   back), error boundary around the Skia canvas, still logo on phones < 3 GB RAM or < Android 9,
   lighter phone geometry (28 arc segments, no outline pass), crash/startup reports.
4. *"The security check failed" on Android:* `postbuild.mjs` read the Turnstile site key only from
   `process.env`; the key is in `.env.production`, so the WebView page used the always-pass test
   key and the API (real secret) rejected it. Fix: read `.env.production` too (website-only fix,
   no new APK).
5. *Update check could randomly see no release:* api.github.com limits anonymous calls per IP and
   Workers share IPs. Fix: read the tag from the github.com redirect.
6. *Turnstile page locked by Access:* Pages serves `/turnstile.html` at `/turnstile`; added both to
   the bypass app.

---

## 7. Traps to remember

- Worklets: no default parameters that read module-level values; mark every UI-thread helper
  `'worklet'`. Test Android with **animations on**.
- Expo's template turns R8 on by default — keep it off unless you add and test keep rules.
- Cloudflare Access bypass must list every public path, including the extension-less variant.
- Pages + `wrangler.jsonc`: dashboard env vars are ignored; put public build values in
  `.env.production` files (gitignore has explicit exceptions for them). Pages installs pnpm itself —
  don't `npm i -g pnpm` in the build command.
- The local `pnpm --filter @ck/web build` now embeds the **real** Turnstile key; for local
  browser tests build with `VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA`.
- `design/` files are the visual source of truth; tokens only, no new colours (CLAUDE.md).

---

## 8. Open items (most important first)

1. **Owner security:** turn on two-step login for the Cloudflare account (was off) and GitHub.
2. **Create teams** (Settings → Teams), make `hanna`/the second head heads of them, and put the
   executive(s) in teams. Heads see nothing useful until then. The second head still has to sign in.
3. Android: replace the blank 70 px Turnstile gap with a small "Security check… / Verified" line —
   needs new WebView messages, so ship the app change *before* changing `turnstile.js`
   (the installed app treats any non-`error`/`expired` message as a token).
4. Android: "Could not parse OutlineStyle:none" warning — `outlineStyle: 'none'` on native inputs;
   make it web-only.
5. Android splash still janky on the emulator (~48 ms frames); consider caching per-frame Skia
   objects or a lighter variant if real phones lag.
6. Repo going private: GitHub Actions then has 2,000 free minutes/month — limit `ci.yml` (e.g. PRs
   and the release branch only) and keep Android builds manual.
7. Merge `claude/relaxed-galileo-eakvjf` into `main` and switch both Cloudflare deploys to `main`
   (Workers Builds trigger + Pages production branch), or keep the branch — just be consistent.
8. Real-device iPhone test of the PWA (install, push, call flow).
9. Optional: Resend key for the 19:00 summary email; showcase site in the releases repo (starter kit
   was given to the owner); custom domain (would also enable free WAF rate limiting).

---

## 9. Continuing in a new Claude Code account

1. Connect GitHub (the owner's `nihalshx` account) and open this repo; work on the production branch
   above (or merge to `main` first — item 7).
2. Connect the **Cloudflare** connector (full API) — it was used for D1, secrets, Access, Pages,
   Workers Builds and log queries. The Firebase connector needs a one-time `firebase_login`.
3. If the cloud environment limits network, allow at least `api.cloudflare.com`,
   `codifykit-sales.pages.dev` and (for Firebase) `auth.firebase.tools`.
4. Install: `pnpm install` (Node 22, pnpm 10.28). Then `pnpm lint && pnpm typecheck && pnpm test`.
5. Local dev: `pnpm dev` (API on 8787 via `wrangler dev`, web via Vite, Expo). Local D1:
   `pnpm db:migrate:local` and `pnpm seed:admin`.

# Deploying (Cloudflare free plan + GitHub)

Everything here is free. Never turn on R2, never add a payment card, never click "Upgrade".

## Live setup (automatic deploys)

Production is already set up and deploys itself from GitHub:

| Part | Where | How it deploys |
| --- | --- | --- |
| API Worker `codifykit-sales-api` (+ 4 cron jobs) | no public URL, reached through the website | **Workers Builds** on every push to the production branch: `cd apps/api && npx wrangler deploy` |
| Website + iPhone app (`/m`) | `https://codifykit-sales.pages.dev` | **Cloudflare Pages** (Git) on every push: `pnpm --filter @ck/mobile build:web && pnpm --filter @ck/web build` from `apps/web` |
| Database | D1 `codifykit-sales` (Asia-Pacific) | migrations below |
| Bot check | Turnstile widget "Codifykit Sales" | site key in `apps/web/.env.production` and `apps/mobile/.env.production` (public) |

The production branch is `claude/relaxed-galileo-eakvjf`. To deploy from `main` instead, change it in
the dashboard: **Workers & Pages → codifykit-sales-api → Settings → Build** and
**codifykit-sales → Settings → Builds & deployments**.

Secrets already set on the Worker: `DATA_KEY`, `VAPID_PRIVATE_KEY`, `TURNSTILE_SECRET`. Optional:
`RESEND_API_KEY` (19:00 email) and `EXPO_ACCESS_TOKEN` (Android push) with `npx wrangler secret put`.

New database migration: add `apps/api/migrations/000N_name.sql`, then run
`pnpm db:migrate:remote` (or apply it from the Cloudflare dashboard's D1 console) **before** pushing
code that uses it.

The steps below are the manual route, for a fresh Cloudflare account.

## 1. Cloudflare account and Wrangler

```bash
npx wrangler login
```

## 2. Database

```bash
cd apps/api
npx wrangler d1 create codifykit-sales
```

Copy the printed `database_id` into `apps/api/wrangler.jsonc`, then:

```bash
pnpm db:migrate:remote
pnpm seed:admin -- --remote --org "Codifykit" --username admin --name "Admin"
```

The admin's temporary password is printed once. Keep it for step 7.

## 3. Secrets for the API

```bash
cd apps/api
openssl rand -base64 32 | npx wrangler secret put DATA_KEY          # encrypts 2FA secrets
pnpm gen:vapid                                                     # prints a Web Push key pair
npx wrangler secret put VAPID_PRIVATE_KEY                          # paste the private key
```

Put the **public** VAPID key in `apps/api/wrangler.jsonc` → `vars.VAPID_PUBLIC_KEY`, and set
`vars.VAPID_SUBJECT` to an email you own (`mailto:you@company.com`).

Turnstile (free bot protection): Cloudflare dashboard → **Turnstile** → Add widget for your
`*.pages.dev` hostname. Then:

```bash
npx wrangler secret put TURNSTILE_SECRET                           # the widget's secret key
```

Optional: a free [Resend](https://resend.com) key for the 19:00 summary email
(`npx wrangler secret put RESEND_API_KEY`), and an Expo access token for Android push
(`npx wrangler secret put EXPO_ACCESS_TOKEN`).

Deploy the Worker (API + scheduled jobs):

```bash
pnpm deploy:api
```

`workers_dev` is off, so the API is only reachable through the website below.

## 4. Website and iPhone app (Cloudflare Pages)

```bash
VITE_TURNSTILE_SITE_KEY=<your widget's site key> pnpm deploy:web
```

This builds the website and the executive web app (`/m`), then runs `wrangler pages deploy`. The
first run creates the `codifykit-sales` Pages project. In the dashboard: **Workers & Pages →
codifykit-sales → Settings → Bindings**, check the **API** service binding points at
`codifykit-sales-api` (it comes from `apps/web/wrangler.jsonc`).

## 5. Lock the admin website (Cloudflare Zero Trust Access, free up to 50 users)

Zero Trust → Access → Applications → **Add a self-hosted application**:

1. Application domain: `codifykit-sales.pages.dev` — policy **Allow**, emails of the admin and heads.
2. Add a second application for the same domain with paths `/m` and `/api` (and `/turnstile`,
   `/turnstile.html`, `/turnstile.js`, `/turnstile.css`, `/sw.js` — Pages serves `/turnstile.html` at
   `/turnstile`) — policy **Bypass**, Everyone. Executives' apps
   authenticate with their own tokens.

## 6. Android app (APK on GitHub Releases)

GitHub → repository **Settings → Secrets and variables → Actions**:

- Variable `EXPO_PUBLIC_API_URL` = `https://codifykit-sales.pages.dev`
- Secrets for signing (create the key once on your computer and keep a backup):

  ```bash
  keytool -genkeypair -v -keystore release.jks -alias codifykit -keyalg RSA -keysize 2048 -validity 10000
  base64 -w0 release.jks   # → ANDROID_KEYSTORE_BASE64
  ```

  plus `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`codifykit`) and `ANDROID_KEY_PASSWORD`.
- Push notifications (free): the Firebase project `codifykit-sales` with the Android app
  `com.codifykit.sales` already exists.
  1. Firebase console → Project settings → Your apps → download `google-services.json`, and save its
     whole contents as the secret `GOOGLE_SERVICES_JSON`.
  2. Firebase console → Project settings → Service accounts → **Generate new private key** (a JSON
     file — keep it private, never commit it).
  3. expo.dev → the project `codifykit-sales` (its ID is already in `apps/mobile/app.config.ts`) →
     Credentials → Android → `com.codifykit.sales` → **FCM V1 service account key** → upload the
     JSON from step 2, then delete it from your computer.

- Keep this repository private and publish the APK from a separate **public** repository (e.g.
  `codifykit-sales-app`, which can also hold the showcase website):
  1. Create the public repository (add a README so it isn't empty).
  2. GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate: Repository access
     **Only select repositories** → that repository; Permissions → **Contents: Read and write**;
     expiry 1 year. Save it here as the secret `RELEASES_TOKEN`.
  3. Add the variable `RELEASES_REPO` = `owner/name` of that repository.
  4. Set `vars.GITHUB_REPO` in `apps/api/wrangler.jsonc` to the same `owner/name` (the app's
     "Update available" check reads it) and push.
  5. Each release then has `codifykit-sales.apk`, so the newest APK is always at
     `https://github.com/<owner>/<name>/releases/latest/download/codifykit-sales.apk`.

Then tag a release — the **Android APK** workflow builds, signs and publishes it:

```bash
git tag v1.0.0 && git push origin v1.0.0
```

Bump `version` in `apps/mobile/app.config.ts` for each new release; the app shows "Update to x.y.z"
when a newer release exists.

## 7. First sign-in

Open `https://codifykit-sales.pages.dev`, sign in as `admin` with the temporary password, choose a
new password and turn on two-step sign-in. Then: Settings → add teams → Team → add heads and
executives (each gets a one-time password) → Leads & upload → upload the CSV.

## Free-plan budget

| Limit (free) | Expected use at 50 executives × 100 calls/day |
| --- | --- |
| Workers requests: 100,000/day | ~20,000 from calls + dashboard polling |
| D1 rows written: 100,000/day | ~74,000 (measured by `apps/api/test/load.test.ts`) |
| D1 rows read: 5,000,000/day | ~1,100,000 |
| D1 storage: 5 GB | a year of calls is well under 100 MB |

Above ~60 executives at that call volume, consider Workers Paid (US$5/month).

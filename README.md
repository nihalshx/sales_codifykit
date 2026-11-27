# Codifykit Sales Tracker

Internal sales-calling tracker for Codifykit. Admins and heads use a **website**; sales executives use
an **Android app** (APK) or the **iPhone web app** (`/m`, added to the Home Screen). It runs entirely on
Cloudflare's free plan: **₹0 a month**.

| Part | Where | Tech |
| --- | --- | --- |
| API + scheduled jobs | `apps/api` | Cloudflare Worker (Hono), D1 database, Cron Triggers |
| Admin & head website | `apps/web` | React + Vite on Cloudflare Pages (`/api/*` forwarded to the Worker) |
| Executive app | `apps/mobile` | Expo (React Native) for Android, same code exported for the web at `/m` |
| Shared code | `packages/shared` | design tokens, zod schemas, IST time, phone numbers, business rules |
| Designs | `design/` | approved screens (`N*.dc.html`), logos, sample CSV |

Read `CLAUDE.md` and `docs/BUILD_PLAN.md` for the full spec. Deployment: `docs/DEPLOY.md`.
Install guide for executives: `docs/INSTALL.md`. Security checklist: `docs/SECURITY.md`.

## Run it locally

```bash
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars     # then fill DATA_KEY: openssl rand -base64 32
pnpm db:migrate:local
pnpm seed:admin                                      # prints the admin's one-time password
pnpm --filter @ck/api dev                            # API on :8787
pnpm --filter @ck/web dev                            # website on :5173 (proxies /api)
pnpm --filter @ck/mobile web                         # executive app in a browser
```

The Android app needs a development build (`npx expo run:android` in `apps/mobile`) because of the
native call-log module — Expo Go can't load it.

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test             # unit + API tests (Vitest, Workers runtime)
pnpm --filter @ck/web e2e                            # Playwright smoke tests (starts its own API)
```

The API tests cover every business rule in BUILD_PLAN §4 on the server, the head-can't-see-other-teams
rule for every route, Web Push encryption, the scheduled jobs, and a free-tier load budget
(`apps/api/test/load.test.ts`: 50 executives × 100 calls a day ≈ 74k of the 100k free D1 row writes).

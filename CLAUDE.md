# CLAUDE.md — Codifykit Sales Tracker

Read this file first, then **`docs/HANDOFF.md`** (what is live, how it is deployed, what changed and what is left — all phases are done), then `docs/BUILD_PLAN.md`. Build one phase at a time, in order. Don't start a phase until the previous phase's acceptance checks pass.

## What we are building
An internal sales-calling tracker for the Codifykit agency:
- **Admin and Head** use a **website** (Cloudflare Pages).
- **Sales executives** use a **mobile app**:
  - **Android**: native app built with Expo / React Native and shared as an APK file.
  - **iPhone**: free web app (PWA) installed with "Add to Home Screen".
- **Backend**: Cloudflare Workers (Hono) and a Cloudflare D1 database.
- **Cost must stay ₹0.** That means:
  - Never add Cloudflare R2.
  - Never use a paid API.
  - Never write anything that needs a card on file.

## The design is the source of truth
- Every screen in `design/screens/N*.dc.html` is the **approved design** (the "New style"). Match it closely: layout, spacing, radii, colours, font, copy.
  - The online canvas is https://claude.ai/artifact/W1kr46yru6AwwN6P7kLQK6. It's private to the owner, so use the files in `design/` instead.
- `.dc.html` files are HTML with inline styles. Read them as visual specs.
  - Ignore the `<x-dc>`, `<sc-for>`, `<sc-if>` and `{{ }}` template syntax: it's loops, conditions and values.
  - The sample data lives in each file's `renderVals()`.
- Images in the designs already point to the logo files in `design/assets/`. `design/ASSET_MAP.md` lists the original `/_blob/<id>` names too.
- `design/references/` holds the images and videos the owner picked as inspiration. The files marked `USED` are the exact animations the splash and login copy.
- The tokens are ready-made in `design/tokens/tokens.ts`.
- `design/screens/old-first-draft/` holds the earlier draft. Use it for **feature reference only**, not for looks.
- Design tokens are in `docs/BUILD_PLAN.md` §3. Put them in `packages/shared/src/tokens.ts` and use them everywhere. Don't hard-code new colours.

## Ground rules
1. **TypeScript everywhere.** Validate requests with zod schemas in `packages/shared`, and use them on both the API and the clients.
2. **All authorization happens in the API.** A head can only ever read or write their own team. Write tests for this.
3. **There is no sign-up.** Admin and heads create accounts. There's no password-reset email: a head or admin resets the password.
4. **Hash passwords with PBKDF2-SHA256** using WebCrypto (100,000 iterations, 16-byte salt). Never use bcrypt; it's too slow for the free Workers CPU limit.
5. **Time:**
   - Store every timestamp in UTC as ISO strings.
   - A **day is the 24-hour calendar day in Asia/Kolkata**, from 00:00 to 23:59:59 IST.
   - There are **no working hours** for counting. A call at any time of day counts toward that day.
6. **Daily targets:**
   - Every executive has a **daily minimum** (the default is **10 calls**).
   - The admin sets the organisation default. A head can override it for their team or for one executive.
   - Lookup order: executive → team → organisation.
7. **Free-tier limits.** Keep each request to 50 D1 queries or fewer, and batch writes with `db.batch()`. Paginate every list.
8. **Never record call audio.** We only read call duration from the Android call log.
9. **Accessibility:**
   - Use real `<button>`, `<a>` and `<label>` elements.
   - Text contrast must be at least 4.5:1.
   - Touch targets must be at least 44px.
   - Respect `prefers-reduced-motion`.
10. **Tests.**
    - Use Vitest for the API and shared code, with Miniflare / `@cloudflare/vitest-pool-workers` for the Worker.
    - Write Playwright smoke tests for the web app.
11. **Commits.** Make small commits, one feature at a time. Run `pnpm lint && pnpm test` before every commit.

## Repo layout (pnpm workspaces)
```
apps/api      Cloudflare Worker (Hono) + D1 migrations
apps/web      React + Vite + TypeScript → Cloudflare Pages (admin/head site + /m executive PWA)
apps/mobile   Expo (React Native) Android app (+ custom native module for call log)
packages/shared  zod schemas, types, design tokens, phone utils, date (IST) utils
design/       approved designs, logos, sample CSV
docs/         BUILD_PLAN.md
```

## Commands (create these in Phase 0)
- `pnpm dev`: runs the API with `wrangler dev`, the web app with Vite, and the mobile app with Expo.
- `pnpm db:migrate:local` and `pnpm db:migrate:remote`
- `pnpm test`, `pnpm lint`, `pnpm typecheck`
- `pnpm deploy:api`, `pnpm deploy:web`
- `pnpm build:apk`: a local Android release build. EAS is optional.

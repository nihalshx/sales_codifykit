# Security checklist (BUILD_PLAN §10)

| Item | Status | Where |
| --- | --- | --- |
| Cloudflare Access on the admin site, preview URLs included (email code; only `/m`, `/api`, Turnstile and `sw.js` bypass) | Done (live) | `docs/DEPLOY.md` step 5 |
| Turnstile on both login forms, verified on the server (fails closed in production) | Done | `apps/api/src/lib/turnstile.ts`, website login, app login (WebView on Android) |
| PBKDF2-SHA256, 100,000 iterations, 16-byte salt | Done | `apps/api/src/lib/crypto.ts` |
| Lock after 5 wrong passwords (or 2FA codes) for 15 min; rate limits per IP and per username | Done | `routes/auth.ts`, `lib/ratelimit.ts` |
| TOTP 2FA for admin and heads, required before anything else; codes can't be replayed; secrets encrypted (AES-256-GCM) | Done | `lib/totp.ts`, `routes/auth.ts` |
| Forced password change on first sign-in; temporary passwords shown once | Done | `requireAuth`, Setup page |
| Every query scoped by organisation, and by team for heads — tested for each route | Done | `lib/scope.ts`, `lib/leads.ts`, `test/*.test.ts` |
| Strict CSP on Pages (no inline scripts), plus HSTS, frame-ancestors none, nosniff | Done | `apps/web/public/_headers`, `middleware/security.ts` |
| Every admin/head write and every sign-in in the audit log | Done | `lib/audit.ts`, Settings → Audit log |
| No call audio; the call log is filtered to assigned lead numbers inside the native module | Done | `apps/mobile/modules/call-log` |
| Tracking consent (DPDP Act 2023) on first sign-in, stored as `consented_at` | Done | `app/consent.tsx`, `/me/consent` |

Also:

- Website sessions: `__Host-` cookie, HttpOnly, Secure, SameSite=Strict, 12 h; cross-site requests are
  refused (Origin check). App sessions: Bearer tokens, 30 days, sliding. Only SHA-256 hashes of
  tokens are stored. Changing a password, unlinking a phone, disabling or changing a role signs the
  person out everywhere.
- One phone per executive (device id hashed on the server); a different phone is refused until a head
  unlinks the old one.
- The API isn't published on `*.workers.dev`; it's reachable only through the website's `/api`.
- CSV exports neutralise spreadsheet formulas; uploaded files are parsed in the browser and never
  stored.
- Request bodies are capped at 4 MB; heavy actions (imports, exports, assigning, password resets,
  adding people) are rate limited.

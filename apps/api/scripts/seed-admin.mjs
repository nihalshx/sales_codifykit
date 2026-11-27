#!/usr/bin/env node
// Creates the organisation, the default target (10 calls/day), settings and the first admin.
// Usage: pnpm seed:admin [--remote] [--org "Codifykit"] [--username admin] [--name "Admin"]
// The temporary password is printed once. The admin must change it and turn on 2FA at first sign-in.
import { execFileSync } from 'node:child_process';
import { webcrypto as crypto } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const where = flag('remote') ? '--remote' : '--local';
const orgName = opt('org', 'Codifykit');
const username = opt('username', 'admin').toLowerCase();
const fullName = opt('name', 'Admin');
if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
  console.error('Username must be 3–32 letters, numbers, dots, dashes or underscores.');
  process.exit(1);
}

const ALPH = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ulid = () => {
  let t = Date.now();
  let s = '';
  for (let i = 0; i < 10; i++) {
    s = ALPH[t % 32] + s;
    t = Math.floor(t / 32);
  }
  const r = crypto.getRandomValues(new Uint8Array(16));
  for (const x of r) s += ALPH[x % 32];
  return s;
};
const b64url = (b) => Buffer.from(b).toString('base64url');
const TEMP = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const bytes = crypto.getRandomValues(new Uint8Array(9));
let temp = '';
bytes.forEach((b, i) => {
  temp += TEMP[b % TEMP.length];
  if (i === 2 || i === 5) temp += '-';
});
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(temp), 'PBKDF2', false, [
  'deriveBits',
]);
const bits = await crypto.subtle.deriveBits(
  { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 },
  key,
  256,
);

const wrangler = (extra) =>
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', where, ...extra], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

const existing = wrangler(['--json', '--command', "SELECT COUNT(*) AS n FROM users WHERE role = 'admin'"]);
const n = JSON.parse(existing)[0]?.results?.[0]?.n ?? 0;
if (n > 0) {
  console.error('An admin already exists. Use the website to add people or reset passwords.');
  process.exit(1);
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const now = new Date().toISOString();
const orgId = ulid();
const adminId = ulid();
const sql = `
INSERT INTO orgs (id, name, created_at) VALUES (${q(orgId)}, ${q(orgName)}, ${q(now)});
INSERT INTO settings (org_id, json) VALUES (${q(orgId)}, ${q(JSON.stringify({ alertWindowStart: '10:00', alertWindowEnd: '19:00', idleMinutes: 45, autoReassignDays: 0, summaryEmails: [] }))});
INSERT INTO users (id, org_id, role, full_name, username, pass_hash, pass_salt, pass_iter, must_change_password, created_at)
  VALUES (${q(adminId)}, ${q(orgId)}, 'admin', ${q(fullName)}, ${q(username)}, ${q(b64url(bits))}, ${q(b64url(salt))}, 100000, 1, ${q(now)});
INSERT INTO targets (id, org_id, scope, scope_id, min_calls, effective_from, set_by, created_at)
  VALUES (${q(ulid())}, ${q(orgId)}, 'org', ${q(orgId)}, 10, '2000-01-01', ${q(adminId)}, ${q(now)});
INSERT INTO audit_log (id, org_id, actor_id, action, target_type, target_id, created_at)
  VALUES (${q(ulid())}, ${q(orgId)}, NULL, 'org.seeded', 'user', ${q(adminId)}, ${q(now)});
`;
const dir = mkdtempSync(join(tmpdir(), 'ck-seed-'));
const file = join(dir, 'seed.sql');
writeFileSync(file, sql, { mode: 0o600 });
try {
  wrangler(['--file', file]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('\n✔ Organisation, default target (10 calls/day) and admin created.');
console.log(`  Username:           ${username}`);
console.log(`  Temporary password: ${temp}   (shown once — change it at first sign-in)\n`);

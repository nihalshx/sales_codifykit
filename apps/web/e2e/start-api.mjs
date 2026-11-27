// Starts a throw-away API for the smoke tests: fresh local D1, an admin with a known password
// (2FA off for the test run only), then `wrangler dev` on port 8790.
import { execFileSync, spawn } from 'node:child_process';
import { webcrypto as crypto } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const api = fileURLToPath(new URL('../../api/', import.meta.url));
const persist = join(tmpdir(), 'ck-e2e-d1');
rmSync(persist, { recursive: true, force: true });
const w = (args) =>
  execFileSync('npx', ['wrangler', ...args], { cwd: api, stdio: ['ignore', 'pipe', 'inherit'] });
w(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist]);

const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey(
  'raw',
  new TextEncoder().encode('E2e-admin-pass-1'),
  'PBKDF2',
  false,
  ['deriveBits'],
);
const bits = await crypto.subtle.deriveBits(
  { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 },
  key,
  256,
);
const b64 = (b) => Buffer.from(b).toString('base64url');
const now = new Date().toISOString();
const sql = `
INSERT INTO orgs (id, name, created_at) VALUES ('01E2E000000000000000000ORG', 'Codifykit', '${now}');
INSERT INTO users (id, org_id, role, full_name, username, pass_hash, pass_salt, pass_iter, must_change_password, created_at)
  VALUES ('01E2E00000000000000000ADMN', '01E2E000000000000000000ORG', 'admin', 'Admin', 'admin', '${b64(bits)}', '${b64(salt)}', 100000, 0, '${now}');
INSERT INTO targets (id, org_id, scope, scope_id, min_calls, effective_from, set_by, created_at)
  VALUES ('01E2E00000000000000000TRGT', '01E2E000000000000000000ORG', 'org', '01E2E000000000000000000ORG', 10, '2000-01-01', '01E2E00000000000000000ADMN', '${now}');
INSERT INTO teams (id, org_id, name, created_at) VALUES ('01E2E00000000000000000TEAM', '01E2E000000000000000000ORG', 'Team North', '${now}');
`;
const dir = mkdtempSync(join(tmpdir(), 'ck-e2e-'));
writeFileSync(join(dir, 'seed.sql'), sql);
w(['d1', 'execute', 'DB', '--local', '--persist-to', persist, '--file', join(dir, 'seed.sql')]);

const p = spawn(
  'npx',
  [
    'wrangler',
    'dev',
    '--port',
    '8790',
    '--ip',
    '127.0.0.1',
    '--persist-to',
    persist,
    '--var',
    'ENVIRONMENT:development',
    '--var',
    'REQUIRE_TOTP:false',
    '--var',
    'TURNSTILE_SECRET:',
  ],
  { cwd: api, stdio: 'inherit' },
);
process.on('SIGTERM', () => p.kill('SIGTERM'));
process.on('SIGINT', () => p.kill('SIGINT'));

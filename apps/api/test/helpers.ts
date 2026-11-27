import { env, SELF } from 'cloudflare:test';
import { hashPassword, encryptSecret } from '../src/lib/crypto';
import { hotp, totpCounter } from '../src/lib/totp';
import { ulid } from '../src/lib/ids';

export const PASSWORD = 'Correct-horse-42';
export const TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const ORIGIN = 'https://sales.example.com';

let cachedHash: { hash: string; salt: string; iterations: number } | null = null;
async function pw() {
  cachedHash ??= await hashPassword(PASSWORD);
  return cachedHash;
}

export interface Seed {
  orgId: string;
  admin: { id: string; username: string };
  teams: { north: string; south: string };
  heads: { north: { id: string; username: string }; south: { id: string; username: string } };
  execs: {
    priya: { id: string; username: string };
    rahul: { id: string; username: string };
    vikram: { id: string; username: string };
    neha: { id: string; username: string };
  };
}

/** Org with an admin, two teams (each with a head) and executives. Passwords set, 2FA on, consent given. */
export async function seed(opts: { fresh?: boolean } = {}): Promise<Seed> {
  const db = env.DB;
  const h = await pw();
  const totp = await encryptSecret(TOTP_SECRET, undefined, false);
  const now = new Date().toISOString();
  const orgId = ulid();
  const north = ulid();
  const south = ulid();
  const mk = (role: string, name: string, username: string, teamId: string | null) => ({
    id: ulid(),
    role,
    name,
    username,
    teamId,
  });
  const sfx = Math.random().toString(36).slice(2, 7);
  const people = {
    admin: mk('admin', 'Admin', `admin.${sfx}`, null),
    headN: mk('head', 'Harish N.', `harish.${sfx}`, north),
    headS: mk('head', 'Sana S.', `sana.${sfx}`, south),
    priya: mk('exec', 'Priya S.', `priya.${sfx}`, north),
    rahul: mk('exec', 'Rahul K.', `rahul.${sfx}`, north),
    vikram: mk('exec', 'Vikram J.', `vikram.${sfx}`, north),
    neha: mk('exec', 'Neha P.', `neha.${sfx}`, south),
  };
  const stmts = [
    db.prepare('INSERT INTO orgs (id, name, created_at) VALUES (?,?,?)').bind(orgId, 'Codifykit', now),
    db
      .prepare('INSERT INTO teams (id, org_id, name, head_user_id, created_at) VALUES (?,?,?,?,?)')
      .bind(north, orgId, 'Team North', people.headN.id, now),
    db
      .prepare('INSERT INTO teams (id, org_id, name, head_user_id, created_at) VALUES (?,?,?,?,?)')
      .bind(south, orgId, 'Team South', people.headS.id, now),
    db
      .prepare(
        'INSERT INTO targets (id, org_id, scope, scope_id, min_calls, effective_from, set_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
      )
      .bind(ulid(), orgId, 'org', orgId, 10, '2000-01-01', people.admin.id, now),
  ];
  for (const p of Object.values(people)) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO users (id, org_id, team_id, role, full_name, username, pass_hash, pass_salt, pass_iter,
            must_change_password, totp_secret, consented_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(
          p.id,
          orgId,
          p.teamId,
          p.role,
          p.name,
          p.username,
          h.hash,
          h.salt,
          h.iterations,
          opts.fresh ? 1 : 0,
          p.role === 'exec' || opts.fresh ? null : totp,
          p.role === 'exec' && !opts.fresh ? now : null,
          now,
        ),
    );
  }
  await db.batch(stmts);
  const pick = (p: { id: string; username: string }) => ({ id: p.id, username: p.username });
  return {
    orgId,
    admin: pick(people.admin),
    teams: { north, south },
    heads: { north: pick(people.headN), south: pick(people.headS) },
    execs: {
      priya: pick(people.priya),
      rahul: pick(people.rahul),
      vikram: pick(people.vikram),
      neha: pick(people.neha),
    },
  };
}

export async function totpNow(secret = TOTP_SECRET, offsetSteps = 0): Promise<string> {
  const { base32Decode } = await import('../src/lib/totp');
  return hotp(base32Decode(secret), totpCounter(Date.now()) + offsetSteps);
}

export interface Client {
  cookie?: string;
  token?: string;
  req: (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<Response>;
  json: <T = any>(method: string, path: string, body?: unknown) => Promise<{ status: number; body: T }>;
}

function client(auth: { cookie?: string; token?: string }): Client {
  const req = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const h: Record<string, string> = {
      'content-type': 'application/json',
      host: 'sales.example.com',
      ...headers,
    };
    if (auth.cookie) {
      h.cookie = auth.cookie;
      if (!('origin' in headers)) h.origin = ORIGIN;
    }
    if (auth.token) h.authorization = `Bearer ${auth.token}`;
    return SELF.fetch(`${ORIGIN}/api${path}`, {
      method,
      headers: h,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };
  return {
    ...auth,
    req,
    json: async (method, path, body) => {
      const r = await req(method, path, body);
      return { status: r.status, body: (await r.json()) as any };
    },
  };
}

export const anon = () => client({});

export async function loginWeb(
  username: string,
  opts: { totp?: boolean; password?: string; as?: 'admin' | 'head' } = {},
) {
  const r = await anon().req('POST', '/auth/login', {
    username,
    password: opts.password ?? PASSWORD,
    platform: 'web',
    totp: opts.totp === false ? undefined : await totpNow(),
    as: opts.as,
  });
  const setCookie = r.headers.get('set-cookie') ?? '';
  const cookie = setCookie.split(';')[0] ?? '';
  return { res: r, body: (await r.json()) as any, client: client({ cookie }) };
}

export async function loginApp(
  username: string,
  deviceId = 'device-A-123456',
  platform: 'android' | 'ios_pwa' = 'android',
) {
  const r = await anon().req('POST', '/auth/login', {
    username,
    password: PASSWORD,
    platform,
    deviceId,
    deviceLabel: 'Test phone',
  });
  const body = (await r.json()) as any;
  return { res: r, body, client: client({ token: body.token }) };
}

let phoneSeq = 1000;
/** Creates simple leads for the head's team, assigned to the given executives (round-robin). */
export async function makeLeads(head: Client, execIds: string[], n = 3) {
  const rows = Array.from({ length: n }, (_, i) => {
    const num = `+9198${String(phoneSeq++).padStart(8, '0')}`;
    return {
      businessName: `Test Clinic ${i + 1}`,
      category: 'Dentist',
      area: 'Kakkanad',
      phoneRaw: num,
      phoneE164: num,
      phoneType: 'Mobile',
      score: 90 - i,
      problems: ['No website'],
      services: ['Website'],
      openingLine: "Hi, I'm {{exec_first_name}} from Codifykit.",
      status: 'new',
      attempts: 0,
      assignTo: execIds[i % execIds.length],
    };
  });
  const r = await head.json('POST', '/imports', {
    fileName: 't.csv',
    final: true,
    options: { keepStatuses: true, skipClosed: false, personalise: true, notify: false, mode: 'even' },
    rows,
  });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  const list = await head.json('GET', '/leads?limit=100&sort=score');
  return list.body.items.filter((l: any) => rows.some((x) => x.phoneE164 === l.phoneE164)) as Array<{
    id: string;
    phoneE164: string;
    assignedTo: string;
  }>;
}

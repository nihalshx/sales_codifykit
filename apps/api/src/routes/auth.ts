import { Hono } from 'hono';
import {
  changePasswordSchema,
  loginSchema,
  totpCodeSchema,
  type LoginResponse,
  type MeUser,
  type Platform,
  type Role,
} from '@ck/shared';
import { isProd, type AppEnv } from '../env';
import { ApiError, badRequest, forbidden, unauthorized } from '../lib/errors';
import { body, clientIp } from '../lib/http';
import { first, run, stmt } from '../lib/db';
import { rateLimit } from '../lib/ratelimit';
import { verifyTurnstile } from '../lib/turnstile';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  randomBytes,
  sha256Hex,
  verifyPassword,
} from '../lib/crypto';
import { base32Encode, otpauthUrl, verifyTotp } from '../lib/totp';
import { auditStmt } from '../lib/audit';
import { nowIso } from '../lib/ids';
import { clearSessionCookie, createSession, revokeUserSessionsStmt } from '../lib/session';
import { needsConsent, needsTotp, requireAuth } from '../middleware/auth';

const LOCK_AFTER = 5;
const LOCK_MINUTES = 15;

interface LoginUserRow {
  id: string;
  org_id: string;
  team_id: string | null;
  role: Role;
  full_name: string;
  username: string;
  pass_hash: string;
  pass_salt: string;
  pass_iter: number;
  must_change_password: number;
  totp_secret: string | null;
  totp_last_counter: number | null;
  device_id_hash: string | null;
  platform: Platform | null;
  is_active: number;
  failed_logins: number;
  locked_until: string | null;
  consented_at: string | null;
  org_name: string;
  team_name: string | null;
}

export function toMeUser(
  env: AppEnv['Bindings'],
  u: Pick<
    LoginUserRow,
    | 'id'
    | 'full_name'
    | 'username'
    | 'role'
    | 'org_id'
    | 'org_name'
    | 'team_id'
    | 'team_name'
    | 'platform'
    | 'must_change_password'
    | 'consented_at'
  > & { totp_enabled: boolean },
): MeUser {
  return {
    id: u.id,
    fullName: u.full_name,
    username: u.username,
    role: u.role,
    orgId: u.org_id,
    orgName: u.org_name,
    teamId: u.team_id,
    teamName: u.team_name,
    platform: u.platform,
    mustChangePassword: !!u.must_change_password,
    totpEnabled: u.totp_enabled,
    needsTotp: needsTotp(env, { role: u.role, totpEnabled: u.totp_enabled }),
    needsConsent: needsConsent({ role: u.role, consentedAt: u.consented_at }),
  };
}

const auth = new Hono<AppEnv>();

auth.post('/login', async (c) => {
  const input = await body(c, loginSchema);
  const db = c.env.DB;
  const ip = clientIp(c);
  await rateLimit(db, `login:ip:${ip}`, 30, 15 * 60);
  await rateLimit(db, `login:user:${input.username}`, 12, 15 * 60);
  await verifyTurnstile(c.env, input.turnstileToken, ip);

  const u = await first<LoginUserRow>(
    db,
    `SELECT u.*, o.name AS org_name, t.name AS team_name
       FROM users u JOIN orgs o ON o.id = u.org_id LEFT JOIN teams t ON t.id = u.team_id
      WHERE u.username = ?`,
    input.username,
  );
  const wrong = () => unauthorized('Wrong username or password.', 'bad_credentials');
  if (!u) throw wrong();

  const now = Date.now();
  if (u.locked_until && Date.parse(u.locked_until) > now) {
    const mins = Math.ceil((Date.parse(u.locked_until) - now) / 60_000);
    throw new ApiError(
      423,
      'locked',
      `Too many wrong passwords. This account is locked for ${mins} more min — or ask your ${u.role === 'exec' ? 'head' : 'admin'} to reset it.`,
    );
  }

  const ok = await verifyPassword(input.password, u.pass_hash, u.pass_salt, u.pass_iter);
  if (!ok) {
    const fails = u.failed_logins + 1;
    const lock = fails >= LOCK_AFTER;
    await db.batch([
      stmt(
        db,
        'UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?',
        lock ? 0 : fails,
        lock ? new Date(now + LOCK_MINUTES * 60_000).toISOString() : u.locked_until,
        u.id,
      ),
      auditStmt(db, {
        orgId: u.org_id,
        actorId: u.id,
        action: lock ? 'auth.locked' : 'auth.login_failed',
        targetType: 'user',
        targetId: u.id,
        ip,
      }),
    ]);
    if (lock)
      throw new ApiError(
        423,
        'locked',
        `Too many wrong passwords. This account is locked for ${LOCK_MINUTES} min.`,
      );
    throw wrong();
  }

  if (!u.is_active) throw forbidden('This account is turned off. Please contact your head.', 'inactive');

  const isWeb = input.platform === 'web';
  if (isWeb && u.role === 'exec')
    throw forbidden('Executives sign in on the Codifykit Sales app, not the website.', 'use_app');
  if (!isWeb && u.role !== 'exec') throw forbidden('Admins and heads sign in on the website.', 'use_website');
  if (isWeb && input.as && input.as !== u.role)
    throw forbidden(
      `This is ${u.role === 'admin' ? 'an Admin' : 'a Head'} account — choose “${u.role === 'admin' ? 'Admin' : 'Head'}” above.`,
      'wrong_role',
    );

  const updates: D1PreparedStatement[] = [];

  // Two-step sign-in for admin and heads.
  if (u.role !== 'exec' && u.totp_secret) {
    if (!input.totp)
      throw unauthorized('Enter the 6-digit code from your authenticator app.', 'totp_required');
    const secret = await decryptSecret(u.totp_secret, c.env.DATA_KEY, isProd(c.env));
    const totpCounter = await verifyTotp(secret, input.totp, now, u.totp_last_counter);
    if (totpCounter == null) {
      const fails = u.failed_logins + 1;
      const lock = fails >= LOCK_AFTER;
      await db.batch([
        stmt(
          db,
          'UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?',
          lock ? 0 : fails,
          lock ? new Date(now + LOCK_MINUTES * 60_000).toISOString() : u.locked_until,
          u.id,
        ),
        auditStmt(db, {
          orgId: u.org_id,
          actorId: u.id,
          action: 'auth.totp_failed',
          targetType: 'user',
          targetId: u.id,
          ip,
        }),
      ]);
      throw unauthorized(
        'That code didn’t work. Check the time on your phone and try the newest code.',
        'totp_invalid',
      );
    }
    updates.push(stmt(db, 'UPDATE users SET totp_last_counter = ? WHERE id = ?', totpCounter, u.id));
  }

  // One phone per executive account.
  let platform: Platform | null = u.platform;
  if (u.role === 'exec') {
    if (!input.deviceId)
      throw badRequest('device_required', 'This app version is too old. Please update it.');
    const devHash = await sha256Hex(`ck-device:${input.deviceId}`);
    if (u.device_id_hash && u.device_id_hash !== devHash) {
      await auditStmt(db, {
        orgId: u.org_id,
        actorId: u.id,
        action: 'auth.device_rejected',
        targetType: 'user',
        targetId: u.id,
        meta: { platform: input.platform, label: input.deviceLabel ?? null },
        ip,
      }).run();
      throw forbidden(
        'This account is linked to another phone. Ask your head to unlink it, then sign in here.',
        'device_mismatch',
      );
    }
    platform = input.platform;
    if (!u.device_id_hash) {
      updates.push(
        stmt(
          db,
          'UPDATE users SET device_id_hash = ?, device_label = ?, device_bound_at = ?, platform = ? WHERE id = ?',
          devHash,
          input.deviceLabel?.slice(0, 120) ?? (input.platform === 'android' ? 'Android phone' : 'iPhone'),
          nowIso(),
          input.platform,
          u.id,
        ),
      );
    }
  }

  updates.push(
    stmt(
      db,
      'UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?',
      nowIso(),
      u.id,
    ),
    auditStmt(db, {
      orgId: u.org_id,
      actorId: u.id,
      action: 'auth.login',
      targetType: 'user',
      targetId: u.id,
      meta: { platform: input.platform },
      ip,
    }),
  );
  await db.batch(updates);

  const session = await createSession(c, u.id, isWeb ? 'web' : 'app');
  const res: LoginResponse = {
    token: isWeb ? undefined : session.token,
    expiresAt: session.expiresAt,
    user: toMeUser(c.env, { ...u, platform, totp_enabled: !!u.totp_secret }),
  };
  return c.json(res);
});

auth.post('/logout', requireAuth({ allowIncomplete: true }), async (c) => {
  const u = c.get('user');
  await c.env.DB.batch([
    stmt(c.env.DB, 'UPDATE sessions SET revoked_at = ? WHERE id = ?', nowIso(), u.sessionId),
    stmt(c.env.DB, 'DELETE FROM push_tokens WHERE user_id = ?', u.id),
  ]);
  clearSessionCookie(c);
  return c.json({ ok: true });
});

auth.post('/change-password', requireAuth({ allowIncomplete: true }), async (c) => {
  const u = c.get('user');
  const input = await body(c, changePasswordSchema);
  const db = c.env.DB;
  await rateLimit(db, `pwchange:${u.id}`, 10, 15 * 60);
  const row = await first<{ pass_hash: string; pass_salt: string; pass_iter: number }>(
    db,
    'SELECT pass_hash, pass_salt, pass_iter FROM users WHERE id = ?',
    u.id,
  );
  if (!row || !(await verifyPassword(input.currentPassword, row.pass_hash, row.pass_salt, row.pass_iter)))
    throw badRequest('bad_password', 'Your current password is wrong.', 'currentPassword');
  if (input.newPassword === input.currentPassword)
    throw badRequest('same_password', 'Choose a password you haven’t used here.', 'newPassword');
  if (input.newPassword.toLowerCase().includes(u.username.toLowerCase()))
    throw badRequest('weak_password', 'Your password can’t contain your username.', 'newPassword');
  const h = await hashPassword(input.newPassword);
  await db.batch([
    stmt(
      db,
      'UPDATE users SET pass_hash = ?, pass_salt = ?, pass_iter = ?, must_change_password = 0, password_changed_at = ? WHERE id = ?',
      h.hash,
      h.salt,
      h.iterations,
      nowIso(),
      u.id,
    ),
    revokeUserSessionsStmt(db, u.id, u.sessionId), // sign out everywhere else
    auditStmt(db, {
      orgId: u.orgId,
      actorId: u.id,
      action: 'auth.password_changed',
      targetType: 'user',
      targetId: u.id,
      ip: clientIp(c),
    }),
  ]);
  return c.json({ ok: true });
});

auth.post('/totp/setup', requireAuth({ allowIncomplete: true }), async (c) => {
  const u = c.get('user');
  if (u.role === 'exec') throw forbidden();
  if (u.totpEnabled) throw badRequest('totp_exists', 'Two-step sign-in is already on.');
  // Re-use a pending secret so a reload (or a second tab) shows the same QR code.
  const pending = await first<{ totp_pending: string | null }>(
    c.env.DB,
    'SELECT totp_pending FROM users WHERE id = ?',
    u.id,
  );
  if (pending?.totp_pending && c.req.query('fresh') !== '1') {
    const existing = await decryptSecret(pending.totp_pending, c.env.DATA_KEY, isProd(c.env));
    return c.json({ secret: existing, otpauthUrl: otpauthUrl(existing, u.username) });
  }
  const secret = base32Encode(randomBytes(20));
  await run(
    c.env.DB,
    'UPDATE users SET totp_pending = ? WHERE id = ?',
    await encryptSecret(secret, c.env.DATA_KEY, isProd(c.env)),
    u.id,
  );
  return c.json({ secret, otpauthUrl: otpauthUrl(secret, u.username) });
});

auth.post('/totp/verify', requireAuth({ allowIncomplete: true }), async (c) => {
  const u = c.get('user');
  if (u.role === 'exec') throw forbidden();
  const { code } = await body(c, totpCodeSchema);
  const db = c.env.DB;
  await rateLimit(db, `totp:${u.id}`, 10, 15 * 60);
  const row = await first<{ totp_pending: string | null }>(
    db,
    'SELECT totp_pending FROM users WHERE id = ?',
    u.id,
  );
  if (!row?.totp_pending) throw badRequest('no_setup', 'Start the set-up again.');
  const secret = await decryptSecret(row.totp_pending, c.env.DATA_KEY, isProd(c.env));
  const ctr = await verifyTotp(secret, code);
  if (ctr == null) throw badRequest('totp_invalid', 'That code didn’t work. Try the newest code.', 'code');
  await db.batch([
    stmt(
      db,
      'UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_last_counter = ? WHERE id = ?',
      ctr,
      u.id,
    ),
    auditStmt(db, {
      orgId: u.orgId,
      actorId: u.id,
      action: 'auth.totp_enabled',
      targetType: 'user',
      targetId: u.id,
      ip: clientIp(c),
    }),
  ]);
  return c.json({ ok: true });
});

export default auth;

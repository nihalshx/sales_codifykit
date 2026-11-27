import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppEnv, AuthUser } from '../env';
import { newToken, sha256Hex } from './crypto';
import { ulid, nowIso } from './ids';
import { clientIp } from './http';
import { first, run, stmt } from './db';
import type { Platform, Role } from '@ck/shared';

/** Sent as `__Host-ck_session` (host-only, Secure, HttpOnly, SameSite=Strict). */
export const COOKIE = 'ck_session';
export const WEB_TTL_MS = 12 * 60 * 60 * 1000; // 12 h
export const APP_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days, sliding

export async function createSession(
  c: Context<AppEnv>,
  userId: string,
  kind: 'web' | 'app',
): Promise<{ token: string; expiresAt: string; id: string }> {
  const token = newToken();
  const id = ulid();
  const expiresAt = new Date(Date.now() + (kind === 'web' ? WEB_TTL_MS : APP_TTL_MS)).toISOString();
  await run(
    c.env.DB,
    'INSERT INTO sessions (id, user_id, token_hash, kind, created_at, expires_at, ip, ua) VALUES (?,?,?,?,?,?,?,?)',
    id,
    userId,
    await sha256Hex(token),
    kind,
    nowIso(),
    expiresAt,
    clientIp(c),
    (c.req.header('user-agent') ?? '').slice(0, 200),
  );
  if (kind === 'web') {
    setCookie(c, COOKIE, token, {
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      maxAge: Math.floor(WEB_TTL_MS / 1000),
      prefix: 'host',
    });
  }
  return { token, expiresAt, id };
}

export function clearSessionCookie(c: Context<AppEnv>) {
  deleteCookie(c, COOKIE, { path: '/', secure: true, prefix: 'host' });
}

interface SessionRow {
  sid: string;
  kind: 'web' | 'app';
  expires_at: string;
  id: string;
  org_id: string;
  team_id: string | null;
  role: Role;
  full_name: string;
  username: string;
  platform: Platform | null;
  must_change_password: number;
  totp_enabled: number;
  consented_at: string | null;
  is_active: number;
  last_seen_at: string | null;
}

/** Reads the session from the cookie (website) or the Bearer token (apps). */
export async function loadSession(c: Context<AppEnv>): Promise<AuthUser | null> {
  const auth = c.req.header('authorization');
  const bearer = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null;
  const cookie = bearer ? null : getCookie(c, COOKIE, 'host');
  const token = bearer ?? cookie;
  if (!token || token.length > 100) return null;
  const kind: 'web' | 'app' = bearer ? 'app' : 'web';
  const row = await first<SessionRow>(
    c.env.DB,
    `SELECT s.id AS sid, s.kind, s.expires_at, u.id, u.org_id, u.team_id, u.role, u.full_name, u.username, u.platform,
            u.must_change_password, (u.totp_secret IS NOT NULL) AS totp_enabled, u.consented_at, u.is_active, u.last_seen_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL`,
    await sha256Hex(token),
  );
  if (!row || row.kind !== kind || !row.is_active) return null;
  const now = Date.now();
  if (Date.parse(row.expires_at) <= now) return null;

  const writes: D1PreparedStatement[] = [];
  // Sliding expiry for app sessions, written at most once a day.
  if (kind === 'app' && Date.parse(row.expires_at) - now < APP_TTL_MS - 86_400_000) {
    writes.push(
      stmt(
        c.env.DB,
        'UPDATE sessions SET expires_at = ? WHERE id = ?',
        new Date(now + APP_TTL_MS).toISOString(),
        row.sid,
      ),
    );
  }
  if (!row.last_seen_at || now - Date.parse(row.last_seen_at) > 10 * 60_000) {
    writes.push(
      stmt(c.env.DB, 'UPDATE users SET last_seen_at = ? WHERE id = ?', new Date(now).toISOString(), row.id),
    );
  }
  if (writes.length) {
    const p = c.env.DB.batch(writes).catch((e) => console.error('session touch failed', e));
    try {
      c.executionCtx.waitUntil(p);
    } catch {
      await p;
    }
  }

  return {
    id: row.id,
    orgId: row.org_id,
    teamId: row.team_id,
    role: row.role,
    fullName: row.full_name,
    username: row.username,
    platform: row.platform,
    mustChangePassword: !!row.must_change_password,
    totpEnabled: !!row.totp_enabled,
    consentedAt: row.consented_at,
    sessionId: row.sid,
    sessionKind: kind,
  };
}

export function revokeUserSessionsStmt(db: D1Database, userId: string, exceptSessionId?: string) {
  return exceptSessionId
    ? stmt(
        db,
        'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id <> ?',
        nowIso(),
        userId,
        exceptSessionId,
      )
    : stmt(
        db,
        'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
        nowIso(),
        userId,
      );
}

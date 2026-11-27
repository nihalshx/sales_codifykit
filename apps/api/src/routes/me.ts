import { Hono } from 'hono';
import { consentSchema, pushTokenSchema, type MeResponse, type PendingCall } from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth } from '../middleware/auth';
import { body, clientIp } from '../lib/http';
import { first, run, stmt } from '../lib/db';
import { forbidden, notFound } from '../lib/errors';
import { toMeUser } from './auth';
import { todayFor } from '../lib/stats';
import { ulid, nowIso } from '../lib/ids';
import { auditStmt } from '../lib/audit';

const me = new Hono<AppEnv>();

me.get('/', requireAuth({ allowIncomplete: true }), async (c) => {
  const u = c.get('user');
  const db = c.env.DB;
  const row = await first<{
    id: string;
    full_name: string;
    username: string;
    role: 'admin' | 'head' | 'exec';
    org_id: string;
    org_name: string;
    team_id: string | null;
    team_name: string | null;
    platform: 'android' | 'ios_pwa' | 'web' | null;
    must_change_password: number;
    consented_at: string | null;
    totp_enabled: number;
    unread: number;
  }>(
    db,
    `SELECT u.id, u.full_name, u.username, u.role, u.org_id, o.name AS org_name, u.team_id, t.name AS team_name,
            u.platform, u.must_change_password, u.consented_at, (u.totp_secret IS NOT NULL) AS totp_enabled,
            (SELECT COUNT(*) FROM notifications n WHERE n.user_id = u.id AND n.read_at IS NULL) AS unread
       FROM users u JOIN orgs o ON o.id = u.org_id LEFT JOIN teams t ON t.id = u.team_id WHERE u.id = ?`,
    u.id,
  );
  if (!row) throw notFound();
  const user = toMeUser(c.env, { ...row, totp_enabled: !!row.totp_enabled });
  const res: MeResponse = {
    user,
    unreadNotifications: row.unread,
    vapidPublicKey: c.env.VAPID_PUBLIC_KEY || null,
  };
  if (u.role === 'exec' && !user.mustChangePassword) {
    res.today = await todayFor(db, u);
    const p = await first<{
      id: string;
      lead_id: string;
      business_name: string;
      phone_e164: string;
      started_at: string;
      source: PendingCall['source'];
    }>(
      db,
      `SELECT c.id, c.lead_id, l.business_name, c.phone_e164, c.started_at, c.source
         FROM calls c JOIN leads l ON l.id = c.lead_id
        WHERE c.user_id = ? AND c.origin = 'app' AND c.outcome IS NULL ORDER BY c.started_at DESC LIMIT 1`,
      u.id,
    );
    res.pendingCall = p
      ? {
          id: p.id,
          leadId: p.lead_id,
          businessName: p.business_name,
          phoneE164: p.phone_e164,
          startedAt: p.started_at,
          source: p.source,
        }
      : null;
  }
  return c.json(res);
});

/** Executives accept the call-tracking notice (DPDP Act 2023) on first login. */
me.post('/consent', requireAuth({ allowIncomplete: true }), async (c) => {
  const u = c.get('user');
  if (u.role !== 'exec') throw forbidden();
  await body(c, consentSchema);
  await c.env.DB.batch([
    stmt(c.env.DB, 'UPDATE users SET consented_at = COALESCE(consented_at, ?) WHERE id = ?', nowIso(), u.id),
    auditStmt(c.env.DB, {
      orgId: u.orgId,
      actorId: u.id,
      action: 'user.consented',
      targetType: 'user',
      targetId: u.id,
      ip: clientIp(c),
    }),
  ]);
  return c.json({ ok: true });
});

me.post('/push-token', requireAuth(), async (c) => {
  const u = c.get('user');
  const input = await body(c, pushTokenSchema);
  const token = input.kind === 'expo' ? input.token : JSON.stringify(input.subscription);
  await c.env.DB.batch([
    // One device per account: keep only the newest token of each kind.
    stmt(
      c.env.DB,
      'DELETE FROM push_tokens WHERE user_id = ? AND kind = ? AND token <> ?',
      u.id,
      input.kind,
      token,
    ),
    stmt(
      c.env.DB,
      'INSERT INTO push_tokens (id, user_id, kind, token, created_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id, token) DO NOTHING',
      ulid(),
      u.id,
      input.kind,
      token,
      nowIso(),
    ),
  ]);
  return c.json({ ok: true });
});

me.delete('/push-token', requireAuth({ allowIncomplete: true }), async (c) => {
  await run(c.env.DB, 'DELETE FROM push_tokens WHERE user_id = ?', c.get('user').id);
  return c.json({ ok: true });
});

export default me;

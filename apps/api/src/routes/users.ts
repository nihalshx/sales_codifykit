import { Hono } from 'hono';
import { z } from 'zod';
import { createUserSchema, updateUserSchema, type UserRow } from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../middleware/auth';
import { body, clientIp, query } from '../lib/http';
import { all, bool, first, stmt } from '../lib/db';
import { badRequest, conflict, forbidden } from '../lib/errors';
import { canManage, scopedUser, USER_COLUMNS, type UserDb } from '../lib/scope';
import { hashPassword, tempPassword } from '../lib/crypto';
import { ulid, nowIso } from '../lib/ids';
import { auditStmt } from '../lib/audit';
import { revokeUserSessionsStmt } from '../lib/session';
import { rateLimit } from '../lib/ratelimit';

export function toUserRow(u: UserDb): UserRow {
  return {
    id: u.id,
    fullName: u.full_name,
    username: u.username,
    role: u.role,
    teamId: u.team_id,
    teamName: u.team_name,
    isActive: bool(u.is_active),
    platform: u.platform,
    deviceLabel: u.device_label,
    deviceBoundAt: u.device_bound_at,
    totpEnabled: bool(u.totp_enabled),
    mustChangePassword: bool(u.must_change_password),
    lockedUntil: u.locked_until && Date.parse(u.locked_until) > Date.now() ? u.locked_until : null,
    lastLoginAt: u.last_login_at,
    createdAt: u.created_at,
  };
}

const users = new Hono<AppEnv>();
users.use('*', requireAuth(), requireRole('admin', 'head'));

const listQuery = z.object({
  role: z.enum(['admin', 'head', 'exec']).optional(),
  teamId: z.string().max(40).optional(),
  q: z.string().trim().max(40).optional(),
  includeInactive: z.enum(['0', '1']).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

users.get('/', async (c) => {
  const me = c.get('user');
  const qp = query(c, listQuery);
  const where = ['u.org_id = ?'];
  const params: unknown[] = [me.orgId];
  if (me.role === 'head') {
    where.push('u.team_id = ?');
    params.push(me.teamId ?? '__none__');
  } else if (qp.teamId) {
    where.push(qp.teamId === 'none' ? 'u.team_id IS NULL' : 'u.team_id = ?');
    if (qp.teamId !== 'none') params.push(qp.teamId);
  }
  if (qp.role) {
    where.push('u.role = ?');
    params.push(qp.role);
  }
  if (qp.includeInactive !== '1') where.push('u.is_active = 1');
  if (qp.q) {
    where.push('(u.full_name LIKE ? OR u.username LIKE ?)');
    params.push(`%${qp.q}%`, `%${qp.q}%`);
  }
  const rows = await all<UserDb>(
    c.env.DB,
    `SELECT ${USER_COLUMNS} FROM users u LEFT JOIN teams t ON t.id = u.team_id WHERE ${where.join(' AND ')}
      ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'head' THEN 1 ELSE 2 END, u.full_name LIMIT ? OFFSET ?`,
    ...params,
    qp.limit + 1,
    qp.offset,
  );
  const items = rows.slice(0, qp.limit).map(toUserRow);
  return c.json({ items, nextOffset: rows.length > qp.limit ? qp.offset + qp.limit : null });
});

users.get('/:id', async (c) => {
  const u = await scopedUser(c.env.DB, c.get('user'), c.req.param('id'));
  return c.json(toUserRow(u));
});

users.post('/', async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  await rateLimit(db, `usercreate:${me.id}`, 60, 60 * 60);
  const input = await body(c, createUserSchema);
  let teamId = input.teamId ?? null;
  if (me.role === 'head') {
    if (input.role !== 'exec') throw forbidden('Heads can only add executives.');
    if (!me.teamId) throw forbidden('You are not in a team yet. Ask the admin to add you to one.');
    teamId = me.teamId;
  }
  if (input.role === 'admin') teamId = null;
  if (teamId) {
    const t = await first(db, 'SELECT id FROM teams WHERE id = ? AND org_id = ?', teamId, me.orgId);
    if (!t) throw badRequest('bad_team', 'That team doesn’t exist.', 'teamId');
  }
  const exists = await first(db, 'SELECT id FROM users WHERE username = ?', input.username);
  if (exists) throw conflict('username_taken', 'That username is taken. Try another.', 'username');

  const temp = tempPassword();
  const h = await hashPassword(temp);
  const id = ulid();
  await db.batch([
    stmt(
      db,
      `INSERT INTO users (id, org_id, team_id, role, full_name, username, pass_hash, pass_salt, pass_iter,
         must_change_password, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,1,?,?)`,
      id,
      me.orgId,
      teamId,
      input.role,
      input.fullName,
      input.username,
      h.hash,
      h.salt,
      h.iterations,
      me.id,
      nowIso(),
    ),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'user.created',
      targetType: 'user',
      targetId: id,
      meta: { role: input.role, username: input.username, teamId },
      ip: clientIp(c),
    }),
  ]);
  const u = await scopedUser(db, me, id);
  return c.json({ user: toUserRow(u), tempPassword: temp }, 201);
});

users.patch('/:id', async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const target = await scopedUser(db, me, c.req.param('id'));
  const input = await body(c, updateUserSchema);
  const isSelf = target.id === me.id;
  if (!isSelf && !canManage(me, target)) throw forbidden('You can’t change this account.');
  if (isSelf && (input.role || input.isActive === false || input.teamId !== undefined) && me.role !== 'admin')
    throw forbidden('You can’t change your own role, team or status.');
  if (me.role === 'head' && (input.role || input.teamId !== undefined))
    throw forbidden('Only the admin can change roles and teams.');
  if (isSelf && input.isActive === false) throw forbidden('You can’t turn off your own account.');

  const sets: string[] = [];
  const params: unknown[] = [];
  if (input.fullName) {
    sets.push('full_name = ?');
    params.push(input.fullName);
  }
  if (input.username && input.username !== target.username.toLowerCase()) {
    const ex = await first(
      db,
      'SELECT id FROM users WHERE username = ? AND id <> ?',
      input.username,
      target.id,
    );
    if (ex) throw conflict('username_taken', 'That username is taken.', 'username');
    sets.push('username = ?');
    params.push(input.username);
  }
  if (input.role && input.role !== target.role) {
    if (target.role === 'admin') {
      const admins = await first<{ n: number }>(
        db,
        "SELECT COUNT(*) AS n FROM users WHERE org_id = ? AND role = 'admin' AND is_active = 1",
        me.orgId,
      );
      if ((admins?.n ?? 0) <= 1) throw forbidden('There must be at least one admin.');
    }
    sets.push('role = ?');
    params.push(input.role);
    if (input.role === 'admin') sets.push('team_id = NULL');
  }
  if (input.teamId !== undefined && (input.role ?? target.role) !== 'admin') {
    if (input.teamId) {
      const t = await first(db, 'SELECT id FROM teams WHERE id = ? AND org_id = ?', input.teamId, me.orgId);
      if (!t) throw badRequest('bad_team', 'That team doesn’t exist.', 'teamId');
    }
    sets.push('team_id = ?');
    params.push(input.teamId);
  }
  if (input.isActive !== undefined) {
    sets.push('is_active = ?');
    params.push(input.isActive ? 1 : 0);
  }
  if (sets.length === 0) return c.json(toUserRow(target));
  const writes: D1PreparedStatement[] = [
    stmt(db, `UPDATE users SET ${sets.join(', ')} WHERE id = ?`, ...params, target.id),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action:
        input.isActive === false
          ? 'user.disabled'
          : input.isActive === true
            ? 'user.enabled'
            : 'user.updated',
      targetType: 'user',
      targetId: target.id,
      meta: input,
      ip: clientIp(c),
    }),
  ];
  if (input.isActive === false || (input.role && input.role !== target.role))
    writes.push(revokeUserSessionsStmt(db, target.id));
  // A changed team moves the person's open leads' team with them.
  if (input.teamId !== undefined && input.teamId !== target.team_id && target.role === 'exec') {
    writes.push(
      stmt(
        db,
        'UPDATE leads SET team_id = ?, updated_at = ? WHERE assigned_to = ?',
        input.teamId,
        nowIso(),
        target.id,
      ),
    );
  }
  await db.batch(writes);
  return c.json(toUserRow(await scopedUser(db, me, target.id)));
});

async function managed(
  c: { env: AppEnv['Bindings']; get: (k: 'user') => AppEnv['Variables']['user'] },
  id: string,
) {
  const me = c.get('user');
  const target = await scopedUser(c.env.DB, me, id);
  if (target.id === me.id) throw forbidden('Use your own settings for your account.');
  if (!canManage(me, target)) throw forbidden('You can’t change this account.');
  return { me, target };
}

users.post('/:id/reset-password', async (c) => {
  const { me, target } = await managed(c, c.req.param('id'));
  const db = c.env.DB;
  await rateLimit(db, `pwreset:${me.id}`, 30, 60 * 60);
  const temp = tempPassword();
  const h = await hashPassword(temp);
  await db.batch([
    stmt(
      db,
      `UPDATE users SET pass_hash = ?, pass_salt = ?, pass_iter = ?, must_change_password = 1,
         failed_logins = 0, locked_until = NULL WHERE id = ?`,
      h.hash,
      h.salt,
      h.iterations,
      target.id,
    ),
    revokeUserSessionsStmt(db, target.id),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'user.password_reset',
      targetType: 'user',
      targetId: target.id,
      ip: clientIp(c),
    }),
  ]);
  return c.json({ tempPassword: temp });
});

users.post('/:id/unlink-device', async (c) => {
  const { me, target } = await managed(c, c.req.param('id'));
  const db = c.env.DB;
  await db.batch([
    stmt(
      db,
      'UPDATE users SET device_id_hash = NULL, device_label = NULL, device_bound_at = NULL WHERE id = ?',
      target.id,
    ),
    revokeUserSessionsStmt(db, target.id),
    stmt(db, 'DELETE FROM push_tokens WHERE user_id = ?', target.id),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'user.device_unlinked',
      targetType: 'user',
      targetId: target.id,
      ip: clientIp(c),
    }),
  ]);
  return c.json({ ok: true });
});

users.post('/:id/revoke-sessions', async (c) => {
  const { me, target } = await managed(c, c.req.param('id'));
  const db = c.env.DB;
  await db.batch([
    revokeUserSessionsStmt(db, target.id),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'user.sessions_revoked',
      targetType: 'user',
      targetId: target.id,
      ip: clientIp(c),
    }),
  ]);
  return c.json({ ok: true });
});

users.post('/:id/reset-2fa', requireRole('admin'), async (c) => {
  const { me, target } = await managed(c, c.req.param('id'));
  const db = c.env.DB;
  await db.batch([
    stmt(
      db,
      'UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last_counter = NULL WHERE id = ?',
      target.id,
    ),
    revokeUserSessionsStmt(db, target.id),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'user.totp_reset',
      targetType: 'user',
      targetId: target.id,
      ip: clientIp(c),
    }),
  ]);
  return c.json({ ok: true });
});

export default users;

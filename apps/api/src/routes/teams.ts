import { Hono } from 'hono';
import { teamPatchSchema, teamSchema, type TeamRow } from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../middleware/auth';
import { body, clientIp } from '../lib/http';
import { all, first, stmt } from '../lib/db';
import { badRequest, conflict, notFound } from '../lib/errors';
import { ulid, nowIso } from '../lib/ids';
import { auditStmt } from '../lib/audit';

const teams = new Hono<AppEnv>();
teams.use('*', requireAuth(), requireRole('admin', 'head'));

const TEAM_SQL = `SELECT t.id, t.name, t.head_user_id, h.full_name AS head_name,
  (SELECT COUNT(*) FROM users m WHERE m.team_id = t.id AND m.is_active = 1) AS members
  FROM teams t LEFT JOIN users h ON h.id = t.head_user_id`;

const toTeam = (r: {
  id: string;
  name: string;
  head_user_id: string | null;
  head_name: string | null;
  members: number;
}): TeamRow => ({
  id: r.id,
  name: r.name,
  headUserId: r.head_user_id,
  headName: r.head_name,
  members: r.members,
});

teams.get('/', async (c) => {
  const me = c.get('user');
  const rows =
    me.role === 'admin'
      ? await all<Parameters<typeof toTeam>[0]>(
          c.env.DB,
          `${TEAM_SQL} WHERE t.org_id = ? ORDER BY t.name LIMIT 200`,
          me.orgId,
        )
      : await all<Parameters<typeof toTeam>[0]>(
          c.env.DB,
          `${TEAM_SQL} WHERE t.org_id = ? AND t.id = ?`,
          me.orgId,
          me.teamId ?? '__none__',
        );
  return c.json({ items: rows.map(toTeam) });
});

async function checkHead(db: D1Database, orgId: string, headUserId: string | null | undefined) {
  if (!headUserId) return;
  const h = await first<{ role: string }>(
    db,
    'SELECT role FROM users WHERE id = ? AND org_id = ? AND is_active = 1',
    headUserId,
    orgId,
  );
  if (!h) throw badRequest('bad_head', 'That person doesn’t exist.', 'headUserId');
  if (h.role !== 'head')
    throw badRequest('not_head', 'Only a Head can lead a team. Change their role first.', 'headUserId');
}

teams.post('/', requireRole('admin'), async (c) => {
  const me = c.get('user');
  const input = await body(c, teamSchema);
  const db = c.env.DB;
  const dup = await first(
    db,
    'SELECT id FROM teams WHERE org_id = ? AND name = ? COLLATE NOCASE',
    me.orgId,
    input.name,
  );
  if (dup) throw conflict('team_exists', 'A team with that name already exists.', 'name');
  await checkHead(db, me.orgId, input.headUserId);
  const id = ulid();
  const writes = [
    stmt(
      db,
      'INSERT INTO teams (id, org_id, name, head_user_id, created_at) VALUES (?,?,?,?,?)',
      id,
      me.orgId,
      input.name,
      input.headUserId ?? null,
      nowIso(),
    ),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'team.created',
      targetType: 'team',
      targetId: id,
      meta: input,
      ip: clientIp(c),
    }),
  ];
  if (input.headUserId)
    writes.push(stmt(db, 'UPDATE users SET team_id = ? WHERE id = ?', id, input.headUserId));
  await db.batch(writes);
  const row = await first<Parameters<typeof toTeam>[0]>(db, `${TEAM_SQL} WHERE t.id = ?`, id);
  return c.json(toTeam(row!), 201);
});

teams.patch('/:id', requireRole('admin'), async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const id = c.req.param('id');
  const team = await first<{ id: string; head_user_id: string | null }>(
    db,
    'SELECT id, head_user_id FROM teams WHERE id = ? AND org_id = ?',
    id,
    me.orgId,
  );
  if (!team) throw notFound('Team not found.');
  const input = await body(c, teamPatchSchema);
  await checkHead(db, me.orgId, input.headUserId);
  const writes: D1PreparedStatement[] = [];
  if (input.name) writes.push(stmt(db, 'UPDATE teams SET name = ? WHERE id = ?', input.name, id));
  if (input.headUserId !== undefined) {
    writes.push(stmt(db, 'UPDATE teams SET head_user_id = ? WHERE id = ?', input.headUserId ?? null, id));
    if (input.headUserId)
      writes.push(stmt(db, 'UPDATE users SET team_id = ? WHERE id = ?', id, input.headUserId));
  }
  writes.push(
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'team.updated',
      targetType: 'team',
      targetId: id,
      meta: input,
      ip: clientIp(c),
    }),
  );
  await db.batch(writes);
  const row = await first<Parameters<typeof toTeam>[0]>(db, `${TEAM_SQL} WHERE t.id = ?`, id);
  return c.json(toTeam(row!));
});

teams.delete('/:id', requireRole('admin'), async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const id = c.req.param('id');
  const row = await first<{ members: number }>(
    db,
    'SELECT (SELECT COUNT(*) FROM users WHERE team_id = t.id) AS members FROM teams t WHERE t.id = ? AND t.org_id = ?',
    id,
    me.orgId,
  );
  if (!row) throw notFound('Team not found.');
  if (row.members > 0) throw conflict('team_not_empty', 'Move everyone out of this team before deleting it.');
  await db.batch([
    stmt(db, 'DELETE FROM teams WHERE id = ?', id),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'team.deleted',
      targetType: 'team',
      targetId: id,
      ip: clientIp(c),
    }),
  ]);
  return c.json({ ok: true });
});

export default teams;

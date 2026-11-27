import { Hono } from 'hono';
import { z } from 'zod';
import {
  assignSchema,
  idSchema,
  leadListQuerySchema,
  leadPatchSchema,
  normalizePhone,
  OPEN_STATUSES,
  planByField,
  planEven,
  planWeighted,
  unassignSchema,
  LEAD_STATUSES,
  type CallRow,
  type FollowUpItem,
  type LeadCounts,
  type LeadDetail,
  type LeadListResponse,
  type LeadStatus,
} from '@ck/shared';
import type { AppEnv, AuthUser } from '../env';
import { requireAuth, requireRole } from '../middleware/auth';
import { body, clientIp, query } from '../lib/http';
import { all, first, parseJson, stmt } from '../lib/db';
import { badRequest, conflict, forbidden } from '../lib/errors';
import { ulid, nowIso } from '../lib/ids';
import { auditStmt } from '../lib/audit';
import { leadScope, render, scopedLead, toListItem, type LeadDb } from '../lib/leads';
import { rateLimit } from '../lib/ratelimit';
import { background, notificationStmt, pushNotifications, type NewNotification } from '../lib/notify';

const leads = new Hono<AppEnv>();
leads.use('*', requireAuth());

const LIST_COLS = `l.id, l.org_id, l.team_id, l.business_name, l.category, l.area, l.phone_e164, l.phone_type, l.whatsapp_e164,
  l.score, l.problems, l.whatsapp_text_template, l.status, l.attempts, l.assigned_to, l.next_follow_up_at,
  l.last_called_at, l.updated_at, l.created_at, u.full_name AS assignee_name`;

function encodeCursor(v: unknown[]): string {
  return btoa(JSON.stringify(v)).replace(/=+$/, '');
}
function decodeCursor(s: string): unknown[] | null {
  try {
    const v = JSON.parse(atob(s));
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

function filters(me: AuthUser, qp: z.infer<typeof leadListQuerySchema>) {
  const s = leadScope(me);
  const where = [s.sql];
  const params: unknown[] = [...s.params];
  if (qp.status) {
    const wanted = qp.status
      .split(',')
      .flatMap((x) => (x === 'open' ? [...OPEN_STATUSES] : [x]))
      .filter((x): x is LeadStatus => (LEAD_STATUSES as readonly string[]).includes(x));
    if (wanted.length) {
      where.push(`l.status IN (${wanted.map(() => '?').join(',')})`);
      params.push(...wanted);
    }
  }
  if (qp.assignee && me.role !== 'exec') {
    if (qp.assignee === 'none') where.push('l.assigned_to IS NULL');
    else {
      where.push('l.assigned_to = ?');
      params.push(qp.assignee);
    }
  }
  if (qp.teamId && me.role === 'admin') {
    where.push('l.team_id = ?');
    params.push(qp.teamId);
  }
  if (qp.q) {
    const digits = qp.q.replace(/\D/g, '');
    const like = `%${qp.q}%`;
    where.push(
      `(l.business_name LIKE ? OR l.area LIKE ? OR l.category LIKE ?${digits.length >= 4 ? ' OR l.phone_e164 LIKE ?' : ''})`,
    );
    params.push(like, like, like);
    if (digits.length >= 4) params.push(`%${digits}%`);
  }
  if (qp.area) {
    where.push('l.area = ?');
    params.push(qp.area);
  }
  if (qp.category) {
    where.push('l.category = ?');
    params.push(qp.category);
  }
  if (qp.minScore != null) {
    where.push('l.score >= ?');
    params.push(qp.minScore);
  }
  return { where, params };
}

leads.get('/', async (c) => {
  const me = c.get('user');
  const qp = query(c, leadListQuerySchema);
  const f = filters(me, qp);
  const order =
    qp.sort === 'recent'
      ? {
          by: 'l.updated_at DESC, l.id DESC',
          key: (r: LeadDb) => [r.updated_at, r.id],
          cmp: '(l.updated_at < ? OR (l.updated_at = ? AND l.id < ?))',
        }
      : qp.sort === 'name'
        ? {
            by: 'l.business_name ASC, l.id ASC',
            key: (r: LeadDb) => [r.business_name, r.id],
            cmp: '(l.business_name > ? OR (l.business_name = ? AND l.id > ?))',
          }
        : {
            by: 'l.score DESC, l.id DESC',
            key: (r: LeadDb) => [r.score, r.id],
            cmp: '(l.score < ? OR (l.score = ? AND l.id < ?))',
          };
  const cur = qp.cursor ? decodeCursor(qp.cursor) : null;
  let sql = f.where.join(' AND ');
  const params = f.params;
  if (cur && cur.length === 2) {
    sql += ` AND ${order.cmp}`;
    params.push(cur[0], cur[0], cur[1]);
  }
  const rows = await all<LeadDb>(
    c.env.DB,
    `SELECT ${LIST_COLS} FROM leads l LEFT JOIN users u ON u.id = l.assigned_to WHERE ${sql} ORDER BY ${order.by} LIMIT ?`,
    ...params,
    qp.limit + 1,
  );
  const page = rows.slice(0, qp.limit);
  const res: LeadListResponse = {
    items: page.map((r) => toListItem(r, me.role === 'exec' ? me.fullName : undefined)),
    nextCursor: rows.length > qp.limit ? encodeCursor(order.key(page[page.length - 1]!)) : null,
  };
  return c.json(res);
});

leads.get('/counts', async (c) => {
  const me = c.get('user');
  const qp = query(
    c,
    leadListQuerySchema
      .pick({ assignee: true, teamId: true, q: true, area: true, category: true, minScore: true })
      .extend({ limit: z.any().optional(), sort: z.any().optional() }),
  );
  const f = filters(me, { ...qp, limit: 1, sort: 'score' } as z.infer<typeof leadListQuerySchema>);
  const p = { sql: f.where.join(' AND '), params: f.params };
  const rows = await all<{ status: LeadStatus; n: number; hot: number; contacted: number }>(
    c.env.DB,
    `SELECT l.status, COUNT(*) AS n, SUM(CASE WHEN l.score >= 50 THEN 1 ELSE 0 END) AS hot,
            SUM(CASE WHEN l.attempts > 0 OR l.status <> 'new' THEN 1 ELSE 0 END) AS contacted
       FROM leads l WHERE ${p.sql} GROUP BY l.status`,
    ...p.params,
  );
  const byStatus = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0])) as Record<LeadStatus, number>;
  let all_ = 0;
  let hot = 0;
  let contacted = 0;
  for (const r of rows) {
    byStatus[r.status] = r.n;
    all_ += r.n;
    if (OPEN_STATUSES.includes(r.status)) hot += r.hot;
    contacted += r.contacted;
  }
  const open = OPEN_STATUSES.reduce((a, s) => a + byStatus[s], 0);
  const res: LeadCounts = {
    all: all_,
    open,
    hot,
    winRate: contacted ? Math.round((byStatus.won / contacted) * 100) : 0,
    byStatus,
  };
  return c.json(res);
});

/** Executives: phone numbers of their assigned leads, so the Android app can match its call log. */
leads.get('/numbers', async (c) => {
  const me = c.get('user');
  if (me.role !== 'exec') throw forbidden();
  const rows = await all<{ phone_e164: string }>(
    c.env.DB,
    'SELECT phone_e164 FROM leads WHERE assigned_to = ? LIMIT 5000',
    me.id,
  );
  return c.json({ numbers: rows.map((r) => r.phone_e164) });
});

leads.get('/facets', requireRole('admin', 'head'), async (c) => {
  const me = c.get('user');
  const s = leadScope(me);
  const [areas, cats] = await c.env.DB.batch([
    stmt(
      c.env.DB,
      `SELECT l.area AS v, COUNT(*) AS n FROM leads l WHERE ${s.sql} AND l.area IS NOT NULL GROUP BY l.area ORDER BY n DESC LIMIT 100`,
      ...s.params,
    ),
    stmt(
      c.env.DB,
      `SELECT l.category AS v, COUNT(*) AS n FROM leads l WHERE ${s.sql} AND l.category IS NOT NULL GROUP BY l.category ORDER BY n DESC LIMIT 100`,
      ...s.params,
    ),
  ]);
  return c.json({ areas: areas!.results, categories: cats!.results });
});

leads.get('/:id', async (c) => {
  const me = c.get('user');
  const id = idSchema.parse(c.req.param('id'));
  const l = await scopedLead(c.env.DB, me, id);
  const [calls, fu, imp] = await c.env.DB.batch([
    stmt(
      c.env.DB,
      `SELECT c.id, c.user_id, u.full_name AS user_name, c.started_at, c.duration_sec, c.source, c.outcome, c.reason,
              c.notes, c.follow_up_at, c.flagged
         FROM calls c LEFT JOIN users u ON u.id = c.user_id WHERE c.lead_id = ? ORDER BY c.started_at DESC LIMIT 50`,
      id,
    ),
    stmt(
      c.env.DB,
      `SELECT f.id, f.user_id, f.due_at, f.kind, f.note FROM follow_ups f WHERE f.lead_id = ? AND f.done_at IS NULL ORDER BY f.due_at LIMIT 1`,
      id,
    ),
    stmt(c.env.DB, 'SELECT file_name FROM imports WHERE id = ?', l.import_id ?? ''),
  ]);
  const execName = l.assignee_name ?? (me.role === 'exec' ? me.fullName : null);
  const f = fu!.results[0] as
    | { id: string; user_id: string; due_at: string; kind: FollowUpItem['kind']; note: string | null }
    | undefined;
  const detail: LeadDetail = {
    ...toListItem(l, me.role === 'exec' ? me.fullName : undefined),
    email: l.email,
    website: l.website,
    instagram: l.instagram,
    facebook: l.facebook,
    mapsUrl: l.maps_url,
    whatsappE164: l.whatsapp_e164,
    problems: parseJson<string[]>(l.problems, []),
    services: parseJson<string[]>(l.services, []),
    openingLine: render(l.opening_line_template, execName),
    whatsappText: render(l.whatsapp_text_template, execName),
    notes: l.notes,
    extra: parseJson<Record<string, string>>(l.extra_json, {}),
    importFileName: (imp!.results[0] as { file_name: string } | undefined)?.file_name ?? null,
    createdAt: l.created_at,
    calls: (calls!.results as Array<Record<string, unknown>>).map((r): CallRow => ({
      id: r.id as string,
      userId: r.user_id as string,
      userName: (r.user_name as string) ?? null,
      startedAt: r.started_at as string,
      durationSec: r.duration_sec as number,
      source: r.source as CallRow['source'],
      outcome: (r.outcome as CallRow['outcome']) ?? null,
      reason: (r.reason as string) ?? null,
      notes: (r.notes as string) ?? null,
      followUpAt: (r.follow_up_at as string) ?? null,
      flagged: (r.flagged as string) ?? null,
    })),
    openFollowUp: f
      ? {
          id: f.id,
          leadId: l.id,
          businessName: l.business_name,
          phoneE164: l.phone_e164,
          status: l.status,
          userId: f.user_id,
          userName: l.assignee_name ?? null,
          dueAt: f.due_at,
          kind: f.kind,
          note: f.note,
          attempts: l.attempts,
          missed: Date.parse(f.due_at) < Date.now() - 15 * 60_000,
        }
      : null,
  };
  return c.json(detail);
});

leads.patch('/:id', async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const id = idSchema.parse(c.req.param('id'));
  const l = await scopedLead(db, me, id);
  const input = await body(c, leadPatchSchema);
  if (me.role === 'exec') {
    const keys = Object.keys(input);
    if (keys.some((k) => k !== 'notes')) throw forbidden('You can only edit notes.');
  }
  const map: Record<string, string> = {
    businessName: 'business_name',
    category: 'category',
    area: 'area',
    email: 'email',
    website: 'website',
    instagram: 'instagram',
    facebook: 'facebook',
    mapsUrl: 'maps_url',
    score: 'score',
    status: 'status',
    notes: 'notes',
    openingLine: 'opening_line_template',
  };
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const [k, col] of Object.entries(map)) {
    const v = (input as Record<string, unknown>)[k];
    if (v !== undefined) {
      sets.push(`${col} = ?`);
      params.push(v === '' ? null : v);
    }
  }
  if (input.phone !== undefined) {
    const p = normalizePhone(input.phone);
    if (!p) throw badRequest('bad_phone', 'That phone number isn’t valid.', 'phone');
    if (p.e164 !== l.phone_e164) {
      const dup = await first(
        db,
        'SELECT id FROM leads WHERE org_id = ? AND phone_e164 = ? AND id <> ?',
        me.orgId,
        p.e164,
        id,
      );
      if (dup) throw conflict('duplicate_phone', 'Another lead already has this number.', 'phone');
      sets.push('phone_e164 = ?', 'phone_raw = ?', 'phone_type = ?');
      params.push(p.e164, input.phone, p.type === 'landline' ? 'Landline' : 'Mobile');
      if (l.whatsapp_e164 === l.phone_e164 || !l.whatsapp_e164) {
        sets.push('whatsapp_e164 = ?');
        params.push(p.type === 'landline' ? null : p.e164);
      }
    }
  }
  if (!sets.length) return c.json(toListItem(l));
  sets.push('updated_at = ?');
  params.push(nowIso());
  await db.batch([
    stmt(db, `UPDATE leads SET ${sets.join(', ')} WHERE id = ?`, ...params, id),
    ...(me.role !== 'exec'
      ? [
          auditStmt(db, {
            orgId: me.orgId,
            actorId: me.id,
            action: 'lead.updated',
            targetType: 'lead',
            targetId: id,
            meta: input,
            ip: clientIp(c),
          }),
        ]
      : []),
  ]);
  return c.json(toListItem(await scopedLead(db, me, id)));
});

/** Loads leads the caller may (re)assign. Heads: their team's leads only. */
async function loadAssignable(db: D1Database, me: AppEnv['Variables']['user'], ids: string[]) {
  const s = leadScope(me);
  return all<{
    id: string;
    score: number;
    area: string | null;
    category: string | null;
    status: LeadStatus;
    assigned_to: string | null;
    next_follow_up_at: string | null;
  }>(
    db,
    `SELECT l.id, l.score, l.area, l.category, l.status, l.assigned_to, l.next_follow_up_at FROM leads l
      WHERE ${s.sql} AND l.id IN (SELECT value FROM json_each(?))`,
    ...s.params,
    JSON.stringify(ids),
  );
}

leads.post('/assign', requireRole('admin', 'head'), async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  await rateLimit(db, `assign:${me.id}`, 120, 10 * 60);
  const input = await body(c, assignSchema);
  const rows = await loadAssignable(db, me, input.leadIds);
  if (rows.length !== new Set(input.leadIds).size)
    throw badRequest('bad_leads', 'Some leads were not found. Refresh and try again.');

  const userIds = [
    ...new Set([...input.userIds, ...Object.values(input.mapping ?? {}), ...Object.keys(input.counts ?? {})]),
  ];
  if (!userIds.length) throw badRequest('no_execs', 'Pick at least one executive.');
  if (userIds.length > 40) throw badRequest('too_many_execs', 'Assign to at most 40 executives at a time.');
  const execs = await all<{ id: string; team_id: string | null; full_name: string }>(
    db,
    `SELECT id, team_id, full_name FROM users WHERE org_id = ? AND role = 'exec' AND is_active = 1
      AND id IN (SELECT value FROM json_each(?)) ${me.role === 'head' ? 'AND team_id = ?' : ''}`,
    me.orgId,
    JSON.stringify(userIds),
    ...(me.role === 'head' ? [me.teamId] : []),
  );
  if (execs.length !== userIds.length)
    throw badRequest('bad_assignee', 'One of the chosen executives can’t receive leads.');
  const team = new Map(execs.map((e) => [e.id, e.team_id]));

  const pool = rows.map((r) => ({ key: r.id, score: r.score, area: r.area, category: r.category }));
  const plan =
    input.mode === 'single'
      ? new Map(rows.map((r) => [r.id, input.userIds[0]!]))
      : input.mode === 'even'
        ? planEven(pool, input.userIds)
        : input.mode === 'manual'
          ? planWeighted(pool, input.counts ?? {}, input.userIds.length ? input.userIds : undefined)
          : planByField(pool, input.field ?? 'area', input.mapping ?? {});

  const byUser = new Map<string, string[]>();
  for (const [leadId, userId] of plan) {
    const cur = rows.find((r) => r.id === leadId);
    if (cur?.assigned_to === userId) continue; // already theirs
    byUser.set(userId, [...(byUser.get(userId) ?? []), leadId]);
  }
  const now = nowIso();
  const writes: D1PreparedStatement[] = [];
  const notes: NewNotification[] = [];
  for (const [userId, ids] of byUser) {
    const j = JSON.stringify(ids);
    writes.push(
      stmt(
        db,
        `UPDATE leads SET assigned_to = ?, team_id = ?, assigned_by = ?, assigned_at = ?, updated_at = ?
          WHERE id IN (SELECT value FROM json_each(?))`,
        userId,
        team.get(userId) ?? null,
        me.id,
        now,
        now,
        j,
      ),
      // open follow-ups move with the lead
      stmt(
        db,
        'UPDATE follow_ups SET user_id = ?, team_id = ? WHERE done_at IS NULL AND lead_id IN (SELECT value FROM json_each(?))',
        userId,
        team.get(userId) ?? null,
        j,
      ),
    );
    // follow-up dates from the file become reminders once someone owns the lead
    const needFu = rows.filter(
      (r) => ids.includes(r.id) && r.next_follow_up_at && !r.assigned_to && OPEN_STATUSES.includes(r.status),
    );
    if (needFu.length) {
      writes.push(
        stmt(
          db,
          `INSERT INTO follow_ups (id, org_id, team_id, lead_id, user_id, due_at, kind, created_at)
           SELECT json_extract(value,'$.id'), ?, ?, json_extract(value,'$.lead'), ?, json_extract(value,'$.due'), json_extract(value,'$.kind'), ?
             FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM follow_ups f WHERE f.lead_id = json_extract(value,'$.lead') AND f.done_at IS NULL)`,
          me.orgId,
          team.get(userId) ?? null,
          userId,
          now,
          JSON.stringify(
            needFu.map((r) => ({
              id: ulid(),
              lead: r.id,
              due: r.next_follow_up_at,
              kind:
                r.status === 'interested'
                  ? 'interested'
                  : r.status === 'meeting'
                    ? 'meeting'
                    : r.status === 'no_answer'
                      ? 'retry'
                      : 'call_back',
            })),
          ),
        ),
      );
    }
    if (input.notify) {
      notes.push({
        orgId: me.orgId,
        userId,
        type: 'new_leads',
        title: `${ids.length} new lead${ids.length === 1 ? '' : 's'} for you`,
        body: 'Open the app to see your call list.',
      });
    }
  }
  writes.push(
    ...notes.map((n) => notificationStmt(db, n)),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'leads.assigned',
      targetType: 'lead',
      meta: { mode: input.mode, counts: Object.fromEntries([...byUser].map(([u, ids]) => [u, ids.length])) },
      ip: clientIp(c),
    }),
  );
  await db.batch(writes);
  background(c, pushNotifications(c.env, notes));
  return c.json({
    assigned: Object.fromEntries([...byUser].map(([u, ids]) => [u, ids.length])),
    unassigned: rows.length - plan.size,
  });
});

leads.post('/unassign', requireRole('admin', 'head'), async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const { leadIds } = await body(c, unassignSchema);
  const rows = await loadAssignable(db, me, leadIds);
  const ids = JSON.stringify(rows.map((r) => r.id));
  await db.batch([
    stmt(
      db,
      `UPDATE leads SET assigned_to = NULL, assigned_at = NULL, updated_at = ?,
         next_follow_up_at = COALESCE((SELECT MIN(due_at) FROM follow_ups f WHERE f.lead_id = leads.id AND f.done_at IS NULL), next_follow_up_at)
       WHERE id IN (SELECT value FROM json_each(?))`,
      nowIso(),
      ids,
    ),
    stmt(
      db,
      'DELETE FROM follow_ups WHERE done_at IS NULL AND lead_id IN (SELECT value FROM json_each(?))',
      ids,
    ),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'leads.unassigned',
      targetType: 'lead',
      meta: { count: rows.length },
      ip: clientIp(c),
    }),
  ]);
  return c.json({ unassigned: rows.length });
});

/** Deletes leads that have never been called (call history is kept for reports). */
leads.post('/delete', requireRole('admin', 'head'), async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const { leadIds } = await body(c, unassignSchema);
  const rows = await loadAssignable(db, me, leadIds);
  const called = await all<{ lead_id: string }>(
    db,
    'SELECT DISTINCT lead_id FROM calls WHERE lead_id IN (SELECT value FROM json_each(?))',
    JSON.stringify(rows.map((r) => r.id)),
  );
  const keep = new Set(called.map((r) => r.lead_id));
  const del = rows.filter((r) => !keep.has(r.id)).map((r) => r.id);
  if (del.length) {
    const j = JSON.stringify(del);
    await db.batch([
      stmt(db, 'DELETE FROM follow_ups WHERE lead_id IN (SELECT value FROM json_each(?))', j),
      stmt(db, 'DELETE FROM leads WHERE id IN (SELECT value FROM json_each(?))', j),
      auditStmt(db, {
        orgId: me.orgId,
        actorId: me.id,
        action: 'leads.deleted',
        targetType: 'lead',
        meta: { count: del.length },
        ip: clientIp(c),
      }),
    ]);
  }
  return c.json({ deleted: del.length, keptWithCalls: keep.size });
});

export default leads;

import { Hono } from 'hono';
import { z } from 'zod';
import {
  addDays,
  followUpCreateSchema,
  followUpPatchSchema,
  idSchema,
  istDay,
  istDayEndUtc,
  istDayStartUtc,
  RULES,
  type FollowUpItem,
  type FollowUpsResponse,
} from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth } from '../middleware/auth';
import { body, query } from '../lib/http';
import { all, first, stmt } from '../lib/db';
import { badRequest, notFound } from '../lib/errors';
import { ulid, nowIso } from '../lib/ids';
import { scopedLead } from '../lib/leads';

const followups = new Hono<AppEnv>();
followups.use('*', requireAuth());

type FuRow = {
  id: string;
  lead_id: string;
  business_name: string;
  phone_e164: string;
  status: FollowUpItem['status'];
  user_id: string;
  user_name: string | null;
  due_at: string;
  kind: FollowUpItem['kind'];
  note: string | null;
  attempts: number;
};

const toItem = (r: FuRow, now: number): FollowUpItem => ({
  id: r.id,
  leadId: r.lead_id,
  businessName: r.business_name,
  phoneE164: r.phone_e164,
  status: r.status,
  userId: r.user_id,
  userName: r.user_name,
  dueAt: r.due_at,
  kind: r.kind,
  note: r.note,
  attempts: r.attempts,
  missed: Date.parse(r.due_at) < now - RULES.missedAfterMin * 60_000,
});

/** Missed (15+ min overdue), today, upcoming (next 14 days) and a 7-day strip. */
followups.get('/', async (c) => {
  const me = c.get('user');
  const qp = query(
    c,
    z.object({ userId: z.string().max(40).optional(), teamId: z.string().max(40).optional() }),
  );
  const now = Date.now();
  const today = istDay(now);
  const where = ['f.done_at IS NULL', 'f.org_id = ?'];
  const params: unknown[] = [me.orgId];
  if (me.role === 'exec') {
    where.push('f.user_id = ?');
    params.push(me.id);
  } else {
    if (me.role === 'head') {
      where.push('f.team_id = ?');
      params.push(me.teamId ?? '__none__');
    } else if (qp.teamId) {
      where.push('f.team_id = ?');
      params.push(qp.teamId);
    }
    if (qp.userId) {
      where.push('f.user_id = ?');
      params.push(qp.userId);
    }
  }
  const horizon = istDayEndUtc(addDays(today, 14)).toISOString();
  const rows = await all<FuRow>(
    c.env.DB,
    `SELECT f.id, f.lead_id, l.business_name, l.phone_e164, l.status, f.user_id, u.full_name AS user_name, f.due_at, f.kind,
            f.note, l.attempts
       FROM follow_ups f JOIN leads l ON l.id = f.lead_id LEFT JOIN users u ON u.id = f.user_id
      WHERE ${where.join(' AND ')} AND f.due_at < ? ORDER BY f.due_at LIMIT 300`,
    ...params,
    horizon,
  );
  const startToday = istDayStartUtc(today).getTime();
  const endToday = istDayEndUtc(today).getTime();
  const res: FollowUpsResponse = { missed: [], today: [], upcoming: [], week: [] };
  for (const r of rows) {
    const it = toItem(r, now);
    const t = Date.parse(r.due_at);
    if (it.missed) res.missed.push(it);
    else if (t >= startToday && t < endToday) res.today.push(it);
    else if (t >= endToday) res.upcoming.push(it);
    else res.today.push(it); // due earlier today, not yet 15 min late
  }
  res.missed.reverse(); // most recent miss first
  for (let i = -1; i < 6; i++) {
    const d = addDays(today, i);
    const s = istDayStartUtc(d).getTime();
    const e = istDayEndUtc(d).getTime();
    const inDay = rows.filter((r) => Date.parse(r.due_at) >= s && Date.parse(r.due_at) < e);
    res.week.push({ day: d, count: inDay.length, missed: inDay.filter((r) => toItem(r, now).missed).length });
  }
  return c.json(res);
});

async function scopedFollowUp(db: D1Database, me: AppEnv['Variables']['user'], id: string) {
  const f = await first<{ id: string; lead_id: string; user_id: string; team_id: string | null }>(
    db,
    'SELECT id, lead_id, user_id, team_id FROM follow_ups WHERE id = ? AND org_id = ? AND done_at IS NULL',
    id,
    me.orgId,
  );
  if (!f) throw notFound('Follow-up not found.');
  if (me.role === 'exec' && f.user_id !== me.id) throw notFound('Follow-up not found.');
  if (me.role === 'head' && f.team_id !== me.teamId) throw notFound('Follow-up not found.');
  return f;
}

const refreshNext = (db: D1Database, leadId: string) =>
  stmt(
    db,
    'UPDATE leads SET next_follow_up_at = (SELECT MIN(due_at) FROM follow_ups WHERE lead_id = ?1 AND done_at IS NULL), updated_at = ?2 WHERE id = ?1',
    leadId,
    nowIso(),
  );

followups.post('/:id/done', async (c) => {
  const me = c.get('user');
  const f = await scopedFollowUp(c.env.DB, me, idSchema.parse(c.req.param('id')));
  await c.env.DB.batch([
    stmt(c.env.DB, 'UPDATE follow_ups SET done_at = ? WHERE id = ?', nowIso(), f.id),
    refreshNext(c.env.DB, f.lead_id),
  ]);
  return c.json({ ok: true });
});

followups.patch('/:id', async (c) => {
  const me = c.get('user');
  const f = await scopedFollowUp(c.env.DB, me, idSchema.parse(c.req.param('id')));
  const { dueAt } = await body(c, followUpPatchSchema);
  const t = Date.parse(dueAt);
  if (t < Date.now() - 5 * 60_000)
    throw badRequest('follow_up_in_past', 'Pick a time in the future.', 'dueAt');
  await c.env.DB.batch([
    stmt(
      c.env.DB,
      'UPDATE follow_ups SET due_at = ?, reminded_at = NULL, missed_notified_at = NULL WHERE id = ?',
      new Date(t).toISOString(),
      f.id,
    ),
    refreshNext(c.env.DB, f.lead_id),
  ]);
  return c.json({ ok: true });
});

/** Executives schedule a reminder from the lead page. One open follow-up per lead. */
followups.post('/', async (c) => {
  const me = c.get('user');
  const input = await body(c, followUpCreateSchema);
  const lead = await scopedLead(c.env.DB, me, input.leadId);
  if (!lead.assigned_to) throw badRequest('unassigned', 'Assign this lead to someone first.');
  const t = Date.parse(input.dueAt);
  if (t < Date.now() - 5 * 60_000)
    throw badRequest('follow_up_in_past', 'Pick a time in the future.', 'dueAt');
  if (t > Date.now() + RULES.maxFollowUpDays * 86_400_000)
    throw badRequest('follow_up_too_far', 'Pick a date within 6 months.', 'dueAt');
  const id = ulid();
  const now = nowIso();
  await c.env.DB.batch([
    stmt(c.env.DB, 'UPDATE follow_ups SET done_at = ? WHERE lead_id = ? AND done_at IS NULL', now, lead.id),
    stmt(
      c.env.DB,
      'INSERT INTO follow_ups (id, org_id, team_id, lead_id, user_id, due_at, kind, created_at) VALUES (?,?,?,?,?,?,?,?)',
      id,
      me.orgId,
      lead.team_id,
      lead.id,
      lead.assigned_to,
      new Date(t).toISOString(),
      input.kind,
      now,
    ),
    refreshNext(c.env.DB, lead.id),
  ]);
  return c.json({ id }, 201);
});

export default followups;

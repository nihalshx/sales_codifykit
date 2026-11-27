import { Hono } from 'hono';
import { z } from 'zod';
import {
  fmtDuration,
  fmtShortDate,
  fmtTime,
  OUTCOME_LABEL,
  REASON_LABEL,
  reportQuerySchema,
  type FlagItem,
  type NotInterestedReason,
  type Outcome,
  type ReportsResponse,
} from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../middleware/auth';
import { query } from '../lib/http';
import { all, parseJson, stmt } from '../lib/db';
import { badRequest } from '../lib/errors';
import { rateLimit } from '../lib/ratelimit';

const reports = new Hono<AppEnv>();
reports.use('*', requireAuth(), requireRole('admin', 'head'));

function scope(c: { get: (k: 'user') => AppEnv['Variables']['user'] }, teamId?: string) {
  const me = c.get('user');
  const t = me.role === 'head' ? (me.teamId ?? '__none__') : (teamId ?? null);
  return { me, t, f: (a: string) => (t ? ` AND ${a}.team_id = ?` : ''), p: t ? [t] : [] };
}

function range(from: string, to: string) {
  if (from > to) throw badRequest('bad_range', 'The start date is after the end date.');
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (days > 366) throw badRequest('bad_range', 'Pick a range of a year or less.');
}

reports.get('/', async (c) => {
  const qp = query(c, reportQuerySchema);
  range(qp.from, qp.to);
  const { me, f, p } = scope(c, qp.teamId);
  const db = c.env.DB;
  const base = `c.org_id = ? AND c.day_ist BETWEEN ? AND ?`;
  const bp = [me.orgId, qp.from, qp.to, ...p];
  const [hours, reasons, services, board, hits, funnel, days] = await db.batch([
    stmt(
      db,
      `SELECT CAST(strftime('%H', started_at, '+330 minutes') AS INTEGER) AS hour, COUNT(*) AS calls,
              SUM(CASE WHEN duration_sec > 0 THEN 1 ELSE 0 END) AS connected
         FROM calls c WHERE ${base}${f('c')} GROUP BY hour ORDER BY hour`,
      ...bp,
    ),
    stmt(
      db,
      `SELECT COALESCE(reason, 'other') AS reason, COUNT(*) AS count FROM calls c WHERE ${base}${f('c')} AND outcome = 'not_interested' GROUP BY reason ORDER BY count DESC`,
      ...bp,
    ),
    stmt(
      db,
      `SELECT j.value AS service, COUNT(DISTINCT l.id) AS count
         FROM calls c JOIN leads l ON l.id = c.lead_id, json_each(l.services) j
        WHERE ${base}${f('c')} AND c.outcome IN ('interested','meeting','won')
        GROUP BY j.value ORDER BY count DESC LIMIT 12`,
      ...bp,
    ),
    stmt(
      db,
      `SELECT u.id AS user_id, u.full_name, COUNT(c.id) AS calls,
              COALESCE(SUM(CASE WHEN c.duration_sec > 0 THEN 1 ELSE 0 END), 0) AS connected,
              COALESCE(SUM(c.duration_sec), 0) AS talk,
              COALESCE(SUM(CASE WHEN c.outcome = 'interested' THEN 1 ELSE 0 END), 0) AS interested,
              COALESCE(SUM(CASE WHEN c.outcome = 'meeting' THEN 1 ELSE 0 END), 0) AS meetings,
              COALESCE(SUM(CASE WHEN c.outcome = 'won' THEN 1 ELSE 0 END), 0) AS won
         FROM users u LEFT JOIN calls c ON c.user_id = u.id AND c.day_ist BETWEEN ? AND ?
        WHERE u.org_id = ? AND u.role = 'exec' AND u.is_active = 1${f('u')}
        GROUP BY u.id ORDER BY calls DESC, u.full_name LIMIT 300`,
      qp.from,
      qp.to,
      me.orgId,
      ...p,
    ),
    stmt(
      db,
      `SELECT r.user_id, COUNT(*) AS days, SUM(CASE WHEN r.status = 'hit' THEN 1 ELSE 0 END) AS hit
         FROM target_results r JOIN users u ON u.id = r.user_id
        WHERE u.org_id = ? AND r.day_ist BETWEEN ? AND ?${f('u')} GROUP BY r.user_id`,
      me.orgId,
      qp.from,
      qp.to,
      ...p,
    ),
    stmt(
      db,
      `SELECT COUNT(DISTINCT lead_id) AS contacted,
              COUNT(DISTINCT CASE WHEN duration_sec > 0 THEN lead_id END) AS connected,
              COUNT(DISTINCT CASE WHEN outcome IN ('interested','meeting','won') THEN lead_id END) AS interested,
              COUNT(DISTINCT CASE WHEN outcome IN ('meeting','won') THEN lead_id END) AS meeting,
              COUNT(DISTINCT CASE WHEN outcome = 'won' THEN lead_id END) AS won
         FROM calls c WHERE ${base}${f('c')}`,
      ...bp,
    ),
    stmt(
      db,
      `SELECT day_ist AS day, COUNT(*) AS calls, SUM(CASE WHEN duration_sec > 0 THEN 1 ELSE 0 END) AS connected
         FROM calls c WHERE ${base}${f('c')} GROUP BY day_ist ORDER BY day_ist`,
      ...bp,
    ),
  ]);
  const hitMap = new Map(
    (hits!.results as Array<{ user_id: string; days: number; hit: number }>).map((h) => [h.user_id, h]),
  );
  const out: ReportsResponse = {
    from: qp.from,
    to: qp.to,
    byHour: hours!.results as ReportsResponse['byHour'],
    reasons: reasons!.results as ReportsResponse['reasons'],
    services: services!.results as ReportsResponse['services'],
    leaderboard: (board!.results as Array<Record<string, unknown>>).map((r) => ({
      userId: r.user_id as string,
      fullName: r.full_name as string,
      calls: r.calls as number,
      connected: r.connected as number,
      talkSec: r.talk as number,
      interested: r.interested as number,
      meetings: r.meetings as number,
      won: r.won as number,
      daysHit: hitMap.get(r.user_id as string)?.hit ?? 0,
      days: hitMap.get(r.user_id as string)?.days ?? 0,
    })),
    funnel: (funnel!.results[0] ?? {
      contacted: 0,
      connected: 0,
      interested: 0,
      meeting: 0,
      won: 0,
    }) as ReportsResponse['funnel'],
    byDay: days!.results as ReportsResponse['byDay'],
  };
  return c.json(out);
});

/** Short "connected" calls and positive outcomes tried on 0 s calls (§4.3). */
reports.get('/flags', async (c) => {
  const qp = query(c, reportQuerySchema);
  range(qp.from, qp.to);
  const { me, f, p } = scope(c, qp.teamId);
  const [shortCalls, blocked] = await c.env.DB.batch([
    stmt(
      c.env.DB,
      `SELECT c.id, c.user_id, u.full_name, c.lead_id, l.business_name, c.started_at, c.duration_sec, c.outcome
         FROM calls c JOIN users u ON u.id = c.user_id JOIN leads l ON l.id = c.lead_id
        WHERE c.org_id = ? AND c.day_ist BETWEEN ? AND ? AND c.flagged IS NOT NULL${f('c')}
        ORDER BY c.started_at DESC LIMIT 200`,
      me.orgId,
      qp.from,
      qp.to,
      ...p,
    ),
    stmt(
      c.env.DB,
      `SELECT a.id, a.actor_id, u.full_name, a.meta_json, a.created_at, u.team_id
         FROM audit_log a JOIN users u ON u.id = a.actor_id
        WHERE a.org_id = ? AND a.action = 'call.blocked_positive_zero' AND a.created_at >= ? AND a.created_at < date(?, '+1 day')${f('u')}
        ORDER BY a.created_at DESC LIMIT 200`,
      me.orgId,
      `${qp.from}T00:00:00Z`,
      qp.to,
      ...p,
    ),
  ]);
  const items: FlagItem[] = [
    ...(shortCalls!.results as Array<Record<string, unknown>>).map((r) => ({
      id: r.id as string,
      kind: 'short_connected' as const,
      userId: r.user_id as string,
      userName: r.full_name as string,
      leadId: r.lead_id as string,
      businessName: r.business_name as string,
      at: r.started_at as string,
      detail: `${fmtDuration(r.duration_sec as number)} call saved as ${OUTCOME_LABEL[r.outcome as Outcome] ?? r.outcome}`,
    })),
    ...(blocked!.results as Array<Record<string, unknown>>).map((r) => {
      const meta = parseJson<{ leadId?: string; outcome?: Outcome }>(r.meta_json, {});
      return {
        id: r.id as string,
        kind: 'positive_on_zero' as const,
        userId: r.actor_id as string,
        userName: r.full_name as string,
        leadId: meta.leadId ?? null,
        businessName: null,
        at: r.created_at as string,
        detail: `Tried “${meta.outcome ? OUTCOME_LABEL[meta.outcome] : 'a positive outcome'}” on a 0 s call (blocked)`,
      };
    }),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return c.json({ items });
});

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // neutralise spreadsheet formulas (CSV injection)
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV export (opens in Excel). type=calls (every call) or type=summary (per executive). */
reports.get('/export.csv', async (c) => {
  const qp = query(c, reportQuerySchema.extend({ type: z.enum(['calls', 'summary']).default('calls') }));
  range(qp.from, qp.to);
  const { me, f, p } = scope(c, qp.teamId);
  await rateLimit(c.env.DB, `export:${me.id}`, 30, 10 * 60);
  let lines: string[];
  if (qp.type === 'summary') {
    const rows = await all<Record<string, unknown>>(
      c.env.DB,
      `SELECT u.full_name, t.name AS team, u.platform, COUNT(c.id) AS calls,
              COALESCE(SUM(CASE WHEN c.duration_sec > 0 THEN 1 ELSE 0 END), 0) AS connected,
              COALESCE(SUM(c.duration_sec), 0) AS talk,
              COALESCE(SUM(CASE WHEN c.source = 'android_calllog' THEN c.duration_sec ELSE 0 END), 0) AS talk_v,
              COALESCE(SUM(CASE WHEN c.outcome = 'interested' THEN 1 ELSE 0 END), 0) AS interested,
              COALESCE(SUM(CASE WHEN c.outcome = 'meeting' THEN 1 ELSE 0 END), 0) AS meetings,
              COALESCE(SUM(CASE WHEN c.outcome = 'won' THEN 1 ELSE 0 END), 0) AS won,
              COALESCE(SUM(CASE WHEN c.outcome = 'not_interested' THEN 1 ELSE 0 END), 0) AS not_interested
         FROM users u LEFT JOIN teams t ON t.id = u.team_id
         LEFT JOIN calls c ON c.user_id = u.id AND c.day_ist BETWEEN ? AND ?
        WHERE u.org_id = ? AND u.role = 'exec'${f('u')} GROUP BY u.id ORDER BY calls DESC`,
      qp.from,
      qp.to,
      me.orgId,
      ...p,
    );
    lines = [
      [
        'Executive',
        'Team',
        'Device',
        'Calls',
        'Connected',
        'Talk time',
        'Verified talk',
        'Interested',
        'Meetings',
        'Won',
        'Not interested',
      ].join(','),
      ...rows.map((r) =>
        [
          r.full_name,
          r.team,
          r.platform === 'ios_pwa' ? 'iPhone' : r.platform === 'android' ? 'Android' : '',
          r.calls,
          r.connected,
          fmtDuration(r.talk as number),
          fmtDuration(r.talk_v as number),
          r.interested,
          r.meetings,
          r.won,
          r.not_interested,
        ]
          .map(csvCell)
          .join(','),
      ),
    ];
  } else {
    const rows = await all<Record<string, unknown>>(
      c.env.DB,
      `SELECT c.started_at, c.day_ist, u.full_name, t.name AS team, l.business_name, c.phone_e164, c.duration_sec, c.source,
              c.outcome, c.reason, c.notes, c.flagged
         FROM calls c JOIN users u ON u.id = c.user_id JOIN leads l ON l.id = c.lead_id LEFT JOIN teams t ON t.id = c.team_id
        WHERE c.org_id = ? AND c.day_ist BETWEEN ? AND ?${f('c')} ORDER BY c.started_at LIMIT 20000`,
      me.orgId,
      qp.from,
      qp.to,
      ...p,
    );
    lines = [
      [
        'Date',
        'Time (IST)',
        'Executive',
        'Team',
        'Business',
        'Phone',
        'Duration',
        'Seconds',
        'Measured',
        'Outcome',
        'Reason',
        'Notes',
        'Flag',
      ].join(','),
      ...rows.map((r) =>
        [
          fmtShortDate(r.started_at as string) + ` ${(r.day_ist as string).slice(0, 4)}`,
          fmtTime(r.started_at as string),
          r.full_name,
          r.team,
          r.business_name,
          r.phone_e164,
          fmtDuration(r.duration_sec as number),
          r.duration_sec,
          r.source === 'android_calllog' ? 'Verified' : 'Estimated',
          r.outcome ? OUTCOME_LABEL[r.outcome as Outcome] : 'Not saved',
          r.reason ? (REASON_LABEL[r.reason as NotInterestedReason] ?? r.reason) : '',
          r.notes,
          r.flagged ? 'Short connected call' : '',
        ]
          .map(csvCell)
          .join(','),
      ),
    ];
  }
  const name = `codifykit-${qp.type}-${qp.from}-to-${qp.to}.csv`;
  return new Response(`\uFEFF${lines.join('\r\n')}\r\n`, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'no-store',
    },
  });
});

export default reports;

import { Hono } from 'hono';
import { z } from 'zod';
import {
  addDays,
  dayFractionElapsed,
  istDay,
  istDayStartUtc,
  resolveTarget,
  RULES,
  targetStatus,
  type DashboardLive,
  type ExecLive,
} from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../middleware/auth';
import { query } from '../lib/http';
import { stmt } from '../lib/db';
import { mapTargets, TARGETS_SQL } from '../lib/stats';

const dashboard = new Hono<AppEnv>();
dashboard.use('*', requireAuth(), requireRole('admin', 'head'));

type Row = Record<string, unknown>;

/** Live dashboard. One D1 round trip; one query per widget. Refreshed every 30 s by the site. */
dashboard.get('/live', async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const qp = query(c, z.object({ teamId: z.string().max(40).optional() }));
  const now = Date.now();
  const nowS = new Date(now).toISOString();
  const day = istDay(now);
  const weekFrom = addDays(day, -6);
  const teamId = me.role === 'head' ? (me.teamId ?? '__none__') : (qp.teamId ?? null);
  const tf = (a: string) => (teamId ? ` AND ${a}.team_id = ?` : '');
  const tp = teamId ? [teamId] : [];
  const onCallSince = new Date(now - RULES.onCallWindowMin * 60_000).toISOString();

  const [execs, hourly, prev, missed, week, inPlay, alerts, targets] = await db.batch([
    stmt(
      db,
      `SELECT u.id, u.full_name, u.team_id, u.platform,
              COALESCE(a.calls, 0) AS calls, COALESCE(a.connected, 0) AS connected, COALESCE(a.talk, 0) AS talk,
              COALESCE(a.talk_v, 0) AS talk_v, a.last_call, COALESCE(a.on_call, 0) AS on_call
         FROM users u LEFT JOIN (
           SELECT user_id, COUNT(*) AS calls, SUM(CASE WHEN duration_sec > 0 THEN 1 ELSE 0 END) AS connected,
                  SUM(duration_sec) AS talk, SUM(CASE WHEN source = 'android_calllog' THEN duration_sec ELSE 0 END) AS talk_v,
                  MAX(started_at) AS last_call,
                  MAX(CASE WHEN origin = 'app' AND outcome IS NULL AND started_at > ? THEN 1 ELSE 0 END) AS on_call
             FROM calls c WHERE c.org_id = ? AND c.day_ist = ?${tf('c')} GROUP BY user_id
         ) a ON a.user_id = u.id
        WHERE u.org_id = ? AND u.role = 'exec' AND u.is_active = 1${tf('u')}
        ORDER BY calls DESC, u.full_name LIMIT 300`,
      onCallSince,
      me.orgId,
      day,
      ...tp,
      me.orgId,
      ...tp,
    ),
    stmt(
      db,
      `SELECT user_id, CAST(strftime('%H', started_at, '+330 minutes') AS INTEGER) AS h, COUNT(*) AS n,
              SUM(CASE WHEN duration_sec > 0 THEN 1 ELSE 0 END) AS conn
         FROM calls c WHERE c.org_id = ? AND c.day_ist = ?${tf('c')} GROUP BY user_id, h`,
      me.orgId,
      day,
      ...tp,
    ),
    stmt(
      db,
      `SELECT COUNT(*) AS calls, COALESCE(SUM(duration_sec), 0) AS talk FROM calls c
        WHERE c.org_id = ? AND c.day_ist = ? AND c.started_at <= ?${tf('c')}`,
      me.orgId,
      addDays(day, -1),
      new Date(now - 86_400_000).toISOString(),
      ...tp,
    ),
    stmt(
      db,
      `SELECT COUNT(*) AS n FROM follow_ups f WHERE f.org_id = ? AND f.done_at IS NULL AND f.due_at < ?${tf('f')}`,
      me.orgId,
      new Date(now - RULES.missedAfterMin * 60_000).toISOString(),
      ...tp,
    ),
    stmt(
      db,
      `SELECT COUNT(DISTINCT lead_id) AS contacted,
              COUNT(DISTINCT CASE WHEN outcome IN ('interested','meeting','won') THEN lead_id END) AS interested,
              COUNT(DISTINCT CASE WHEN outcome IN ('meeting','won') THEN lead_id END) AS meeting,
              COUNT(DISTINCT CASE WHEN outcome = 'won' THEN lead_id END) AS won
         FROM calls c WHERE c.org_id = ? AND c.day_ist >= ?${tf('c')}`,
      me.orgId,
      weekFrom,
      ...tp,
    ),
    stmt(
      db,
      `SELECT COUNT(*) AS n FROM leads l WHERE l.org_id = ? AND l.status IN ('new','call_back','no_answer','interested','meeting')${tf('l')}`,
      me.orgId,
      ...tp,
    ),
    stmt(
      db,
      `SELECT type, title, body, created_at FROM notifications WHERE user_id = ? AND type IN ('idle','missed_followup','deal','wrong_number')
          AND created_at >= ? ORDER BY created_at DESC LIMIT 6`,
      me.id,
      istDayStartUtc(day).toISOString(),
    ),
    stmt(db, TARGETS_SQL, me.orgId),
  ]);

  const rows = mapTargets(targets!.results as never);
  const frac = dayFractionElapsed(now);
  const hourRows = hourly!.results as Array<{ user_id: string; h: number; n: number; conn: number }>;
  const list: ExecLive[] = (execs!.results as Row[]).map((r) => {
    const id = r.id as string;
    const t = resolveTarget(rows, { userId: id, teamId: r.team_id as string | null, orgId: me.orgId }, day);
    const lastCall = (r.last_call as string | null) ?? null;
    const hourlyArr = Array.from({ length: 24 }, () => 0);
    for (const h of hourRows) if (h.user_id === id) hourlyArr[h.h] = h.n;
    return {
      id,
      fullName: r.full_name as string,
      teamId: r.team_id as string | null,
      platform: r.platform as ExecLive['platform'],
      calls: r.calls as number,
      connected: r.connected as number,
      talkSec: r.talk as number,
      lastCallAt: lastCall,
      onCall: !!r.on_call,
      idleMin: lastCall ? Math.floor((now - Date.parse(lastCall)) / 60_000) : null,
      minCalls: t.minCalls,
      status: targetStatus(
        { calls: r.calls as number, connected: r.connected as number, talkSecVerified: r.talk_v as number },
        t,
        { platform: r.platform as never, dayEnded: false, fractionElapsed: frac },
      ),
      hourly: hourlyArr,
    };
  });
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const hs = hourRows.filter((h) => h.h === hour);
    const n = hs.reduce((a, h) => a + h.n, 0);
    const conn = hs.reduce((a, h) => a + h.conn, 0);
    return { hour, connected: conn, notConnected: n - conn };
  });
  const w = (week!.results[0] ?? {}) as {
    contacted?: number;
    interested?: number;
    meeting?: number;
    won?: number;
  };
  const p = (prev!.results[0] ?? { calls: 0, talk: 0 }) as { calls: number; talk: number };
  const kinds: Record<string, DashboardLive['alerts'][number]['kind']> = {
    idle: 'idle',
    missed_followup: 'missed',
    deal: 'deal',
    wrong_number: 'flag',
  };
  const out: DashboardLive = {
    day,
    now: nowS,
    fractionElapsed: frac,
    execs: list,
    kpis: {
      calls: list.reduce((a, e) => a + e.calls, 0),
      callsPrev: p.calls,
      talkSec: list.reduce((a, e) => a + e.talkSec, 0),
      talkSecPrev: p.talk,
      connected: list.reduce((a, e) => a + e.connected, 0),
      missedFollowUps: (missed!.results[0] as { n: number } | undefined)?.n ?? 0,
    },
    hours,
    pipeline: {
      inPlay: (inPlay!.results[0] as { n: number } | undefined)?.n ?? 0,
      contacted: w.contacted ?? 0,
      interested: w.interested ?? 0,
      meeting: w.meeting ?? 0,
      won: w.won ?? 0,
    },
    alerts: (
      alerts!.results as Array<{ type: string; title: string; body: string | null; created_at: string }>
    ).map((a) => ({
      kind: kinds[a.type] ?? 'info',
      title: a.title,
      body: a.body ?? '',
      at: a.created_at,
    })),
  };
  return c.json(out);
});

export default dashboard;

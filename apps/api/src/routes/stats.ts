import { Hono } from 'hono';
import { z } from 'zod';
import { addDays, istDay, resolveTarget, targetStatus, type ExecStats, type TargetStatus } from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth } from '../middleware/auth';
import { query } from '../lib/http';
import { stmt } from '../lib/db';
import { forbidden } from '../lib/errors';
import { scopedUser } from '../lib/scope';
import { mapTargets, TARGETS_SQL } from '../lib/stats';

const stats = new Hono<AppEnv>();
stats.use('*', requireAuth());

/** My stats (executives) — also used by heads/admins for an executive's profile. */
stats.get('/me', async (c) => {
  const me = c.get('user');
  const qp = query(
    c,
    z.object({ range: z.enum(['week', 'month']).default('week'), userId: z.string().max(40).optional() }),
  );
  let who = { id: me.id, teamId: me.teamId, platform: me.platform };
  if (qp.userId && qp.userId !== me.id) {
    if (me.role === 'exec') throw forbidden();
    const u = await scopedUser(c.env.DB, me, qp.userId);
    who = { id: u.id, teamId: u.team_id, platform: u.platform };
  }
  const db = c.env.DB;
  const today = istDay();
  const span = qp.range === 'week' ? 7 : 30;
  const from = addDays(today, -(span - 1));
  const streakFrom = addDays(today, -60);
  const [days, outcomes, team, targets] = await db.batch([
    stmt(
      db,
      `SELECT day_ist, COUNT(*) AS calls, SUM(CASE WHEN duration_sec > 0 THEN 1 ELSE 0 END) AS connected,
              SUM(duration_sec) AS talk, SUM(CASE WHEN source = 'android_calllog' THEN duration_sec ELSE 0 END) AS talk_v
         FROM calls WHERE user_id = ? AND day_ist >= ? GROUP BY day_ist`,
      who.id,
      streakFrom,
    ),
    stmt(
      db,
      'SELECT outcome, COUNT(*) AS n FROM calls WHERE user_id = ? AND day_ist >= ? AND outcome IS NOT NULL GROUP BY outcome',
      who.id,
      from,
    ),
    stmt(
      db,
      `SELECT u.id, COUNT(c.id) AS n FROM users u LEFT JOIN calls c ON c.user_id = u.id AND c.day_ist >= ?
        WHERE u.org_id = ? AND u.team_id IS ? AND u.role = 'exec' AND u.is_active = 1 GROUP BY u.id`,
      from,
      me.orgId,
      who.teamId,
    ),
    stmt(db, TARGETS_SQL, me.orgId),
  ]);
  const byDay = new Map(
    (
      days!.results as Array<{
        day_ist: string;
        calls: number;
        connected: number;
        talk: number;
        talk_v: number;
      }>
    ).map((d) => [d.day_ist, d]),
  );
  const trows = mapTargets(targets!.results as never);
  const dayStatus = (
    d: string,
  ): { min: number; status: TargetStatus | null; calls: number; connected: number } => {
    const t = resolveTarget(trows, { userId: who.id, teamId: who.teamId, orgId: me.orgId }, d);
    const n = byDay.get(d);
    const nums = { calls: n?.calls ?? 0, connected: n?.connected ?? 0, talkSecVerified: n?.talk_v ?? 0 };
    const status = targetStatus(nums, t, { platform: who.platform, dayEnded: d < today, fractionElapsed: 1 });
    return {
      min: t.minCalls,
      status: d === today && status !== 'hit' ? null : status,
      calls: nums.calls,
      connected: nums.connected,
    };
  };
  const out: ExecStats = {
    userId: who.id,
    range: qp.range,
    days: [],
    totals: {
      calls: 0,
      connected: 0,
      talkSec: 0,
      talkSecVerified: 0,
      interested: 0,
      meetings: 0,
      won: 0,
      notInterested: 0,
    },
    rank: null,
    teamSize: 0,
    streak: 0,
  };
  for (let i = span - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const s = dayStatus(d);
    const n = byDay.get(d);
    out.days.push({ day: d, calls: s.calls, connected: s.connected, minCalls: s.min, status: s.status });
    out.totals.calls += n?.calls ?? 0;
    out.totals.connected += n?.connected ?? 0;
    out.totals.talkSec += n?.talk ?? 0;
    out.totals.talkSecVerified += n?.talk_v ?? 0;
  }
  for (const r of outcomes!.results as Array<{ outcome: string; n: number }>) {
    if (r.outcome === 'interested') out.totals.interested = r.n;
    if (r.outcome === 'meeting') out.totals.meetings = r.n;
    if (r.outcome === 'won') out.totals.won = r.n;
    if (r.outcome === 'not_interested') out.totals.notInterested = r.n;
  }
  // Streak: days in a row the target was hit (today counts once it's hit).
  let d = dayStatus(today).status === 'hit' ? today : addDays(today, -1);
  while (d >= streakFrom && dayStatus(d).status === 'hit') {
    out.streak++;
    d = addDays(d, -1);
  }
  const teamRows = team!.results as Array<{ id: string; n: number }>;
  out.teamSize = teamRows.length;
  const mine = teamRows.find((r) => r.id === who.id)?.n ?? 0;
  out.rank = mine > 0 ? 1 + teamRows.filter((r) => r.id !== who.id && r.n > mine).length : null;
  return c.json(out);
});

export default stats;

import {
  dayFractionElapsed,
  istDay,
  resolveTarget,
  targetStatus,
  type Platform,
  type TargetRow,
  type TodayNumbers,
} from '@ck/shared';
import { all, stmt } from './db';

interface TargetDbRow {
  scope: TargetRow['scope'];
  scope_id: string;
  min_calls: number;
  min_connected: number | null;
  min_talk_minutes: number | null;
  effective_from: string;
  inherit: number;
  created_at: string;
}

export const TARGETS_SQL =
  'SELECT scope, scope_id, min_calls, min_connected, min_talk_minutes, effective_from, inherit, created_at FROM targets WHERE org_id = ?';

export function mapTargets(rows: TargetDbRow[]): TargetRow[] {
  return rows.map((r) => ({
    scope: r.scope,
    scopeId: r.scope_id,
    minCalls: r.min_calls,
    minConnected: r.min_connected,
    minTalkMinutes: r.min_talk_minutes,
    effectiveFrom: r.effective_from,
    inherit: !!r.inherit,
    createdAt: r.created_at,
  }));
}

export async function loadTargets(db: D1Database, orgId: string): Promise<TargetRow[]> {
  return mapTargets(await all<TargetDbRow>(db, TARGETS_SQL, orgId));
}

export const DAY_NUMBERS_SELECT = `COUNT(*) AS calls,
  COALESCE(SUM(CASE WHEN duration_sec > 0 THEN 1 ELSE 0 END), 0) AS connected,
  COALESCE(SUM(duration_sec), 0) AS talk_sec,
  COALESCE(SUM(CASE WHEN source = 'android_calllog' THEN duration_sec ELSE 0 END), 0) AS talk_sec_verified`;

export interface DayAgg {
  calls: number;
  connected: number;
  talk_sec: number;
  talk_sec_verified: number;
}

/** Today's numbers, effective target, status and team rank for an executive (one D1 round trip). */
export async function todayFor(
  db: D1Database,
  u: { id: string; orgId: string; teamId: string | null; platform: Platform | null },
  now = Date.now(),
): Promise<TodayNumbers> {
  const day = istDay(now);
  const [mine, team, size, targets] = await db.batch([
    stmt(db, `SELECT ${DAY_NUMBERS_SELECT} FROM calls WHERE user_id = ? AND day_ist = ?`, u.id, day),
    stmt(
      db,
      'SELECT user_id, COUNT(*) AS n FROM calls WHERE team_id IS ? AND org_id = ? AND day_ist = ? GROUP BY user_id',
      u.teamId,
      u.orgId,
      day,
    ),
    stmt(
      db,
      "SELECT COUNT(*) AS n FROM users WHERE org_id = ? AND team_id IS ? AND role = 'exec' AND is_active = 1",
      u.orgId,
      u.teamId,
    ),
    stmt(db, TARGETS_SQL, u.orgId),
  ]);
  const m = (mine!.results[0] ?? { calls: 0, connected: 0, talk_sec: 0, talk_sec_verified: 0 }) as DayAgg;
  const counts = (team!.results as Array<{ user_id: string; n: number }>) ?? [];
  const target = resolveTarget(
    mapTargets(targets!.results as TargetDbRow[]),
    { userId: u.id, teamId: u.teamId, orgId: u.orgId },
    day,
  );
  const status = targetStatus(
    { calls: m.calls, connected: m.connected, talkSecVerified: m.talk_sec_verified },
    target,
    { platform: u.platform, dayEnded: false, fractionElapsed: dayFractionElapsed(now) },
  );
  const teamSize = Number((size!.results[0] as { n: number } | undefined)?.n ?? 0);
  const rank = m.calls > 0 ? 1 + counts.filter((r) => r.user_id !== u.id && r.n > m.calls).length : null;
  return {
    day,
    calls: m.calls,
    connected: m.connected,
    talkSec: m.talk_sec,
    talkSecVerified: m.talk_sec_verified,
    target,
    status,
    rank,
    teamSize,
  };
}

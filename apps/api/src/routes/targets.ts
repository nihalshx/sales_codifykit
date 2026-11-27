import { Hono } from 'hono';
import { z } from 'zod';
import {
  addDays,
  dayFractionElapsed,
  istDay,
  resolveTarget,
  targetPutSchema,
  targetStatus,
  type EffectiveTarget,
  type TargetStatus,
} from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../middleware/auth';
import { body, clientIp, query } from '../lib/http';
import { all, first, stmt } from '../lib/db';
import { badRequest, forbidden, notFound } from '../lib/errors';
import { ulid, nowIso } from '../lib/ids';
import { auditStmt } from '../lib/audit';
import { loadTargets } from '../lib/stats';
import { scopedUser } from '../lib/scope';
import { background, notificationStmt, pushNotifications, type NewNotification } from '../lib/notify';

const targets = new Hono<AppEnv>();
targets.use('*', requireAuth());

export interface TargetsOverview {
  today: string;
  org: EffectiveTarget;
  orgUpcoming: EffectiveTarget | null;
  teams: Array<{
    id: string;
    name: string;
    effective: EffectiveTarget;
    upcoming: EffectiveTarget | null;
    override: boolean;
  }>;
  execs: Array<{
    id: string;
    fullName: string;
    teamId: string | null;
    platform: string | null;
    effective: EffectiveTarget;
    upcoming: EffectiveTarget | null;
    override: boolean;
    today: { calls: number; status: TargetStatus };
    days: Array<{ day: string; status: TargetStatus | null; calls: number }>;
  }>;
}

const same = (a: EffectiveTarget, b: EffectiveTarget) =>
  a.minCalls === b.minCalls &&
  a.minConnected === b.minConnected &&
  a.minTalkMinutes === b.minTalkMinutes &&
  a.source === b.source;

targets.get('/', requireRole('admin', 'head'), async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const today = istDay();
  const tomorrow = addDays(today, 1);
  const from = addDays(today, -7);
  const rows = await loadTargets(db, me.orgId);
  const teamRows =
    me.role === 'admin'
      ? await all<{ id: string; name: string }>(
          db,
          'SELECT id, name FROM teams WHERE org_id = ? ORDER BY name',
          me.orgId,
        )
      : await all<{ id: string; name: string }>(
          db,
          'SELECT id, name FROM teams WHERE org_id = ? AND id = ?',
          me.orgId,
          me.teamId ?? '',
        );
  const execRows = await all<{
    id: string;
    full_name: string;
    team_id: string | null;
    platform: string | null;
    created_at: string;
  }>(
    db,
    `SELECT id, full_name, team_id, platform, created_at FROM users WHERE org_id = ? AND role = 'exec' AND is_active = 1
       ${me.role === 'head' ? 'AND team_id = ?' : ''} ORDER BY full_name LIMIT 300`,
    me.orgId,
    ...(me.role === 'head' ? [me.teamId ?? ''] : []),
  );
  const calls = await all<{
    user_id: string;
    day_ist: string;
    calls: number;
    connected: number;
    talk_v: number;
  }>(
    db,
    `SELECT c.user_id, c.day_ist, COUNT(*) AS calls, SUM(CASE WHEN c.duration_sec > 0 THEN 1 ELSE 0 END) AS connected,
            SUM(CASE WHEN c.source = 'android_calllog' THEN c.duration_sec ELSE 0 END) AS talk_v
       FROM calls c WHERE c.org_id = ? AND c.day_ist >= ? ${me.role === 'head' ? 'AND c.team_id = ?' : ''}
      GROUP BY c.user_id, c.day_ist`,
    me.orgId,
    from,
    ...(me.role === 'head' ? [me.teamId ?? ''] : []),
  );
  const num = new Map(calls.map((r) => [`${r.user_id}|${r.day_ist}`, r]));
  const orgOnly = (day: string) =>
    resolveTarget(
      rows.filter((r) => r.scope === 'org'),
      { userId: '-', teamId: null, orgId: me.orgId },
      day,
    );
  const teamOnly = (teamId: string, day: string) =>
    resolveTarget(
      rows.filter((r) => r.scope !== 'user'),
      { userId: '-', teamId, orgId: me.orgId },
      day,
    );
  const out: TargetsOverview = {
    today,
    org: orgOnly(today),
    orgUpcoming: null,
    teams: [],
    execs: [],
  };
  const ot = orgOnly(tomorrow);
  if (!same(ot, out.org)) out.orgUpcoming = ot;
  for (const t of teamRows) {
    const eff = teamOnly(t.id, today);
    const up = teamOnly(t.id, tomorrow);
    out.teams.push({
      id: t.id,
      name: t.name,
      effective: eff,
      upcoming: same(up, eff) ? null : up,
      override: eff.source === 'team',
    });
  }
  const frac = dayFractionElapsed();
  for (const e of execRows) {
    const who = { userId: e.id, teamId: e.team_id, orgId: me.orgId };
    const eff = resolveTarget(rows, who, today);
    const up = resolveTarget(rows, who, tomorrow);
    const days: TargetsOverview['execs'][number]['days'] = [];
    for (let i = 7; i >= 1; i--) {
      const d = addDays(today, -i);
      const n = num.get(`${e.id}|${d}`);
      const joined = istDay(e.created_at);
      days.push({
        day: d,
        calls: n?.calls ?? 0,
        status:
          d < joined
            ? null
            : targetStatus(
                { calls: n?.calls ?? 0, connected: n?.connected ?? 0, talkSecVerified: n?.talk_v ?? 0 },
                resolveTarget(rows, who, d),
                {
                  platform: e.platform as never,
                  dayEnded: true,
                  fractionElapsed: 1,
                },
              ),
      });
    }
    const tn = num.get(`${e.id}|${today}`);
    out.execs.push({
      id: e.id,
      fullName: e.full_name,
      teamId: e.team_id,
      platform: e.platform,
      effective: eff,
      upcoming: same(up, eff) ? null : up,
      override: eff.source === 'user',
      today: {
        calls: tn?.calls ?? 0,
        status: targetStatus(
          { calls: tn?.calls ?? 0, connected: tn?.connected ?? 0, talkSecVerified: tn?.talk_v ?? 0 },
          eff,
          {
            platform: e.platform as never,
            dayEnded: false,
            fractionElapsed: frac,
          },
        ),
      },
      days,
    });
  }
  return c.json(out);
});

targets.get('/effective', async (c) => {
  const me = c.get('user');
  const qp = query(
    c,
    z.object({
      userId: z.string().max(40).optional(),
      day: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
    }),
  );
  let who = { userId: me.id, teamId: me.teamId, orgId: me.orgId };
  if (qp.userId && qp.userId !== me.id) {
    const u = await scopedUser(c.env.DB, me, qp.userId);
    who = { userId: u.id, teamId: u.team_id, orgId: me.orgId };
  }
  return c.json(resolveTarget(await loadTargets(c.env.DB, me.orgId), who, qp.day ?? istDay()));
});

/** Organisation default (admin), team or executive override (admin, or head for their own team). */
targets.put('/', requireRole('admin', 'head'), async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const input = await body(c, targetPutSchema);
  let affected: string[] = [];
  if (input.scope === 'org') {
    if (me.role !== 'admin') throw forbidden('Only the admin sets the organisation default.');
    if (input.scopeId !== me.orgId) throw badRequest('bad_scope', 'Wrong organisation.');
    if (input.inherit) throw badRequest('bad_scope', 'The organisation default can’t be removed.');
  } else if (input.scope === 'team') {
    const t = await first(db, 'SELECT id FROM teams WHERE id = ? AND org_id = ?', input.scopeId, me.orgId);
    if (!t) throw notFound('Team not found.');
    if (me.role === 'head' && input.scopeId !== me.teamId) throw notFound('Team not found.');
    affected = (
      await all<{ id: string }>(
        db,
        "SELECT id FROM users WHERE team_id = ? AND role = 'exec' AND is_active = 1",
        input.scopeId,
      )
    ).map((u) => u.id);
  } else {
    const u = await scopedUser(db, me, input.scopeId);
    if (u.role !== 'exec') throw badRequest('bad_scope', 'Targets are for executives.');
    affected = [u.id];
  }
  const day = istDay();
  const from = input.applyToday ? day : addDays(day, 1);
  const now = nowIso();
  const notes: NewNotification[] = affected.map((userId) => ({
    orgId: me.orgId,
    userId,
    type: 'target',
    title: input.inherit ? 'Your daily target changed' : `Your daily target: ${input.minCalls} calls`,
    body: input.applyToday ? 'Starts today.' : 'Starts tomorrow.',
  }));
  await db.batch([
    // a new decision replaces any change already scheduled from that day on
    stmt(
      db,
      'DELETE FROM targets WHERE org_id = ? AND scope = ? AND scope_id = ? AND effective_from >= ?',
      me.orgId,
      input.scope,
      input.scopeId,
      from,
    ),
    stmt(
      db,
      `INSERT INTO targets (id, org_id, scope, scope_id, min_calls, min_connected, min_talk_minutes, inherit, effective_from, set_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      ulid(),
      me.orgId,
      input.scope,
      input.scopeId,
      input.minCalls,
      input.minConnected ?? null,
      input.minTalkMinutes ?? null,
      input.inherit ? 1 : 0,
      from,
      me.id,
      now,
    ),
    ...notes.map((n) => notificationStmt(db, n)),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'target.set',
      targetType: input.scope,
      targetId: input.scopeId,
      meta: { ...input, effectiveFrom: from },
      ip: clientIp(c),
    }),
  ]);
  background(c, pushNotifications(c.env, notes));
  return c.json({ ok: true, effectiveFrom: from });
});

export default targets;

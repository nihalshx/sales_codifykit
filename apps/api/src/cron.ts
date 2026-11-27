// Scheduled jobs (BUILD_PLAN §4.5, §7). Cron times are UTC; IST = UTC + 5:30.
//   */15 * * * *   idle alerts (alert window only), missed follow-ups, follow-up reminders
//   30 9 * * *     15:00 IST — behind-target nudges
//   30 13 * * *    19:00 IST — daily summary for admin and heads
//   35 18 * * *    00:05 IST — close yesterday (target_results), then auto-reassign stale leads
import {
  addDays,
  dayFractionElapsed,
  fmtTalk,
  fmtTime,
  istDateTimeToUtc,
  istDay,
  inIstWindow,
  resolveTarget,
  RULES,
  targetStatus,
  type TargetRow,
} from '@ck/shared';
import type { Env } from './env';
import { all, chunk, stmt } from './lib/db';
import { nowIso } from './lib/ids';
import { getSettings } from './lib/settings';
import { loadTargets } from './lib/stats';
import { notificationStmt, pushNotifications, type NewNotification } from './lib/notify';
import { sendPushToUsers } from './lib/push';
import { teamWatchers } from './lib/heads';

interface Exec {
  id: string;
  org_id: string;
  team_id: string | null;
  full_name: string;
  platform: 'android' | 'ios_pwa' | 'web' | null;
  idle_alerted_at: string | null;
}

async function orgs(env: Env): Promise<string[]> {
  return (await all<{ id: string }>(env.DB, 'SELECT id FROM orgs')).map((o) => o.id);
}

async function activeExecs(env: Env, orgId: string): Promise<Exec[]> {
  return all<Exec>(
    env.DB,
    "SELECT id, org_id, team_id, full_name, platform, idle_alerted_at FROM users WHERE org_id = ? AND role = 'exec' AND is_active = 1 AND consented_at IS NOT NULL",
    orgId,
  );
}

async function store(env: Env, notes: NewNotification[], extra: D1PreparedStatement[] = []) {
  const writes = [...notes.map((n) => notificationStmt(env.DB, n)), ...extra];
  for (const part of chunk(writes, 100)) await env.DB.batch(part);
}

/** Every 15 minutes. */
export async function quarterHourly(env: Env, now = new Date()): Promise<void> {
  const nowIsoS = now.toISOString();
  const day = istDay(now);
  for (const orgId of await orgs(env)) {
    const settings = await getSettings(env.DB, orgId);
    const notes: NewNotification[] = [];
    const marks: D1PreparedStatement[] = [];

    // Missed follow-ups: 15 min overdue → the head is told once.
    const missed = await all<{
      id: string;
      team_id: string | null;
      business_name: string;
      due_at: string;
      full_name: string;
    }>(
      env.DB,
      `SELECT f.id, f.team_id, l.business_name, f.due_at, u.full_name FROM follow_ups f
         JOIN leads l ON l.id = f.lead_id JOIN users u ON u.id = f.user_id
        WHERE f.org_id = ? AND f.done_at IS NULL AND f.missed_notified_at IS NULL AND f.due_at < ? LIMIT 200`,
      orgId,
      new Date(now.getTime() - RULES.missedAfterMin * 60_000).toISOString(),
    );
    const byTeam = new Map<string | null, typeof missed>();
    for (const m of missed) byTeam.set(m.team_id, [...(byTeam.get(m.team_id) ?? []), m]);
    for (const [teamId, list] of byTeam) {
      const who = [...new Set(list.map((m) => m.full_name))];
      for (const userId of await teamWatchers(env.DB, orgId, teamId)) {
        notes.push({
          orgId,
          userId,
          type: 'missed_followup',
          title:
            list.length === 1
              ? `Missed follow-up · ${list[0]!.business_name}`
              : `${list.length} follow-ups missed`,
          body:
            list.length === 1 ? `${who[0]} · due ${fmtTime(list[0]!.due_at)}` : who.slice(0, 3).join(', '),
        });
      }
    }
    if (missed.length)
      marks.push(
        stmt(
          env.DB,
          'UPDATE follow_ups SET missed_notified_at = ? WHERE id IN (SELECT value FROM json_each(?))',
          nowIsoS,
          JSON.stringify(missed.map((m) => m.id)),
        ),
      );

    // Reminders that are due now — Web Push for iPhone users (Android schedules them on the phone).
    const due = await all<{
      id: string;
      user_id: string;
      lead_id: string;
      business_name: string;
      due_at: string;
    }>(
      env.DB,
      `SELECT f.id, f.user_id, f.lead_id, l.business_name, f.due_at FROM follow_ups f JOIN leads l ON l.id = f.lead_id
        WHERE f.org_id = ? AND f.done_at IS NULL AND f.reminded_at IS NULL AND f.due_at <= ? AND f.due_at > ? LIMIT 100`,
      orgId,
      new Date(now.getTime() + 60_000).toISOString(),
      new Date(now.getTime() - 60 * 60_000).toISOString(),
    );
    if (due.length) {
      marks.push(
        stmt(
          env.DB,
          'UPDATE follow_ups SET reminded_at = ? WHERE id IN (SELECT value FROM json_each(?))',
          nowIsoS,
          JSON.stringify(due.map((d) => d.id)),
        ),
      );
      await sendPushToUsers(
        env,
        due.map((d) => ({
          userId: d.user_id,
          title: `Follow-up · ${d.business_name}`,
          body: `Due ${fmtTime(d.due_at)} — tap to call`,
          data: { leadId: d.lead_id, type: 'followup' },
        })),
        { only: 'webpush' },
      ).catch((e) => console.error(e));
    }

    // Idle alerts (only inside the alert window; never affects counting).
    if (inIstWindow(now, settings.alertWindowStart, settings.alertWindowEnd)) {
      const windowStart = istDateTimeToUtc(day, settings.alertWindowStart).getTime();
      const execs = await activeExecs(env, orgId);
      const last = new Map(
        (
          await all<{ user_id: string; last: string }>(
            env.DB,
            'SELECT user_id, MAX(started_at) AS last FROM calls WHERE org_id = ? AND day_ist = ? GROUP BY user_id',
            orgId,
            day,
          )
        ).map((r) => [r.user_id, Date.parse(r.last)]),
      );
      const idle: Array<Exec & { mins: number }> = [];
      for (const e of execs) {
        const since = Math.max(windowStart, last.get(e.id) ?? 0);
        const mins = Math.floor((now.getTime() - since) / 60_000);
        const alerted = e.idle_alerted_at ? Date.parse(e.idle_alerted_at) : 0;
        if (mins >= settings.idleMinutes && alerted < since) idle.push({ ...e, mins });
      }
      for (const e of idle) {
        for (const userId of await teamWatchers(env.DB, orgId, e.team_id))
          notes.push({
            orgId,
            userId,
            type: 'idle',
            title: `${e.full_name} is idle`,
            body: `No calls in ${e.mins} min`,
            data: { userId: e.id },
          });
      }
      if (idle.length)
        marks.push(
          stmt(
            env.DB,
            'UPDATE users SET idle_alerted_at = ? WHERE id IN (SELECT value FROM json_each(?))',
            nowIsoS,
            JSON.stringify(idle.map((e) => e.id)),
          ),
        );
    }

    await store(env, notes, marks);
    await pushNotifications(env, notes.slice(0, 30));
  }
}

async function dayNumbers(env: Env, orgId: string, day: string) {
  return new Map(
    (
      await all<{ user_id: string; calls: number; connected: number; talk: number; talk_v: number }>(
        env.DB,
        `SELECT user_id, COUNT(*) AS calls, SUM(CASE WHEN duration_sec > 0 THEN 1 ELSE 0 END) AS connected,
                SUM(duration_sec) AS talk, SUM(CASE WHEN source = 'android_calllog' THEN duration_sec ELSE 0 END) AS talk_v
           FROM calls WHERE org_id = ? AND day_ist = ? GROUP BY user_id`,
        orgId,
        day,
      )
    ).map((r) => [r.user_id, r]),
  );
}

const target = (rows: TargetRow[], e: Exec, day: string) =>
  resolveTarget(rows, { userId: e.id, teamId: e.team_id, orgId: e.org_id }, day);

/** 15:00 IST: executives below 50% of their minimum get a nudge. */
export async function behindNudges(env: Env, now = new Date()): Promise<void> {
  const day = istDay(now);
  for (const orgId of await orgs(env)) {
    const [execs, nums, rows] = await Promise.all([
      activeExecs(env, orgId),
      dayNumbers(env, orgId, day),
      loadTargets(env.DB, orgId),
    ]);
    const notes: NewNotification[] = [];
    for (const e of execs) {
      const t = target(rows, e, day);
      const calls = nums.get(e.id)?.calls ?? 0;
      if (calls < t.minCalls * RULES.behindNudgeRatio)
        notes.push({
          orgId,
          userId: e.id,
          type: 'behind',
          title: `You’re at ${calls}/${t.minCalls} calls`,
          body: `${t.minCalls - calls} more to hit today’s target. You’ve got this!`,
        });
    }
    await store(env, notes);
    await pushNotifications(env, notes);
  }
}

/** 19:00 IST: summary for admins and heads (in-app, plus email via Resend's free tier if configured). */
export async function dailySummary(env: Env, now = new Date()): Promise<void> {
  const day = istDay(now);
  for (const orgId of await orgs(env)) {
    const [execs, nums, rows, settings] = await Promise.all([
      activeExecs(env, orgId),
      dayNumbers(env, orgId, day),
      loadTargets(env.DB, orgId),
      getSettings(env.DB, orgId),
    ]);
    const missed = await all<{ team_id: string | null; n: number }>(
      env.DB,
      'SELECT team_id, COUNT(*) AS n FROM follow_ups WHERE org_id = ? AND done_at IS NULL AND due_at < ? GROUP BY team_id',
      orgId,
      now.toISOString(),
    );
    const teams = await all<{ id: string; name: string }>(
      env.DB,
      'SELECT id, name FROM teams WHERE org_id = ?',
      orgId,
    );
    const summarize = (list: Exec[]) => {
      let calls = 0;
      let connected = 0;
      let talk = 0;
      let hit = 0;
      let best: { name: string; calls: number } | null = null;
      for (const e of list) {
        const n = nums.get(e.id);
        calls += n?.calls ?? 0;
        connected += n?.connected ?? 0;
        talk += n?.talk ?? 0;
        const st = targetStatus(
          { calls: n?.calls ?? 0, connected: n?.connected ?? 0, talkSecVerified: n?.talk_v ?? 0 },
          target(rows, e, day),
          { platform: e.platform, dayEnded: false, fractionElapsed: dayFractionElapsed(now) },
        );
        if (st === 'hit') hit++;
        if ((n?.calls ?? 0) > (best?.calls ?? 0)) best = { name: e.full_name, calls: n?.calls ?? 0 };
      }
      return { calls, connected, talk, hit, people: list.length, best };
    };
    const line = (s: ReturnType<typeof summarize>, missedN: number) =>
      `${s.calls} calls · ${s.connected} connected · ${fmtTalk(s.talk)} talk · ${s.hit}/${s.people} hit target${missedN ? ` · ${missedN} follow-ups missed` : ''}${s.best ? ` · top: ${s.best.name} (${s.best.calls})` : ''}`;

    const notes: NewNotification[] = [];
    const orgSum = summarize(execs);
    const orgMissed = missed.reduce((a, m) => a + m.n, 0);
    const admins = await all<{ id: string }>(
      env.DB,
      "SELECT id FROM users WHERE org_id = ? AND role = 'admin' AND is_active = 1",
      orgId,
    );
    for (const a of admins)
      notes.push({
        orgId,
        userId: a.id,
        type: 'summary',
        title: `Today’s summary · ${day}`,
        body: line(orgSum, orgMissed),
      });
    const emailLines = [`Whole team: ${line(orgSum, orgMissed)}`];
    for (const t of teams) {
      const s = summarize(execs.filter((e) => e.team_id === t.id));
      const m = missed.find((x) => x.team_id === t.id)?.n ?? 0;
      emailLines.push(`${t.name}: ${line(s, m)}`);
      const heads = await all<{ id: string }>(
        env.DB,
        "SELECT id FROM users WHERE org_id = ? AND team_id = ? AND role = 'head' AND is_active = 1",
        orgId,
        t.id,
      );
      for (const h of heads)
        notes.push({ orgId, userId: h.id, type: 'summary', title: `${t.name} · today`, body: line(s, m) });
    }
    await store(env, notes);

    if (env.RESEND_API_KEY && settings.summaryEmails.length) {
      try {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            from: env.SUMMARY_FROM_EMAIL || 'Codifykit Sales <onboarding@resend.dev>',
            to: settings.summaryEmails,
            subject: `Sales summary · ${day}`,
            text: `Codifykit Sales — ${day}\n\n${emailLines.join('\n')}\n`,
          }),
        });
      } catch (e) {
        console.error('summary email failed', e);
      }
    }
  }
}

/** 00:05 IST: store yesterday's results, then spread leads nobody touched for N days. */
export async function closeDay(env: Env, now = new Date()): Promise<void> {
  const yesterday = addDays(istDay(now), -1);
  for (const orgId of await orgs(env)) {
    const [execs, nums, rows, settings] = await Promise.all([
      activeExecs(env, orgId),
      dayNumbers(env, orgId, yesterday),
      loadTargets(env.DB, orgId),
      getSettings(env.DB, orgId),
    ]);
    const writes = execs.map((e) => {
      const n = nums.get(e.id);
      const t = target(rows, e, yesterday);
      const st = targetStatus(
        { calls: n?.calls ?? 0, connected: n?.connected ?? 0, talkSecVerified: n?.talk_v ?? 0 },
        t,
        {
          platform: e.platform,
          dayEnded: true,
          fractionElapsed: 1,
        },
      );
      return stmt(
        env.DB,
        `INSERT OR REPLACE INTO target_results (user_id, day_ist, min_calls, calls, connected, talk_sec_verified, status)
         VALUES (?,?,?,?,?,?,?)`,
        e.id,
        yesterday,
        t.minCalls,
        n?.calls ?? 0,
        n?.connected ?? 0,
        n?.talk_v ?? 0,
        st === 'hit' || st === 'close' || st === 'missed' ? st : 'missed',
      );
    });
    for (const part of chunk(writes, 100)) await env.DB.batch(part);

    if (settings.autoReassignDays > 0) await autoReassign(env, orgId, settings.autoReassignDays, execs, now);
  }
}

/** Leads assigned but not called for N days move to someone else in the same team. */
export async function autoReassign(env: Env, orgId: string, days: number, execs: Exec[], now = new Date()) {
  const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString();
  const stale = await all<{ id: string; score: number; team_id: string | null; assigned_to: string }>(
    env.DB,
    `SELECT id, score, team_id, assigned_to FROM leads
      WHERE org_id = ? AND assigned_to IS NOT NULL AND status IN ('new','call_back','no_answer')
        AND assigned_at < ? AND (last_called_at IS NULL OR last_called_at < ?) LIMIT 500`,
    orgId,
    cutoff,
    cutoff,
  );
  const notes: NewNotification[] = [];
  const writes: D1PreparedStatement[] = [];
  const nowS = nowIso();
  const byTeam = new Map<string | null, typeof stale>();
  for (const l of stale) byTeam.set(l.team_id, [...(byTeam.get(l.team_id) ?? []), l]);
  for (const [teamId, list] of byTeam) {
    const team = execs.filter((e) => e.team_id === teamId);
    if (team.length < 2) continue;
    const counts: Record<string, number> = {};
    // round-robin, best score first, never back to the person who left it
    let rr = 0;
    for (const l of [...list].sort((a, b) => b.score - a.score)) {
      const others = team.filter((e) => e.id !== l.assigned_to);
      const to = others[rr++ % others.length]!.id;
      writes.push(
        stmt(
          env.DB,
          'UPDATE leads SET assigned_to = ?, assigned_at = ?, assigned_by = NULL, updated_at = ? WHERE id = ?',
          to,
          nowS,
          nowS,
          l.id,
        ),
        stmt(env.DB, 'UPDATE follow_ups SET user_id = ? WHERE lead_id = ? AND done_at IS NULL', to, l.id),
      );
      counts[to] = (counts[to] ?? 0) + 1;
    }
    for (const [userId, n] of Object.entries(counts))
      notes.push({
        orgId,
        userId,
        type: 'new_leads',
        title: `${n} lead${n === 1 ? '' : 's'} moved to you`,
        body: `Not called for ${days} days by a teammate.`,
      });
  }
  for (const part of chunk(writes, 100)) await env.DB.batch(part);
  await store(env, notes);
  await pushNotifications(env, notes);
}

export async function runCron(cron: string, env: Env, now: Date): Promise<void> {
  try {
    if (cron === '*/15 * * * *') await quarterHourly(env, now);
    else if (cron === '30 9 * * *') await behindNudges(env, now);
    else if (cron === '30 13 * * *') await dailySummary(env, now);
    else if (cron === '35 18 * * *') await closeDay(env, now);
    else console.warn('unknown cron', cron);
  } catch (e) {
    console.error('cron failed', cron, e);
    throw e;
  }
}

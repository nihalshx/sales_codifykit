import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { addDays, istDay, istDateTimeToUtc } from '@ck/shared';
import { loginApp, loginWeb, makeLeads, seed } from './helpers';
import { behindNudges, closeDay, dailySummary, quarterHourly, autoReassign } from '../src/cron';
import { ulid } from '../src/lib/ids';

describe('targets (Phase 5 acceptance)', () => {
  it('a head’s target applies from the next IST day, or today with “apply today”', async () => {
    const s = await seed();
    const head = await loginWeb(s.heads.north.username);
    const priya = await loginApp(s.execs.priya.username);
    expect((await priya.client.json('GET', '/me')).body.today.target.minCalls).toBe(10);

    const r = await head.client.json('PUT', '/targets', {
      scope: 'user',
      scopeId: s.execs.priya.id,
      minCalls: 40,
      applyToday: false,
    });
    expect(r.body.effectiveFrom).toBe(addDays(istDay(), 1));
    expect((await priya.client.json('GET', '/me')).body.today.target.minCalls).toBe(10);
    const tomorrow = await priya.client.json('GET', `/targets/effective?day=${addDays(istDay(), 1)}`);
    expect(tomorrow.body.minCalls).toBe(40);

    await head.client.json('PUT', '/targets', {
      scope: 'team',
      scopeId: s.teams.north,
      minCalls: 30,
      minConnected: 12,
      applyToday: true,
    });
    const rahul = await loginApp(s.execs.rahul.username, 'device-R-123456');
    expect((await rahul.client.json('GET', '/me')).body.today.target).toMatchObject({
      minCalls: 30,
      minConnected: 12,
      source: 'team',
    });
    // Priya's own override (from tomorrow) beats the team; today she gets the team's
    expect((await priya.client.json('GET', '/me')).body.today.target.minCalls).toBe(30);
    // the executive was told
    const n = await priya.client.json('GET', '/notifications');
    expect(n.body.items.some((x: any) => x.title === 'Your daily target: 40 calls')).toBe(true);

    const overview = await head.client.json('GET', '/targets');
    const p = overview.body.execs.find((e: any) => e.id === s.execs.priya.id);
    expect(p.upcoming.minCalls).toBe(40);
    expect(p.days).toHaveLength(7);

    // removing the override falls back to the team
    await head.client.json('PUT', '/targets', {
      scope: 'user',
      scopeId: s.execs.priya.id,
      minCalls: 1,
      inherit: true,
      applyToday: true,
    });
    const t2 = await priya.client.json('GET', `/targets/effective?day=${addDays(istDay(), 1)}`);
    expect(t2.body).toMatchObject({ minCalls: 30, source: 'team' });
  });

  it('heads only set targets for their own team; only the admin sets the org default', async () => {
    const s = await seed();
    const head = await loginWeb(s.heads.north.username);
    expect(
      (
        await head.client.req('PUT', '/targets', {
          scope: 'org',
          scopeId: s.orgId,
          minCalls: 5,
          applyToday: true,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await head.client.req('PUT', '/targets', {
          scope: 'team',
          scopeId: s.teams.south,
          minCalls: 5,
          applyToday: true,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await head.client.req('PUT', '/targets', {
          scope: 'user',
          scopeId: s.execs.neha.id,
          minCalls: 5,
          applyToday: true,
        })
      ).status,
    ).toBe(404);
    const admin = await loginWeb(s.admin.username);
    expect(
      (
        await admin.client.req('PUT', '/targets', {
          scope: 'org',
          scopeId: s.orgId,
          minCalls: 12,
          applyToday: true,
        })
      ).status,
    ).toBe(200);
    const neha = await loginApp(s.execs.neha.username, 'device-N-123456');
    expect((await neha.client.json('GET', '/me')).body.today.target.minCalls).toBe(12);
  });
});

describe('scheduled jobs', () => {
  it('tells the head about missed follow-ups once', async () => {
    const s = await seed();
    const head = await loginWeb(s.heads.north.username);
    const leads = await makeLeads(head.client, [s.execs.priya.id], 1);
    const priya = await loginApp(s.execs.priya.username);
    const f = await priya.client.json('POST', '/follow-ups', {
      leadId: leads[0]!.id,
      dueAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    await env.DB.prepare('UPDATE follow_ups SET due_at = ? WHERE id = ?')
      .bind(new Date(Date.now() - 20 * 60_000).toISOString(), f.body.id)
      .run();
    await quarterHourly(env);
    await quarterHourly(env);
    const n = await head.client.json('GET', '/notifications');
    const missed = n.body.items.filter((x: any) => x.type === 'missed_followup');
    expect(missed).toHaveLength(1);
    expect(missed[0].title).toBe('Missed follow-up · Test Clinic 1');
  });

  it('sends idle alerts only inside the alert window, once per idle spell', async () => {
    const s = await seed();
    const head = await loginWeb(s.heads.north.username);
    const today = istDay();
    const inWindow = istDateTimeToUtc(today, '12:00'); // 12:00 IST, nobody has called since 10:00
    await quarterHourly(env, inWindow);
    await quarterHourly(env, new Date(inWindow.getTime() + 15 * 60_000));
    const n = await head.client.json('GET', '/notifications');
    const idle = n.body.items.filter((x: any) => x.type === 'idle');
    expect(idle.map((x: any) => x.title).sort()).toEqual([
      'Priya S. is idle',
      'Rahul K. is idle',
      'Vikram J. is idle',
    ]);
    expect(idle[0].body).toMatch(/No calls in \d+ min/);
    // outside the window (21:00 IST) nothing new
    await env.DB.prepare('UPDATE users SET idle_alerted_at = NULL').run();
    await quarterHourly(env, istDateTimeToUtc(today, '21:00'));
    const n2 = await head.client.json('GET', '/notifications');
    expect(n2.body.items.filter((x: any) => x.type === 'idle')).toHaveLength(3);
  });

  it('15:00 nudge, 19:00 summary and the nightly day close', async () => {
    const s = await seed();
    const priya = await loginApp(s.execs.priya.username);
    await behindNudges(env);
    const n = await priya.client.json('GET', '/notifications');
    expect(n.body.items[0].title).toBe('You’re at 0/10 calls');

    await dailySummary(env);
    const admin = await loginWeb(s.admin.username);
    const a = await admin.client.json('GET', '/notifications');
    expect(a.body.items.some((x: any) => x.type === 'summary' && /0 calls/.test(x.body))).toBe(true);

    // yesterday: Priya made 11 calls (target 10) → hit; Rahul made 7 → close; Vikram 0 → missed
    const y = addDays(istDay(), -1);
    const head = await loginWeb(s.heads.north.username);
    const leads = await makeLeads(head.client, [s.execs.priya.id], 1);
    const ins = (user: string, n: number) =>
      Array.from({ length: n }, () =>
        env.DB.prepare(
          "INSERT INTO calls (id, org_id, team_id, user_id, lead_id, phone_e164, started_at, duration_sec, day_ist, source, origin, created_at) VALUES (?,?,?,?,?,?,?,30,?,'android_calllog','sync',?)",
        ).bind(
          ulid(),
          s.orgId,
          s.teams.north,
          user,
          leads[0]!.id,
          leads[0]!.phoneE164,
          istDateTimeToUtc(y, '11:00').toISOString(),
          y,
          new Date().toISOString(),
        ),
      );
    await env.DB.batch([...ins(s.execs.priya.id, 11), ...ins(s.execs.rahul.id, 7)]);
    await closeDay(env);
    const rows = await env.DB.prepare('SELECT user_id, status, calls FROM target_results WHERE day_ist = ?')
      .bind(y)
      .all<any>();
    const st = Object.fromEntries(rows.results.map((r: any) => [r.user_id, r.status]));
    expect(st[s.execs.priya.id]).toBe('hit');
    expect(st[s.execs.rahul.id]).toBe('close');
    expect(st[s.execs.vikram.id]).toBe('missed');
  });

  it('auto-reassigns leads nobody called for N days to a teammate', async () => {
    const s = await seed();
    const head = await loginWeb(s.heads.north.username);
    const leads = await makeLeads(head.client, [s.execs.priya.id], 3);
    await env.DB.prepare('UPDATE leads SET assigned_at = ? WHERE assigned_to = ?')
      .bind(new Date(Date.now() - 10 * 86_400_000).toISOString(), s.execs.priya.id)
      .run();
    const execs = await env.DB.prepare(
      "SELECT id, org_id, team_id, full_name, platform, idle_alerted_at FROM users WHERE org_id = ? AND role = 'exec'",
    )
      .bind(s.orgId)
      .all<any>();
    await autoReassign(env, s.orgId, 7, execs.results);
    const after = await env.DB.prepare('SELECT assigned_to FROM leads WHERE id IN (?,?,?)')
      .bind(leads[0]!.id, leads[1]!.id, leads[2]!.id)
      .all<any>();
    expect(after.results.every((r: any) => r.assigned_to !== s.execs.priya.id)).toBe(true);
  });
});

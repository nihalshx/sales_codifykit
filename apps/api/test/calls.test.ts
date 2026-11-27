import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { loginApp, loginWeb, makeLeads, seed } from './helpers';

const later = () => new Date(Date.now() + 2 * 3600_000).toISOString();

async function setup(platform: 'android' | 'ios_pwa' = 'android') {
  const s = await seed();
  const head = await loginWeb(s.heads.north.username);
  const leads = await makeLeads(head.client, [s.execs.priya.id], 4);
  const priya = await loginApp(s.execs.priya.username, 'device-A-123456', platform);
  return { s, head, leads, priya: priya.client };
}

/** Pretends the call started `sec` seconds ago. */
async function age(callId: string, sec: number) {
  await env.DB.prepare('UPDATE calls SET started_at = ? WHERE id = ?')
    .bind(new Date(Date.now() - sec * 1000).toISOString(), callId)
    .run();
}

describe('calls (§4.2–4.4 enforced on the server)', () => {
  it('records a verified 1m 30s call and schedules the follow-up', async () => {
    const { leads, priya } = await setup();
    const start = await priya.json('POST', '/calls/start', { leadId: leads[0]!.id });
    expect(start.status).toBe(201);
    expect(start.body.source).toBe('android_calllog');
    await age(start.body.callId, 120);
    const done = await priya.json('POST', `/calls/${start.body.callId}/complete`, {
      durationSec: 90,
      source: 'android_calllog',
      deviceCallId: '5501',
      outcome: 'interested',
      notes: 'Wants a website quote by Friday',
      followUpAt: later(),
    });
    expect(done.status).toBe(200);
    expect(done.body.today).toMatchObject({ calls: 1, connected: 1, talkSec: 90, talkSecVerified: 90 });
    expect(done.body.followUpId).toBeTruthy();
    const lead = await priya.json('GET', `/leads/${leads[0]!.id}`);
    expect(lead.body.status).toBe('interested');
    expect(lead.body.calls[0]).toMatchObject({
      durationSec: 90,
      source: 'android_calllog',
      outcome: 'interested',
    });
    expect(lead.body.openFollowUp.kind).toBe('interested');
    // next lead suggestion skips the one just called
    expect(done.body.nextLeadId).not.toBe(leads[0]!.id);
  });

  it('blocks Interested on a 0 s call and records the attempt for the flags view', async () => {
    const { s, leads, priya } = await setup();
    const start = await priya.json('POST', '/calls/start', { leadId: leads[0]!.id });
    const r = await priya.json('POST', `/calls/${start.body.callId}/complete`, {
      durationSec: 0,
      source: 'android_calllog',
      outcome: 'interested',
      notes: 'They loved it, honestly!',
      followUpAt: later(),
    });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('positive_needs_connection');
    const a = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM audit_log WHERE org_id = ? AND action = 'call.blocked_positive_zero'",
    )
      .bind(s.orgId)
      .first<{ n: number }>();
    expect(a!.n).toBe(1);
    // a cancelled call is saved as Not picked / not connected
    const ok = await priya.json('POST', `/calls/${start.body.callId}/complete`, {
      durationSec: 0,
      source: 'android_calllog',
      outcome: 'not_picked',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.today).toMatchObject({ calls: 1, connected: 0 });
  });

  it('needs 15+ character notes, a reason and a follow-up where required', async () => {
    const { leads, priya } = await setup();
    const start = await priya.json('POST', '/calls/start', { leadId: leads[0]!.id });
    await age(start.body.callId, 300);
    const base = { durationSec: 60, source: 'android_calllog' };
    expect(
      (
        await priya.json('POST', `/calls/${start.body.callId}/complete`, {
          ...base,
          outcome: 'won',
          notes: 'yes',
        })
      ).body.error.code,
    ).toBe('notes_too_short');
    expect(
      (await priya.json('POST', `/calls/${start.body.callId}/complete`, { ...base, outcome: 'call_back' }))
        .body.error.code,
    ).toBe('follow_up_required');
    expect(
      (
        await priya.json('POST', `/calls/${start.body.callId}/complete`, {
          ...base,
          outcome: 'not_interested',
        })
      ).body.error.code,
    ).toBe('reason_required');
    expect(
      (
        await priya.json('POST', `/calls/${start.body.callId}/complete`, {
          ...base,
          outcome: 'not_interested',
          reason: 'has_agency',
        })
      ).status,
    ).toBe(200);
  });

  it('one call at a time: the outcome must be saved before the next call', async () => {
    const { leads, priya } = await setup();
    const a = await priya.json('POST', '/calls/start', { leadId: leads[0]!.id });
    const b = await priya.json('POST', '/calls/start', { leadId: leads[1]!.id });
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe('pending_call');
    const me = await priya.json('GET', '/me');
    expect(me.body.pendingCall.id).toBe(a.body.callId);
    // and it can't be saved twice
    await priya.json('POST', `/calls/${a.body.callId}/complete`, {
      durationSec: 0,
      source: 'android_calllog',
      outcome: 'not_picked',
    });
    const again = await priya.json('POST', `/calls/${a.body.callId}/complete`, {
      durationSec: 0,
      source: 'android_calllog',
      outcome: 'not_picked',
    });
    expect(again.status).toBe(409);
  });

  it('caps the duration at the time since the call started', async () => {
    const { leads, priya } = await setup();
    const a = await priya.json('POST', '/calls/start', { leadId: leads[0]!.id });
    const r = await priya.json('POST', `/calls/${a.body.callId}/complete`, {
      durationSec: 3600,
      source: 'android_calllog',
      outcome: 'not_interested',
      reason: 'price',
    });
    expect(r.body.today.talkSec).toBeLessThanOrEqual(61);
  });

  it('Not picked schedules a retry in 2 h, up to 3 attempts', async () => {
    const { leads, priya } = await setup();
    for (let i = 1; i <= 3; i++) {
      const a = await priya.json('POST', '/calls/start', { leadId: leads[0]!.id });
      const r = await priya.json('POST', `/calls/${a.body.callId}/complete`, {
        durationSec: 0,
        source: 'android_calllog',
        outcome: 'not_picked',
      });
      if (i < 3) {
        expect(r.body.followUpId).toBeTruthy();
        const fu = await env.DB.prepare('SELECT due_at, kind FROM follow_ups WHERE id = ?')
          .bind(r.body.followUpId)
          .first<{ due_at: string; kind: string }>();
        expect(fu!.kind).toBe('retry');
        expect(Math.abs(Date.parse(fu!.due_at) - (Date.now() + 2 * 3600_000))).toBeLessThan(60_000);
      } else expect(r.body.followUpId).toBeNull();
    }
    const lead = await priya.json('GET', `/leads/${leads[0]!.id}`);
    expect(lead.body).toMatchObject({ status: 'no_answer', attempts: 3 });
  });

  it('flags more than 5 short "connected" calls in a day', async () => {
    const { leads, priya } = await setup();
    let last: any;
    for (let i = 0; i < 6; i++) {
      const a = await priya.json('POST', '/calls/start', { leadId: leads[i % 4]!.id });
      await age(a.body.callId, 30);
      last = await priya.json('POST', `/calls/${a.body.callId}/complete`, {
        durationSec: 5,
        source: 'android_calllog',
        outcome: 'not_interested',
        reason: 'other',
      });
    }
    expect(last.body.flagged).toBe('short_connected');
  });

  it('tells the head about meetings and wins', async () => {
    const { head, leads, priya } = await setup();
    const a = await priya.json('POST', '/calls/start', { leadId: leads[0]!.id });
    await age(a.body.callId, 600);
    await priya.json('POST', `/calls/${a.body.callId}/complete`, {
      durationSec: 420,
      source: 'android_calllog',
      outcome: 'meeting',
      notes: 'Meeting at the clinic on Friday 11 am',
      followUpAt: later(),
    });
    const n = await head.client.json('GET', '/notifications');
    expect(n.body.items[0].title).toMatch(/^Meeting set · Test Clinic/);
  });

  it('iPhone calls are estimated; the source must match the platform', async () => {
    const { leads, priya } = await setup('ios_pwa');
    const a = await priya.json('POST', '/calls/start', { leadId: leads[0]!.id });
    expect(a.body.source).toBe('pwa_estimate');
    expect(
      (
        await priya.json('POST', `/calls/${a.body.callId}/complete`, {
          durationSec: 0,
          source: 'android_calllog',
          outcome: 'not_picked',
        })
      ).body.error.code,
    ).toBe('bad_source');
    expect(
      (
        await priya.json('POST', `/calls/${a.body.callId}/complete`, {
          durationSec: 0,
          source: 'pwa_estimate',
          outcome: 'not_picked',
        })
      ).status,
    ).toBe(200);
    expect((await priya.req('POST', '/calls/sync', { entries: [] })).status).toBe(403);
  });
});

describe('Android call-log sync', () => {
  it('stores dialler calls to assigned leads and never stores other numbers', async () => {
    const { s, leads, priya } = await setup();
    const t = Date.now() - 3600_000;
    const r = await priya.json('POST', '/calls/sync', {
      entries: [
        { deviceCallId: '901', number: leads[1]!.phoneE164.replace('+91', '0'), date: t, duration: 75 },
        { deviceCallId: '902', number: '+919999999999', date: t, duration: 300 }, // not a lead
        { deviceCallId: '903', number: '+918888888888', date: t, duration: 30 },
      ],
    });
    expect(r.body).toEqual({ accepted: 1, ignored: 2 });
    const rows = await env.DB.prepare('SELECT phone_e164, origin, duration_sec FROM calls WHERE user_id = ?')
      .bind(s.execs.priya.id)
      .all<any>();
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]).toMatchObject({
      phone_e164: leads[1]!.phoneE164,
      origin: 'sync',
      duration_sec: 75,
    });
    // syncing the same entry again is a no-op
    const again = await priya.json('POST', '/calls/sync', {
      entries: [{ deviceCallId: '901', number: leads[1]!.phoneE164, date: t, duration: 75 }],
    });
    expect(again.body.accepted).toBe(0);
  });

  it('attaches the call-log entry to the call started in the app (no double count)', async () => {
    const { s, leads, priya } = await setup();
    const a = await priya.json('POST', '/calls/start', { leadId: leads[0]!.id });
    const r = await priya.json('POST', '/calls/sync', {
      entries: [{ deviceCallId: '777', number: leads[0]!.phoneE164, date: Date.now(), duration: 44 }],
    });
    expect(r.body.accepted).toBe(1);
    await age(a.body.callId, 100);
    await priya.json('POST', `/calls/${a.body.callId}/complete`, {
      durationSec: 44,
      source: 'android_calllog',
      deviceCallId: '777',
      outcome: 'not_interested',
      reason: 'price',
    });
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM calls WHERE user_id = ?')
      .bind(s.execs.priya.id)
      .first<{ n: number }>();
    expect(n!.n).toBe(1);
  });

  it('a call at 23:50 IST counts for that day; 00:10 IST for the next', async () => {
    const { s, leads, priya } = await setup();
    await priya.json('POST', '/calls/sync', {
      entries: [
        {
          deviceCallId: 'a1',
          number: leads[0]!.phoneE164,
          date: Date.parse('2026-11-26T18:20:00Z'),
          duration: 20,
        },
        {
          deviceCallId: 'a2',
          number: leads[1]!.phoneE164,
          date: Date.parse('2026-11-26T18:40:00Z'),
          duration: 20,
        },
      ],
    });
    const rows = await env.DB.prepare(
      'SELECT device_call_id, day_ist FROM calls WHERE user_id = ? ORDER BY device_call_id',
    )
      .bind(s.execs.priya.id)
      .all<any>();
    expect(rows.results.map((r: any) => r.day_ist)).toEqual(['2026-11-26', '2026-11-27']);
  });
});

describe('follow-ups', () => {
  it('lists, reschedules and completes', async () => {
    const { leads, priya, head } = await setup();
    const created = await priya.json('POST', '/follow-ups', {
      leadId: leads[0]!.id,
      dueAt: later(),
      kind: 'call_back',
    });
    expect(created.status).toBe(201);
    const list = await priya.json('GET', '/follow-ups');
    expect(list.body.today.length + list.body.upcoming.length).toBe(1);
    expect(list.body.week).toHaveLength(7);
    const headView = await head.client.json('GET', '/follow-ups');
    expect(headView.body.today.length + headView.body.upcoming.length).toBe(1);
    await env.DB.prepare('UPDATE follow_ups SET due_at = ? WHERE id = ?')
      .bind(new Date(Date.now() - 3600_000).toISOString(), created.body.id)
      .run();
    const missed = await priya.json('GET', '/follow-ups');
    expect(missed.body.missed).toHaveLength(1);
    expect((await priya.json('POST', `/follow-ups/${created.body.id}/done`)).status).toBe(200);
    expect((await priya.json('GET', '/follow-ups')).body.missed).toHaveLength(0);
  });
});

describe('my stats', () => {
  it('counts calls, results, rank and lead numbers', async () => {
    const { leads, priya } = await setup();
    const a = await priya.json('POST', '/calls/start', { leadId: leads[0]!.id });
    await age(a.body.callId, 400);
    await priya.json('POST', `/calls/${a.body.callId}/complete`, {
      durationSec: 300,
      source: 'android_calllog',
      outcome: 'won',
      notes: 'Signed the website package today',
    });
    const s = await priya.json('GET', '/stats/me?range=week');
    expect(s.body.days).toHaveLength(7);
    expect(s.body.totals).toMatchObject({ calls: 1, connected: 1, won: 1, talkSecVerified: 300 });
    expect(s.body.rank).toBe(1);
    const nums = await priya.json('GET', '/leads/numbers');
    expect(nums.body.numbers).toHaveLength(4);
  });
});

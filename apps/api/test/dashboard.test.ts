import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { addDays, istDay } from '@ck/shared';
import { loginApp, loginWeb, makeLeads, seed } from './helpers';

async function scenario() {
  const s = await seed();
  const head = await loginWeb(s.heads.north.username);
  const leads = await makeLeads(head.client, [s.execs.priya.id, s.execs.rahul.id], 4);
  const priya = (await loginApp(s.execs.priya.username)).client;
  const rahul = (await loginApp(s.execs.rahul.username, 'device-R-123456')).client;
  const mine = (await priya.json('GET', '/leads')).body.items;
  const his = (await rahul.json('GET', '/leads')).body.items;
  const callOn = async (c: typeof priya, leadId: string, body: Record<string, unknown>) => {
    const a = await c.json('POST', '/calls/start', { leadId });
    await env.DB.prepare('UPDATE calls SET started_at = ? WHERE id = ?')
      .bind(new Date(Date.now() - 600_000).toISOString(), a.body.callId)
      .run();
    return c.json('POST', `/calls/${a.body.callId}/complete`, { source: 'android_calllog', ...body });
  };
  await callOn(priya, mine[0].id, {
    durationSec: 120,
    outcome: 'interested',
    notes: 'Wants a quote for a website',
    followUpAt: new Date(Date.now() + 86_400_000).toISOString(),
  });
  await callOn(priya, mine[1].id, { durationSec: 0, outcome: 'not_picked' });
  await callOn(rahul, his[0].id, {
    durationSec: 300,
    outcome: 'won',
    notes: '=SUM(A1) signed the package today',
  });
  await callOn(rahul, his[1].id, { durationSec: 40, outcome: 'not_interested', reason: 'price' });
  // Rahul starts a call and is still on it
  await rahul.json('POST', '/calls/start', { leadId: his[0].id });
  return { s, head, leads, priya, rahul };
}

describe('dashboard (Phase 6)', () => {
  it('live numbers match a manual SQL check', async () => {
    const { s, head } = await scenario();
    const live = await head.client.json('GET', '/dashboard/live');
    expect(live.status).toBe(200);
    const sql = await env.DB.prepare(
      'SELECT COUNT(*) AS calls, SUM(duration_sec) AS talk, SUM(CASE WHEN duration_sec > 0 THEN 1 ELSE 0 END) AS conn FROM calls WHERE org_id = ? AND day_ist = ? AND team_id = ?',
    )
      .bind(s.orgId, istDay(), s.teams.north)
      .first<{ calls: number; talk: number; conn: number }>();
    expect(live.body.kpis.calls).toBe(sql!.calls);
    expect(live.body.kpis.talkSec).toBe(sql!.talk);
    expect(live.body.kpis.connected).toBe(sql!.conn);
    expect(live.body.kpis.calls).toBe(5);
    const rahul = live.body.execs.find((e: any) => e.id === s.execs.rahul.id);
    expect(rahul.onCall).toBe(true);
    expect(rahul.calls).toBe(3);
    expect(live.body.pipeline).toMatchObject({ contacted: 4, interested: 2, won: 1 });
    const hours = live.body.hours.reduce((a: number, h: any) => a + h.connected + h.notConnected, 0);
    expect(hours).toBe(5);
    // the head got a "deal" alert that shows on the dashboard
    expect(live.body.alerts.some((a: any) => a.kind === 'deal')).toBe(true);
    // a head never sees another team; South's head sees nothing from North
    const south = await loginWeb(s.heads.south.username);
    const other = await south.client.json('GET', '/dashboard/live');
    expect(other.body.kpis.calls).toBe(0);
    expect(other.body.execs.map((e: any) => e.id)).toEqual([s.execs.neha.id]);
    // executives can't open it
    const priya = await loginApp(s.execs.vikram.username, 'device-V-123456');
    expect((await priya.client.req('GET', '/dashboard/live')).status).toBe(403);
  });

  it('reports, flags and CSV export', async () => {
    const { s, head } = await scenario();
    const from = addDays(istDay(), -6);
    const to = istDay();
    const r = await head.client.json('GET', `/reports?from=${from}&to=${to}`);
    expect(r.body.funnel).toMatchObject({ contacted: 4, connected: 3, interested: 2, won: 1 });
    expect(r.body.reasons).toEqual([{ reason: 'price', count: 1 }]);
    expect(r.body.services[0]).toEqual({ service: 'Website', count: 2 });
    const top = r.body.leaderboard[0];
    expect(top).toMatchObject({ fullName: 'Rahul K.', calls: 3, won: 1 });

    const csv = await head.client.req('GET', `/reports/export.csv?from=${from}&to=${to}`);
    expect(csv.headers.get('content-type')).toContain('text/csv');
    const text = await csv.text();
    expect(text.split('\r\n')[0]).toContain('Date,Time (IST),Executive');
    expect(text).toContain("'=SUM(A1)"); // formula neutralised
    expect(text).not.toContain(',=SUM(A1) signed');
    const summary = await (
      await head.client.req('GET', `/reports/export.csv?from=${from}&to=${to}&type=summary`)
    ).text();
    expect(summary).toContain('Rahul K.');

    // flags: positive outcome on a 0 s call is blocked and listed
    const a = await (await loginApp(s.execs.vikram.username, 'device-V-123456')).client;
    const vl = await makeLeads(head.client, [s.execs.vikram.id], 1);
    const st = await a.json('POST', '/calls/start', { leadId: vl[0]!.id });
    await a.json('POST', `/calls/${st.body.callId}/complete`, {
      durationSec: 0,
      source: 'android_calllog',
      outcome: 'won',
      notes: 'pretending it was a win',
    });
    const flags = await head.client.json('GET', `/reports/flags?from=${from}&to=${to}`);
    expect(
      flags.body.items.some((f: any) => f.kind === 'positive_on_zero' && f.userId === s.execs.vikram.id),
    ).toBe(true);
    // South's head doesn't see North's flags
    const south = await loginWeb(s.heads.south.username);
    expect((await south.client.json('GET', `/reports/flags?from=${from}&to=${to}`)).body.items).toHaveLength(
      0,
    );
    expect((await south.client.json('GET', `/reports?from=${from}&to=${to}`)).body.funnel.contacted).toBe(0);
  });
});

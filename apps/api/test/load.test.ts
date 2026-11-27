// Free-tier budget check (BUILD_PLAN Phase 8): simulates executives calling and measures the D1
// rows read/written and requests per call, then extrapolates 50 executives × 100 calls a day.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../src/index';
import { loginApp, loginWeb, makeLeads, seed } from './helpers';

function metered(db: D1Database) {
  const m = { reads: 0, writes: 0, queries: 0 };
  const add = (r: D1Result | D1Result[] | null) => {
    for (const x of Array.isArray(r) ? r : r ? [r] : []) {
      m.reads += x?.meta?.rows_read ?? 0;
      m.writes += x?.meta?.rows_written ?? 0;
    }
  };
  const wrapStmt = (s: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(s, {
      get(t, k) {
        const v = Reflect.get(t, k);
        if (k === 'bind')
          return (...a: unknown[]) => wrapStmt((v as (...x: unknown[]) => D1PreparedStatement).apply(t, a));
        if (k === 'all' || k === 'run')
          return async (...a: unknown[]) => {
            m.queries++;
            const r = await (v as (...x: unknown[]) => Promise<D1Result>).apply(t, a);
            add(r);
            return r;
          };
        if (k === 'first')
          return async (...a: unknown[]) => {
            m.queries++;
            const r = await t.all();
            add(r);
            const row = (r.results[0] ?? null) as Record<string, unknown> | null;
            return a[0] && row ? row[a[0] as string] : row;
          };
        return typeof v === 'function' ? v.bind(t) : v;
      },
    });
  const proxy = new Proxy(db, {
    get(t, k) {
      const v = Reflect.get(t, k);
      if (k === 'prepare') return (sql: string) => wrapStmt(t.prepare(sql));
      if (k === 'batch')
        return async (stmts: D1PreparedStatement[]) => {
          m.queries++;
          const r = await t.batch(stmts);
          add(r);
          return r;
        };
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
  return { db: proxy as D1Database, m };
}

describe('free-tier load budget', () => {
  it('50 executives × 100 calls a day stays inside the D1 and Workers free limits', async () => {
    const s = await seed();
    const head = await loginWeb(s.heads.north.username);
    await makeLeads(head.client, [s.execs.priya.id], 20);
    const { token } = (await loginApp(s.execs.priya.username)).body;
    const { db, m } = metered(env.DB);
    const menv = { ...env, DB: db };
    const call = async (method: string, path: string, body?: unknown) => {
      const r = await app.request(
        `https://sales.example.com/api${path}`,
        {
          method,
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined,
        },
        menv,
      );
      return r.json() as Promise<any>;
    };
    const leads = (await call('GET', '/leads?limit=20')).items;
    m.reads = m.writes = m.queries = 0;
    const N = 20;
    let requests = 0;
    const outcomes = [
      { outcome: 'not_picked', durationSec: 0 },
      { outcome: 'call_back', durationSec: 20, followUpAt: new Date(Date.now() + 86_400_000).toISOString() },
      { outcome: 'not_interested', durationSec: 30, reason: 'price' },
      {
        outcome: 'interested',
        durationSec: 40,
        notes: 'Wants a website quote',
        followUpAt: new Date(Date.now() + 86_400_000).toISOString(),
      },
    ];
    for (let i = 0; i < N; i++) {
      const st = await call('POST', '/calls/start', { leadId: leads[i].id });
      await env.DB.prepare('UPDATE calls SET started_at = ? WHERE id = ?')
        .bind(new Date(Date.now() - 120_000).toISOString(), st.callId)
        .run();
      await call('POST', `/calls/${st.callId}/complete`, { source: 'android_calllog', ...outcomes[i % 4] });
      // what the app does around a call: refresh Today and the lead list
      await call('GET', '/me');
      await call('GET', '/leads?limit=30');
      requests += 4;
    }
    const perCall = { reads: m.reads / N, writes: m.writes / N, requests: requests / N };
    const day = { calls: 50 * 100 };
    const writesPerDay = perCall.writes * day.calls;
    const readsPerDay = perCall.reads * day.calls;
    const requestsPerDay = perCall.requests * day.calls;
    console.info(
      `per call: ${perCall.reads.toFixed(0)} rows read, ${perCall.writes.toFixed(1)} rows written, ${perCall.requests} requests\n` +
        `50 × 100 calls/day: ~${Math.round(readsPerDay).toLocaleString()} reads (limit 5,000,000), ` +
        `~${Math.round(writesPerDay).toLocaleString()} writes (limit 100,000), ~${requestsPerDay.toLocaleString()} requests (limit 100,000)`,
    );
    expect(writesPerDay).toBeLessThan(100_000 * 0.8);
    expect(readsPerDay).toBeLessThan(5_000_000 * 0.8);
    expect(requestsPerDay).toBeLessThan(100_000 * 0.8);
  });
});

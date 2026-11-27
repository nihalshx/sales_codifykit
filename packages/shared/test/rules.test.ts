import { describe, expect, it } from 'vitest';
import { estimatePwaDuration, resolveTarget, targetStatus, validateOutcome } from '../src';

const now = new Date('2026-11-27T08:00:00Z');
const later = new Date(now.getTime() + 3600_000).toISOString();

describe('validateOutcome', () => {
  it('blocks Interested on a 0 s call', () => {
    const r = validateOutcome(
      { durationSec: 0, outcome: 'interested', notes: 'x'.repeat(20), followUpAt: later },
      now,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('positive_needs_connection');
  });
  it('needs 15+ character notes on positive outcomes', () => {
    const r = validateOutcome({ durationSec: 30, outcome: 'won', notes: 'short' }, now);
    expect(r.ok).toBe(false);
  });
  it('needs a follow-up for interested / call back / meeting', () => {
    expect(validateOutcome({ durationSec: 30, outcome: 'call_back' }, now).ok).toBe(false);
    expect(validateOutcome({ durationSec: 30, outcome: 'call_back', followUpAt: later }, now).ok).toBe(true);
  });
  it('needs a reason for not interested', () => {
    expect(validateOutcome({ durationSec: 30, outcome: 'not_interested' }, now).ok).toBe(false);
    expect(validateOutcome({ durationSec: 30, outcome: 'not_interested', reason: 'price' }, now).ok).toBe(
      true,
    );
  });
  it('allows not picked on 0 s', () => {
    expect(validateOutcome({ durationSec: 0, outcome: 'not_picked' }, now).ok).toBe(true);
  });
});

describe('targets', () => {
  const rows = [
    {
      scope: 'org' as const,
      scopeId: 'o',
      minCalls: 10,
      minConnected: null,
      minTalkMinutes: null,
      effectiveFrom: '2026-01-01',
      createdAt: '1',
    },
    {
      scope: 'team' as const,
      scopeId: 't',
      minCalls: 30,
      minConnected: null,
      minTalkMinutes: null,
      effectiveFrom: '2026-11-28',
      createdAt: '2',
    },
    {
      scope: 'user' as const,
      scopeId: 'u',
      minCalls: 40,
      minConnected: 10,
      minTalkMinutes: 30,
      effectiveFrom: '2026-11-20',
      createdAt: '3',
    },
  ];
  it('executive → team → organisation', () => {
    expect(resolveTarget(rows, { userId: 'u', teamId: 't', orgId: 'o' }, '2026-11-27').minCalls).toBe(40);
    expect(resolveTarget(rows, { userId: 'v', teamId: 't', orgId: 'o' }, '2026-11-27').minCalls).toBe(10);
    expect(resolveTarget(rows, { userId: 'v', teamId: 't', orgId: 'o' }, '2026-11-28').minCalls).toBe(30);
    expect(resolveTarget([], { userId: 'v', teamId: null, orgId: 'o' }, '2026-11-28').source).toBe('default');
  });
  it('an inherit row clears an override', () => {
    const r = [...rows, { ...rows[2]!, inherit: true, effectiveFrom: '2026-11-25', createdAt: '4' }];
    expect(resolveTarget(r, { userId: 'u', teamId: 't', orgId: 'o' }, '2026-11-27').minCalls).toBe(10);
  });
  it('status', () => {
    const t = { minCalls: 10, minConnected: null, minTalkMinutes: 20 };
    const n = { calls: 10, connected: 4, talkSecVerified: 600 };
    expect(targetStatus(n, t, { platform: 'android', dayEnded: true, fractionElapsed: 1 })).toBe('close');
    expect(targetStatus(n, t, { platform: 'ios_pwa', dayEnded: true, fractionElapsed: 1 })).toBe('hit');
    expect(
      targetStatus({ ...n, calls: 6 }, t, { platform: 'ios_pwa', dayEnded: true, fractionElapsed: 1 }),
    ).toBe('missed');
    expect(
      targetStatus({ ...n, calls: 6 }, t, { platform: 'ios_pwa', dayEnded: false, fractionElapsed: 0.5 }),
    ).toBe('on_track');
    expect(
      targetStatus({ ...n, calls: 4 }, t, { platform: 'ios_pwa', dayEnded: false, fractionElapsed: 0.5 }),
    ).toBe('behind');
  });
  it('pwa estimate', () => {
    expect(estimatePwaDuration(0, 100_000)).toBe(92);
    expect(estimatePwaDuration(0, 3_000)).toBe(0);
    expect(estimatePwaDuration(0, 10 * 3600_000)).toBe(7200);
  });
});

describe('push subscriptions', () => {
  it('only accepts real browser push services', async () => {
    const { isPushServiceUrl } = await import('../src/schemas');
    expect(isPushServiceUrl('https://web.push.apple.com/QGuQyavXutnMH')).toBe(true);
    expect(isPushServiceUrl('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isPushServiceUrl('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    expect(isPushServiceUrl('https://evil.example/collect')).toBe(false);
    expect(isPushServiceUrl('http://web.push.apple.com/x')).toBe(false);
    expect(isPushServiceUrl('https://push.apple.com.evil.example/x')).toBe(false);
  });
});

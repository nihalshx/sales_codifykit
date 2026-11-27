import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayFractionElapsed,
  fmtDayLabel,
  fmtDuration,
  fmtTalk,
  fmtTime,
  inIstWindow,
  istDateTimeToUtc,
  istDay,
  istDayStartUtc,
  istHour,
} from '../src/time';

describe('istDay', () => {
  it('23:59 IST belongs to that day, 00:01 IST to the next', () => {
    // 27 Nov 23:59 IST = 27 Nov 18:29 UTC
    expect(istDay('2026-11-27T18:29:00Z')).toBe('2026-11-27');
    // 28 Nov 00:01 IST = 27 Nov 18:31 UTC
    expect(istDay('2026-11-27T18:31:00Z')).toBe('2026-11-28');
  });
  it('23:50 IST counts for that day and 00:10 IST for the next (Phase 5 acceptance)', () => {
    expect(istDay('2026-11-27T18:20:00Z')).toBe('2026-11-27');
    expect(istDay('2026-11-27T18:40:00Z')).toBe('2026-11-28');
  });
  it('early UTC morning is already the IST day', () => {
    expect(istDay('2026-11-27T00:00:00Z')).toBe('2026-11-27'); // 05:30 IST
    expect(istDay('2026-11-26T19:00:00Z')).toBe('2026-11-27'); // 00:30 IST
  });
  it('day start / conversions', () => {
    expect(istDayStartUtc('2026-11-27').toISOString()).toBe('2026-11-26T18:30:00.000Z');
    expect(istDateTimeToUtc('2026-11-22', '11:00').toISOString()).toBe('2026-11-22T05:30:00.000Z');
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(istHour('2026-11-27T09:30:00Z')).toBe(15);
  });
  it('fraction of day elapsed', () => {
    expect(dayFractionElapsed('2026-11-27T06:30:00Z')).toBeCloseTo(0.5, 5); // 12:00 IST
  });
  it('alert window', () => {
    expect(inIstWindow('2026-11-27T04:30:00Z', '10:00', '19:00')).toBe(true); // 10:00 IST
    expect(inIstWindow('2026-11-27T13:30:00Z', '10:00', '19:00')).toBe(false); // 19:00 IST
    expect(inIstWindow('2026-11-27T17:30:00Z', '22:00', '06:00')).toBe(true); // 23:00 IST
  });
  it('formats', () => {
    expect(fmtDayLabel('2026-11-27T09:00:00Z')).toBe('Fri, 27 Nov');
    expect(fmtTime('2026-11-27T11:30:00Z')).toBe('17:00');
    expect(fmtDuration(222)).toBe('3m 42s');
    expect(fmtDuration(90)).toBe('1m 30s');
    expect(fmtDuration(0)).toBe('0s');
    expect(fmtTalk(4 * 3600 + 21 * 60)).toBe('4h 21m');
    expect(fmtTalk(48 * 60)).toBe('48m');
  });
});

// India Standard Time helpers. A "day" is the IST calendar day (00:00–23:59:59 IST).
// IST has no daylight saving, so a fixed +05:30 offset is exact.
export const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 86_400_000;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

type DateInput = Date | string | number;
const ms = (d: DateInput): number => (d instanceof Date ? d.getTime() : new Date(d).getTime());
const shifted = (d: DateInput) => new Date(ms(d) + IST_OFFSET_MS);
const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' of the IST calendar day that contains the instant. */
export function istDay(d: DateInput = Date.now()): string {
  return shifted(d).toISOString().slice(0, 10);
}

export interface IstParts {
  day: string;
  hour: number;
  minute: number;
  weekday: number;
}

export function istNow(now: DateInput = Date.now()): IstParts {
  const t = shifted(now);
  return {
    day: t.toISOString().slice(0, 10),
    hour: t.getUTCHours(),
    minute: t.getUTCMinutes(),
    weekday: t.getUTCDay(),
  };
}

/** IST hour (0–23) of an instant. */
export function istHour(d: DateInput): number {
  return shifted(d).getUTCHours();
}

/** UTC instant at which the IST day starts (00:00 IST). */
export function istDayStartUtc(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - IST_OFFSET_MS);
}

/** UTC instant at which the IST day ends (exclusive: 00:00 IST next day). */
export function istDayEndUtc(day: string): Date {
  return new Date(istDayStartUtc(day).getTime() + DAY_MS);
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Days between two IST day strings (b - a). */
export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/** Converts an IST wall-clock time on an IST day to a UTC Date. hhmm = 'HH:MM'. */
export function istDateTimeToUtc(day: string, hhmm: string): Date {
  const [h = '0', m = '0'] = hhmm.split(':');
  return new Date(istDayStartUtc(day).getTime() + (Number(h) * 60 + Number(m)) * 60_000);
}

/** Share (0–1) of the IST day that has passed. */
export function dayFractionElapsed(now: DateInput = Date.now()): number {
  const t = ms(now);
  const start = istDayStartUtc(istDay(t)).getTime();
  return Math.min(1, Math.max(0, (t - start) / DAY_MS));
}

/** Minutes since IST midnight. */
export function istMinuteOfDay(now: DateInput = Date.now()): number {
  const p = istNow(now);
  return p.hour * 60 + p.minute;
}

/** True when 'HH:MM' window contains the IST time of `now` (handles windows that cross midnight). */
export function inIstWindow(now: DateInput, start: string, end: string): boolean {
  const toMin = (s: string) => {
    const [h = '0', m = '0'] = s.split(':');
    return Number(h) * 60 + Number(m);
  };
  const cur = istMinuteOfDay(now);
  const a = toMin(start);
  const b = toMin(end);
  return a <= b ? cur >= a && cur < b : cur >= a || cur < b;
}

/** 'Fri, 27 Nov' */
export function fmtDayLabel(d: DateInput): string {
  const t = shifted(d);
  return `${WEEKDAYS[t.getUTCDay()]}, ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
}

/** '27 Nov' */
export function fmtShortDate(d: DateInput): string {
  const t = shifted(d);
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
}

/** 'Fri' */
export function fmtWeekday(d: DateInput): string {
  return WEEKDAYS[shifted(d).getUTCDay()] ?? '';
}

/** '17:00' (IST, 24-hour) */
export function fmtTime(d: DateInput): string {
  const t = shifted(d);
  return `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

/** '11 am', '5:30 pm' */
export function fmtTime12(d: DateInput): string {
  const t = shifted(d);
  const h = t.getUTCHours();
  const m = t.getUTCMinutes();
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${m ? `:${pad(m)}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

/** Relative label used in lists: 'Today', 'Tomorrow', 'Yesterday', 'Fri' (this week) or '22 Nov'. */
export function fmtRelativeDay(d: DateInput, now: DateInput = Date.now()): string {
  const diff = dayDiff(istDay(now), istDay(d));
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return fmtWeekday(d);
  return fmtShortDate(d);
}

/** Greeting by IST hour. */
export function greeting(now: DateInput = Date.now()): string {
  const h = istHour(now);
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** '3m 42s', '45s', '1h 02m' */
export function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${pad(Math.floor((s % 3600) / 60))}m`;
}

/** Talk-time style: '48m', '4h 21m' */
export function fmtTalk(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
}

export const weekdayName = (i: number) => WEEKDAYS[i] ?? '';
export const monthName = (i: number) => MONTHS[i] ?? '';

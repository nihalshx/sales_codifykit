import { POSITIVE_OUTCOMES, type Outcome } from './status';

/** Business rules (BUILD_PLAN §4). Shared so the apps can explain them; the API enforces them. */
export const RULES = {
  defaultMinCalls: 10,
  closeRatio: 0.7,
  minPositiveNotes: 15,
  shortCallSec: 10,
  shortCallDailyLimit: 5,
  retryHours: 2,
  maxRetryAttempts: 3,
  pwaRingAllowanceSec: 8,
  pwaMaxEstimateSec: 2 * 60 * 60,
  maxCallSec: 4 * 60 * 60,
  missedAfterMin: 15,
  onCallWindowMin: 10,
  behindNudgeRatio: 0.5,
  idleMinutes: 45,
  maxFollowUpDays: 180,
} as const;

export interface OutcomeInput {
  durationSec: number;
  outcome: Outcome;
  reason?: string | null;
  notes?: string | null;
  followUpAt?: string | null;
}

export type RuleCheck = { ok: true } | { ok: false; code: string; message: string; field: string };

/** Validates an outcome against §4.3 / §4.4. Runs in the apps (to explain) and on the server (to enforce). */
export function validateOutcome(input: OutcomeInput, now: Date = new Date()): RuleCheck {
  const { durationSec, outcome } = input;
  const notes = (input.notes ?? '').trim();
  const positive = POSITIVE_OUTCOMES.includes(outcome);
  if (positive && durationSec <= 0) {
    return {
      ok: false,
      code: 'positive_needs_connection',
      field: 'outcome',
      message:
        'This call lasted 0 seconds, so it can’t be Interested, Meeting or Won. Choose Not picked or Call back.',
    };
  }
  if (positive && notes.length < RULES.minPositiveNotes) {
    return {
      ok: false,
      code: 'notes_too_short',
      field: 'notes',
      message: `Add a note of at least ${RULES.minPositiveNotes} characters about what they said.`,
    };
  }
  if (outcome === 'interested' || outcome === 'call_back' || outcome === 'meeting') {
    if (!input.followUpAt) {
      return {
        ok: false,
        code: 'follow_up_required',
        field: 'followUpAt',
        message: outcome === 'meeting' ? 'Pick the meeting date and time.' : 'Pick when to follow up.',
      };
    }
    const at = Date.parse(input.followUpAt);
    if (Number.isNaN(at)) {
      return { ok: false, code: 'follow_up_invalid', field: 'followUpAt', message: 'That date isn’t valid.' };
    }
    if (at < now.getTime() - 5 * 60_000) {
      return {
        ok: false,
        code: 'follow_up_in_past',
        field: 'followUpAt',
        message: 'The follow-up time is in the past.',
      };
    }
    if (at > now.getTime() + RULES.maxFollowUpDays * 86_400_000) {
      return {
        ok: false,
        code: 'follow_up_too_far',
        field: 'followUpAt',
        message: 'Pick a date within the next 6 months.',
      };
    }
  }
  if (outcome === 'not_interested' && !input.reason) {
    return { ok: false, code: 'reason_required', field: 'reason', message: 'Pick why they said no.' };
  }
  return { ok: true };
}

/** Password policy, shared by the zod schema and screens that don't load zod. Returns a problem or null. */
export function passwordProblem(p: string): string | null {
  if (p.length < 10) return 'Use at least 10 characters';
  if (p.length > 128) return 'Use at most 128 characters';
  if (!/[a-zA-Z]/.test(p) || !/\d/.test(p)) return 'Use letters and at least one number';
  return null;
}

/** iPhone web app: estimated talk time from when the dialler opened to when the app came back. */
export function estimatePwaDuration(tappedAtMs: number, returnedAtMs: number): number {
  const raw = Math.round((returnedAtMs - tappedAtMs) / 1000) - RULES.pwaRingAllowanceSec;
  return Math.max(0, Math.min(RULES.pwaMaxEstimateSec, raw));
}

export function isConnected(durationSec: number): boolean {
  return durationSec > 0;
}

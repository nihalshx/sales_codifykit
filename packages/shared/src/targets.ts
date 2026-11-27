import { RULES } from './rules';
import type { Platform } from './status';

export type TargetScope = 'org' | 'team' | 'user';

export interface TargetRow {
  scope: TargetScope;
  scopeId: string;
  minCalls: number;
  minConnected: number | null;
  minTalkMinutes: number | null;
  effectiveFrom: string; // IST day
  inherit?: boolean | number;
  createdAt: string;
}

export interface EffectiveTarget {
  minCalls: number;
  minConnected: number | null;
  minTalkMinutes: number | null;
  source: TargetScope | 'default';
  effectiveFrom: string | null;
}

/** Lookup order: executive override → team override → organisation default (BUILD_PLAN §4.1). */
export function resolveTarget(
  rows: TargetRow[],
  who: { userId: string; teamId: string | null; orgId: string },
  day: string,
): EffectiveTarget {
  const latest = (scope: TargetScope, id: string | null) => {
    if (!id) return undefined;
    return rows
      .filter((r) => r.scope === scope && r.scopeId === id && r.effectiveFrom <= day)
      .sort((a, b) =>
        a.effectiveFrom === b.effectiveFrom
          ? b.createdAt.localeCompare(a.createdAt)
          : b.effectiveFrom.localeCompare(a.effectiveFrom),
      )[0];
  };
  const levels: Array<[TargetScope, string | null]> = [
    ['user', who.userId],
    ['team', who.teamId],
    ['org', who.orgId],
  ];
  for (const [scope, id] of levels) {
    const r = latest(scope, id);
    if (r && !r.inherit) {
      return {
        minCalls: r.minCalls,
        minConnected: r.minConnected,
        minTalkMinutes: r.minTalkMinutes,
        source: scope,
        effectiveFrom: r.effectiveFrom,
      };
    }
  }
  return {
    minCalls: RULES.defaultMinCalls,
    minConnected: null,
    minTalkMinutes: null,
    source: 'default',
    effectiveFrom: null,
  };
}

export type TargetStatus = 'hit' | 'close' | 'missed' | 'on_track' | 'behind';

export interface DayNumbers {
  calls: number;
  connected: number;
  talkSecVerified: number;
}

/** Hit / Close / Missed once the day is over; On track / Behind during the day. */
export function targetStatus(
  n: DayNumbers,
  t: Pick<EffectiveTarget, 'minCalls' | 'minConnected' | 'minTalkMinutes'>,
  opts: { platform: Platform | null; dayEnded: boolean; fractionElapsed: number },
): TargetStatus {
  const callsOnly = opts.platform === 'ios_pwa'; // iPhone executives are judged on calls only
  const hit =
    n.calls >= t.minCalls &&
    (callsOnly || t.minConnected == null || n.connected >= t.minConnected) &&
    (callsOnly || t.minTalkMinutes == null || n.talkSecVerified / 60 >= t.minTalkMinutes);
  if (hit) return 'hit';
  if (opts.dayEnded) return n.calls >= t.minCalls * RULES.closeRatio ? 'close' : 'missed';
  const progress = t.minCalls > 0 ? n.calls / t.minCalls : 1;
  return progress >= opts.fractionElapsed ? 'on_track' : 'behind';
}

export const TARGET_STATUS_LABEL: Record<TargetStatus, string> = {
  hit: 'Target hit',
  close: 'Close',
  missed: 'Missed',
  on_track: 'On track',
  behind: 'Behind',
};

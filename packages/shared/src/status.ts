import type { ColorToken } from './tokens';

export const LEAD_STATUSES = [
  'new',
  'call_back',
  'no_answer',
  'interested',
  'meeting',
  'won',
  'not_interested',
  'wrong_number',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const STATUS_LABEL: Record<LeadStatus, string> = {
  new: 'New',
  call_back: 'Call back',
  no_answer: 'No answer',
  interested: 'Interested',
  meeting: 'Meeting set',
  won: 'Won',
  not_interested: 'Not interested',
  wrong_number: 'Wrong number',
};

/** Status colours — used the same way everywhere (BUILD_PLAN §3). */
export const STATUS_STYLE: Record<LeadStatus, { bg: ColorToken; fg: ColorToken }> = {
  new: { bg: 'chipNew', fg: 'inkSoft' },
  call_back: { bg: 'amberSoft', fg: 'amberInk' },
  no_answer: { bg: 'amberSoft', fg: 'amberInk' },
  interested: { bg: 'lavSoft', fg: 'blueDeep' },
  meeting: { bg: 'mintSoft', fg: 'mintInk' },
  won: { bg: 'mint', fg: 'mintInkDeep' },
  not_interested: { bg: 'redSoft', fg: 'redInk' },
  wrong_number: { bg: 'redSoft', fg: 'redInk' },
};

export const OPEN_STATUSES: readonly LeadStatus[] = [
  'new',
  'call_back',
  'no_answer',
  'interested',
  'meeting',
];
export const CLOSED_STATUSES: readonly LeadStatus[] = ['won', 'not_interested', 'wrong_number'];

/** Maps the "Status" column of an import file to a lead status. */
export function parseStatusLabel(label: string | null | undefined): LeadStatus | null {
  const k = (label ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
  if (!k) return 'new';
  const map: Record<string, LeadStatus> = {
    new: 'new',
    'call back': 'call_back',
    callback: 'call_back',
    'call back later': 'call_back',
    'no answer': 'no_answer',
    'not picked': 'no_answer',
    busy: 'no_answer',
    interested: 'interested',
    'meeting set': 'meeting',
    meeting: 'meeting',
    won: 'won',
    'not interested': 'not_interested',
    'wrong number': 'wrong_number',
  };
  return map[k] ?? null;
}

export const OUTCOMES = [
  'interested',
  'call_back',
  'not_interested',
  'not_picked',
  'wrong_number',
  'meeting',
  'won',
] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_LABEL: Record<Outcome, string> = {
  interested: 'Interested',
  call_back: 'Call back',
  not_interested: 'Not interested',
  not_picked: 'Not picked / Busy',
  wrong_number: 'Wrong number',
  meeting: 'Meeting set',
  won: 'Won',
};

/** Outcomes that need a connected call and a real note (anti-cheating §4.3). */
export const POSITIVE_OUTCOMES: readonly Outcome[] = ['interested', 'meeting', 'won'];
/** Outcomes that mean the executive actually spoke to someone. */
export const CONNECTED_OUTCOMES: readonly Outcome[] = [
  'interested',
  'call_back',
  'not_interested',
  'meeting',
  'won',
];

export const OUTCOME_TO_STATUS: Record<Outcome, LeadStatus> = {
  interested: 'interested',
  call_back: 'call_back',
  not_interested: 'not_interested',
  not_picked: 'no_answer',
  wrong_number: 'wrong_number',
  meeting: 'meeting',
  won: 'won',
};

export const NOT_INTERESTED_REASONS = ['price', 'has_agency', 'not_needed', 'other'] as const;
export type NotInterestedReason = (typeof NOT_INTERESTED_REASONS)[number];
export const REASON_LABEL: Record<NotInterestedReason, string> = {
  price: 'Price',
  has_agency: 'Has an agency',
  not_needed: 'Not needed',
  other: 'Other',
};

export const FOLLOW_UP_KINDS = ['call_back', 'interested', 'retry', 'meeting'] as const;
export type FollowUpKind = (typeof FOLLOW_UP_KINDS)[number];
export const FOLLOW_UP_LABEL: Record<FollowUpKind, string> = {
  call_back: 'Call back',
  interested: 'Interested',
  retry: 'No answer · retry',
  meeting: 'Meeting',
};

/** Lead score badge: 70+ black, 40–69 lavender, below 40 grey. */
export function scoreStyle(score: number): { bg: ColorToken; fg: ColorToken } {
  if (score >= 70) return { bg: 'ink', fg: 'white' };
  if (score >= 40) return { bg: 'lav', fg: 'blueInk' };
  return { bg: 'chip', fg: 'inkSoft' };
}

/** Pipeline steps shown on the lead page (NAppLead). */
export const PIPELINE_STEPS = ['Lead imported', 'Contacted', 'Interested', 'Meeting set', 'Won'] as const;

/** Index (0–4) of the pipeline step a lead has reached. */
export function pipelineStage(status: LeadStatus, attempts: number): number {
  switch (status) {
    case 'won':
      return 4;
    case 'meeting':
      return 3;
    case 'interested':
      return 2;
    case 'new':
      return attempts > 0 ? 1 : 0;
    default:
      return 1;
  }
}

export type Role = 'admin' | 'head' | 'exec';
export const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', head: 'Head', exec: 'Executive' };
export type Platform = 'android' | 'ios_pwa' | 'web';
export type CallSource = 'android_calllog' | 'pwa_estimate';

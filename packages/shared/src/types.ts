// API response shapes, shared by the API and every client.
import type { EffectiveTarget, TargetStatus } from './targets';
import type { CallSource, FollowUpKind, LeadStatus, Outcome, Platform, Role } from './status';

export interface ApiErrorBody {
  error: { code: string; message: string; field?: string; details?: unknown };
}

export interface MeUser {
  id: string;
  fullName: string;
  username: string;
  role: Role;
  orgId: string;
  orgName: string;
  teamId: string | null;
  teamName: string | null;
  platform: Platform | null;
  mustChangePassword: boolean;
  needsTotp: boolean;
  totpEnabled: boolean;
  needsConsent: boolean;
}

export interface TodayNumbers {
  day: string;
  calls: number;
  connected: number;
  talkSec: number;
  talkSecVerified: number;
  target: EffectiveTarget;
  status: TargetStatus;
  rank: number | null;
  teamSize: number;
}

export interface PendingCall {
  id: string;
  leadId: string;
  businessName: string;
  phoneE164: string;
  startedAt: string;
  source: CallSource;
}

export interface MeResponse {
  user: MeUser;
  today?: TodayNumbers;
  pendingCall?: PendingCall | null;
  unreadNotifications: number;
  vapidPublicKey?: string | null;
}

export interface LoginResponse {
  token?: string; // app/PWA only
  expiresAt: string;
  user: MeUser;
}

export interface UserRow {
  id: string;
  fullName: string;
  username: string;
  role: Role;
  teamId: string | null;
  teamName: string | null;
  isActive: boolean;
  platform: Platform | null;
  deviceLabel: string | null;
  deviceBoundAt: string | null;
  totpEnabled: boolean;
  mustChangePassword: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface TeamRow {
  id: string;
  name: string;
  headUserId: string | null;
  headName: string | null;
  members: number;
}

export interface LeadListItem {
  id: string;
  businessName: string;
  category: string | null;
  area: string | null;
  phoneE164: string;
  phoneType: string | null;
  score: number;
  status: LeadStatus;
  attempts: number;
  topProblem: string | null;
  problemsCount: number;
  assignedTo: string | null;
  assigneeName: string | null;
  teamId: string | null;
  lastCalledAt: string | null;
  nextFollowUpAt: string | null;
  whatsappUrl: string | null;
  updatedAt: string;
}

export interface LeadListResponse {
  items: LeadListItem[];
  nextCursor: string | null;
}

export interface LeadCounts {
  all: number;
  open: number;
  hot: number;
  winRate: number;
  byStatus: Record<LeadStatus, number>;
}

export interface CallRow {
  id: string;
  userId: string;
  userName: string | null;
  startedAt: string;
  durationSec: number;
  source: CallSource;
  outcome: Outcome | null;
  reason: string | null;
  notes: string | null;
  followUpAt: string | null;
  flagged: string | null;
}

export interface LeadDetail extends LeadListItem {
  email: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  mapsUrl: string | null;
  whatsappE164: string | null;
  problems: string[];
  services: string[];
  openingLine: string;
  whatsappText: string;
  notes: string | null;
  extra: Record<string, string>;
  importFileName: string | null;
  createdAt: string;
  calls: CallRow[];
  openFollowUp: FollowUpItem | null;
}

export interface FollowUpItem {
  id: string;
  leadId: string;
  businessName: string;
  phoneE164: string;
  status: LeadStatus;
  userId: string;
  userName: string | null;
  dueAt: string;
  kind: FollowUpKind;
  note: string | null;
  attempts: number;
  missed: boolean;
}

export interface FollowUpsResponse {
  missed: FollowUpItem[];
  today: FollowUpItem[];
  upcoming: FollowUpItem[];
  week: Array<{ day: string; count: number; missed: number }>;
}

export interface CallStartResponse {
  callId: string;
  startedAt: string;
  phoneE164: string;
  source: CallSource;
}

export interface CallCompleteResponse {
  ok: true;
  flagged: string | null;
  followUpId: string | null;
  nextLeadId: string | null;
  today: TodayNumbers;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string | null;
  body: string | null;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export interface ExecLive {
  id: string;
  fullName: string;
  teamId: string | null;
  platform: Platform | null;
  calls: number;
  connected: number;
  talkSec: number;
  lastCallAt: string | null;
  onCall: boolean;
  idleMin: number | null;
  minCalls: number;
  status: TargetStatus;
  hourly: number[]; // 24 IST hours, calls per hour
}

export interface DashboardLive {
  day: string;
  now: string;
  fractionElapsed: number;
  execs: ExecLive[];
  kpis: {
    calls: number;
    callsPrev: number;
    talkSec: number;
    talkSecPrev: number;
    connected: number;
    missedFollowUps: number;
  };
  hours: Array<{ hour: number; connected: number; notConnected: number }>;
  pipeline: { inPlay: number; contacted: number; interested: number; meeting: number; won: number };
  alerts: Array<{
    kind: 'idle' | 'missed' | 'deal' | 'flag' | 'info';
    title: string;
    body: string;
    at: string;
  }>;
}

export interface ReportsResponse {
  from: string;
  to: string;
  byHour: Array<{ hour: number; calls: number; connected: number }>;
  reasons: Array<{ reason: string; count: number }>;
  services: Array<{ service: string; count: number }>;
  leaderboard: Array<{
    userId: string;
    fullName: string;
    calls: number;
    connected: number;
    talkSec: number;
    interested: number;
    meetings: number;
    won: number;
    daysHit: number;
    days: number;
  }>;
  funnel: { contacted: number; connected: number; interested: number; meeting: number; won: number };
  byDay: Array<{ day: string; calls: number; connected: number }>;
}

export interface FlagItem {
  id: string;
  kind: 'short_connected' | 'positive_on_zero';
  userId: string;
  userName: string;
  leadId: string | null;
  businessName: string | null;
  at: string;
  detail: string;
}

export interface ExecStats {
  userId: string;
  range: 'week' | 'month';
  days: Array<{
    day: string;
    calls: number;
    connected: number;
    minCalls: number;
    status: TargetStatus | null;
  }>;
  totals: {
    calls: number;
    connected: number;
    talkSec: number;
    talkSecVerified: number;
    interested: number;
    meetings: number;
    won: number;
    notInterested: number;
  };
  rank: number | null;
  teamSize: number;
  streak: number;
}

export interface AuditItem {
  id: string;
  actorId: string | null;
  actorName: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  meta: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

export interface ImportChunkResponse {
  importId: string;
  inserted: number;
  duplicates: number;
  assigned: Record<string, number>;
}

/** A diagnostic from the phone app (crash, slow start). Device model and OS only — no personal data. */
export interface AppLogEntry {
  kind: 'js_error' | 'startup' | 'splash_timeout';
  message: string;
  stack?: string;
  fatal?: boolean;
  appVersion: string;
  platform: 'android' | 'ios' | 'web';
  os?: string;
  device?: string;
  /** milliseconds since the app's JavaScript started */
  ms?: number;
}

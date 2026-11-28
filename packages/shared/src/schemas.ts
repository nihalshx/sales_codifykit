// Request schemas shared by the API (to validate) and the apps (to type requests).
import { z } from 'zod';
import { FOLLOW_UP_KINDS, LEAD_STATUSES, NOT_INTERESTED_REASONS, OUTCOMES } from './status';
import { passwordProblem } from './rules';
import type { AppLogEntry } from './types';

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
const isoDate = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
const istDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const idSchema = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, 'Invalid id');

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/, 'Use 3–32 letters, numbers, dots, dashes or underscores');

export const passwordSchema = z.string().superRefine((p, ctx) => {
  const problem = passwordProblem(p);
  if (problem) ctx.addIssue({ code: 'custom', message: problem });
});

export const platformSchema = z.enum(['web', 'android', 'ios_pwa']);
export const roleSchema = z.enum(['admin', 'head', 'exec']);

export const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(64),
  password: z.string().min(1).max(200),
  turnstileToken: z.string().max(4096).optional(),
  totp: z
    .string()
    .transform((s) => s.replace(/\s/g, ''))
    .pipe(z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'))
    .optional(),
  deviceId: z.string().min(8).max(200).optional(),
  deviceLabel: z.string().max(120).optional(),
  platform: platformSchema,
  as: z.enum(['admin', 'head']).optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: passwordSchema,
});

export const totpCodeSchema = z.object({
  code: z
    .string()
    .transform((s) => s.replace(/\s/g, ''))
    .pipe(z.string().regex(/^\d{6}$/, 'Enter the 6-digit code')),
});

export const consentSchema = z.object({ accepted: z.literal(true) });

export const createUserSchema = z.object({
  fullName: trimmed(2, 80),
  username: usernameSchema,
  role: roleSchema,
  teamId: idSchema.nullish(),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    fullName: trimmed(2, 80),
    username: usernameSchema,
    role: roleSchema,
    teamId: idSchema.nullable(),
    isActive: z.boolean(),
  })
  .partial();
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const teamSchema = z.object({ name: trimmed(2, 60), headUserId: idSchema.nullish() });
export const teamPatchSchema = teamSchema.partial();

export const leadStatusSchema = z.enum(LEAD_STATUSES);

const strList = z.array(z.string().trim().max(300)).max(40);
const optText = (max: number) => z.string().trim().max(max).nullish();

export const importRowSchema = z.object({
  businessName: trimmed(1, 200),
  category: optText(200),
  area: optText(200),
  phoneRaw: z.string().max(40),
  phoneE164: z.string().regex(/^\+\d{6,15}$/),
  phoneType: z.enum(['Mobile', 'Landline']),
  whatsappE164: z
    .string()
    .regex(/^\+\d{6,15}$/)
    .nullish(),
  email: optText(200),
  website: optText(500),
  instagram: optText(500),
  facebook: optText(500),
  mapsUrl: optText(500),
  score: z.number().int().min(0).max(100),
  problems: strList,
  services: strList,
  openingLine: optText(2000),
  whatsappText: optText(2000),
  status: leadStatusSchema,
  followUpAt: isoDate.nullish(),
  attempts: z.number().int().min(0).max(99),
  notes: optText(2000),
  extra: z.record(z.string().max(60), z.string().max(500)).optional(),
  assignTo: idSchema.nullish(),
});
export type ImportRow = z.infer<typeof importRowSchema>;

export const importOptionsSchema = z.object({
  keepStatuses: z.boolean(),
  skipClosed: z.boolean(),
  personalise: z.boolean(),
  notify: z.boolean(),
  mode: z.enum(['even', 'manual', 'by_field', 'none']),
  nameToReplace: z.string().max(60).nullish(),
});

export const importChunkSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  importId: idSchema.optional(),
  final: z.boolean(),
  teamId: idSchema.nullish(),
  options: importOptionsSchema,
  fileStats: z
    .object({
      total: z.number().int().min(0),
      errors: z.number().int().min(0),
      duplicates: z.number().int().min(0),
      skipped: z.number().int().min(0),
    })
    .optional(),
  rows: z.array(importRowSchema).max(500),
});
export type ImportChunk = z.infer<typeof importChunkSchema>;

export const importCheckSchema = z.object({ phones: z.array(z.string().regex(/^\+\d{6,15}$/)).max(5000) });

export const assignSchema = z.object({
  leadIds: z.array(idSchema).min(1).max(1000),
  mode: z.enum(['even', 'manual', 'by_field', 'single']),
  userIds: z.array(idSchema).max(200).default([]),
  counts: z.record(idSchema, z.number().int().min(0).max(10000)).optional(),
  field: z.enum(['area', 'category']).optional(),
  mapping: z.record(z.string().max(200), idSchema).optional(),
  notify: z.boolean().default(true),
});
export type AssignInput = z.infer<typeof assignSchema>;

export const unassignSchema = z.object({ leadIds: z.array(idSchema).min(1).max(1000) });

export const leadPatchSchema = z
  .object({
    businessName: trimmed(1, 200),
    category: optText(200),
    area: optText(200),
    phone: z.string().max(40),
    email: optText(200),
    website: optText(500),
    instagram: optText(500),
    facebook: optText(500),
    mapsUrl: optText(500),
    score: z.number().int().min(0).max(100),
    status: leadStatusSchema,
    notes: optText(2000),
    openingLine: optText(2000),
  })
  .partial();
export type LeadPatch = z.infer<typeof leadPatchSchema>;

export const callStartSchema = z.object({ leadId: idSchema });

export const callCompleteSchema = z.object({
  durationSec: z
    .number()
    .int()
    .min(0)
    .max(4 * 3600),
  source: z.enum(['android_calllog', 'pwa_estimate']),
  deviceCallId: z.string().max(64).nullish(),
  outcome: z.enum(OUTCOMES),
  reason: z.enum(NOT_INTERESTED_REASONS).nullish(),
  notes: z.string().trim().max(2000).nullish(),
  followUpAt: isoDate.nullish(),
});
export type CallCompleteInput = z.infer<typeof callCompleteSchema>;

export const callSyncSchema = z.object({
  entries: z
    .array(
      z.object({
        deviceCallId: z.string().min(1).max(64),
        number: z.string().max(40),
        date: z.number().int().positive(), // epoch ms
        duration: z
          .number()
          .int()
          .min(0)
          .max(4 * 3600),
      }),
    )
    .max(200),
});
export type CallSyncInput = z.infer<typeof callSyncSchema>;

export const followUpCreateSchema = z.object({
  leadId: idSchema,
  dueAt: isoDate,
  kind: z.enum(FOLLOW_UP_KINDS).default('call_back'),
});

export const followUpPatchSchema = z.object({ dueAt: isoDate });

export const targetPutSchema = z.object({
  scope: z.enum(['org', 'team', 'user']),
  scopeId: z.string().min(1).max(40),
  minCalls: z.number().int().min(1).max(500),
  minConnected: z.number().int().min(0).max(500).nullish(),
  minTalkMinutes: z.number().int().min(0).max(1440).nullish(),
  applyToday: z.boolean().default(false),
  inherit: z.boolean().default(false),
});
export type TargetPut = z.infer<typeof targetPutSchema>;

export const settingsSchema = z.object({
  alertWindowStart: hhmm,
  alertWindowEnd: hhmm,
  idleMinutes: z.number().int().min(15).max(240),
  autoReassignDays: z.number().int().min(0).max(90),
  summaryEmails: z.array(z.email()).max(20),
  orgName: trimmed(2, 80),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Omit<Settings, 'orgName'> = {
  alertWindowStart: '10:00',
  alertWindowEnd: '19:00',
  idleMinutes: 45,
  autoReassignDays: 0,
  summaryEmails: [],
};

/** Web Push subscriptions must point at a real browser push service (no arbitrary URLs). */
const PUSH_HOSTS = [
  /\.push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /\.push\.services\.mozilla\.com$/,
  /\.notify\.windows\.com$/,
];
export function isPushServiceUrl(u: string): boolean {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && PUSH_HOSTS.some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}

export const pushTokenSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('expo'), token: z.string().regex(/^Expo(nent)?PushToken\[.+\]$/) }),
  z.object({
    kind: z.literal('webpush'),
    subscription: z.object({
      endpoint: z.url().refine(isPushServiceUrl, 'Unknown push service'),
      keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
    }),
  }),
]);

export const reportQuerySchema = z.object({
  from: istDay,
  to: istDay,
  teamId: idSchema.optional(),
});

export const leadListQuerySchema = z.object({
  status: z.string().max(200).optional(),
  assignee: z.string().max(40).optional(),
  teamId: idSchema.optional(),
  q: z.string().trim().max(40).optional(),
  area: z.string().max(200).optional(),
  category: z.string().max(200).optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  sort: z.enum(['score', 'recent', 'name']).default('score'),
});

/** POST /api/app/log — diagnostics from the phone app; size-capped, no personal data. */
export const appLogSchema = z.object({
  kind: z.enum(['js_error', 'startup', 'splash_timeout']),
  message: z.string().max(500),
  stack: z.string().max(4000).optional(),
  fatal: z.boolean().optional(),
  appVersion: z.string().max(20),
  platform: z.enum(['android', 'ios', 'web']),
  os: z.string().max(40).optional(),
  device: z.string().max(80).optional(),
  ms: z.number().int().min(0).max(3_600_000).optional(),
}) satisfies z.ZodType<AppLogEntry>;

// CSV / Excel lead import (BUILD_PLAN §5). Pure functions shared by the web app and the API.
import { normalizePhone, type PhoneType } from './phone';
import { parseStatusLabel, type LeadStatus } from './status';
import { istDateTimeToUtc } from './time';
import { detectNameToReplace, templatize, whatsappTextFromUrl } from './template';

export type LeadField =
  | 'score'
  | 'business'
  | 'category'
  | 'area'
  | 'phone'
  | 'phoneType'
  | 'call'
  | 'whatsapp'
  | 'problems'
  | 'services'
  | 'openingLine'
  | 'status'
  | 'followUp'
  | 'attempts'
  | 'notes'
  | 'email'
  | 'website'
  | 'instagram'
  | 'facebook'
  | 'whatsappNumber'
  | 'mapsUrl'
  | 'niche';

const ALIASES: Record<LeadField, string[]> = {
  score: ['score', 'lead score'],
  business: ['business', 'business name', 'company', 'name'],
  category: ['category'],
  area: ['area', 'locality', 'location'],
  phone: ['phone', 'phone number', 'mobile', 'contact number'],
  phoneType: ['phone type'],
  call: ['call'],
  whatsapp: ['whatsapp', 'whatsapp link'],
  problems: ['problems', 'problems found'],
  services: ['services to pitch', 'services'],
  openingLine: ['opening line', 'script'],
  status: ['status'],
  followUp: ['follow-up date', 'follow up date', 'followup date', 'follow-up'],
  attempts: ['attempts'],
  notes: ['notes'],
  email: ['email', 'e-mail'],
  website: ['website', 'site', 'url'],
  instagram: ['instagram'],
  facebook: ['facebook'],
  whatsappNumber: ['whatsapp number', 'whatsapp no'],
  mapsUrl: ['google maps', 'maps link', 'google maps link', 'maps'],
  niche: ['niche'],
};

/** The 17 columns of the standard Codifykit export. */
export const STANDARD_FIELDS: LeadField[] = [
  'score',
  'business',
  'category',
  'area',
  'phone',
  'phoneType',
  'call',
  'whatsapp',
  'problems',
  'services',
  'openingLine',
  'status',
  'followUp',
  'attempts',
  'notes',
  'email',
  'website',
];
export const OPTIONAL_FIELDS: LeadField[] = ['instagram', 'facebook', 'whatsappNumber', 'mapsUrl', 'niche'];

const norm = (h: string) =>
  h
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export interface HeaderMatch {
  /** field → original header */
  fields: Partial<Record<LeadField, string>>;
  /** headers we don't know; kept in extra_json */
  unknown: string[];
  standardMatched: number;
  isCodifykitFormat: boolean;
  missingRequired: LeadField[];
}

export function matchHeaders(headers: string[]): HeaderMatch {
  const fields: Partial<Record<LeadField, string>> = {};
  const unknown: string[] = [];
  for (const h of headers) {
    const n = norm(h);
    if (!n) continue;
    const f = (Object.keys(ALIASES) as LeadField[]).find((k) => !fields[k] && ALIASES[k].includes(n));
    if (f) fields[f] = h;
    else unknown.push(h);
  }
  const standardMatched = STANDARD_FIELDS.filter((f) => fields[f]).length;
  const missingRequired = (['business', 'phone'] as LeadField[]).filter((f) => !fields[f]);
  return {
    fields,
    unknown,
    standardMatched,
    isCodifykitFormat: standardMatched === STANDARD_FIELDS.length,
    missingRequired,
  };
}

export interface ParsedLead {
  rowNumber: number; // 1-based data row number in the file
  businessName: string;
  category: string | null;
  area: string | null;
  phoneRaw: string;
  phoneE164: string;
  phoneType: 'Mobile' | 'Landline';
  whatsappE164: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  mapsUrl: string | null;
  score: number;
  problems: string[];
  services: string[];
  openingLine: string | null;
  whatsappText: string | null;
  status: LeadStatus;
  followUpAt: string | null;
  attempts: number;
  notes: string | null;
  extra: Record<string, string>;
}

export interface RowError {
  rowNumber: number;
  businessName: string;
  message: string;
}

export interface ParseResult {
  match: HeaderMatch;
  leads: ParsedLead[];
  errors: RowError[];
  /** Same phone appears again in this file — the first copy is kept. */
  duplicatesInFile: RowError[];
  nameToReplace: string | null;
}

const clean = (v: unknown): string =>
  v == null
    ? ''
    : String(v)
        .replace(/\u00A0/g, ' ')
        .trim();
const orNull = (v: string) => (v ? v : null);

function parseDateOnly(v: string): string | null {
  const s = clean(v);
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s); // DD/MM/YYYY (India)
  if (m) return `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  if (/^\d{5}$/.test(s)) {
    // Excel serial date
    const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86_400_000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

function splitList(v: string, sep: RegExp): string[] {
  return clean(v)
    .split(sep)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 40)
    .map((x) => x.slice(0, 300));
}

const MAX = { name: 200, text: 2000, short: 200, url: 500 };

/** Parses raw records (header → value) into validated leads. */
export function parseLeadRecords(records: Array<Record<string, unknown>>, headers: string[]): ParseResult {
  const match = matchHeaders(headers);
  const F = match.fields;
  const get = (r: Record<string, unknown>, f: LeadField) => {
    const h = F[f];
    return h ? clean(r[h]) : '';
  };
  const leads: ParsedLead[] = [];
  const errors: RowError[] = [];
  const duplicatesInFile: RowError[] = [];
  const seen = new Set<string>();
  const openingLines: string[] = [];

  records.forEach((r, i) => {
    const rowNumber = i + 1;
    const businessName = get(r, 'business').slice(0, MAX.name);
    const phoneRaw = get(r, 'phone');
    const allBlank = Object.values(r).every((v) => !clean(v));
    if (allBlank) return;
    if (!businessName) {
      errors.push({ rowNumber, businessName: '(no name)', message: 'Business name is missing' });
      return;
    }
    const phone = normalizePhone(phoneRaw);
    if (!phone) {
      errors.push({
        rowNumber,
        businessName,
        message: phoneRaw ? `Phone "${phoneRaw}" isn't valid` : 'Phone is missing',
      });
      return;
    }
    if (seen.has(phone.e164)) {
      duplicatesInFile.push({ rowNumber, businessName, message: 'Same phone as an earlier row' });
      return;
    }
    seen.add(phone.e164);

    const typeCol = get(r, 'phoneType').toLowerCase();
    const resolvedType: PhoneType =
      typeCol.startsWith('land') || typeCol.startsWith('fixed')
        ? 'landline'
        : typeCol.startsWith('mob') || typeCol.startsWith('cell')
          ? 'mobile'
          : phone.type;
    const phoneType = resolvedType === 'landline' ? 'Landline' : 'Mobile';

    const statusLabel = get(r, 'status');
    const status = parseStatusLabel(statusLabel) ?? 'new';
    const scoreNum = Number.parseInt(get(r, 'score'), 10);
    const attemptsNum = Number.parseInt(get(r, 'attempts'), 10);
    const fuDay = parseDateOnly(get(r, 'followUp'));
    const waNumber = normalizePhone(get(r, 'whatsappNumber'));
    const openingLine = orNull(get(r, 'openingLine').slice(0, MAX.text));
    if (openingLine) openingLines.push(openingLine);

    const extra: Record<string, string> = {};
    for (const h of match.unknown) {
      const v = clean(r[h]);
      if (v) extra[h.slice(0, 60)] = v.slice(0, 500);
    }
    if (statusLabel && !parseStatusLabel(statusLabel)) extra['Original status'] = statusLabel;

    leads.push({
      rowNumber,
      businessName,
      category: orNull((get(r, 'niche') || get(r, 'category')).slice(0, MAX.short)),
      area: orNull(get(r, 'area').slice(0, MAX.short)),
      phoneRaw: phoneRaw.slice(0, 40),
      phoneE164: phone.e164,
      phoneType,
      whatsappE164: phoneType === 'Landline' && !waNumber ? null : (waNumber?.e164 ?? phone.e164),
      email: orNull(get(r, 'email').slice(0, MAX.short)),
      website: orNull(get(r, 'website').slice(0, MAX.url)),
      instagram: orNull(get(r, 'instagram').slice(0, MAX.url)),
      facebook: orNull(get(r, 'facebook').slice(0, MAX.url)),
      mapsUrl: orNull(get(r, 'mapsUrl').slice(0, MAX.url)),
      score: Number.isFinite(scoreNum) ? Math.max(0, Math.min(100, scoreNum)) : 0,
      problems: splitList(get(r, 'problems'), /;\s*/),
      services: splitList(get(r, 'services'), /,\s*/),
      openingLine,
      whatsappText: orNull((whatsappTextFromUrl(get(r, 'whatsapp')) ?? '').slice(0, MAX.text)),
      status,
      followUpAt: fuDay ? istDateTimeToUtc(fuDay, '11:00').toISOString() : null,
      attempts: Number.isFinite(attemptsNum) ? Math.max(0, Math.min(99, attemptsNum)) : 0,
      notes: orNull(get(r, 'notes').slice(0, MAX.text)),
      extra,
    });
  });

  return { match, leads, errors, duplicatesInFile, nameToReplace: detectNameToReplace(openingLines) };
}

export interface ImportOptions {
  keepStatuses: boolean;
  skipClosed: boolean;
  personalise: boolean;
  notify: boolean;
}

/** Applies the import options to parsed leads. Returns the leads that will be imported. */
export function applyImportOptions(
  leads: ParsedLead[],
  opts: ImportOptions,
  nameToReplace: string | null,
): ParsedLead[] {
  return leads
    .filter((l) => !(opts.skipClosed && (l.status === 'won' || l.status === 'not_interested')))
    .map((l) => ({
      ...l,
      status: opts.keepStatuses ? l.status : 'new',
      followUpAt: opts.keepStatuses ? l.followUpAt : null,
      attempts: opts.keepStatuses ? l.attempts : 0,
      openingLine: opts.personalise ? templatize(l.openingLine, nameToReplace) : l.openingLine,
      whatsappText: opts.personalise ? templatize(l.whatsappText, nameToReplace) : l.whatsappText,
    }));
}

export type SummaryKey =
  'new' | 'call_back' | 'interested' | 'won' | 'not_interested' | 'landlines' | 'errors';

/** Summary chips for the upload screen (NUpload). */
export function summarize(leads: ParsedLead[], errorCount: number): Record<SummaryKey, number> {
  const c = (pred: (l: ParsedLead) => boolean) => leads.filter(pred).length;
  return {
    new: c((l) => l.status === 'new'),
    call_back: c((l) => l.status === 'call_back' || l.status === 'no_answer'),
    interested: c((l) => l.status === 'interested' || l.status === 'meeting'),
    won: c((l) => l.status === 'won'),
    not_interested: c((l) => l.status === 'not_interested' || l.status === 'wrong_number'),
    landlines: c((l) => l.phoneType === 'Landline'),
    errors: errorCount,
  };
}

export function statusCounts(leads: Array<{ status: LeadStatus }>): Record<LeadStatus, number> {
  const out = {
    new: 0,
    call_back: 0,
    no_answer: 0,
    interested: 0,
    meeting: 0,
    won: 0,
    not_interested: 0,
    wrong_number: 0,
  } as Record<LeadStatus, number>;
  for (const l of leads) out[l.status]++;
  return out;
}

export const sortByScore = <T extends { score: number }>(a: T[]): T[] =>
  [...a].sort((x, y) => y.score - x.score);

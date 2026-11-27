import {
  firstName,
  renderTemplate,
  whatsappUrl,
  EXEC_NAME_KEY,
  type LeadListItem,
  type LeadStatus,
} from '@ck/shared';
import type { AuthUser } from '../env';
import { first, parseJson } from './db';
import { notFound } from './errors';

export interface LeadDb {
  id: string;
  org_id: string;
  team_id: string | null;
  business_name: string;
  category: string | null;
  area: string | null;
  phone_raw: string | null;
  phone_e164: string;
  phone_type: string | null;
  whatsapp_e164: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  maps_url: string | null;
  score: number;
  problems: string;
  services: string;
  opening_line_template: string | null;
  whatsapp_text_template: string | null;
  status: LeadStatus;
  attempts: number;
  notes: string | null;
  extra_json: string | null;
  next_follow_up_at: string | null;
  assigned_to: string | null;
  assigned_at: string | null;
  import_id: string | null;
  last_called_at: string | null;
  created_at: string;
  updated_at: string;
  assignee_name?: string | null;
}

/** WHERE fragment limiting leads to what the caller may see. */
export function leadScope(me: AuthUser, alias = 'l'): { sql: string; params: unknown[] } {
  if (me.role === 'admin') return { sql: `${alias}.org_id = ?`, params: [me.orgId] };
  if (me.role === 'head')
    return {
      sql: `${alias}.org_id = ? AND ${alias}.team_id = ?`,
      params: [me.orgId, me.teamId ?? '__none__'],
    };
  return { sql: `${alias}.org_id = ? AND ${alias}.assigned_to = ?`, params: [me.orgId, me.id] };
}

export async function scopedLead(db: D1Database, me: AuthUser, id: string): Promise<LeadDb> {
  const s = leadScope(me);
  const l = await first<LeadDb>(
    db,
    `SELECT l.*, u.full_name AS assignee_name FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
      WHERE l.id = ? AND ${s.sql}`,
    id,
    ...s.params,
  );
  if (!l) throw notFound('Lead not found.');
  return l;
}

export function render(tpl: string | null, execFullName: string | null | undefined): string {
  return renderTemplate(tpl, { [EXEC_NAME_KEY]: firstName(execFullName) || 'your name' });
}

export function toListItem(l: LeadDb & { assignee_name?: string | null }, viewerName?: string): LeadListItem {
  const problems = parseJson<string[]>(l.problems, []);
  const execName = l.assignee_name ?? viewerName ?? null;
  return {
    id: l.id,
    businessName: l.business_name,
    category: l.category,
    area: l.area,
    phoneE164: l.phone_e164,
    phoneType: l.phone_type,
    score: l.score,
    status: l.status,
    attempts: l.attempts,
    topProblem: problems[0] ?? null,
    problemsCount: problems.length,
    assignedTo: l.assigned_to,
    assigneeName: l.assignee_name ?? null,
    teamId: l.team_id,
    lastCalledAt: l.last_called_at,
    nextFollowUpAt: l.next_follow_up_at,
    whatsappUrl: l.whatsapp_e164
      ? whatsappUrl(l.whatsapp_e164, render(l.whatsapp_text_template, execName) || null)
      : null,
    updatedAt: l.updated_at,
  };
}

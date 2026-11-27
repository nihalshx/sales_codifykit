import { DEFAULT_SETTINGS, type Settings } from '@ck/shared';
import { first, parseJson } from './db';

export type OrgSettings = Omit<Settings, 'orgName'>;

export async function getSettings(db: D1Database, orgId: string): Promise<OrgSettings> {
  const row = await first<{ json: string }>(db, 'SELECT json FROM settings WHERE org_id = ?', orgId);
  return { ...DEFAULT_SETTINGS, ...parseJson<Partial<OrgSettings>>(row?.json, {}) };
}

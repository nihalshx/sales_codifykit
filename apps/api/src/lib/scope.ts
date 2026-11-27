// Scope guards: everything is limited to the caller's organisation, and for heads to their own team.
import type { AuthUser } from '../env';
import { first } from './db';
import { notFound } from './errors';

export interface UserDb {
  id: string;
  org_id: string;
  team_id: string | null;
  role: 'admin' | 'head' | 'exec';
  full_name: string;
  username: string;
  is_active: number;
  platform: 'android' | 'ios_pwa' | 'web' | null;
  device_label: string | null;
  device_bound_at: string | null;
  totp_enabled: number;
  must_change_password: number;
  locked_until: string | null;
  last_login_at: string | null;
  last_seen_at: string | null;
  created_at: string;
  team_name: string | null;
}

export const USER_COLUMNS = `u.id, u.org_id, u.team_id, u.role, u.full_name, u.username, u.is_active, u.platform,
  u.device_label, u.device_bound_at, (u.totp_secret IS NOT NULL) AS totp_enabled, u.must_change_password,
  u.locked_until, u.last_login_at, u.last_seen_at, u.created_at, t.name AS team_name`;

/** Loads a user the caller may see. Returns 404 (not 403) for anything out of scope, so nothing leaks. */
export async function scopedUser(db: D1Database, me: AuthUser, id: string): Promise<UserDb> {
  const u = await first<UserDb>(
    db,
    `SELECT ${USER_COLUMNS} FROM users u LEFT JOIN teams t ON t.id = u.team_id WHERE u.id = ? AND u.org_id = ?`,
    id,
    me.orgId,
  );
  if (!u) throw notFound('Person not found.');
  if (me.role === 'head' && (!me.teamId || u.team_id !== me.teamId)) throw notFound('Person not found.');
  if (me.role === 'exec' && u.id !== me.id) throw notFound('Person not found.');
  return u;
}

/** Heads may only manage executives of their own team; admins may manage anyone in the org. */
export function canManage(me: AuthUser, target: Pick<UserDb, 'role' | 'team_id' | 'id'>): boolean {
  if (me.role === 'admin') return true;
  if (me.role === 'head') return target.role === 'exec' && !!me.teamId && target.team_id === me.teamId;
  return false;
}

/** SQL fragment + params restricting `alias.team_id` to the caller's scope. */
export function teamScope(me: AuthUser, alias: string): { sql: string; params: unknown[] } {
  if (me.role === 'admin') return { sql: `${alias}.org_id = ?`, params: [me.orgId] };
  if (me.role === 'head')
    return {
      sql: `${alias}.org_id = ? AND ${alias}.team_id = ?`,
      params: [me.orgId, me.teamId ?? '__none__'],
    };
  return { sql: `${alias}.org_id = ? AND 1 = 0`, params: [me.orgId] };
}

import { Hono } from 'hono';
import { z } from 'zod';
import { settingsSchema, type AuditItem } from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../middleware/auth';
import { body, clientIp, query } from '../lib/http';
import { all, first, parseJson, stmt } from '../lib/db';
import { auditStmt } from '../lib/audit';
import { getSettings } from '../lib/settings';

const settings = new Hono<AppEnv>();
settings.use('*', requireAuth(), requireRole('admin'));

settings.get('/', async (c) => {
  const me = c.get('user');
  const org = await first<{ name: string }>(c.env.DB, 'SELECT name FROM orgs WHERE id = ?', me.orgId);
  return c.json({ ...(await getSettings(c.env.DB, me.orgId)), orgName: org?.name ?? '' });
});

settings.put('/', async (c) => {
  const me = c.get('user');
  const { orgName, ...rest } = await body(c, settingsSchema);
  const db = c.env.DB;
  await db.batch([
    stmt(
      db,
      'INSERT INTO settings (org_id, json) VALUES (?, ?) ON CONFLICT(org_id) DO UPDATE SET json = excluded.json',
      me.orgId,
      JSON.stringify(rest),
    ),
    stmt(db, 'UPDATE orgs SET name = ? WHERE id = ?', orgName, me.orgId),
    auditStmt(db, {
      orgId: me.orgId,
      actorId: me.id,
      action: 'settings.updated',
      targetType: 'org',
      targetId: me.orgId,
      meta: { ...rest, orgName },
      ip: clientIp(c),
    }),
  ]);
  return c.json({ ...rest, orgName });
});

export default settings;

export const auditRoutes = new Hono<AppEnv>();
auditRoutes.use('*', requireAuth(), requireRole('admin'));

auditRoutes.get('/', async (c) => {
  const me = c.get('user');
  const qp = query(
    c,
    z.object({
      cursor: z.string().max(40).optional(),
      action: z.string().max(60).optional(),
      actorId: z.string().max(40).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  );
  const where = ['a.org_id = ?'];
  const params: unknown[] = [me.orgId];
  if (qp.cursor) {
    where.push('a.id < ?');
    params.push(qp.cursor);
  }
  if (qp.action) {
    where.push('a.action LIKE ?');
    params.push(`${qp.action}%`);
  }
  if (qp.actorId) {
    where.push('a.actor_id = ?');
    params.push(qp.actorId);
  }
  const rows = await all<{
    id: string;
    actor_id: string | null;
    actor_name: string | null;
    action: string;
    target_type: string | null;
    target_id: string | null;
    meta_json: string | null;
    ip: string | null;
    created_at: string;
  }>(
    c.env.DB,
    `SELECT a.*, u.full_name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
      WHERE ${where.join(' AND ')} ORDER BY a.id DESC LIMIT ?`,
    ...params,
    qp.limit + 1,
  );
  const items: AuditItem[] = rows.slice(0, qp.limit).map((r) => ({
    id: r.id,
    actorId: r.actor_id,
    actorName: r.actor_name,
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    meta: parseJson<Record<string, unknown> | null>(r.meta_json, null),
    ip: r.ip,
    createdAt: r.created_at,
  }));
  return c.json({ items, nextCursor: rows.length > qp.limit ? items[items.length - 1]!.id : null });
});

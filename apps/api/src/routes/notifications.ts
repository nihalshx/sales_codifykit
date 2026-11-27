import { Hono } from 'hono';
import { z } from 'zod';
import type { NotificationItem } from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth } from '../middleware/auth';
import { body, query } from '../lib/http';
import { all, parseJson, run } from '../lib/db';
import { nowIso } from '../lib/ids';

const notifications = new Hono<AppEnv>();
notifications.use('*', requireAuth());

notifications.get('/', async (c) => {
  const u = c.get('user');
  const qp = query(
    c,
    z.object({
      limit: z.coerce.number().int().min(1).max(100).default(30),
      cursor: z.string().max(40).optional(),
      unread: z.enum(['0', '1']).optional(),
    }),
  );
  const rows = await all<{
    id: string;
    type: string;
    title: string | null;
    body: string | null;
    data_json: string | null;
    read_at: string | null;
    created_at: string;
  }>(
    c.env.DB,
    `SELECT id, type, title, body, data_json, read_at, created_at FROM notifications
      WHERE user_id = ? ${qp.cursor ? 'AND id < ?' : ''} ${qp.unread === '1' ? 'AND read_at IS NULL' : ''}
      ORDER BY id DESC LIMIT ?`,
    ...[u.id, ...(qp.cursor ? [qp.cursor] : []), qp.limit + 1],
  );
  const items: NotificationItem[] = rows.slice(0, qp.limit).map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title,
    body: r.body,
    data: parseJson<Record<string, unknown> | null>(r.data_json, null),
    readAt: r.read_at,
    createdAt: r.created_at,
  }));
  return c.json({ items, nextCursor: rows.length > qp.limit ? items[items.length - 1]!.id : null });
});

notifications.post('/read', async (c) => {
  const u = c.get('user');
  const input = await body(
    c,
    z.object({ all: z.boolean().optional(), ids: z.array(z.string().max(40)).max(100).optional() }),
  );
  if (input.all) {
    await run(
      c.env.DB,
      'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL',
      nowIso(),
      u.id,
    );
  } else if (input.ids?.length) {
    await run(
      c.env.DB,
      `UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (SELECT value FROM json_each(?))`,
      nowIso(),
      u.id,
      JSON.stringify(input.ids),
    );
  }
  return c.json({ ok: true });
});

export default notifications;

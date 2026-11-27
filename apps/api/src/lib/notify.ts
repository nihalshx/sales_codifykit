// In-app notifications + push. Rows are written in the same batch as the change that caused them;
// pushes are sent afterwards (best effort) so a push outage never blocks a request.
import type { Env } from '../env';
import { ulid, nowIso } from './ids';
import { stmt } from './db';
import { sendPushToUsers } from './push';

export interface NewNotification {
  orgId: string;
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  data?: Record<string, unknown> | null;
}

export function notificationStmt(db: D1Database, n: NewNotification): D1PreparedStatement {
  return stmt(
    db,
    'INSERT INTO notifications (id, org_id, user_id, type, title, body, data_json, created_at) VALUES (?,?,?,?,?,?,?,?)',
    ulid(),
    n.orgId,
    n.userId,
    n.type,
    n.title,
    n.body ?? null,
    n.data ? JSON.stringify(n.data) : null,
    nowIso(),
  );
}

/** Sends pushes for notifications that were just stored. Never throws. */
export async function pushNotifications(env: Env, items: NewNotification[]): Promise<void> {
  if (!items.length) return;
  try {
    await sendPushToUsers(
      env,
      items.map((n) => ({
        userId: n.userId,
        title: n.title,
        body: n.body ?? '',
        data: { type: n.type, ...(n.data ?? {}) },
      })),
    );
  } catch (e) {
    console.error('push failed', e);
  }
}

/** Runs `fn` after the response when possible. */
export function background(
  c: { executionCtx: { waitUntil(p: Promise<unknown>): void } },
  p: Promise<unknown>,
): void {
  try {
    c.executionCtx.waitUntil(p);
  } catch {
    void p;
  }
}

import { ulid, nowIso } from './ids';
import { stmt } from './db';

export interface AuditEntry {
  orgId: string;
  actorId: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  meta?: Record<string, unknown> | null;
  ip?: string | null;
}

export function auditStmt(db: D1Database, e: AuditEntry): D1PreparedStatement {
  return stmt(
    db,
    'INSERT INTO audit_log (id, org_id, actor_id, action, target_type, target_id, meta_json, ip, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    ulid(),
    e.orgId,
    e.actorId,
    e.action,
    e.targetType ?? null,
    e.targetId ?? null,
    e.meta ? JSON.stringify(e.meta) : null,
    e.ip ?? null,
    nowIso(),
  );
}

export async function audit(db: D1Database, e: AuditEntry): Promise<void> {
  await auditStmt(db, e).run();
}

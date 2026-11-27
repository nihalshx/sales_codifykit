import { Hono } from 'hono';
import { z } from 'zod';
import {
  importCheckSchema,
  importChunkSchema,
  normalizePhone,
  OPEN_STATUSES,
  type FollowUpKind,
  type ImportChunkResponse,
  type LeadStatus,
} from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../middleware/auth';
import { body, clientIp, query } from '../lib/http';
import { all, chunk, first, stmt } from '../lib/db';
import { badRequest, forbidden, notFound } from '../lib/errors';
import { ulid, nowIso } from '../lib/ids';
import { auditStmt } from '../lib/audit';
import { rateLimit } from '../lib/ratelimit';
import { background, notificationStmt, pushNotifications, type NewNotification } from '../lib/notify';

const imports = new Hono<AppEnv>();
imports.use('*', requireAuth(), requireRole('admin', 'head'));

/** Which of these phones are already leads in the organisation (duplicates are skipped). */
imports.post('/check', async (c) => {
  const me = c.get('user');
  const { phones } = await body(c, importCheckSchema);
  const existing: string[] = [];
  for (const part of chunk(phones, 2500)) {
    const rows = await all<{ phone_e164: string }>(
      c.env.DB,
      'SELECT phone_e164 FROM leads WHERE org_id = ? AND phone_e164 IN (SELECT value FROM json_each(?))',
      me.orgId,
      JSON.stringify(part),
    );
    existing.push(...rows.map((r) => r.phone_e164));
  }
  return c.json({ existing });
});

const FU_KIND: Partial<Record<LeadStatus, FollowUpKind>> = {
  new: 'call_back',
  call_back: 'call_back',
  no_answer: 'retry',
  interested: 'interested',
  meeting: 'meeting',
};

imports.post('/', async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  await rateLimit(db, `import:${me.id}`, 120, 10 * 60);
  const input = await body(c, importChunkSchema);
  const now = nowIso();

  // Which team gets these leads
  let teamId: string | null;
  if (me.role === 'head') {
    if (!me.teamId) throw forbidden('You are not in a team yet. Ask the admin to add you to one.');
    teamId = me.teamId;
  } else {
    teamId = input.teamId ?? null;
    if (teamId && !(await first(db, 'SELECT id FROM teams WHERE id = ? AND org_id = ?', teamId, me.orgId)))
      throw badRequest('bad_team', 'That team doesn’t exist.', 'teamId');
  }

  // Import record (one per file, across chunks)
  let importId = input.importId;
  if (importId) {
    const imp = await first(
      db,
      'SELECT id FROM imports WHERE id = ? AND org_id = ? AND by_user = ?',
      importId,
      me.orgId,
      me.id,
    );
    if (!imp) throw notFound('Import not found.');
  }

  // Assignees must be active executives the caller manages
  const assigneeIds = [...new Set(input.rows.map((r) => r.assignTo).filter((x): x is string => !!x))];
  const assignees = new Map<string, { team_id: string | null }>();
  if (assigneeIds.length) {
    const rows = await all<{ id: string; team_id: string | null }>(
      db,
      `SELECT id, team_id FROM users WHERE org_id = ? AND role = 'exec' AND is_active = 1
         AND id IN (SELECT value FROM json_each(?)) ${me.role === 'head' ? 'AND team_id = ?' : ''}`,
      me.orgId,
      JSON.stringify(assigneeIds),
      ...(me.role === 'head' ? [me.teamId] : []),
    );
    for (const r of rows) assignees.set(r.id, { team_id: r.team_id });
    const bad = assigneeIds.filter((id) => !assignees.has(id));
    if (bad.length)
      throw badRequest(
        'bad_assignee',
        'One of the chosen executives can’t receive leads. Refresh and try again.',
      );
  }

  // Validate again on the server: phones must normalise, duplicates are skipped
  const seen = new Set<string>();
  const valid = [];
  let errors = 0;
  for (const r of input.rows) {
    const p = normalizePhone(r.phoneE164) ?? normalizePhone(r.phoneRaw);
    if (!p) {
      errors++;
      continue;
    }
    if (seen.has(p.e164)) continue;
    seen.add(p.e164);
    valid.push({ ...r, phoneE164: p.e164 });
  }
  const existing = new Set(
    (
      await all<{ phone_e164: string }>(
        db,
        'SELECT phone_e164 FROM leads WHERE org_id = ? AND phone_e164 IN (SELECT value FROM json_each(?))',
        me.orgId,
        JSON.stringify(valid.map((v) => v.phoneE164)),
      )
    ).map((r) => r.phone_e164),
  );
  const fresh = valid.filter((v) => !existing.has(v.phoneE164));
  const duplicates = valid.length - fresh.length + (input.rows.length - valid.length - errors);

  const leadRows = fresh.map((r) => {
    const assignee = r.assignTo ? assignees.get(r.assignTo) : undefined;
    return {
      id: ulid(),
      team_id: assignee ? (assignee.team_id ?? teamId) : teamId,
      business_name: r.businessName,
      category: r.category ?? null,
      area: r.area ?? null,
      phone_raw: r.phoneRaw,
      phone_e164: r.phoneE164,
      phone_type: r.phoneType,
      whatsapp_e164: r.phoneType === 'Landline' && !r.whatsappE164 ? null : (r.whatsappE164 ?? r.phoneE164),
      email: r.email ?? null,
      website: r.website ?? null,
      instagram: r.instagram ?? null,
      facebook: r.facebook ?? null,
      maps_url: r.mapsUrl ?? null,
      score: r.score,
      problems: JSON.stringify(r.problems),
      services: JSON.stringify(r.services),
      opening_line_template: r.openingLine ?? null,
      whatsapp_text_template: r.whatsappText ?? null,
      status: r.status,
      attempts: r.attempts,
      notes: r.notes ?? null,
      extra_json: r.extra && Object.keys(r.extra).length ? JSON.stringify(r.extra) : null,
      next_follow_up_at:
        r.followUpAt && OPEN_STATUSES.includes(r.status) ? new Date(r.followUpAt).toISOString() : null,
      assigned_to: r.assignTo ?? null,
    };
  });

  const writes: D1PreparedStatement[] = [];
  if (!importId) {
    importId = ulid();
    writes.push(
      stmt(
        db,
        `INSERT INTO imports (id, org_id, team_id, file_name, by_user, total, inserted, duplicates, errors, options_json, created_at)
         VALUES (?,?,?,?,?,0,0,0,0,?,?)`,
        importId,
        me.orgId,
        teamId,
        input.fileName,
        me.id,
        JSON.stringify(input.options),
        now,
      ),
    );
  }
  const cols = [
    'id',
    'team_id',
    'business_name',
    'category',
    'area',
    'phone_raw',
    'phone_e164',
    'phone_type',
    'whatsapp_e164',
    'email',
    'website',
    'instagram',
    'facebook',
    'maps_url',
    'score',
    'problems',
    'services',
    'opening_line_template',
    'whatsapp_text_template',
    'status',
    'attempts',
    'notes',
    'extra_json',
    'next_follow_up_at',
    'assigned_to',
  ];
  for (const part of chunk(leadRows, 100)) {
    writes.push(
      stmt(
        db,
        `INSERT OR IGNORE INTO leads (${cols.join(', ')}, org_id, assigned_by, assigned_at, import_id, created_at, updated_at)
         SELECT ${cols.map((k) => `json_extract(value, '$.${k}')`).join(', ')},
                ?1, CASE WHEN json_extract(value, '$.assigned_to') IS NULL THEN NULL ELSE ?2 END,
                CASE WHEN json_extract(value, '$.assigned_to') IS NULL THEN NULL ELSE ?3 END, ?4, ?3, ?3
           FROM json_each(?5)`,
        me.orgId,
        me.id,
        now,
        importId,
        JSON.stringify(part),
      ),
    );
  }
  // Follow-ups from the file go straight onto the assignee's list
  const fus = leadRows
    .filter((l) => l.assigned_to && l.next_follow_up_at)
    .map((l) => ({
      id: ulid(),
      lead_id: l.id,
      user_id: l.assigned_to,
      team_id: l.team_id,
      due_at: l.next_follow_up_at,
      kind: FU_KIND[l.status as LeadStatus] ?? 'call_back',
    }));
  for (const part of chunk(fus, 200)) {
    writes.push(
      stmt(
        db,
        `INSERT INTO follow_ups (id, org_id, team_id, lead_id, user_id, due_at, kind, created_at)
         SELECT json_extract(value,'$.id'), ?1, json_extract(value,'$.team_id'), json_extract(value,'$.lead_id'),
                json_extract(value,'$.user_id'), json_extract(value,'$.due_at'), json_extract(value,'$.kind'), ?2
           FROM json_each(?3) WHERE EXISTS (SELECT 1 FROM leads WHERE id = json_extract(value,'$.lead_id'))`,
        me.orgId,
        now,
        JSON.stringify(part),
      ),
    );
  }
  writes.push(
    stmt(
      db,
      `UPDATE imports SET total = total + ?1, inserted = (SELECT COUNT(*) FROM leads WHERE import_id = ?2),
         duplicates = duplicates + ?3, errors = errors + ?4 WHERE id = ?2`,
      input.rows.length,
      importId,
      duplicates,
      errors,
    ),
  );
  await db.batch(writes);

  const res: ImportChunkResponse = { importId, inserted: 0, duplicates, assigned: {} };
  const counts = await all<{ assigned_to: string | null; n: number }>(
    db,
    'SELECT assigned_to, COUNT(*) AS n FROM leads WHERE import_id = ? GROUP BY assigned_to',
    importId,
  );
  for (const r of counts) {
    res.inserted += r.n;
    if (r.assigned_to) res.assigned[r.assigned_to] = r.n;
  }

  if (input.final) {
    const after: D1PreparedStatement[] = [];
    if (input.fileStats) {
      after.push(
        stmt(
          db,
          'UPDATE imports SET total = ?, errors = ?, duplicates = ? WHERE id = ?',
          input.fileStats.total,
          input.fileStats.errors,
          input.fileStats.duplicates + duplicates,
          importId,
        ),
      );
    }
    const notes: NewNotification[] = [];
    if (input.options.notify) {
      for (const [userId, n] of Object.entries(res.assigned)) {
        notes.push({
          orgId: me.orgId,
          userId,
          type: 'new_leads',
          title: `${n} new lead${n === 1 ? '' : 's'} for you`,
          body: 'Open the app to see your call list.',
          data: { importId },
        });
      }
    }
    after.push(
      ...notes.map((n) => notificationStmt(db, n)),
      auditStmt(db, {
        orgId: me.orgId,
        actorId: me.id,
        action: 'import.completed',
        targetType: 'import',
        targetId: importId,
        meta: {
          fileName: input.fileName,
          inserted: res.inserted,
          assigned: res.assigned,
          options: input.options,
        },
        ip: clientIp(c),
      }),
    );
    await db.batch(after);
    background(c, pushNotifications(c.env, notes));
  }
  return c.json(res);
});

imports.get('/', async (c) => {
  const me = c.get('user');
  const qp = query(c, z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) }));
  const rows = await all(
    c.env.DB,
    `SELECT i.id, i.file_name, i.total, i.inserted, i.duplicates, i.errors, i.created_at, i.team_id, u.full_name AS by_name
       FROM imports i LEFT JOIN users u ON u.id = i.by_user
      WHERE i.org_id = ? ${me.role === 'head' ? 'AND i.team_id = ?' : ''} ORDER BY i.created_at DESC LIMIT ?`,
    me.orgId,
    ...(me.role === 'head' ? [me.teamId] : []),
    qp.limit,
  );
  return c.json({ items: rows });
});

export default imports;

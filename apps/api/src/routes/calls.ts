import { Hono } from 'hono';
import {
  callCompleteSchema,
  callStartSchema,
  callSyncSchema,
  CONNECTED_OUTCOMES,
  fmtRelativeDay,
  fmtTime12,
  idSchema,
  istDay,
  normalizePhone,
  OUTCOME_TO_STATUS,
  RULES,
  validateOutcome,
  type CallCompleteResponse,
  type CallSource,
  type CallStartResponse,
  type FollowUpKind,
} from '@ck/shared';
import type { AppEnv } from '../env';
import { requireAuth, requireRole } from '../middleware/auth';
import { body, clientIp } from '../lib/http';
import { all, first, stmt } from '../lib/db';
import { ApiError, badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { ulid, nowIso } from '../lib/ids';
import { audit } from '../lib/audit';
import { todayFor } from '../lib/stats';
import { teamWatchers } from '../lib/heads';
import { background, notificationStmt, pushNotifications, type NewNotification } from '../lib/notify';

const calls = new Hono<AppEnv>();
calls.use('*', requireAuth(), requireRole('exec'));

function expectedSource(platform: string | null): CallSource {
  if (platform === 'android') return 'android_calllog';
  if (platform === 'ios_pwa') return 'pwa_estimate';
  throw forbidden('Calls can only be made from the Sales app.', 'bad_platform');
}

calls.post('/start', async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const { leadId } = await body(c, callStartSchema);
  const source = expectedSource(me.platform);
  const lead = await first<{ id: string; phone_e164: string; team_id: string | null; business_name: string }>(
    db,
    'SELECT id, phone_e164, team_id, business_name FROM leads WHERE id = ? AND org_id = ? AND assigned_to = ?',
    leadId,
    me.orgId,
    me.id,
  );
  if (!lead) throw notFound('This lead isn’t on your list any more.');
  // Every call needs an outcome before the next one.
  const pending = await first<{
    id: string;
    lead_id: string;
    business_name: string;
    started_at: string;
    phone_e164: string;
  }>(
    db,
    `SELECT c.id, c.lead_id, l.business_name, c.started_at, c.phone_e164 FROM calls c JOIN leads l ON l.id = c.lead_id
      WHERE c.user_id = ? AND c.origin = 'app' AND c.outcome IS NULL ORDER BY c.started_at DESC LIMIT 1`,
    me.id,
  );
  if (pending) {
    throw new ApiError(
      409,
      'pending_call',
      `Save the outcome of your call to ${pending.business_name} first.`,
      undefined,
      { 'X-Pending-Call': pending.id },
    );
  }
  const now = new Date();
  const id = ulid();
  await stmt(
    db,
    `INSERT INTO calls (id, org_id, team_id, user_id, lead_id, phone_e164, started_at, duration_sec, day_ist, source, origin, created_at)
     VALUES (?,?,?,?,?,?,?,0,?,?, 'app', ?)`,
    id,
    me.orgId,
    lead.team_id,
    me.id,
    lead.id,
    lead.phone_e164,
    now.toISOString(),
    istDay(now),
    source,
    now.toISOString(),
  ).run();
  const res: CallStartResponse = {
    callId: id,
    startedAt: now.toISOString(),
    phoneE164: lead.phone_e164,
    source,
  };
  return c.json(res, 201);
});

calls.post('/:id/complete', async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  const id = idSchema.parse(c.req.param('id'));
  const input = await body(c, callCompleteSchema);
  const call = await first<{
    id: string;
    lead_id: string;
    started_at: string;
    outcome: string | null;
    origin: string;
    source: CallSource;
    day_ist: string;
    team_id: string | null;
  }>(
    db,
    'SELECT id, lead_id, started_at, outcome, origin, source, day_ist, team_id FROM calls WHERE id = ? AND user_id = ?',
    id,
    me.id,
  );
  if (!call) throw notFound('Call not found.');
  if (call.outcome) throw conflict('already_saved', 'This call’s outcome is already saved.');
  if (input.source !== call.source)
    throw badRequest('bad_source', 'This call has to be measured by the app it was started from.', 'source');

  const now = Date.now();
  // A call can't last longer than the time since it started (plus a little clock slack).
  const elapsed = Math.max(0, Math.floor((now - Date.parse(call.started_at)) / 1000) + 60);
  let durationSec = Math.min(input.durationSec, elapsed, RULES.maxCallSec);
  if (call.source === 'pwa_estimate') durationSec = Math.min(durationSec, RULES.pwaMaxEstimateSec);

  const check = validateOutcome({ ...input, durationSec }, new Date(now));
  if (!check.ok) {
    if (check.code === 'positive_needs_connection') {
      await audit(db, {
        orgId: me.orgId,
        actorId: me.id,
        action: 'call.blocked_positive_zero',
        targetType: 'call',
        targetId: id,
        meta: { leadId: call.lead_id, outcome: input.outcome },
        ip: clientIp(c),
      });
    }
    throw badRequest(check.code, check.message, check.field);
  }

  const lead = await first<{ id: string; attempts: number; team_id: string | null; business_name: string }>(
    db,
    'SELECT id, attempts, team_id, business_name FROM leads WHERE id = ? AND assigned_to = ?',
    call.lead_id,
    me.id,
  );
  if (!lead) throw notFound('This lead isn’t on your list any more.');

  const writes: D1PreparedStatement[] = [];
  // Merge with a call-log row the background sync may already have stored.
  let deviceCallId = input.deviceCallId ?? null;
  if (deviceCallId) {
    const dup = await first<{ id: string; outcome: string | null; origin: string }>(
      db,
      'SELECT id, outcome, origin FROM calls WHERE user_id = ? AND device_call_id = ? AND id <> ?',
      me.id,
      deviceCallId,
      id,
    );
    if (dup && dup.origin === 'sync' && !dup.outcome)
      writes.push(stmt(db, 'DELETE FROM calls WHERE id = ?', dup.id));
    else if (dup) deviceCallId = null;
  }

  // Anti-cheating §4.3 #2: more than 5 "connected" outcomes under 10 s in a day get flagged.
  let flagged: string | null = null;
  if (CONNECTED_OUTCOMES.includes(input.outcome) && durationSec < RULES.shortCallSec) {
    const n = await first<{ n: number }>(
      db,
      `SELECT COUNT(*) AS n FROM calls WHERE user_id = ? AND day_ist = ? AND duration_sec < ? AND id <> ?
         AND outcome IN ('interested','call_back','not_interested','meeting','won')`,
      me.id,
      call.day_ist,
      RULES.shortCallSec,
      id,
    );
    if ((n?.n ?? 0) + 1 > RULES.shortCallDailyLimit) flagged = 'short_connected';
  }

  const attempts = lead.attempts + 1;
  let fu: { kind: FollowUpKind; due: string } | null = null;
  if (input.outcome === 'interested') fu = { kind: 'interested', due: input.followUpAt! };
  else if (input.outcome === 'call_back') fu = { kind: 'call_back', due: input.followUpAt! };
  else if (input.outcome === 'meeting') fu = { kind: 'meeting', due: input.followUpAt! };
  else if (input.outcome === 'not_picked' && attempts < RULES.maxRetryAttempts)
    fu = { kind: 'retry', due: new Date(now + RULES.retryHours * 3600_000).toISOString() };
  const fuId = fu ? ulid() : null;
  const nowS = new Date(now).toISOString();

  writes.push(
    stmt(
      db,
      `UPDATE calls SET duration_sec = ?, device_call_id = ?, outcome = ?, reason = ?, notes = ?, follow_up_at = ?,
         flagged = ?, completed_at = ? WHERE id = ?`,
      durationSec,
      deviceCallId,
      input.outcome,
      input.outcome === 'not_interested' ? (input.reason ?? null) : null,
      input.notes?.trim() || null,
      fu?.due ? new Date(fu.due).toISOString() : null,
      flagged,
      nowS,
      id,
    ),
    // Calling the lead fulfils any follow-up that was waiting for it.
    stmt(db, 'UPDATE follow_ups SET done_at = ? WHERE lead_id = ? AND done_at IS NULL', nowS, lead.id),
    stmt(
      db,
      'UPDATE leads SET status = ?, attempts = ?, last_called_at = ?, next_follow_up_at = ?, updated_at = ? WHERE id = ?',
      OUTCOME_TO_STATUS[input.outcome],
      attempts,
      call.started_at,
      fu ? new Date(fu.due).toISOString() : null,
      nowS,
      lead.id,
    ),
  );
  if (fu && fuId) {
    writes.push(
      stmt(
        db,
        `INSERT INTO follow_ups (id, org_id, team_id, lead_id, user_id, due_at, kind, note, created_from_call, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        fuId,
        me.orgId,
        lead.team_id,
        lead.id,
        me.id,
        new Date(fu.due).toISOString(),
        fu.kind,
        input.notes?.trim().slice(0, 200) || null,
        id,
        nowS,
      ),
    );
  }

  // Heads hear about meetings, wins and wrong numbers.
  const notes: NewNotification[] = [];
  if (['meeting', 'won', 'wrong_number'].includes(input.outcome)) {
    const watchers = await teamWatchers(db, me.orgId, lead.team_id);
    const title =
      input.outcome === 'won'
        ? `Deal won · ${lead.business_name}`
        : input.outcome === 'meeting'
          ? `Meeting set · ${lead.business_name}`
          : `Wrong number · ${lead.business_name}`;
    const bodyText =
      input.outcome === 'meeting' && input.followUpAt
        ? `${me.fullName} · ${fmtRelativeDay(input.followUpAt)} ${fmtTime12(input.followUpAt)}`
        : input.outcome === 'wrong_number'
          ? `${me.fullName} says the number is wrong — please fix it.`
          : `by ${me.fullName}`;
    for (const userId of watchers)
      notes.push({
        orgId: me.orgId,
        userId,
        type: input.outcome === 'wrong_number' ? 'wrong_number' : 'deal',
        title,
        body: bodyText,
        data: { leadId: lead.id, callId: id },
      });
  }
  writes.push(...notes.map((n) => notificationStmt(db, n)));
  await db.batch(writes);
  background(c, pushNotifications(c.env, notes));

  const next = await first<{ id: string }>(
    db,
    `SELECT id FROM leads WHERE assigned_to = ? AND id <> ? AND status IN ('new','call_back','no_answer','interested')
        AND (last_called_at IS NULL OR last_called_at < ?)
      ORDER BY CASE WHEN next_follow_up_at IS NOT NULL AND next_follow_up_at <= ? THEN 0 ELSE 1 END, score DESC LIMIT 1`,
    me.id,
    lead.id,
    new Date(now - 60 * 60_000).toISOString(),
    nowS,
  );
  const res: CallCompleteResponse = {
    ok: true,
    flagged,
    followUpId: fuId,
    nextLeadId: next?.id ?? null,
    today: await todayFor(db, me),
  };
  return c.json(res);
});

/**
 * Android background sync: call-log entries for assigned leads only. Anything that isn't an
 * assigned lead's number is dropped and never stored (privacy, §4.2).
 */
calls.post('/sync', async (c) => {
  const me = c.get('user');
  const db = c.env.DB;
  if (me.platform !== 'android') throw forbidden('Only the Android app can sync the call log.');
  const { entries } = await body(c, callSyncSchema);
  const normalized = entries
    .map((e) => ({ ...e, e164: normalizePhone(e.number)?.e164 ?? null }))
    .filter((e): e is typeof e & { e164: string } => !!e.e164 && e.date <= Date.now() + 60_000);
  if (!normalized.length) return c.json({ accepted: 0, ignored: entries.length });
  const leads = await all<{ id: string; phone_e164: string; team_id: string | null }>(
    db,
    'SELECT id, phone_e164, team_id FROM leads WHERE assigned_to = ? AND phone_e164 IN (SELECT value FROM json_each(?))',
    me.id,
    JSON.stringify([...new Set(normalized.map((e) => e.e164))]),
  );
  const byPhone = new Map(leads.map((l) => [l.phone_e164, l]));
  const mine = normalized.filter((e) => byPhone.has(e.e164));
  if (!mine.length) return c.json({ accepted: 0, ignored: entries.length });

  const minDate = Math.min(...mine.map((e) => e.date)) - 5 * 60_000;
  const maxDate = Math.max(...mine.map((e) => e.date)) + 5 * 60_000;
  const [known, appCalls] = await db.batch([
    stmt(
      db,
      'SELECT device_call_id FROM calls WHERE user_id = ? AND device_call_id IN (SELECT value FROM json_each(?))',
      me.id,
      JSON.stringify(mine.map((e) => e.deviceCallId)),
    ),
    stmt(
      db,
      `SELECT id, lead_id, started_at, outcome FROM calls WHERE user_id = ? AND origin = 'app' AND device_call_id IS NULL
         AND started_at BETWEEN ? AND ?`,
      me.id,
      new Date(minDate).toISOString(),
      new Date(maxDate).toISOString(),
    ),
  ]);
  const knownIds = new Set(
    (known!.results as Array<{ device_call_id: string }>).map((r) => r.device_call_id),
  );
  const open = (
    appCalls!.results as Array<{ id: string; lead_id: string; started_at: string; outcome: string | null }>
  ).slice();

  const writes: D1PreparedStatement[] = [];
  let accepted = 0;
  const now = nowIso();
  for (const e of mine) {
    if (knownIds.has(e.deviceCallId)) continue;
    const lead = byPhone.get(e.e164)!;
    // Same call that was started from the app? Attach the verified duration to it.
    const match = open.findIndex(
      (a) => a.lead_id === lead.id && Math.abs(Date.parse(a.started_at) - e.date) < 3 * 60_000,
    );
    if (match >= 0) {
      const a = open.splice(match, 1)[0]!;
      writes.push(
        stmt(
          db,
          'UPDATE calls SET device_call_id = ?, duration_sec = CASE WHEN outcome IS NULL THEN ? ELSE duration_sec END WHERE id = ?',
          e.deviceCallId,
          e.duration,
          a.id,
        ),
      );
    } else {
      const started = new Date(e.date);
      writes.push(
        stmt(
          db,
          `INSERT OR IGNORE INTO calls (id, org_id, team_id, user_id, lead_id, phone_e164, started_at, duration_sec, day_ist,
             source, origin, device_call_id, created_at) VALUES (?,?,?,?,?,?,?,?,?, 'android_calllog', 'sync', ?, ?)`,
          ulid(),
          me.orgId,
          lead.team_id,
          me.id,
          lead.id,
          lead.phone_e164,
          started.toISOString(),
          e.duration,
          istDay(started),
          e.deviceCallId,
          now,
        ),
        stmt(
          db,
          `UPDATE leads SET attempts = attempts + 1, updated_at = ?,
             last_called_at = CASE WHEN last_called_at IS NULL OR last_called_at < ? THEN ? ELSE last_called_at END WHERE id = ?`,
          now,
          started.toISOString(),
          started.toISOString(),
          lead.id,
        ),
      );
    }
    knownIds.add(e.deviceCallId);
    accepted++;
  }
  if (writes.length) await db.batch(writes);
  return c.json({ accepted, ignored: entries.length - accepted });
});

export default calls;

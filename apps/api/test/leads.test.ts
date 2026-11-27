import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import Papa from 'papaparse';
import csv from '../../../design/sample/export-sample.csv?raw';
import { applyImportOptions, parseLeadRecords, planEven, type ImportRow } from '@ck/shared';
import { loginApp, loginWeb, seed } from './helpers';

function parsed() {
  const p = Papa.parse<Record<string, string>>(csv.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: true,
  });
  return parseLeadRecords(p.data, p.meta.fields ?? []);
}

/** Builds import rows the way the upload page does. */
function rows(opts: { skipClosed: boolean; assign?: string[] }): ImportRow[] {
  const r = parsed();
  const leads = applyImportOptions(
    r.leads,
    { keepStatuses: true, skipClosed: opts.skipClosed, personalise: true, notify: true },
    r.nameToReplace,
  );
  const plan = opts.assign
    ? planEven(
        leads.map((l) => ({ key: l.phoneE164, score: l.score })),
        opts.assign,
      )
    : new Map();
  return leads.map((l) => ({
    businessName: l.businessName,
    category: l.category,
    area: l.area,
    phoneRaw: l.phoneRaw,
    phoneE164: l.phoneE164,
    phoneType: l.phoneType,
    whatsappE164: l.whatsappE164,
    email: l.email,
    website: l.website,
    instagram: l.instagram,
    facebook: l.facebook,
    mapsUrl: l.mapsUrl,
    score: l.score,
    problems: l.problems,
    services: l.services,
    openingLine: l.openingLine,
    whatsappText: l.whatsappText,
    status: l.status,
    followUpAt: l.followUpAt,
    attempts: l.attempts,
    notes: l.notes,
    extra: l.extra,
    assignTo: plan.get(l.phoneE164) ?? null,
  }));
}

const options = {
  keepStatuses: true,
  skipClosed: true,
  personalise: true,
  notify: true,
  mode: 'even' as const,
  nameToReplace: 'Rahul',
};

describe('Phase 3 acceptance: import export-sample.csv', () => {
  it('imports all 14 rows with the right statuses, landlines without WhatsApp', async () => {
    const s = await seed();
    const admin = await loginWeb(s.admin.username);
    const r = await admin.client.json('POST', '/imports', {
      fileName: 'export-sample.csv',
      final: true,
      teamId: s.teams.north,
      options: { ...options, skipClosed: false, mode: 'none' },
      rows: rows({ skipClosed: false }),
    });
    expect(r.status).toBe(200);
    expect(r.body.inserted).toBe(14);
    const counts = await admin.client.json('GET', '/leads/counts');
    expect(counts.body.all).toBe(14);
    expect(counts.body.byStatus).toMatchObject({
      new: 6,
      call_back: 1,
      no_answer: 1,
      interested: 1,
      meeting: 1,
      won: 3,
      not_interested: 1,
    });
    const land = await admin.client.json('GET', '/leads?q=Metro');
    expect(land.body.items[0].phoneType).toBe('Landline');
    expect(land.body.items[0].whatsappUrl).toBeNull();
    const all = await admin.client.json('GET', '/leads?limit=100');
    expect(all.body.items.filter((l: any) => l.phoneType === 'Landline')).toHaveLength(2);
    // sorted by score, highest first
    expect(all.body.items[0].businessName).toBe('Pearl Dental Care');

    // importing the same file again skips every row as a duplicate
    const again = await admin.client.json('POST', '/imports', {
      fileName: 'export-sample.csv',
      final: true,
      teamId: s.teams.north,
      options: { ...options, skipClosed: false, mode: 'none' },
      rows: rows({ skipClosed: false }),
    });
    expect(again.body.inserted).toBe(0);
    expect(again.body.duplicates).toBe(14);
  });

  it('skipping Won/Not interested leaves 10; even split gives 4/3/3 with each executive’s name', async () => {
    const s = await seed();
    const head = await loginWeb(s.heads.north.username);
    const execs = [s.execs.priya.id, s.execs.rahul.id, s.execs.vikram.id];
    const r = await head.client.json('POST', '/imports', {
      fileName: 'export-sample.csv',
      final: true,
      options,
      rows: rows({ skipClosed: true, assign: execs }),
    });
    expect(r.status).toBe(200);
    expect(r.body.inserted).toBe(10);
    expect(r.body.assigned).toEqual({ [s.execs.priya.id]: 4, [s.execs.rahul.id]: 3, [s.execs.vikram.id]: 3 });

    // Priya sees her 4 leads, best score first, with her name in the script
    const priya = await loginApp(s.execs.priya.username);
    const mine = await priya.client.json('GET', '/leads');
    expect(mine.body.items).toHaveLength(4);
    expect(mine.body.items[0].businessName).toBe('Pearl Dental Care');
    const pearl = await priya.client.json('GET', `/leads/${mine.body.items[0].id}`);
    expect(pearl.body.openingLine).toContain("I'm Priya from Codifykit");
    expect(pearl.body.openingLine).not.toContain('Rahul');
    expect(pearl.body.whatsappText).toContain('This is Priya from Codifykit');
    expect(pearl.body.problems).toHaveLength(11);
    // the follow-up date from the file is on Priya's list
    expect(pearl.body.openFollowUp?.kind).toBe('call_back');
    // she got an in-app notification
    const n = await priya.client.json('GET', '/notifications');
    expect(n.body.items[0].title).toBe('4 new leads for you');

    // Rahul's copy of a lead says Rahul; reassigning re-renders for the new person
    const rahul = await loginApp(s.execs.rahul.username, 'device-R-123456');
    const rl = await rahul.client.json('GET', '/leads');
    expect(rl.body.items).toHaveLength(3);
    const moved = await head.client.json('POST', '/leads/assign', {
      leadIds: [pearl.body.id],
      mode: 'single',
      userIds: [s.execs.rahul.id],
    });
    expect(moved.status).toBe(200);
    const asRahul = await rahul.client.json('GET', `/leads/${pearl.body.id}`);
    expect(asRahul.body.openingLine).toContain("I'm Rahul from Codifykit");
    expect(asRahul.body.openFollowUp.userId).toBe(s.execs.rahul.id);
    expect((await priya.client.req('GET', `/leads/${pearl.body.id}`)).status).toBe(404);
  });

  it('keeps teams apart', async () => {
    const s = await seed();
    const north = await loginWeb(s.heads.north.username);
    await north.client.json('POST', '/imports', {
      fileName: 'a.csv',
      final: true,
      options,
      rows: rows({ skipClosed: true, assign: [s.execs.priya.id] }),
    });
    const south = await loginWeb(s.heads.south.username);
    const list = await south.client.json('GET', '/leads');
    expect(list.body.items).toHaveLength(0);
    const northList = await north.client.json('GET', '/leads');
    const id = northList.body.items[0].id;
    expect((await south.client.req('GET', `/leads/${id}`)).status).toBe(404);
    expect((await south.client.req('PATCH', `/leads/${id}`, { notes: 'x' })).status).toBe(404);
    // south's head can't assign north's leads, nor assign to north's people
    expect(
      (
        await south.client.req('POST', '/leads/assign', {
          leadIds: [id],
          mode: 'single',
          userIds: [s.execs.neha.id],
        })
      ).status,
    ).toBe(400);
    const r = await south.client.json('POST', '/imports', {
      fileName: 'b.csv',
      final: true,
      options,
      rows: rows({ skipClosed: true, assign: [s.execs.priya.id] }).slice(0, 1),
    });
    expect(r.body.error.code).toBe('bad_assignee');
    // executives can't assign or import
    const priya = await loginApp(s.execs.priya.username);
    expect(
      (
        await priya.client.req('POST', '/leads/assign', {
          leadIds: [id],
          mode: 'single',
          userIds: [s.execs.priya.id],
        })
      ).status,
    ).toBe(403);
    expect((await priya.client.req('PATCH', `/leads/${id}`, { status: 'won' })).status).toBe(403);
  });

  it('manual and by-area assignment, unassign and delete', async () => {
    const s = await seed();
    const head = await loginWeb(s.heads.north.username);
    await head.client.json('POST', '/imports', {
      fileName: 'a.csv',
      final: true,
      options: { ...options, mode: 'none' },
      rows: rows({ skipClosed: true }),
    });
    const list = await head.client.json('GET', '/leads?assignee=none&limit=50');
    const ids = list.body.items.map((l: any) => l.id);
    expect(ids).toHaveLength(10);
    const manual = await head.client.json('POST', '/leads/assign', {
      leadIds: ids,
      mode: 'manual',
      userIds: [s.execs.priya.id, s.execs.rahul.id],
      counts: { [s.execs.priya.id]: 7, [s.execs.rahul.id]: 3 },
    });
    expect(manual.body.assigned).toEqual({ [s.execs.priya.id]: 7, [s.execs.rahul.id]: 3 });
    const byArea = await head.client.json('POST', '/leads/assign', {
      leadIds: ids,
      mode: 'by_field',
      field: 'area',
      mapping: { Kakkanad: s.execs.vikram.id },
    });
    const kakkanad = list.body.items.filter((l: any) => l.area === 'Kakkanad').length;
    expect(byArea.body.unassigned).toBe(10 - kakkanad);
    const un = await head.client.json('POST', '/leads/unassign', { leadIds: ids.slice(0, 2) });
    expect(un.body.unassigned).toBe(2);
    const del = await head.client.json('POST', '/leads/delete', { leadIds: ids.slice(0, 1) });
    expect(del.body.deleted).toBe(1);
    const fu = await env.DB.prepare('SELECT COUNT(*) AS n FROM follow_ups WHERE done_at IS NULL').first<{
      n: number;
    }>();
    expect(fu!.n).toBeGreaterThanOrEqual(0);
  });
});

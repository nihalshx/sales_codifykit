import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import {
  applyImportOptions,
  countByUser,
  parseLeadRecords,
  planByField,
  planEven,
  planWeighted,
  renderTemplate,
  statusCounts,
  summarize,
} from '../src';

const csvPath = fileURLToPath(new URL('../../../design/sample/export-sample.csv', import.meta.url));
const parsed = Papa.parse<Record<string, string>>(readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, ''), {
  header: true,
  skipEmptyLines: true,
});
const result = parseLeadRecords(parsed.data, parsed.meta.fields ?? []);

describe('sample CSV import (Phase 3 acceptance)', () => {
  it('detects the Codifykit format with all 17 columns', () => {
    expect(result.match.isCodifykitFormat).toBe(true);
    expect(result.match.standardMatched).toBe(17);
  });
  it('gives 14 rows with the expected status counts', () => {
    expect(result.leads).toHaveLength(14);
    expect(result.errors).toHaveLength(0);
    const c = statusCounts(result.leads);
    expect(c).toMatchObject({
      new: 6,
      call_back: 1,
      no_answer: 1,
      interested: 1,
      meeting: 1,
      won: 3,
      not_interested: 1,
    });
  });
  it('finds 2 landlines with WhatsApp turned off', () => {
    const land = result.leads.filter((l) => l.phoneType === 'Landline');
    expect(land).toHaveLength(2);
    expect(land.every((l) => l.whatsappE164 === null)).toBe(true);
    expect(summarize(result.leads, 0).landlines).toBe(2);
  });
  it('skipping Won and Not interested leaves 10 open', () => {
    const open = applyImportOptions(
      result.leads,
      { keepStatuses: true, skipClosed: true, personalise: true, notify: true },
      result.nameToReplace,
    );
    expect(open).toHaveLength(10);
  });
  it('splits evenly across 3 executives as 4 / 3 / 3 by score', () => {
    const open = applyImportOptions(
      result.leads,
      { keepStatuses: true, skipClosed: true, personalise: true, notify: true },
      result.nameToReplace,
    );
    const plan = planEven(
      open.map((l) => ({ key: l.phoneE164, score: l.score })),
      ['priya', 'rahul', 'vikram'],
    );
    expect(countByUser(plan)).toEqual({ priya: 4, rahul: 3, vikram: 3 });
    // best score goes to the first executive
    expect(plan.get('+919000000002')).toBe('priya');
  });
  it('detects "Rahul" and puts each executive’s name in the opening line', () => {
    expect(result.nameToReplace).toBe('Rahul');
    const open = applyImportOptions(
      result.leads,
      { keepStatuses: true, skipClosed: true, personalise: true, notify: true },
      'Rahul',
    );
    const pearl = open.find((l) => l.businessName === 'Pearl Dental Care')!;
    expect(pearl.openingLine).toContain("I'm {{exec_first_name}} from Codifykit");
    expect(renderTemplate(pearl.openingLine, { exec_first_name: 'Priya' })).toContain(
      "I'm Priya from Codifykit",
    );
    expect(renderTemplate(pearl.whatsappText, { exec_first_name: 'Priya' })).toContain('This is Priya from');
    expect(pearl.openingLine).not.toContain('Rahul');
  });
  it('reads problems, services and follow-ups', () => {
    const pearl = result.leads.find((l) => l.businessName === 'Pearl Dental Care')!;
    expect(pearl.problems).toHaveLength(11);
    expect(pearl.services).toEqual([
      'Website',
      'SEO',
      'Social media management / poster design',
      'WhatsApp / automation',
    ]);
    expect(pearl.followUpAt).toBe('2026-11-22T05:30:00.000Z'); // 11:00 IST
    expect(pearl.status).toBe('call_back');
  });
  it('flags bad phones and in-file duplicates', () => {
    const r = parseLeadRecords(
      [
        { Business: 'A', Phone: '+91 90000 00002' },
        { Business: 'B', Phone: 'nope' },
        { Business: 'C', Phone: '9000000002' },
      ],
      ['Business', 'Phone'],
    );
    expect(r.leads).toHaveLength(1);
    expect(r.errors).toHaveLength(1);
    expect(r.duplicatesInFile).toHaveLength(1);
  });
});

describe('assignment plans', () => {
  const leads = [
    { key: 'a', score: 90, area: 'Kakkanad' },
    { key: 'b', score: 80, area: 'Infopark' },
    { key: 'c', score: 70, area: 'Kakkanad' },
    { key: 'd', score: 60, area: null },
  ];
  it('weighted by hand', () => {
    const p = planWeighted(leads, { x: 3, y: 1 });
    expect(countByUser(p)).toEqual({ x: 3, y: 1 });
  });
  it('by field leaves unmapped leads unassigned', () => {
    const p = planByField(leads, 'area', { kakkanad: 'x', Infopark: 'y' });
    expect(p.get('a')).toBe('x');
    expect(p.get('b')).toBe('y');
    expect(p.has('d')).toBe(false);
  });
});

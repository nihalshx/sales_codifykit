import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  applyImportOptions,
  color,
  countByUser,
  displayPhone,
  fieldValues,
  fmtShortDate,
  gradient,
  parseLeadRecords,
  planByField,
  planEven,
  planWeighted,
  sortByScore,
  summarize,
  STANDARD_FIELDS,
  type ImportChunkResponse,
  type ImportRow,
  type ParseResult,
} from '@ck/shared';
import { post, errorMessage } from '../api/client';
import { useMe } from '../api/hooks';
import { useTeams, useUsers } from '../api/data';
import { parseLeadFile } from '../lib/parseFile';
import { AppShell } from '../ui/Shell';
import { Avatar, ScoreBadge, StatusChip } from '../ui/kit';
import { IconFile, IconUpload } from '../ui/icons';
import { useToast } from '../ui/toast';

type Mode = 'even' | 'manual' | 'by_field' | 'none';
const MODES: Array<{ id: Mode; label: string }> = [
  { id: 'even', label: 'Split evenly, best score first' },
  { id: 'manual', label: 'Pick executives by hand' },
  { id: 'by_field', label: 'By area or category' },
];
const CHUNK = 500;

interface Loaded extends ParseResult {
  fileName: string;
  totalRecords: number;
  existing: Set<string>;
}

export default function Upload() {
  const me = useMe();
  const isAdmin = me.data?.user.role === 'admin';
  const teams = useTeams();
  const [teamId, setTeamId] = useState<string>('');
  useEffect(() => {
    if (isAdmin && !teamId && teams.data?.items[0]) setTeamId(teams.data.items[0].id);
  }, [isAdmin, teamId, teams.data]);
  const execsQ = useUsers({ role: 'exec', teamId: isAdmin ? teamId || 'none' : undefined });
  const execs = useMemo(() => execsQ.data?.items ?? [], [execsQ.data]);

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [opts, setOpts] = useState({ keepStatuses: true, skipClosed: true, personalise: true, notify: true });
  const [name, setName] = useState('');
  const [mode, setMode] = useState<Mode>('even');
  const [selected, setSelected] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [field, setField] = useState<'area' | 'category'>('area');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [showAll, setShowAll] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<ImportChunkResponse | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    document.title = 'Upload & assign leads · Codifykit Sales';
  }, []);
  // Default: everyone in the team receives leads
  useEffect(() => setSelected(execs.map((e) => e.id)), [execs]);

  async function onFile(file: File) {
    setReadError(null);
    setResult(null);
    setReading(true);
    try {
      const f = await parseLeadFile(file);
      const parsed = parseLeadRecords(f.records, f.headers);
      if (parsed.match.missingRequired.length)
        throw new Error(
          `This file has no ${parsed.match.missingRequired.map((x) => (x === 'business' ? '“Business”' : '“Phone”')).join(' or ')} column. Check the header row.`,
        );
      let existing = new Set<string>();
      if (parsed.leads.length) {
        const r = await post<{ existing: string[] }>('/imports/check', {
          phones: parsed.leads.map((l) => l.phoneE164),
        });
        existing = new Set(r.existing);
      }
      setLoaded({ ...parsed, fileName: file.name, totalRecords: f.records.length, existing });
      setName(parsed.nameToReplace ?? '');
      setShowAll(false);
    } catch (e) {
      setReadError(errorMessage(e));
      setLoaded(null);
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  const fileLeads = useMemo(() => loaded?.leads ?? [], [loaded]);
  const newLeads = useMemo(
    () => fileLeads.filter((l) => !loaded?.existing.has(l.phoneE164)),
    [fileLeads, loaded],
  );
  const importLeads = useMemo(
    () =>
      sortByScore(applyImportOptions(newLeads, { ...opts }, opts.personalise ? name.trim() || null : null)),
    [newLeads, opts, name],
  );
  const pool = useMemo(
    () => importLeads.map((l) => ({ key: l.phoneE164, score: l.score, area: l.area, category: l.category })),
    [importLeads],
  );
  const activeExecs = execs.filter((e) => selected.includes(e.id));
  useEffect(() => {
    // fair default counts for "pick by hand"
    const n = activeExecs.length;
    if (!n) return;
    const base = Math.floor(pool.length / n);
    const extra = pool.length % n;
    setCounts(Object.fromEntries(activeExecs.map((e, i) => [e.id, base + (i < extra ? 1 : 0)])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool.length, selected.join(',')]);

  const plan = useMemo(() => {
    if (mode === 'even')
      return planEven(
        pool,
        activeExecs.map((e) => e.id),
      );
    if (mode === 'manual')
      return planWeighted(
        pool,
        counts,
        activeExecs.map((e) => e.id),
      );
    if (mode === 'by_field') return planByField(pool, field, mapping);
    return new Map<string, string>();
  }, [mode, pool, activeExecs, counts, field, mapping]);
  const perExec = countByUser(plan);
  const values = useMemo(() => fieldValues(pool, field), [pool, field]);
  const summary = summarize(fileLeads, loaded?.errors.length ?? 0);
  const closedSkipped = opts.skipClosed
    ? newLeads.filter((l) => l.status === 'won' || l.status === 'not_interested').length
    : 0;
  const allClosed = newLeads.filter((l) => l.status === 'won' || l.status === 'not_interested').length;

  async function submit() {
    if (!loaded || !importLeads.length) return;
    setSubmitError(null);
    const rows: ImportRow[] = importLeads.map((l) => ({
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
    const chunks: ImportRow[][] = [];
    for (let i = 0; i < rows.length; i += CHUNK) chunks.push(rows.slice(i, i + CHUNK));
    setProgress({ done: 0, total: rows.length });
    let importId: string | undefined;
    let last: ImportChunkResponse | null = null;
    try {
      for (let i = 0; i < chunks.length; i++) {
        last = await post<ImportChunkResponse>('/imports', {
          fileName: loaded.fileName,
          importId,
          final: i === chunks.length - 1,
          teamId: isAdmin ? teamId || null : undefined,
          options: { ...opts, mode, nameToReplace: opts.personalise ? name.trim() || null : null },
          fileStats: {
            total: loaded.totalRecords,
            errors: loaded.errors.length,
            duplicates: loaded.duplicatesInFile.length + loaded.existing.size,
            skipped: closedSkipped,
          },
          rows: chunks[i],
        });
        importId = last.importId;
        setProgress({ done: Math.min(rows.length, (i + 1) * CHUNK), total: rows.length });
      }
      setResult(last);
      setLoaded(null);
      toast(`${last?.inserted ?? 0} leads imported`, 'ok');
      void qc.invalidateQueries({ queryKey: ['leads'] });
      void qc.invalidateQueries({ queryKey: ['leadCounts'] });
      void qc.invalidateQueries({ queryKey: ['live'] });
    } catch (e) {
      setSubmitError(
        `${errorMessage(e)}${importId ? ' Some rows were already saved — uploading the same file again will skip them as duplicates.' : ''}`,
      );
    } finally {
      setProgress(null);
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f) void onFile(f);
  };

  const shown = showAll ? importLeads : importLeads.slice(0, 25);
  const execName = (id: string) => execs.find((e) => e.id === id)?.fullName ?? 'Executive';
  const unassigned = importLeads.length - plan.size;

  return (
    <AppShell>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="sr-only"
        aria-label="Choose a lead file"
        onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])}
      />
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <div className="col" style={{ flex: '999 1 560px', minWidth: 0, gap: 16 }}>
          <section
            onDragOver={(e) => e.preventDefault()}
            onDrop={onDrop}
            style={{
              borderRadius: 26,
              padding: 22,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              background: gradient.uploadMesh,
            }}
          >
            <div className="row wrap" style={{ gap: 16 }}>
              <span
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 18,
                  background: color.surface,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flex: 'none',
                }}
              >
                {loaded ? <IconFile size={24} /> : <IconUpload size={24} />}
              </span>
              <div className="col" style={{ flex: '1 1 260px', gap: 4, minWidth: 0 }}>
                <h1
                  style={{
                    fontSize: 26,
                    fontWeight: 500,
                    letterSpacing: '-0.01em',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {loaded ? loaded.fileName : result ? 'Upload done' : 'Upload a lead file'}
                </h1>
                <span style={{ fontSize: 14, color: color.inkSoft }}>
                  {loaded
                    ? `${loaded.leads.length} leads · ${loaded.match.isCodifykitFormat ? 'Codifykit export format · all 17 columns matched' : `${loaded.match.standardMatched} of ${STANDARD_FIELDS.length} columns matched`}`
                    : reading
                      ? 'Reading the file…'
                      : 'CSV or Excel (.xlsx). Drag it here or choose it — it’s read on your computer, not stored.'}
                </span>
              </div>
              <button
                type="button"
                className="pill"
                onClick={() => inputRef.current?.click()}
                disabled={reading || !!progress}
                style={{ fontSize: 14 }}
              >
                {loaded ? 'Replace file' : 'Choose file'}
              </button>
            </div>
            {readError && (
              <div className="alert-box" role="alert">
                {readError}
              </div>
            )}
            {loaded && (
              <>
                <div className="row wrap" style={{ gap: 8 }}>
                  {[
                    [summary.new, 'new', color.surface, color.ink],
                    [summary.call_back, 'call back', color.amberSoft, color.amberInk],
                    [summary.interested, 'interested', color.lavSoft, color.blueDeep],
                    [summary.won, 'won', color.mint, color.mintInkDeep],
                    [summary.not_interested, 'not interested', color.redSoft, color.redInk],
                    [
                      summary.landlines,
                      summary.landlines === 1 ? 'landline' : 'landlines',
                      color.surface,
                      color.inkSoft,
                    ],
                  ]
                    .filter(([n]) => (n as number) > 0)
                    .map(([n, label, bg, fg]) => (
                      <span
                        key={label as string}
                        className="chip"
                        style={{
                          height: 34,
                          padding: '0 14px',
                          fontSize: 13,
                          background: bg as string,
                          color: fg as string,
                        }}
                      >
                        {n} {label}
                      </span>
                    ))}
                  {loaded.existing.size + loaded.duplicatesInFile.length > 0 && (
                    <span
                      className="chip"
                      style={{
                        height: 34,
                        padding: '0 14px',
                        fontSize: 13,
                        background: color.surface,
                        color: color.inkSoft,
                      }}
                    >
                      {loaded.existing.size + loaded.duplicatesInFile.length} duplicate
                      {loaded.existing.size + loaded.duplicatesInFile.length === 1 ? '' : 's'} skipped
                    </span>
                  )}
                  {loaded.errors.length > 0 && (
                    <button
                      type="button"
                      className="chip"
                      onClick={() => setShowErrors((s) => !s)}
                      aria-expanded={showErrors}
                      style={{
                        height: 34,
                        padding: '0 14px',
                        fontSize: 13,
                        background: color.redSoft,
                        color: color.redInk,
                        border: 0,
                      }}
                    >
                      {loaded.errors.length} error{loaded.errors.length === 1 ? '' : 's'} ·{' '}
                      {showErrors ? 'hide' : 'see'}
                    </button>
                  )}
                </div>
                {showErrors && (
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 18,
                      fontSize: 13,
                      color: color.redInk,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    {loaded.errors.slice(0, 50).map((e) => (
                      <li key={e.rowNumber}>
                        Row {e.rowNumber + 1} · {e.businessName}: {e.message}
                      </li>
                    ))}
                  </ul>
                )}
                <span style={{ fontSize: 13, color: color.inkSoft }}>
                  Also read when present: Instagram · Facebook · WhatsApp number · Google Maps link · Niche
                </span>
              </>
            )}
          </section>

          {result && !loaded && (
            <section className="panel" aria-live="polite">
              <h2 className="h-section">
                {result.inserted} lead{result.inserted === 1 ? '' : 's'} imported
                {Object.keys(result.assigned).length
                  ? ` · ${Object.values(result.assigned).reduce((a, b) => a + b, 0)} assigned`
                  : ''}
              </h2>
              <div className="col" style={{ gap: 4 }}>
                {Object.entries(result.assigned).map(([id, n]) => (
                  <div key={id} className="row" style={{ gap: 10, padding: '6px 4px' }}>
                    <Avatar name={execName(id)} seed={id} size={36} fontSize={12} />
                    <span className="grow" style={{ fontSize: 15 }}>
                      {execName(id)}
                    </span>
                    <span className="chip" style={{ background: color.chip, fontSize: 13 }}>
                      +{n}
                    </span>
                  </div>
                ))}
              </div>
              <div className="row wrap" style={{ gap: 10 }}>
                <Link
                  to="/leads"
                  className="btn-dark"
                  style={{ display: 'inline-flex', alignItems: 'center', color: color.white }}
                >
                  See the leads
                </Link>
                <button type="button" className="btn-ghost" onClick={() => inputRef.current?.click()}>
                  Upload another file
                </button>
              </div>
            </section>
          )}

          {loaded && (
            <section
              aria-label="Preview"
              style={{ background: color.surface, borderRadius: 26, padding: '8px 6px 6px' }}
            >
              <div className="row wrap between" style={{ padding: '10px 14px', gap: 8 }}>
                <h2 className="h-section">Preview · highest score first</h2>
                <span style={{ fontSize: 13, color: color.muted }}>
                  Problems, pitch &amp; opening line go to the app as a call script
                </span>
              </div>
              {importLeads.length === 0 ? (
                <div className="empty">
                  <strong>Nothing new to import</strong>
                  <span>Every row is a duplicate, closed or has an error.</span>
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="data" style={{ minWidth: 760 }}>
                    <thead>
                      <tr>
                        <th>Score</th>
                        <th>Business</th>
                        <th>Phone</th>
                        <th>Top problems</th>
                        <th>Status</th>
                        <th>Follow-up</th>
                        {mode !== 'none' && <th>Goes to</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((l) => {
                        const to = plan.get(l.phoneE164);
                        return (
                          <tr key={l.phoneE164}>
                            <td>
                              <ScoreBadge score={l.score} />
                            </td>
                            <td>
                              <div className="col" style={{ gap: 2 }}>
                                <span style={{ fontWeight: 500 }}>{l.businessName}</span>
                                <span style={{ fontSize: 12, color: color.muted }}>
                                  {[l.category, l.area].filter(Boolean).join(' · ')}
                                </span>
                              </div>
                            </td>
                            <td className="nowrap">
                              <div className="col" style={{ gap: 2 }}>
                                <span>{displayPhone(l.phoneE164)}</span>
                                <span style={{ fontSize: 12, color: color.muted }}>
                                  {l.phoneType === 'Landline'
                                    ? l.whatsappE164
                                      ? 'Landline'
                                      : 'Landline · no WhatsApp'
                                    : 'Mobile'}
                                </span>
                              </div>
                            </td>
                            <td style={{ fontSize: 13, color: color.inkSoft, maxWidth: 240 }}>
                              <span className="clamp2">{l.problems.slice(0, 3).join(', ') || '—'}</span>
                            </td>
                            <td>
                              <StatusChip status={l.status} />
                            </td>
                            <td className="nowrap" style={{ color: color.inkSoft }}>
                              {l.followUpAt ? fmtShortDate(l.followUpAt) : '—'}
                            </td>
                            {mode !== 'none' && (
                              <td
                                className="nowrap"
                                style={{ fontSize: 13, color: to ? color.ink : color.muted }}
                              >
                                {to ? execName(to) : 'Not assigned'}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {importLeads.length > 25 && (
                <div style={{ padding: 12, display: 'flex', justifyContent: 'center' }}>
                  <button type="button" className="tool" onClick={() => setShowAll((s) => !s)}>
                    {showAll ? 'Show fewer' : `Show all ${importLeads.length}`}
                  </button>
                </div>
              )}
            </section>
          )}

          {!loaded && !result && (
            <section className="panel">
              <h2 className="h-section">How it works</h2>
              <ol
                style={{
                  margin: 0,
                  paddingLeft: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  fontSize: 14,
                  color: color.inkSoft,
                  lineHeight: 1.5,
                }}
              >
                <li>
                  Export leads from the Codifykit finder (or any CSV/Excel with Business and Phone columns).
                </li>
                <li>We check every phone number and skip duplicates already in the system.</li>
                <li>Pick how to split the leads — executives get a notification and a ready call script.</li>
              </ol>
            </section>
          )}
        </div>

        <aside
          aria-label="Assign"
          className="side"
          style={{ flex: '1 1 320px', padding: 20, gap: 16, opacity: loaded ? 1 : 0.6 }}
        >
          <div className="col" style={{ gap: 2 }}>
            <span style={{ fontSize: 13, color: color.muted }}>Step 2 of 2</span>
            <h2 style={{ fontSize: 22, fontWeight: 500 }}>
              {loaded
                ? `Assign ${importLeads.length} ${opts.skipClosed ? 'open ' : ''}lead${importLeads.length === 1 ? '' : 's'}`
                : 'Assign leads'}
            </h2>
          </div>

          {isAdmin && (
            <label className="fld">
              Team for these leads
              <select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                {(teams.data?.items ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
                <option value="">No team (admin only)</option>
              </select>
            </label>
          )}

          <div role="radiogroup" aria-label="How to assign" className="col" style={{ gap: 6 }}>
            {[...MODES, { id: 'none' as Mode, label: 'Don’t assign yet' }].map((m) => {
              const on = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setMode(m.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    height: 52,
                    padding: '0 16px',
                    border: 0,
                    borderRadius: 999,
                    fontSize: 14,
                    fontWeight: 500,
                    textAlign: 'left',
                    background: on ? color.ink : color.bg,
                    color: on ? color.white : color.ink,
                  }}
                >
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: '50%',
                      flex: 'none',
                      border: `2px solid ${on ? color.white : color.dotIdle}`,
                      background: on ? color.lavMid : 'transparent',
                    }}
                  />
                  {m.label}
                </button>
              );
            })}
          </div>

          {mode !== 'none' && execs.length === 0 && !execsQ.isPending && (
            <div className="alert-box warn">
              No executives in this team yet. Add people on the <Link to="/team">Team</Link> page, or import
              without assigning.
            </div>
          )}

          {(mode === 'even' || mode === 'manual') && execs.length > 0 && (
            <div className="col" style={{ gap: 4 }}>
              {execs.map((e) => {
                const on = selected.includes(e.id);
                return (
                  <div key={e.id} className="row" style={{ gap: 10, padding: '8px 4px' }}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => setSelected((s) => (on ? s.filter((x) => x !== e.id) : [...s, e.id]))}
                      aria-label={`Give leads to ${e.fullName}`}
                      style={{ width: 18, height: 18, accentColor: color.ink }}
                    />
                    <Avatar name={e.fullName} seed={e.id} size={36} fontSize={12} />
                    <span className="grow ellipsis" style={{ fontSize: 15 }}>
                      {e.fullName}
                    </span>
                    {mode === 'manual' && on ? (
                      <input
                        type="number"
                        min={0}
                        max={importLeads.length}
                        value={counts[e.id] ?? 0}
                        onChange={(ev) =>
                          setCounts((c2) => ({ ...c2, [e.id]: Math.max(0, Number(ev.target.value) || 0) }))
                        }
                        aria-label={`Number of leads for ${e.fullName}`}
                        style={{
                          width: 72,
                          height: 36,
                          border: 0,
                          borderRadius: 999,
                          background: color.chip,
                          textAlign: 'center',
                          fontSize: 14,
                        }}
                      />
                    ) : (
                      <span
                        className="chip"
                        style={{ fontSize: 13, padding: '4px 10px', background: color.chip }}
                      >
                        +{perExec[e.id] ?? 0}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {mode === 'by_field' && (
            <div className="col" style={{ gap: 10 }}>
              <div className="seg" role="tablist" aria-label="Match by">
                {(['area', 'category'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="tab"
                    aria-selected={field === f}
                    onClick={() => setField(f)}
                    style={{ height: 38, fontSize: 14 }}
                  >
                    {f === 'area' ? 'Area' : 'Category'}
                  </button>
                ))}
              </div>
              {values.length === 0 && <span className="hint">No {field} values in this file.</span>}
              {values.slice(0, 40).map(([v, n]) => (
                <label key={v} className="row" style={{ gap: 8, fontSize: 14 }}>
                  <span className="grow ellipsis">
                    {v} <span className="muted">({n})</span>
                  </span>
                  <select
                    value={mapping[v] ?? ''}
                    onChange={(e) => setMapping((m) => ({ ...m, [v]: e.target.value }))}
                    style={{
                      height: 38,
                      borderRadius: 999,
                      border: 0,
                      background: color.chip,
                      padding: '0 12px',
                      maxWidth: 170,
                    }}
                  >
                    <option value="">Don’t assign</option>
                    {execs.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}

          {loaded && mode !== 'none' && unassigned > 0 && importLeads.length > 0 && (
            <span className="hint">
              {unassigned} lead{unassigned === 1 ? '' : 's'} will stay unassigned — you can assign them later
              from Leads.
            </span>
          )}

          <div className="col" style={{ gap: 10, padding: 14, borderRadius: 20, background: color.bg }}>
            <label className="check">
              <input
                type="checkbox"
                checked={opts.keepStatuses}
                onChange={(e) => setOpts((o) => ({ ...o, keepStatuses: e.target.checked }))}
              />
              Keep statuses, follow-ups &amp; attempts from the file
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={opts.skipClosed}
                onChange={(e) => setOpts((o) => ({ ...o, skipClosed: e.target.checked }))}
              />
              Skip Won &amp; Not interested{loaded ? ` (${allClosed})` : ''}
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={opts.personalise}
                onChange={(e) => setOpts((o) => ({ ...o, personalise: e.target.checked }))}
              />
              Put each executive’s name in the opening line &amp; WhatsApp text
            </label>
            {opts.personalise && loaded && (
              <label className="row" style={{ gap: 8, fontSize: 13, paddingLeft: 26 }}>
                Name to replace
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Rahul"
                  style={{
                    height: 34,
                    border: 0,
                    borderRadius: 999,
                    background: color.surface,
                    padding: '0 12px',
                    width: 120,
                    fontSize: 13,
                  }}
                />
              </label>
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={opts.notify}
                onChange={(e) => setOpts((o) => ({ ...o, notify: e.target.checked }))}
              />
              Send push notification now
            </label>
          </div>

          {submitError && (
            <div className="alert-box" role="alert">
              {submitError}
            </div>
          )}
          {progress && (
            <div className="col" style={{ gap: 6 }} role="status">
              <span className="hint">
                Saving {progress.done} of {progress.total}…
              </span>
              <div style={{ height: 8, borderRadius: 4, background: color.chip }}>
                <div
                  style={{
                    height: 8,
                    borderRadius: 4,
                    background: color.blue,
                    width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}
          <button
            type="button"
            className="btn-primary"
            disabled={!loaded || !importLeads.length || !!progress || (isAdmin && teams.isPending)}
            onClick={submit}
            style={{ fontSize: 16 }}
          >
            {progress
              ? 'Uploading…'
              : mode === 'none' || plan.size === 0
                ? 'Import leads'
                : opts.notify
                  ? 'Assign & notify'
                  : 'Assign'}
          </button>
        </aside>
      </div>
    </AppShell>
  );
}

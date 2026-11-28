import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { color, displayPhone, fmtRelativeDay, fmtShortDate, type LeadStatus } from '@ck/shared';
import { post, errorMessage } from '../api/client';
import { useFacets, useLeadCounts, useLeads, useUsers, type LeadFilters } from '../api/data';
import { AppShell } from '../ui/Shell';
import { ConfirmDialog, Empty, ErrorBox, ScoreBadge, SkeletonList, StatusChip } from '../ui/kit';
import { IconSearch, IconUpload } from '../ui/icons';
import { useToast } from '../ui/toast';
import { LeadModal } from './LeadModal';

const STAGES: Array<{ key: string; label: string; statuses: LeadStatus[] | null }> = [
  { key: 'all', label: 'All', statuses: null },
  { key: 'new', label: 'New', statuses: ['new'] },
  { key: 'cb', label: 'Call back', statuses: ['call_back', 'no_answer'] },
  { key: 'int', label: 'Interested', statuses: ['interested', 'meeting'] },
  { key: 'won', label: 'Won', statuses: ['won'] },
  { key: 'closed', label: 'Closed', statuses: ['not_interested', 'wrong_number'] },
];

function useDebounced<T>(v: T, ms = 300): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

export default function Leads() {
  const [stage, setStage] = useState('all');
  const [q, setQ] = useState('');
  const [params] = useSearchParams();
  const [assignee, setAssignee] = useState(params.get('assignee') ?? '');
  const [area, setArea] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<'score' | 'recent' | 'name'>('score');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [target, setTarget] = useState('');
  const [confirm, setConfirm] = useState<null | 'delete' | 'unassign'>(null);
  const [busy, setBusy] = useState(false);
  const dq = useDebounced(q);
  const toast = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    document.title = 'Leads · Codifykit Sales';
  }, []);

  const base: LeadFilters = {
    q: dq || undefined,
    assignee: assignee || undefined,
    area: area || undefined,
    category: category || undefined,
  };
  const st = STAGES.find((s) => s.key === stage)!;
  const filters: LeadFilters = { ...base, status: st.statuses?.join(','), sort };
  const list = useLeads(filters);
  const counts = useLeadCounts(base);
  const facets = useFacets();
  const execs = useUsers({ role: 'exec' });
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  useEffect(() => setSel(new Set()), [stage, dq, assignee, area, category, sort]);

  const stageCount = (s: (typeof STAGES)[number]) =>
    counts.data
      ? s.statuses
        ? s.statuses.reduce((a, k) => a + (counts.data.byStatus[k] ?? 0), 0)
        : counts.data.all
      : null;

  async function bulk(kind: 'assign' | 'even' | 'unassign' | 'delete') {
    const leadIds = [...sel];
    if (!leadIds.length) return;
    setBusy(true);
    try {
      if (kind === 'assign') {
        if (!target) return;
        await post('/leads/assign', { leadIds, mode: 'single', userIds: [target] });
        toast(`${leadIds.length} lead${leadIds.length === 1 ? '' : 's'} assigned`, 'ok');
      } else if (kind === 'even') {
        const ids = (execs.data?.items ?? []).filter((e) => e.isActive).map((e) => e.id);
        await post('/leads/assign', { leadIds, mode: 'even', userIds: ids });
        toast(`${leadIds.length} leads split across ${ids.length} people`, 'ok');
      } else if (kind === 'unassign') {
        await post('/leads/unassign', { leadIds });
        toast('Unassigned', 'ok');
      } else {
        const r = await post<{ deleted: number; keptWithCalls: number }>('/leads/delete', { leadIds });
        toast(
          `${r.deleted} deleted${r.keptWithCalls ? ` · ${r.keptWithCalls} kept because they have calls` : ''}`,
          'ok',
        );
      }
      setSel(new Set());
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['leads'] }),
        qc.invalidateQueries({ queryKey: ['leadCounts'] }),
      ]);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  const allOnPage = items.length > 0 && items.every((i) => sel.has(i.id));

  return (
    <AppShell
      action={
        <Link to="/leads/upload" className="pill dark">
          <IconUpload size={16} /> Upload leads
        </Link>
      }
    >
      <section className="panel" style={{ gap: 14 }}>
        <div className="row wrap between" style={{ gap: 12 }}>
          <div className="col" style={{ gap: 4 }}>
            <span style={{ fontSize: 14, color: color.muted }}>
              {counts.data
                ? `${counts.data.open} open · ${counts.data.hot} hot (score 50+) · win rate ${counts.data.winRate}%`
                : ' '}
            </span>
            <h1 className="h-page">Leads</h1>
          </div>
          <label className="input-wrap soft" style={{ flex: '0 1 360px', height: 50, paddingRight: 18 }}>
            <IconSearch size={16} color={color.muted} />
            <input
              type="search"
              placeholder="Search business, area or phone"
              aria-label="Search leads"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>

        <div
          role="tablist"
          aria-label="Stage"
          className="row"
          style={{ gap: 6, overflowX: 'auto', paddingBottom: 2 }}
        >
          {STAGES.map((s) => {
            const on = s.key === stage;
            const n = stageCount(s);
            return (
              <button
                key={s.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setStage(s.key)}
                style={{
                  flex: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  height: 40,
                  padding: '0 6px 0 14px',
                  borderRadius: 999,
                  border: 0,
                  fontSize: 14,
                  fontWeight: 500,
                  background: on ? color.ink : color.bg,
                  color: on ? color.white : color.ink,
                }}
              >
                {s.label}
                <span
                  style={{
                    minWidth: 26,
                    height: 28,
                    padding: '0 6px',
                    borderRadius: 999,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 600,
                    background: on ? color.lavMid : color.surface,
                    color: on ? color.blueNight : color.inkSoft,
                  }}
                >
                  {n ?? '·'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="row wrap" style={{ gap: 8 }}>
          <select
            className="tool"
            aria-label="Assigned to"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            <option value="">Everyone</option>
            <option value="none">Not assigned</option>
            {(execs.data?.items ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName}
              </option>
            ))}
          </select>
          <select className="tool" aria-label="Area" value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">All areas</option>
            {(facets.data?.areas ?? []).map((a) => (
              <option key={a.v} value={a.v}>
                {a.v} ({a.n})
              </option>
            ))}
          </select>
          <select
            className="tool"
            aria-label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {(facets.data?.categories ?? []).map((a) => (
              <option key={a.v} value={a.v}>
                {a.v} ({a.n})
              </option>
            ))}
          </select>
          <select
            className="tool"
            aria-label="Sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
          >
            <option value="score">Sort: Score</option>
            <option value="recent">Sort: Recently changed</option>
            <option value="name">Sort: Name</option>
          </select>
        </div>

        {sel.size > 0 && (
          <div
            className="row wrap"
            role="region"
            aria-label="Selected leads"
            style={{ gap: 8, background: color.lavSoft, borderRadius: 20, padding: '10px 12px' }}
          >
            <strong style={{ fontWeight: 500, fontSize: 14, marginRight: 4 }}>{sel.size} selected</strong>
            <select
              className="tool"
              aria-label="Assign selected to"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">Assign to…</option>
              {(execs.data?.items ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName}
                </option>
              ))}
            </select>
            <button type="button" className="tool" disabled={!target || busy} onClick={() => bulk('assign')}>
              Assign
            </button>
            <button type="button" className="tool" disabled={busy} onClick={() => bulk('even')}>
              Split evenly across team
            </button>
            <button type="button" className="tool" disabled={busy} onClick={() => setConfirm('unassign')}>
              Unassign
            </button>
            <button
              type="button"
              className="tool danger"
              disabled={busy}
              onClick={() => setConfirm('delete')}
            >
              Delete
            </button>
          </div>
        )}

        {list.error && <ErrorBox error={list.error} onRetry={() => list.refetch()} />}
        {list.isPending ? (
          <SkeletonList rows={8} label="Loading leads" />
        ) : items.length === 0 ? (
          <Empty
            title={counts.data?.all === 0 ? 'No leads yet' : 'No leads match'}
            action={
              counts.data?.all === 0 ? (
                <Link
                  to="/leads/upload"
                  className="btn-dark"
                  style={{ display: 'inline-flex', alignItems: 'center', color: color.white, marginTop: 8 }}
                >
                  Upload your first file
                </Link>
              ) : undefined
            }
          >
            {counts.data?.all === 0
              ? 'Upload a CSV or Excel export to get started.'
              : 'Try another stage, search or filter.'}
          </Empty>
        ) : (
          <div className="table-wrap" style={{ margin: '0 -6px' }}>
            <table className="data" style={{ minWidth: 860 }}>
              <thead>
                <tr>
                  <th style={{ width: 36 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all on this page"
                      checked={allOnPage}
                      onChange={() => setSel(allOnPage ? new Set() : new Set(items.map((i) => i.id)))}
                      style={{ width: 18, height: 18, accentColor: color.ink }}
                    />
                  </th>
                  <th>Score</th>
                  <th>Business</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Assigned to</th>
                  <th>Last call</th>
                  <th>Next follow-up</th>
                </tr>
              </thead>
              <tbody>
                {items.map((l) => (
                  <tr key={l.id} className="clickable">
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${l.businessName}`}
                        checked={sel.has(l.id)}
                        onChange={() =>
                          setSel((s) => {
                            const n = new Set(s);
                            if (n.has(l.id)) n.delete(l.id);
                            else n.add(l.id);
                            return n;
                          })
                        }
                        style={{ width: 18, height: 18, accentColor: color.ink }}
                      />
                    </td>
                    <td>
                      <ScoreBadge score={l.score} />
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => setOpen(l.id)}
                        style={{
                          border: 0,
                          background: 'transparent',
                          padding: 0,
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2,
                        }}
                      >
                        <span style={{ fontWeight: 500, fontSize: 14 }}>{l.businessName}</span>
                        <span style={{ fontSize: 12, color: color.muted }}>
                          {[l.category, l.area].filter(Boolean).join(' · ')}
                        </span>
                      </button>
                    </td>
                    <td className="nowrap">{displayPhone(l.phoneE164)}</td>
                    <td>
                      <StatusChip status={l.status} />
                    </td>
                    <td className="nowrap" style={{ color: l.assigneeName ? color.ink : color.muted }}>
                      {l.assigneeName ?? 'Not assigned'}
                    </td>
                    <td className="nowrap" style={{ color: color.inkSoft }}>
                      {l.lastCalledAt ? fmtShortDate(l.lastCalledAt) : '—'}
                    </td>
                    <td
                      className="nowrap"
                      style={{
                        color:
                          l.nextFollowUpAt && Date.parse(l.nextFollowUpAt) < Date.now()
                            ? color.redInk
                            : color.inkSoft,
                      }}
                    >
                      {l.nextFollowUpAt ? fmtRelativeDay(l.nextFollowUpAt) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.hasNextPage && (
          <div className="row" style={{ justifyContent: 'center' }}>
            <button
              type="button"
              className="tool"
              onClick={() => list.fetchNextPage()}
              disabled={list.isFetchingNextPage}
            >
              {list.isFetchingNextPage ? 'Loading…' : 'Load more'}
            </button>
          </div>
        )}
      </section>
      <LeadModal id={open} onClose={() => setOpen(null)} execs={execs.data?.items ?? []} />
      <ConfirmDialog
        open={confirm === 'delete'}
        title={`Delete ${sel.size} lead${sel.size === 1 ? '' : 's'}?`}
        body="Leads that already have calls are kept so reports stay correct. This can’t be undone."
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={() => bulk('delete')}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'unassign'}
        title={`Unassign ${sel.size} lead${sel.size === 1 ? '' : 's'}?`}
        body="They’ll leave the executives’ call lists and their open follow-ups are removed."
        confirmLabel="Unassign"
        busy={busy}
        onConfirm={() => bulk('unassign')}
        onClose={() => setConfirm(null)}
      />
    </AppShell>
  );
}

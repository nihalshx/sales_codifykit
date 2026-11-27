import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { color, fmtTalk, fmtTime, istDay, istNow, type ExecLive } from '@ck/shared';
import { useMe } from '../api/hooks';
import { AppShell, useLive } from '../ui/Shell';
import { Avatar, Delta, Empty, ErrorBox, Skeleton } from '../ui/kit';
import { Legend, PairBars, Sparkline } from '../ui/charts';
import { IconDots } from '../ui/icons';
import { download } from '../lib/download';
import { useToast } from '../ui/toast';

function tag(e: ExecLive): { label: string; bg: string; fg: string } {
  if (e.onCall) return { label: 'On a call', bg: color.ink, fg: color.white };
  if (e.idleMin != null && e.idleMin >= 45 && e.calls > 0)
    return { label: `Idle ${e.idleMin} min`, bg: color.redSoft, fg: color.redInk };
  if (e.status === 'behind') return { label: 'Behind', bg: color.amberSoft, fg: color.amberInk };
  if (e.status === 'hit') return { label: 'Target hit', bg: color.mint, fg: color.mintInkDeep };
  if (e.calls === 0) return { label: 'Not started', bg: color.lineStrong, fg: color.ink };
  return { label: 'Online', bg: color.ink, fg: color.white };
}

const pct = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : a > 0 ? 100 : 0);

/** NDashboard */
export default function Dashboard() {
  const live = useLive();
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    document.title = 'Dashboard · Codifykit Sales';
  }, []);
  const d = live.data;
  const execs = useMemo(() => d?.execs ?? [], [d]);
  const selected = execs.find((e) => e.id === sel) ?? execs.find((e) => e.onCall) ?? execs[0];
  const others = execs.filter((e) => e.id !== selected?.id);

  // calls by hour: 10:00–16:00 like the design, widened to the hours that have calls (max 12 columns)
  const hours = useMemo(() => {
    const hs = d?.hours ?? [];
    const used = hs.filter((h) => h.connected + h.notConnected > 0).map((h) => h.hour);
    let lo = Math.min(10, ...used);
    let hi = Math.max(16, ...used);
    if (hi - lo > 11 && used.length) {
      lo = Math.min(...used);
      hi = Math.min(23, Math.max(lo + 6, Math.max(...used)), lo + 11);
    }
    return hs.filter((h) => h.hour >= lo && h.hour <= hi);
  }, [d]);
  const spark = useMemo(() => {
    if (!selected) return [];
    const from = selected.hourly.findIndex((n) => n > 0);
    const start = from < 0 ? 10 : Math.min(from, 10);
    let run = 0;
    const out: number[] = [];
    const nowH = istNow().hour;
    for (let h = start; h <= Math.max(nowH, start + 1) && h < 24; h++) {
      run += selected.hourly[h] ?? 0;
      out.push(run);
    }
    return out;
  }, [selected]);

  const scopeLabel = me.data?.user.role === 'head' ? (me.data.user.teamName ?? 'Your team') : 'Whole team';
  const maxFunnel = Math.max(1, d?.pipeline.contacted ?? 0);

  return (
    <AppShell live>
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <aside aria-label="Executives" className="side" style={{ flex: '1 1 280px', maxWidth: 340 }}>
          <div className="row between" style={{ padding: '2px 4px 6px' }}>
            <h2 className="h-section">Executives</h2>
            <span style={{ fontSize: 13, color: color.muted }}>Today</span>
          </div>
          {live.isPending && <Skeleton h={220} r={22} />}
          {d && execs.length === 0 && (
            <Empty title="No executives yet" action={<Link to="/team">Add people</Link>}>
              Add your sales executives on the Team page.
            </Empty>
          )}
          {selected && (
            <div
              style={{
                borderRadius: 22,
                background: color.bg,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div className="row" style={{ gap: 10 }}>
                <Avatar name={selected.fullName} seed={selected.id} size={44} fontSize={15} />
                <div className="col grow" style={{ gap: 4 }}>
                  <span style={{ fontSize: 16, fontWeight: 500 }}>{selected.fullName}</span>
                  <span className="row" style={{ gap: 4 }}>
                    <span className="tag" style={{ background: tag(selected).bg, color: tag(selected).fg }}>
                      {tag(selected).label}
                    </span>
                    <span className="tag">
                      {selected.platform === 'ios_pwa'
                        ? 'iPhone'
                        : selected.platform === 'android'
                          ? 'Android'
                          : 'No phone yet'}
                    </span>
                  </span>
                </div>
                <Link
                  to={`/team/${selected.id}`}
                  className="circ sm outline"
                  aria-label={`Open ${selected.fullName}`}
                >
                  <IconDots />
                </Link>
              </div>
              <div
                style={{
                  borderRadius: 18,
                  padding: 16,
                  background: color.lav,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <span style={{ fontSize: 13, color: color.blueInk }}>Calls today</span>
                <span style={{ fontSize: 36, fontWeight: 300 }} className="num">
                  {selected.calls} <span style={{ fontSize: 16 }}>/ {selected.minCalls}</span>
                </span>
                <Sparkline values={spark} />
                <span style={{ fontSize: 12, color: color.blueInk }}>
                  {selected.lastCallAt
                    ? `Last call ${fmtTime(selected.lastCallAt)} · ${fmtTalk(selected.talkSec)} talk`
                    : 'No calls yet today'}
                </span>
              </div>
            </div>
          )}
          {others.map((o) => {
            const t = tag(o);
            return (
              <div key={o.id} className="row" style={{ gap: 10, padding: '6px 4px' }}>
                <Avatar name={o.fullName} seed={o.id} size={40} fontSize={13} />
                <button
                  type="button"
                  onClick={() => setSel(o.id)}
                  className="col grow"
                  style={{ gap: 3, border: 0, background: 'transparent', padding: 0, textAlign: 'left' }}
                  aria-label={`Show ${o.fullName}'s day`}
                >
                  <span style={{ fontSize: 15, fontWeight: 500 }}>{o.fullName}</span>
                  <span className="row" style={{ gap: 4 }}>
                    <span className="tag" style={{ background: t.bg, color: t.fg }}>
                      {t.label}
                    </span>
                    <span className="tag">
                      {o.calls} call{o.calls === 1 ? '' : 's'}
                    </span>
                  </span>
                </button>
                <Link to={`/team/${o.id}`} className="circ sm outline" aria-label={`Open ${o.fullName}`}>
                  <IconDots />
                </Link>
              </div>
            );
          })}
        </aside>

        <section className="panel" style={{ flex: '999 1 560px' }} aria-label="Team performance">
          <div className="row wrap" style={{ gap: 8 }}>
            <Link to="/leads/upload" className="tool">
              + Upload leads
            </Link>
            <button type="button" className="tool" onClick={() => navigate('/leads?assignee=none')}>
              Assign leads
            </button>
            <button type="button" className="tool" onClick={() => navigate('/targets')}>
              Set targets
            </button>
            <button
              type="button"
              className="tool"
              onClick={() => void qc.invalidateQueries({ queryKey: ['live'] })}
              disabled={live.isFetching}
            >
              {live.isFetching ? 'Refreshing…' : 'Refresh'}
            </button>
            <button
              type="button"
              className="tool"
              onClick={() =>
                download(
                  `/reports/export.csv?from=${istDay()}&to=${istDay()}&type=summary`,
                  'codifykit-today.csv',
                ).catch((e: Error) => toast(e.message, 'error'))
              }
            >
              Export to Excel
            </button>
          </div>
          {live.error && <ErrorBox error={live.error} onRetry={() => live.refetch()} />}
          <div className="row wrap between" style={{ gap: 28, alignItems: 'flex-end' }}>
            <div className="col" style={{ gap: 6 }}>
              <span style={{ fontSize: 14, color: color.muted }}>{scopeLabel} · today</span>
              <h1 className="h-page">Team performance</h1>
            </div>
            <div className="row wrap" style={{ gap: 28 }}>
              <div className="kpi">
                <span className="kpi-v num">{d?.kpis.calls ?? '–'}</span>
                <span className="kpi-l">Calls</span>
                {d && <Delta value={pct(d.kpis.calls, d.kpis.callsPrev)} />}
              </div>
              <div className="kpi">
                <span className="kpi-v num">{d ? fmtTalk(d.kpis.talkSec) : '–'}</span>
                <span className="kpi-l">Talk</span>
                {d && <Delta value={pct(d.kpis.talkSec, d.kpis.talkSecPrev)} />}
              </div>
              <div className="kpi">
                <span className="kpi-v num">{d?.kpis.missedFollowUps ?? '–'}</span>
                <span className="kpi-l">Missed follow-ups</span>
                {d && d.kpis.missedFollowUps > 0 && <Delta value={-1} label="▼ act" />}
              </div>
            </div>
          </div>
          <span className="sr-only">Changes are compared with yesterday at the same time.</span>

          <div className="row wrap" style={{ gap: 14, alignItems: 'stretch' }}>
            <section aria-label="Calls by hour" className="well" style={{ flex: '1 1 340px' }}>
              <div className="row between">
                <h2 className="h-section">Calls by hour</h2>
                <Link to="/reports" className="tool sm">
                  View report ↗
                </Link>
              </div>
              {d ? (
                <PairBars
                  data={hours.map((h) => ({
                    label:
                      hours.length > 7
                        ? String(h.hour).padStart(2, '0')
                        : `${String(h.hour).padStart(2, '0')}:00`,
                    a: h.connected,
                    b: h.notConnected,
                    title: `${String(h.hour).padStart(2, '0')}:00 · ${h.connected} connected · ${h.notConnected} not connected`,
                  }))}
                />
              ) : (
                <Skeleton h={170} />
              )}
              <Legend />
            </section>

            <section aria-label="Lead pipeline" className="well" style={{ flex: '1 1 300px', gap: 10 }}>
              <h2 className="h-section">Pipeline · this week</h2>
              <div className="row" style={{ gap: 14, flex: 1 }}>
                <div className="col">
                  <span
                    style={{ fontSize: 52, fontWeight: 200, letterSpacing: '-0.03em', lineHeight: 1 }}
                    className="num"
                  >
                    {d?.pipeline.inPlay ?? '–'}
                  </span>
                  <span style={{ fontSize: 13, color: color.muted }}>leads in play</span>
                </div>
                <div className="col grow" style={{ gap: 6 }}>
                  {[
                    ['Contacted', d?.pipeline.contacted ?? 0, color.blue, color.white],
                    ['Interested', d?.pipeline.interested ?? 0, color.lav, color.ink],
                    ['Meeting', d?.pipeline.meeting ?? 0, color.surface, color.ink],
                    ['Won', d?.pipeline.won ?? 0, color.ink, color.white],
                  ].map(([l, n, bg, fg], i) => (
                    <div
                      key={l as string}
                      style={{
                        height: 34,
                        borderRadius: 12,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0 12px',
                        fontSize: 12,
                        fontWeight: 500,
                        background: bg as string,
                        color: fg as string,
                        width: `${Math.max(100 - i * 18, Math.round(((n as number) / maxFunnel) * 100))}%`,
                        minWidth: 110,
                      }}
                    >
                      <span>{l as string}</span>
                      <span className="num">{n as number}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section aria-label="Alerts" className="well" style={{ flex: '1 1 260px' }}>
              <h2 className="h-section">Alerts</h2>
              {d && d.alerts.length === 0 && (
                <span className="hint" style={{ fontSize: 13 }}>
                  All quiet. Idle executives, missed follow-ups and new deals show up here.
                </span>
              )}
              {d?.alerts.map((a, i) => (
                <div
                  key={i}
                  className="row"
                  style={{
                    gap: 10,
                    alignItems: 'flex-start',
                    background: color.surface,
                    borderRadius: 16,
                    padding: '10px 12px',
                  }}
                >
                  <span
                    style={{
                      flex: 'none',
                      width: 10,
                      height: 10,
                      marginTop: 5,
                      borderRadius: '50%',
                      background:
                        a.kind === 'idle' || a.kind === 'flag'
                          ? color.red
                          : a.kind === 'missed'
                            ? color.amber
                            : color.green,
                    }}
                  />
                  <div className="col" style={{ gap: 2 }}>
                    <span style={{ fontSize: 14, fontWeight: 500 }}>{a.title}</span>
                    <span style={{ fontSize: 12, color: color.muted }}>
                      {a.body} · {fmtTime(a.at)}
                    </span>
                  </div>
                </div>
              ))}
            </section>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

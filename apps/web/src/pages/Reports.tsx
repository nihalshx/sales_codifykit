import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  addDays,
  color,
  fmtRelativeDay,
  fmtShortDate,
  fmtTalk,
  fmtTime,
  fmtWeekday,
  istDateTimeToUtc,
  istDay,
  REASON_LABEL,
  type FlagItem,
  type NotInterestedReason,
  type ReportsResponse,
} from '@ck/shared';
import { get } from '../api/client';
import { useMe } from '../api/hooks';
import { useTeams } from '../api/data';
import { AppShell } from '../ui/Shell';
import { Avatar, Empty, ErrorBox, Loading, Segmented } from '../ui/kit';
import { Legend, PairBars } from '../ui/charts';
import { download } from '../lib/download';
import { useToast } from '../ui/toast';

type Preset = 'today' | 'week' | 'month' | 'custom';

function HBar({
  label,
  n,
  max,
  bg,
  fg = color.ink,
}: {
  label: string;
  n: number;
  max: number;
  bg: string;
  fg?: string;
}) {
  return (
    <div className="row" style={{ gap: 10 }}>
      <span style={{ width: 150, fontSize: 13, flex: 'none' }} className="ellipsis" title={label}>
        {label}
      </span>
      <div className="grow" style={{ height: 28, borderRadius: 10, background: color.surface }}>
        <div
          style={{
            height: 28,
            borderRadius: 10,
            background: bg,
            color: fg,
            width: `${Math.max(8, (n / Math.max(1, max)) * 100)}%`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            paddingRight: 10,
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          {n}
        </div>
      </div>
    </div>
  );
}

export default function Reports() {
  const me = useMe();
  const teams = useTeams();
  const toast = useToast();
  const isAdmin = me.data?.user.role === 'admin';
  const today = istDay();
  const [preset, setPreset] = useState<Preset>('week');
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [teamId, setTeamId] = useState('');
  const [tab, setTab] = useState<'overview' | 'flags'>('overview');
  useEffect(() => {
    document.title = 'Reports · Codifykit Sales';
  }, []);
  useEffect(() => {
    if (preset === 'today') {
      setFrom(today);
      setTo(today);
    } else if (preset === 'week') {
      setFrom(addDays(today, -6));
      setTo(today);
    } else if (preset === 'month') {
      setFrom(addDays(today, -29));
      setTo(today);
    }
  }, [preset, today]);
  const qs = `from=${from}&to=${to}${teamId ? `&teamId=${teamId}` : ''}`;
  const r = useQuery({
    queryKey: ['reports', qs],
    queryFn: () => get<ReportsResponse>(`/reports?${qs}`),
    enabled: from <= to,
  });
  const flags = useQuery({
    queryKey: ['flags', qs],
    queryFn: () => get<{ items: FlagItem[] }>(`/reports/flags?${qs}`),
    enabled: tab === 'flags' && from <= to,
  });
  const d = r.data;
  const hours = (d?.byHour ?? []).filter((h) => h.calls > 0);
  const best = [...hours]
    .filter((h) => h.calls >= 3)
    .sort((a, b) => b.connected / b.calls - a.connected / a.calls)[0];
  const f = d?.funnel;

  return (
    <AppShell>
      <section className="panel">
        <div className="row wrap between" style={{ gap: 12 }}>
          <div className="col" style={{ gap: 6 }}>
            <span style={{ fontSize: 14, color: color.muted }}>
              {from === to
                ? fmtRelativeDay(istDateTimeToUtc(from, '12:00'))
                : `${fmtShortDate(istDateTimeToUtc(from, '12:00'))} – ${fmtShortDate(istDateTimeToUtc(to, '12:00'))}`}
              {isAdmin && teamId ? ` · ${teams.data?.items.find((t) => t.id === teamId)?.name ?? ''}` : ''}
            </span>
            <h1 className="h-page">Reports</h1>
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className="tool"
              onClick={() =>
                download(`/reports/export.csv?${qs}&type=calls`, 'calls.csv').catch((e: Error) =>
                  toast(e.message, 'error'),
                )
              }
            >
              Export calls (CSV)
            </button>
            <button
              type="button"
              className="tool"
              onClick={() =>
                download(`/reports/export.csv?${qs}&type=summary`, 'summary.csv').catch((e: Error) =>
                  toast(e.message, 'error'),
                )
              }
            >
              Export summary (CSV)
            </button>
          </div>
        </div>
        <div className="row wrap" style={{ gap: 10 }}>
          <div style={{ minWidth: 340 }}>
            <Segmented
              label="Period"
              value={preset}
              onChange={setPreset}
              options={[
                { value: 'today', label: 'Today' },
                { value: 'week', label: '7 days' },
                { value: 'month', label: '30 days' },
                { value: 'custom', label: 'Custom' },
              ]}
            />
          </div>
          {preset === 'custom' && (
            <>
              <label className="fld" style={{ width: 170 }}>
                <span className="sr-only">From</span>
                <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label className="fld" style={{ width: 170 }}>
                <span className="sr-only">To</span>
                <input
                  type="date"
                  value={to}
                  min={from}
                  max={today}
                  onChange={(e) => setTo(e.target.value)}
                />
              </label>
            </>
          )}
          {isAdmin && (teams.data?.items.length ?? 0) > 1 && (
            <select
              className="tool"
              style={{ height: 44 }}
              aria-label="Team"
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
            >
              <option value="">All teams</option>
              {teams.data!.items.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <span style={{ flex: 1 }} />
          <div style={{ minWidth: 240 }}>
            <Segmented
              label="View"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'overview', label: 'Overview' },
                { value: 'flags', label: 'Flags' },
              ]}
            />
          </div>
        </div>
        {r.error && <ErrorBox error={r.error} onRetry={() => r.refetch()} />}
        {r.isPending && <Loading />}

        {tab === 'flags' && (
          <section className="well" aria-label="Flags">
            <div className="col" style={{ gap: 2 }}>
              <h2 className="h-section">Flags</h2>
              <span className="hint" style={{ fontSize: 13 }}>
                More than 5 “connected” calls under 10 seconds in a day, and positive outcomes tried on
                0-second calls (always blocked).
              </span>
            </div>
            {flags.isPending && <Loading />}
            {flags.data?.items.length === 0 && (
              <Empty title="No flags">Nothing suspicious in this period.</Empty>
            )}
            {flags.data?.items.map((fl) => (
              <div
                key={fl.id}
                className="row wrap"
                style={{ gap: 10, background: color.surface, borderRadius: 16, padding: '10px 12px' }}
              >
                <span
                  className="chip"
                  style={{
                    background: fl.kind === 'short_connected' ? color.amberSoft : color.redSoft,
                    color: fl.kind === 'short_connected' ? color.amberInk : color.redInk,
                  }}
                >
                  {fl.kind === 'short_connected' ? 'Short call' : 'Blocked'}
                </span>
                <Link to={`/team/${fl.userId}`} style={{ fontWeight: 500 }}>
                  {fl.userName}
                </Link>
                <span style={{ fontSize: 14 }}>{fl.detail}</span>
                {fl.businessName && <span className="hint">· {fl.businessName}</span>}
                <span className="hint" style={{ marginLeft: 'auto' }}>
                  {fmtShortDate(fl.at)} {fmtTime(fl.at)}
                </span>
              </div>
            ))}
          </section>
        )}

        {tab === 'overview' && d && (
          <>
            <div className="row wrap" style={{ gap: 14, alignItems: 'stretch' }}>
              <section className="well" style={{ flex: '2 1 420px' }} aria-label="Best calling hours">
                <div className="row between wrap" style={{ gap: 6 }}>
                  <h2 className="h-section">Best calling hours</h2>
                  {best && (
                    <span className="chip" style={{ background: color.mintSoft, color: color.mintInk }}>
                      Most pick up at {String(best.hour).padStart(2, '0')}:00 (
                      {Math.round((best.connected / best.calls) * 100)}%)
                    </span>
                  )}
                </div>
                {hours.length ? (
                  <PairBars
                    data={hours.map((h) => ({
                      label: `${String(h.hour).padStart(2, '0')}`,
                      a: h.connected,
                      b: h.calls - h.connected,
                    }))}
                    barMax={40}
                  />
                ) : (
                  <Empty title="No calls in this period" />
                )}
                <Legend />
              </section>
              <section className="well" style={{ flex: '1 1 300px' }} aria-label="Funnel">
                <h2 className="h-section">Funnel</h2>
                {f &&
                  [
                    ['Contacted', f.contacted, color.blue, color.white],
                    ['Connected', f.connected, color.lavMid, color.ink],
                    ['Interested', f.interested, color.lav, color.ink],
                    ['Meeting', f.meeting, color.mintSoft, color.mintInk],
                    ['Won', f.won, color.ink, color.white],
                  ].map(([l, n, bg, fg]) => (
                    <HBar
                      key={l as string}
                      label={l as string}
                      n={n as number}
                      max={f.contacted}
                      bg={bg as string}
                      fg={fg as string}
                    />
                  ))}
                <span className="hint">
                  Counts are unique leads. Conversion:{' '}
                  {f && f.contacted ? Math.round((f.won / f.contacted) * 100) : 0}% won.
                </span>
              </section>
            </div>
            <div className="row wrap" style={{ gap: 14, alignItems: 'stretch' }}>
              <section className="well" style={{ flex: '1 1 320px' }} aria-label="Why leads say no">
                <h2 className="h-section">Why leads say no</h2>
                {d.reasons.length === 0 && <span className="hint">No “not interested” calls yet.</span>}
                {d.reasons.map((x) => (
                  <HBar
                    key={x.reason}
                    label={REASON_LABEL[x.reason as NotInterestedReason] ?? x.reason}
                    n={x.count}
                    max={d.reasons[0]!.count}
                    bg={color.redSoft}
                    fg={color.redInk}
                  />
                ))}
              </section>
              <section className="well" style={{ flex: '1 1 320px' }} aria-label="What interested leads want">
                <h2 className="h-section">What interested leads want</h2>
                {d.services.length === 0 && (
                  <span className="hint">Shows the services pitched to leads who said yes.</span>
                )}
                {d.services.map((x) => (
                  <HBar
                    key={x.service}
                    label={x.service}
                    n={x.count}
                    max={d.services[0]!.count}
                    bg={color.lavSoft}
                    fg={color.blueDeep}
                  />
                ))}
              </section>
              <section className="well" style={{ flex: '1 1 320px' }} aria-label="Calls per day">
                <h2 className="h-section">Calls per day</h2>
                {d.byDay.length ? (
                  <PairBars
                    height={150}
                    barMax={36}
                    data={d.byDay
                      .slice(-10)
                      .map((x) => ({
                        label: fmtWeekday(istDateTimeToUtc(x.day, '12:00')),
                        a: x.connected,
                        b: x.calls - x.connected,
                      }))}
                  />
                ) : (
                  <span className="hint">No calls yet.</span>
                )}
              </section>
            </div>
            <section
              className="well"
              aria-label="Leaderboard"
              style={{ background: color.surface, padding: '8px 6px 6px' }}
            >
              <h2 className="h-section" style={{ padding: '10px 14px 0' }}>
                Leaderboard
              </h2>
              <div className="table-wrap">
                <table className="data" style={{ minWidth: 760 }}>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Executive</th>
                      <th>Calls</th>
                      <th>Connected</th>
                      <th>Talk</th>
                      <th>Interested</th>
                      <th>Meetings</th>
                      <th>Won</th>
                      <th>Days hit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.leaderboard.map((x, i) => (
                      <tr key={x.userId}>
                        <td className="num">{i + 1}</td>
                        <td>
                          <Link to={`/team/${x.userId}`} className="row" style={{ gap: 10 }}>
                            <Avatar name={x.fullName} seed={x.userId} size={32} fontSize={11} />
                            <span style={{ fontWeight: 500 }}>{x.fullName}</span>
                          </Link>
                        </td>
                        <td className="num">{x.calls}</td>
                        <td className="num">
                          {x.connected}{' '}
                          <span className="hint">
                            ({x.calls ? Math.round((x.connected / x.calls) * 100) : 0}%)
                          </span>
                        </td>
                        <td className="num">{fmtTalk(x.talkSec)}</td>
                        <td className="num">{x.interested}</td>
                        <td className="num">{x.meetings}</td>
                        <td className="num">{x.won}</td>
                        <td className="num">{x.days ? `${x.daysHit}/${x.days}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </section>
    </AppShell>
  );
}

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  color,
  fmtWeekday,
  istDateTimeToUtc,
  TARGET_STATUS_LABEL,
  type EffectiveTarget,
  type TargetStatus,
} from '@ck/shared';
import { get, put, errorMessage } from '../api/client';
import { useMe } from '../api/hooks';
import { AppShell } from '../ui/Shell';
import { Avatar, Empty, ErrorBox, Loading } from '../ui/kit';
import { useToast } from '../ui/toast';

interface Overview {
  today: string;
  org: EffectiveTarget;
  orgUpcoming: EffectiveTarget | null;
  teams: Array<{
    id: string;
    name: string;
    effective: EffectiveTarget;
    upcoming: EffectiveTarget | null;
    override: boolean;
  }>;
  execs: Array<{
    id: string;
    fullName: string;
    teamId: string | null;
    platform: string | null;
    effective: EffectiveTarget;
    upcoming: EffectiveTarget | null;
    override: boolean;
    today: { calls: number; status: TargetStatus };
    days: Array<{ day: string; status: TargetStatus | null; calls: number }>;
  }>;
}

const DOT: Record<TargetStatus, string> = {
  hit: color.green,
  close: color.amber,
  missed: color.red,
  on_track: color.green,
  behind: color.amber,
};

const SOURCE: Record<EffectiveTarget['source'], string> = {
  user: 'Own target',
  team: 'Team default',
  org: 'Organisation default',
  default: 'Default (10 calls)',
};

const num = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.round(Number(v))));

function TargetForm({
  title,
  hint,
  value,
  upcoming,
  onSave,
  onClear,
  clearLabel,
  busy,
}: {
  title: string;
  hint: string;
  value: EffectiveTarget;
  upcoming: EffectiveTarget | null;
  onSave: (v: {
    minCalls: number;
    minConnected: number | null;
    minTalkMinutes: number | null;
    applyToday: boolean;
  }) => void;
  onClear?: (applyToday: boolean) => void;
  clearLabel?: string;
  busy: boolean;
}) {
  const [calls, setCalls] = useState(String(value.minCalls));
  const [conn, setConn] = useState(value.minConnected == null ? '' : String(value.minConnected));
  const [talk, setTalk] = useState(value.minTalkMinutes == null ? '' : String(value.minTalkMinutes));
  const [today, setToday] = useState(false);
  useEffect(() => {
    setCalls(String(value.minCalls));
    setConn(value.minConnected == null ? '' : String(value.minConnected));
    setTalk(value.minTalkMinutes == null ? '' : String(value.minTalkMinutes));
  }, [value]);
  const valid = Number(calls) >= 1 && Number(calls) <= 500;
  return (
    <section className="well" style={{ flex: '1 1 320px' }}>
      <div className="col" style={{ gap: 2 }}>
        <h2 className="h-section">{title}</h2>
        <span className="hint" style={{ fontSize: 13 }}>
          {hint}
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
        <label className="fld on-white">
          Min calls
          <input
            type="number"
            min={1}
            max={500}
            inputMode="numeric"
            value={calls}
            onChange={(e) => setCalls(e.target.value)}
          />
        </label>
        <label className="fld on-white">
          Min connected
          <input
            type="number"
            min={0}
            inputMode="numeric"
            placeholder="Optional"
            value={conn}
            onChange={(e) => setConn(e.target.value)}
          />
        </label>
        <label className="fld on-white">
          Min talk (min)
          <input
            type="number"
            min={0}
            inputMode="numeric"
            placeholder="Optional"
            value={talk}
            onChange={(e) => setTalk(e.target.value)}
          />
        </label>
      </div>
      {upcoming && (
        <span
          className="chip"
          style={{ alignSelf: 'flex-start', background: color.lavSoft, color: color.blueDeep }}
        >
          From tomorrow: {upcoming.minCalls} calls ({SOURCE[upcoming.source].toLowerCase()})
        </span>
      )}
      <label className="check">
        <input type="checkbox" checked={today} onChange={(e) => setToday(e.target.checked)} />
        Apply today (otherwise it starts tomorrow)
      </label>
      <div className="row wrap" style={{ gap: 8 }}>
        <button
          type="button"
          className="btn-dark"
          disabled={!valid || busy}
          onClick={() =>
            onSave({
              minCalls: Number(calls),
              minConnected: num(conn),
              minTalkMinutes: num(talk),
              applyToday: today,
            })
          }
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        {onClear && (
          <button type="button" className="btn-ghost" disabled={busy} onClick={() => onClear(today)}>
            {clearLabel}
          </button>
        )}
      </div>
    </section>
  );
}

function ExecRow({
  e,
  onSave,
  busy,
}: {
  e: Overview['execs'][number];
  onSave: (b: Record<string, unknown>) => void;
  busy: boolean;
}) {
  const [calls, setCalls] = useState(String(e.effective.minCalls));
  const [conn, setConn] = useState(e.effective.minConnected == null ? '' : String(e.effective.minConnected));
  const [talk, setTalk] = useState(
    e.effective.minTalkMinutes == null ? '' : String(e.effective.minTalkMinutes),
  );
  useEffect(() => {
    setCalls(String(e.effective.minCalls));
    setConn(e.effective.minConnected == null ? '' : String(e.effective.minConnected));
    setTalk(e.effective.minTalkMinutes == null ? '' : String(e.effective.minTalkMinutes));
  }, [e.effective]);
  const ios = e.platform === 'ios_pwa';
  const hits = e.days.filter((d) => d.status === 'hit').length;
  const changed =
    String(e.effective.minCalls) !== calls ||
    (e.effective.minConnected == null ? '' : String(e.effective.minConnected)) !== conn ||
    (e.effective.minTalkMinutes == null ? '' : String(e.effective.minTalkMinutes)) !== talk;
  const inputStyle = {
    width: 72,
    height: 38,
    border: 0,
    borderRadius: 999,
    padding: '0 12px',
    background: color.chipNew,
    fontSize: 14,
  };
  return (
    <tr>
      <td>
        <div className="row" style={{ gap: 10 }}>
          <Avatar name={e.fullName} seed={e.id} size={36} fontSize={12} />
          <div className="col" style={{ gap: 2 }}>
            <span style={{ fontWeight: 500 }}>{e.fullName}</span>
            <span className="hint">
              {ios ? 'iPhone web app' : e.platform === 'android' ? 'Android' : 'Not signed in yet'}
            </span>
          </div>
        </div>
      </td>
      <td>
        <input
          type="number"
          min={1}
          aria-label={`Minimum calls for ${e.fullName}`}
          value={calls}
          onChange={(x) => setCalls(x.target.value)}
          style={inputStyle}
        />
      </td>
      <td>
        <input
          type="number"
          min={0}
          placeholder="—"
          aria-label={`Minimum connected for ${e.fullName}`}
          value={conn}
          onChange={(x) => setConn(x.target.value)}
          style={inputStyle}
        />
      </td>
      <td>
        {ios ? (
          <span className="hint">Not used</span>
        ) : (
          <input
            type="number"
            min={0}
            placeholder="—"
            aria-label={`Minimum talk minutes for ${e.fullName}`}
            value={talk}
            onChange={(x) => setTalk(x.target.value)}
            style={inputStyle}
          />
        )}
      </td>
      <td>
        <div className="row" style={{ gap: 5 }} role="img" aria-label={`${hits} of 7 days hit`}>
          {e.days.map((d) => (
            <span
              key={d.day}
              title={`${fmtWeekday(istDateTimeToUtc(d.day, '12:00'))}: ${d.status ? `${d.calls} calls · ${TARGET_STATUS_LABEL[d.status]}` : 'not on the team yet'}`}
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: d.status ? DOT[d.status] : color.lineStrong,
              }}
            />
          ))}
        </div>
      </td>
      <td className="nowrap">
        <span style={{ fontSize: 13 }}>
          {e.today.calls}/{e.effective.minCalls} · {TARGET_STATUS_LABEL[e.today.status]}
        </span>
      </td>
      <td className="nowrap">
        <span className="hint">{SOURCE[e.effective.source]}</span>
        {e.upcoming && <div className="hint">Tomorrow: {e.upcoming.minCalls}</div>}
      </td>
      <td className="nowrap">
        <div className="row" style={{ gap: 6 }}>
          <button
            type="button"
            className="tool sm"
            disabled={!changed || busy || !(Number(calls) >= 1)}
            onClick={() =>
              onSave({
                scope: 'user',
                scopeId: e.id,
                minCalls: Number(calls),
                minConnected: num(conn),
                minTalkMinutes: ios ? null : num(talk),
                applyToday: false,
              })
            }
          >
            Save
          </button>
          {e.override && (
            <button
              type="button"
              className="tool sm"
              disabled={busy}
              onClick={() =>
                onSave({ scope: 'user', scopeId: e.id, minCalls: 1, inherit: true, applyToday: false })
              }
            >
              Use team
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function Targets() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['targets'], queryFn: () => get<Overview>('/targets') });
  const isAdmin = me.data?.user.role === 'admin';
  useEffect(() => {
    document.title = 'Targets · Codifykit Sales';
  }, []);

  async function save(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const r = await put<{ effectiveFrom: string }>('/targets', body);
      toast(
        r.effectiveFrom === q.data?.today ? 'Saved — applies from today' : 'Saved — applies from tomorrow',
        'ok',
      );
      await qc.invalidateQueries({ queryKey: ['targets'] });
      void qc.invalidateQueries({ queryKey: ['live'] });
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  const d = q.data;
  const teamName = me.data?.user.teamName;
  return (
    <AppShell>
      <section className="panel">
        <div className="row wrap between" style={{ gap: 12 }}>
          <div className="col" style={{ gap: 6 }}>
            <span style={{ fontSize: 14, color: color.muted }}>
              {isAdmin ? 'Whole organisation' : (teamName ?? 'Your team')} · changes apply from tomorrow
              unless you tick “apply today”
            </span>
            <h1 className="h-page">Targets</h1>
          </div>
          <span className="chip" style={{ background: color.chip, color: color.inkSoft }}>
            Daily minimum · a day is 00:00–23:59 IST
          </span>
        </div>
        {q.error && <ErrorBox error={q.error} onRetry={() => q.refetch()} />}
        {q.isPending && <Loading />}
        {d && (
          <>
            <div className="row wrap" style={{ gap: 14, alignItems: 'stretch' }}>
              {isAdmin && (
                <TargetForm
                  title="Organisation default"
                  hint="Everyone gets this unless their team or they have their own."
                  value={d.org}
                  upcoming={d.orgUpcoming}
                  busy={busy}
                  onSave={(v) => save({ scope: 'org', scopeId: me.data!.user.orgId, ...v })}
                />
              )}
              {d.teams.map((t) => (
                <TargetForm
                  key={t.id}
                  title={`${t.name} default`}
                  hint={t.override ? 'This team has its own target.' : 'Using the organisation default.'}
                  value={t.effective}
                  upcoming={t.upcoming}
                  busy={busy}
                  onSave={(v) => save({ scope: 'team', scopeId: t.id, ...v })}
                  onClear={
                    t.override
                      ? (today) =>
                          save({
                            scope: 'team',
                            scopeId: t.id,
                            minCalls: 1,
                            inherit: true,
                            applyToday: today,
                          })
                      : undefined
                  }
                  clearLabel="Use organisation default"
                />
              ))}
            </div>
            <section aria-label="Per executive" className="col" style={{ gap: 10 }}>
              <div className="row wrap between" style={{ gap: 8 }}>
                <h2 className="h-section">Per executive</h2>
                <span className="hint" style={{ fontSize: 13 }}>
                  iPhone users: minutes are estimated, so targets use calls only. Changes start tomorrow.
                </span>
              </div>
              {d.execs.length === 0 ? (
                <Empty title="No executives yet">Add people on the Team page.</Empty>
              ) : (
                <div className="table-wrap" style={{ margin: '0 -6px' }}>
                  <table className="data" style={{ minWidth: 980 }}>
                    <thead>
                      <tr>
                        <th>Executive</th>
                        <th>Min calls</th>
                        <th>Min connected</th>
                        <th>Min talk (min)</th>
                        <th>Last 7 days</th>
                        <th>Today</th>
                        <th>Target from</th>
                        <th>
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.execs.map((e) => (
                        <ExecRow key={e.id} e={e} onSave={save} busy={busy} />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="legend">
                <span>
                  <i style={{ background: color.green }} />
                  Hit
                </span>
                <span>
                  <i style={{ background: color.amber }} />
                  Close (70%+)
                </span>
                <span>
                  <i style={{ background: color.red }} />
                  Missed
                </span>
              </div>
            </section>
          </>
        )}
      </section>
    </AppShell>
  );
}

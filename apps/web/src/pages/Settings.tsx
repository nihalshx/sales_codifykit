import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { color, fmtShortDate, fmtTime, settingsSchema, type AuditItem, type Settings as S } from '@ck/shared';
import { del, get, patch, post, put, errorMessage } from '../api/client';
import { useMe } from '../api/hooks';
import { useTeams, useUsers } from '../api/data';
import { AppShell } from '../ui/Shell';
import { ConfirmDialog, ErrorBox, Loading } from '../ui/kit';
import { useToast } from '../ui/toast';

const ACTIONS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.login_failed': 'Wrong password',
  'auth.locked': 'Account locked',
  'auth.totp_failed': 'Wrong 2FA code',
  'auth.device_rejected': 'Sign-in from another phone blocked',
  'auth.password_changed': 'Changed password',
  'auth.totp_enabled': 'Turned on 2FA',
  'user.created': 'Added a person',
  'user.updated': 'Edited a person',
  'user.disabled': 'Disabled an account',
  'user.enabled': 'Enabled an account',
  'user.password_reset': 'Reset a password',
  'user.device_unlinked': 'Unlinked a phone',
  'user.sessions_revoked': 'Logged someone out everywhere',
  'user.totp_reset': 'Reset 2FA',
  'user.consented': 'Accepted the tracking notice',
  'team.created': 'Created a team',
  'team.updated': 'Edited a team',
  'team.deleted': 'Deleted a team',
  'import.completed': 'Imported leads',
  'leads.assigned': 'Assigned leads',
  'leads.unassigned': 'Unassigned leads',
  'leads.deleted': 'Deleted leads',
  'lead.updated': 'Edited a lead',
  'target.set': 'Changed a target',
  'settings.updated': 'Changed settings',
  'call.blocked_positive_zero': 'Positive outcome on a 0 s call (blocked)',
  'org.seeded': 'Organisation created',
};

function SettingsForm() {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['settings'], queryFn: () => get<S>('/settings') });
  const [form, setForm] = useState<S | null>(null);
  const [emails, setEmails] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) {
      setForm(q.data);
      setEmails(q.data.summaryEmails.join(', '));
    }
  }, [q.data]);
  if (q.isPending || !form) return <Loading />;
  async function save(e: FormEvent) {
    e.preventDefault();
    const parsed = settingsSchema.safeParse({
      ...form,
      summaryEmails: emails.split(/[,\s]+/).filter(Boolean),
    });
    if (!parsed.success) return toast(parsed.error.issues[0]?.message ?? 'Check the values', 'error');
    setBusy(true);
    try {
      await put('/settings', parsed.data);
      toast('Settings saved', 'ok');
      void qc.invalidateQueries({ queryKey: ['settings'] });
      void qc.invalidateQueries({ queryKey: ['me'] });
    } catch (e2) {
      toast(errorMessage(e2), 'error');
    } finally {
      setBusy(false);
    }
  }
  const set = (k: keyof S) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) =>
      f ? { ...f, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value } : f,
    );
  return (
    <form onSubmit={save} className="well" style={{ flex: '1 1 380px' }}>
      <h2 className="h-section">Organisation</h2>
      <label className="fld on-white">
        Organisation name
        <input value={form.orgName} onChange={set('orgName')} />
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <label className="fld on-white">
          Alerts from
          <input type="time" value={form.alertWindowStart} onChange={set('alertWindowStart')} />
        </label>
        <label className="fld on-white">
          Alerts until
          <input type="time" value={form.alertWindowEnd} onChange={set('alertWindowEnd')} />
        </label>
      </div>
      <span className="hint">
        The alert window only controls idle notifications. Every call, at any hour, counts toward the day.
      </span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <label className="fld on-white">
          Idle alert after (minutes)
          <input type="number" min={15} max={240} value={form.idleMinutes} onChange={set('idleMinutes')} />
        </label>
        <label className="fld on-white">
          Auto-reassign after (days, 0 = off)
          <input
            type="number"
            min={0}
            max={90}
            value={form.autoReassignDays}
            onChange={set('autoReassignDays')}
          />
        </label>
      </div>
      <label className="fld on-white">
        Daily summary emails (19:00 IST)
        <input
          type="text"
          placeholder="name@company.com, other@company.com"
          value={emails}
          onChange={(e) => setEmails(e.target.value)}
        />
      </label>
      <span className="hint">
        Emails need a free Resend API key on the server. The summary always shows in the app.
      </span>
      <button type="submit" className="btn-dark" disabled={busy}>
        {busy ? 'Saving…' : 'Save settings'}
      </button>
    </form>
  );
}

function Teams() {
  const teams = useTeams();
  const heads = useUsers({ role: 'head' });
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [del_, setDel] = useState<string | null>(null);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['teams'] });
    void qc.invalidateQueries({ queryKey: ['users'] });
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok, 'ok');
      refresh();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="well" style={{ flex: '1 1 380px' }} aria-label="Teams">
      <h2 className="h-section">Teams</h2>
      {teams.isPending && <Loading />}
      {teams.data?.items.map((t) => (
        <div
          key={t.id}
          className="row wrap"
          style={{ gap: 8, background: color.surface, borderRadius: 18, padding: 10 }}
        >
          <input
            aria-label={`Name of ${t.name}`}
            defaultValue={t.name}
            onBlur={(e) =>
              e.target.value.trim() &&
              e.target.value !== t.name &&
              run(() => patch(`/teams/${t.id}`, { name: e.target.value.trim() }), 'Team renamed')
            }
            style={{
              flex: '1 1 140px',
              height: 40,
              border: 0,
              borderRadius: 999,
              background: color.chipNew,
              padding: '0 14px',
              fontSize: 14,
            }}
          />
          <select
            aria-label={`Head of ${t.name}`}
            value={t.headUserId ?? ''}
            onChange={(e) =>
              run(() => patch(`/teams/${t.id}`, { headUserId: e.target.value || null }), 'Head updated')
            }
            style={{
              flex: '1 1 140px',
              height: 40,
              border: 0,
              borderRadius: 999,
              background: color.chipNew,
              padding: '0 12px',
              fontSize: 14,
            }}
          >
            <option value="">No head</option>
            {(heads.data?.items ?? []).map((h) => (
              <option key={h.id} value={h.id}>
                {h.fullName}
              </option>
            ))}
          </select>
          <span className="hint">{t.members} people</span>
          <button
            type="button"
            className="tool sm danger"
            disabled={busy || t.members > 0}
            onClick={() => setDel(t.id)}
            title={t.members ? 'Move everyone out first' : undefined}
          >
            Delete
          </button>
        </div>
      ))}
      <form
        className="row"
        style={{ gap: 8 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length >= 2)
            void run(() => post('/teams', { name: name.trim() }), 'Team created').then(() => setName(''));
        }}
      >
        <input
          aria-label="New team name"
          placeholder="New team name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{
            flex: 1,
            height: 44,
            border: 0,
            borderRadius: 999,
            background: color.surface,
            padding: '0 16px',
            fontSize: 14,
          }}
        />
        <button
          type="submit"
          className="btn-dark"
          style={{ height: 44 }}
          disabled={busy || name.trim().length < 2}
        >
          Add team
        </button>
      </form>
      <span className="hint">
        Heads see and manage only their own team. Add heads on the Team page, then pick them here.
      </span>
      <ConfirmDialog
        open={!!del_}
        title="Delete this team?"
        body="The team is empty, so nothing else changes."
        confirmLabel="Delete team"
        danger
        busy={busy}
        onConfirm={() => del_ && run(() => del(`/teams/${del_}`), 'Team deleted').then(() => setDel(null))}
        onClose={() => setDel(null)}
      />
    </section>
  );
}

function Audit() {
  const q = useInfiniteQuery({
    queryKey: ['audit'],
    queryFn: ({ pageParam }) =>
      get<{ items: AuditItem[]; nextCursor: string | null }>(
        `/audit?limit=50${pageParam ? `&cursor=${pageParam}` : ''}`,
      ),
    initialPageParam: '',
    getNextPageParam: (l) => l.nextCursor ?? undefined,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section
      className="well"
      aria-label="Audit log"
      style={{ background: color.surface, padding: '8px 6px 6px' }}
    >
      <div className="col" style={{ gap: 2, padding: '10px 14px 0' }}>
        <h2 className="h-section">Audit log</h2>
        <span className="hint" style={{ fontSize: 13 }}>
          Every sign-in and every admin or head change.
        </span>
      </div>
      {q.error && <ErrorBox error={q.error} />}
      <div className="table-wrap">
        <table className="data" style={{ minWidth: 680 }}>
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What</th>
              <th>IP</th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id}>
                <td className="nowrap">
                  {fmtShortDate(a.createdAt)} · {fmtTime(a.createdAt)}
                </td>
                <td>{a.actorName ?? 'System'}</td>
                <td>
                  {ACTIONS[a.action] ?? a.action}
                  {a.action === 'import.completed' && a.meta && (
                    <span className="hint">
                      {' '}
                      · {String((a.meta as { fileName?: string }).fileName ?? '')}
                    </span>
                  )}
                </td>
                <td className="hint">{a.ip ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {q.hasNextPage && (
        <div className="row" style={{ justifyContent: 'center', padding: 10 }}>
          <button
            type="button"
            className="tool"
            onClick={() => q.fetchNextPage()}
            disabled={q.isFetchingNextPage}
          >
            Load more
          </button>
        </div>
      )}
    </section>
  );
}

export default function Settings() {
  const me = useMe();
  useEffect(() => {
    document.title = 'Settings · Codifykit Sales';
  }, []);
  if (me.data && me.data.user.role !== 'admin') return <Navigate to="/" replace />;
  return (
    <AppShell>
      <section className="panel">
        <div className="col" style={{ gap: 6 }}>
          <span style={{ fontSize: 14, color: color.muted }}>Admin only</span>
          <h1 className="h-page">Settings</h1>
        </div>
        <div className="row wrap" style={{ gap: 14, alignItems: 'flex-start' }}>
          <SettingsForm />
          <Teams />
        </div>
        <Audit />
      </section>
    </AppShell>
  );
}

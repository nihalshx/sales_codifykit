import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addDays,
  color,
  fmtDayLabel,
  fmtRelativeDay,
  fmtTalk,
  fmtTime,
  fmtWeekday,
  istDateTimeToUtc,
  istDay,
  ROLE_LABEL,
  usernameSchema,
  type ExecStats,
  type ReportsResponse,
  type Role,
  type UserRow,
} from '@ck/shared';
import { get, patch, post, errorMessage, HttpError } from '../api/client';
import { useMe } from '../api/hooks';
import { useTeams, useUsers } from '../api/data';
import { AppShell } from '../ui/Shell';
import {
  Avatar,
  ConfirmDialog,
  Delta,
  Empty,
  ErrorBox,
  Loading,
  Modal,
  PillInput,
  SecretReveal,
  SkeletonList,
} from '../ui/kit';
import { Legend, PairBars } from '../ui/charts';
import { useToast } from '../ui/toast';

function status(u: UserRow): { label: string; bg: string; fg: string } {
  if (!u.isActive) return { label: 'Disabled', bg: color.redSoft, fg: color.redInk };
  if (u.lockedUntil) return { label: 'Locked', bg: color.redSoft, fg: color.redInk };
  if (u.mustChangePassword) return { label: 'First login', bg: color.lineStrong, fg: color.ink };
  if (u.role !== 'exec')
    return { label: u.totpEnabled ? '2FA on' : '2FA off', bg: color.lineStrong, fg: color.ink };
  if (!u.deviceLabel) return { label: 'No phone', bg: color.amberSoft, fg: color.amberInk };
  return { label: u.platform === 'ios_pwa' ? 'iPhone' : 'Android', bg: color.lineStrong, fg: color.ink };
}

function suggestUsername(name: string): string {
  const parts = name
    .toLowerCase()
    .replace(/[^a-z\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '';
  return parts.length > 1 ? `${parts[0]}.${parts[parts.length - 1]![0]}` : parts[0]!;
}

function AddPerson({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (u: UserRow, temp: string) => void;
}) {
  const me = useMe();
  const teams = useTeams();
  const isAdmin = me.data?.user.role === 'admin';
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [touched, setTouched] = useState(false);
  const [role, setRole] = useState<Role>('exec');
  const [teamId, setTeamId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ field?: string; msg: string } | null>(null);
  useEffect(() => {
    if (open) {
      setFullName('');
      setUsername('');
      setTouched(false);
      setRole('exec');
      setErr(null);
      setTeamId(me.data?.user.teamId ?? teams.data?.items[0]?.id ?? '');
    }
  }, [open, me.data, teams.data]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    const u = usernameSchema.safeParse(username);
    if (fullName.trim().length < 2) return setErr({ field: 'fullName', msg: 'Enter their full name.' });
    if (!u.success)
      return setErr({ field: 'username', msg: u.error.issues[0]?.message ?? 'Invalid username' });
    setBusy(true);
    try {
      const r = await post<{ user: UserRow; tempPassword: string }>('/users', {
        fullName: fullName.trim(),
        username: u.data,
        role,
        teamId: role === 'admin' ? null : isAdmin ? teamId || null : undefined,
      });
      onCreated(r.user, r.tempPassword);
    } catch (e2) {
      setErr({ field: e2 instanceof HttpError ? e2.field : undefined, msg: errorMessage(e2) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Add a person">
      <form onSubmit={submit} noValidate className="col" style={{ gap: 14 }}>
        <PillInput
          label="Full name"
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            if (!touched) setUsername(suggestUsername(e.target.value));
          }}
          error={err?.field === 'fullName' ? err.msg : null}
          autoComplete="off"
        />
        <PillInput
          label="Username"
          value={username}
          onChange={(e) => {
            setTouched(true);
            setUsername(e.target.value.toLowerCase());
          }}
          hint="They sign in with this. Letters, numbers, dots, dashes."
          error={err?.field === 'username' ? err.msg : null}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        {isAdmin && (
          <div className="row wrap" style={{ gap: 10 }}>
            <label className="fld on-white" style={{ flex: '1 1 160px' }}>
              Role
              <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="exec">Executive</option>
                <option value="head">Head</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            {role !== 'admin' && (
              <label className="fld on-white" style={{ flex: '1 1 160px' }}>
                Team
                <select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                  <option value="">No team yet</option>
                  {(teams.data?.items ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {err && !['fullName', 'username'].includes(err.field ?? '') && (
          <div className="alert-box" role="alert">
            {err.msg}
          </div>
        )}
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? 'Adding…' : 'Add and get a temporary password'}
        </button>
      </form>
    </Modal>
  );
}

function Profile({ user, onChanged }: { user: UserRow; onChanged: () => void }) {
  const me = useMe();
  const teams = useTeams();
  const toast = useToast();
  const navigate = useNavigate();
  const isAdmin = me.data?.user.role === 'admin';
  const isSelf = me.data?.user.id === user.id;
  const canManage = !isSelf && (isAdmin || (me.data?.user.role === 'head' && user.role === 'exec'));
  const weekFrom = addDays(istDay(), -6);
  const stats = useQuery({
    queryKey: ['stats', user.id],
    queryFn: () => get<ExecStats>(`/stats/me?range=week&userId=${user.id}`),
    enabled: user.role === 'exec',
  });
  const board = useQuery({
    queryKey: ['board', weekFrom, user.teamId],
    queryFn: () =>
      get<ReportsResponse>(
        `/reports?from=${weekFrom}&to=${istDay()}${isAdmin && user.teamId ? `&teamId=${user.teamId}` : ''}`,
      ),
    enabled: user.role === 'exec',
  });
  const [form, setForm] = useState({
    fullName: user.fullName,
    username: user.username,
    teamId: user.teamId ?? '',
    role: user.role,
  });
  useEffect(
    () =>
      setForm({
        fullName: user.fullName,
        username: user.username,
        teamId: user.teamId ?? '',
        role: user.role,
      }),
    [user],
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [temp, setTemp] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'unlink' | 'revoke' | 'disable' | 'reset' | 'reset2fa'>(null);

  async function act(kind: NonNullable<typeof confirm>) {
    setBusy(kind);
    try {
      if (kind === 'reset')
        setTemp((await post<{ tempPassword: string }>(`/users/${user.id}/reset-password`)).tempPassword);
      if (kind === 'unlink') await post(`/users/${user.id}/unlink-device`);
      if (kind === 'revoke') await post(`/users/${user.id}/revoke-sessions`);
      if (kind === 'reset2fa') await post(`/users/${user.id}/reset-2fa`);
      if (kind === 'disable') await patch(`/users/${user.id}`, { isActive: !user.isActive });
      toast(
        {
          reset: 'New temporary password created',
          unlink: 'Phone unlinked — they can sign in on a new phone',
          revoke: 'Signed out everywhere',
          reset2fa: 'Two-step sign-in reset',
          disable: user.isActive ? 'Account disabled' : 'Account enabled',
        }[kind],
        'ok',
      );
      onChanged();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy('save');
    try {
      const body: Record<string, unknown> = {};
      if (form.fullName !== user.fullName) body.fullName = form.fullName;
      if (form.username !== user.username) body.username = form.username;
      if (isAdmin && form.teamId !== (user.teamId ?? '')) body.teamId = form.teamId || null;
      if (isAdmin && form.role !== user.role) body.role = form.role;
      if (Object.keys(body).length) {
        await patch(`/users/${user.id}`, body);
        toast('Saved', 'ok');
        onChanged();
      }
    } catch (e2) {
      toast(errorMessage(e2), 'error');
    } finally {
      setBusy(null);
    }
  }

  const row = board.data?.leaderboard ?? [];
  const rank = (k: 'calls' | 'won') =>
    1 +
    row.filter((r) => r.userId !== user.id && r[k] > (row.find((x) => x.userId === user.id)?.[k] ?? 0))
      .length;
  const lost = stats.data?.totals.notInterested ?? 0;
  const days = stats.data?.days.slice(-6) ?? [];
  const t = stats.data?.totals;
  const minCalls = stats.data?.days[stats.data.days.length - 1]?.minCalls;

  return (
    <section className="panel" style={{ flex: '999 1 560px' }}>
      {canManage && (
        <div className="row wrap" style={{ gap: 8 }}>
          <button type="button" className="tool" onClick={() => setConfirm('reset')} disabled={!!busy}>
            Reset password
          </button>
          {user.role === 'exec' && (
            <button
              type="button"
              className="tool"
              onClick={() => setConfirm('unlink')}
              disabled={!!busy || !user.deviceLabel}
            >
              Unlink phone
            </button>
          )}
          <button type="button" className="tool" onClick={() => setConfirm('revoke')} disabled={!!busy}>
            Log out everywhere
          </button>
          {user.role === 'exec' && (
            <Link to="/targets" className="tool">
              Set target
            </Link>
          )}
          {isAdmin && user.role !== 'exec' && user.totpEnabled && (
            <button type="button" className="tool" onClick={() => setConfirm('reset2fa')} disabled={!!busy}>
              Reset 2FA
            </button>
          )}
          <button type="button" className="tool" onClick={() => window.print()}>
            Export to PDF
          </button>
          <button
            type="button"
            className="tool danger"
            onClick={() => setConfirm('disable')}
            disabled={!!busy}
          >
            {user.isActive ? 'Disable account' : 'Enable account'}
          </button>
        </div>
      )}

      <div className="row wrap between" style={{ gap: 24 }}>
        <div className="row" style={{ gap: 14 }}>
          <Avatar name={user.fullName} seed={user.id} size={64} fontSize={20} />
          <div className="col" style={{ gap: 6 }}>
            <h1 style={{ fontSize: 32, fontWeight: 400, letterSpacing: '-0.02em' }}>{user.fullName}</h1>
            <span className="row wrap" style={{ gap: 6 }}>
              <span className="chip" style={{ background: color.ink, color: color.white }}>
                {ROLE_LABEL[user.role]}
              </span>
              <span className="chip" style={{ background: color.lineStrong }}>
                @{user.username}
              </span>
              {user.deviceLabel && (
                <span className="chip" style={{ background: color.lineStrong }}>
                  {user.platform === 'ios_pwa' ? 'iPhone · estimated' : 'Android · verified'}
                </span>
              )}
              {!user.isActive && (
                <span className="chip" style={{ background: color.redSoft, color: color.redInk }}>
                  Disabled
                </span>
              )}
            </span>
          </div>
        </div>
        {user.role === 'exec' && (
          <div className="row wrap" style={{ gap: 26 }}>
            <div className="kpi">
              <span style={{ fontSize: 38, fontWeight: 300 }} className="num">
                {t?.calls ?? '–'}
              </span>
              <span className="kpi-l">Calls</span>
              {board.data && <Delta value={0} label={`#${rank('calls')}`} />}
            </div>
            <div className="kpi">
              <span style={{ fontSize: 38, fontWeight: 300 }} className="num">
                {t?.won ?? '–'}
              </span>
              <span className="kpi-l">Won</span>
              {board.data && <Delta value={0} label={`#${rank('won')}`} />}
            </div>
            <div className="kpi">
              <span style={{ fontSize: 38, fontWeight: 300 }} className="num">
                {lost}
              </span>
              <span className="kpi-l">Rejected</span>
            </div>
          </div>
        )}
      </div>

      <div className="row wrap" style={{ gap: 14, alignItems: 'stretch' }}>
        {user.role === 'exec' && (
          <div className="col" style={{ flex: '1 1 340px', gap: 14 }}>
            <section aria-label="Calls this week" className="well">
              <div className="row between">
                <h2 className="h-section">Calls this week</h2>
                <span className="tool sm">Target {minCalls ?? '–'}/day</span>
              </div>
              {stats.isPending ? (
                <Loading />
              ) : (
                <PairBars
                  height={150}
                  barMax={52}
                  data={days.map((d) => ({
                    label: fmtWeekday(istDateTimeToUtc(d.day, '12:00')),
                    a: d.connected,
                    b: d.calls - d.connected,
                  }))}
                />
              )}
              <Legend />
            </section>
            <section
              aria-label="Results"
              className="well"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}
            >
              <div className="col">
                <span style={{ fontSize: 52, fontWeight: 200, lineHeight: 1 }} className="num">
                  {fmtTalk(user.platform === 'ios_pwa' ? (t?.talkSec ?? 0) : (t?.talkSecVerified ?? 0))}
                </span>
                <span style={{ fontSize: 13, color: color.muted }}>
                  {user.platform === 'ios_pwa' ? 'estimated' : 'verified'} talk time this week
                </span>
              </div>
              <div className="col grow" style={{ gap: 6 }}>
                <span
                  style={{
                    height: 32,
                    borderRadius: 12,
                    background: color.mint,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 500,
                  }}
                >
                  {t?.interested ?? 0} interested
                </span>
                <span
                  style={{
                    height: 32,
                    width: '80%',
                    margin: '0 auto',
                    borderRadius: 12,
                    background: color.lav,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 500,
                  }}
                >
                  {t?.meetings ?? 0} meetings
                </span>
                <span
                  style={{
                    height: 32,
                    width: '60%',
                    margin: '0 auto',
                    borderRadius: 12,
                    background: color.ink,
                    color: color.white,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 500,
                  }}
                >
                  {t?.won ?? 0} won
                </span>
              </div>
            </section>
          </div>
        )}

        <form aria-label="Account" onSubmit={save} className="well" style={{ flex: '1 1 320px' }}>
          <h2 className="h-section">Account</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            <label className="fld">
              Full name
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                disabled={!canManage && !isSelf}
              />
            </label>
            <label className="fld">
              Username
              <input
                type="text"
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase() }))}
                disabled={!canManage}
              />
            </label>
          </div>
          {user.role === 'exec' && (
            <label className="fld">
              Linked phone
              <input
                type="text"
                readOnly
                value={
                  user.deviceLabel
                    ? `${user.deviceLabel} · since ${fmtRelativeDay(user.deviceBoundAt!)}`
                    : 'Not linked yet — first sign-in links the phone'
                }
              />
            </label>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            <label className="fld">
              Team
              <select
                value={form.teamId}
                onChange={(e) => setForm((f) => ({ ...f, teamId: e.target.value }))}
                disabled={!isAdmin || form.role === 'admin'}
              >
                <option value="">No team</option>
                {(teams.data?.items ?? []).map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {tm.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="fld">
              Role
              <select
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as Role }))}
                disabled={!isAdmin || isSelf}
              >
                <option value="exec">Executive</option>
                <option value="head">Head</option>
                <option value="admin">Admin</option>
              </select>
            </label>
          </div>
          <label className="fld">
            Last sign-in
            <input
              type="text"
              readOnly
              value={
                user.lastLoginAt ? `${fmtDayLabel(user.lastLoginAt)} · ${fmtTime(user.lastLoginAt)}` : 'Never'
              }
            />
          </label>
          {(canManage || isSelf) && (
            <button type="submit" className="btn-soft" style={{ marginTop: 4 }} disabled={busy === 'save'}>
              {busy === 'save' ? 'Saving…' : 'Save changes'}
            </button>
          )}
          {isSelf && (
            <button type="button" className="tool" onClick={() => navigate('/account')}>
              Change my password
            </button>
          )}
        </form>
      </div>

      <ConfirmDialog
        open={confirm === 'reset'}
        title={`Reset ${user.fullName}’s password?`}
        body="They’ll be signed out everywhere and must choose a new password at their next sign-in."
        confirmLabel="Reset password"
        busy={busy === 'reset'}
        onConfirm={() => act('reset')}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'unlink'}
        title="Unlink their phone?"
        body="Use this when they get a new phone. They’re signed out, and their next sign-in links the new phone."
        confirmLabel="Unlink phone"
        busy={busy === 'unlink'}
        onConfirm={() => act('unlink')}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'revoke'}
        title="Log out everywhere?"
        body="Every session on every device ends now. They can sign in again with their password."
        confirmLabel="Log out everywhere"
        busy={busy === 'revoke'}
        onConfirm={() => act('revoke')}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'reset2fa'}
        title="Reset two-step sign-in?"
        body="They’ll set it up again with their authenticator app at their next sign-in."
        confirmLabel="Reset 2FA"
        busy={busy === 'reset2fa'}
        onConfirm={() => act('reset2fa')}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'disable'}
        title={user.isActive ? `Disable ${user.fullName}?` : `Enable ${user.fullName}?`}
        body={
          user.isActive
            ? 'They can’t sign in until you enable the account again. Their calls and leads stay.'
            : 'They can sign in again.'
        }
        confirmLabel={user.isActive ? 'Disable' : 'Enable'}
        danger={user.isActive}
        busy={busy === 'disable'}
        onConfirm={() => act('disable')}
        onClose={() => setConfirm(null)}
      />
      <Modal open={!!temp} onClose={() => setTemp(null)} title="Temporary password">
        {temp && (
          <SecretReveal
            value={temp}
            note={`Give this to ${user.fullName}. It’s shown only once — they must change it when they sign in.`}
          />
        )}
        <button type="button" className="btn-dark" onClick={() => setTemp(null)}>
          Done
        </button>
      </Modal>
    </section>
  );
}

/** NExec — Team & executive profile */
export default function Team() {
  const { id } = useParams();
  const navigate = useNavigate();
  const me = useMe();
  const qc = useQueryClient();
  const [inactive, setInactive] = useState(false);
  const people = useUsers({ includeInactive: inactive });
  const teams = useTeams();
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<{ user: UserRow; temp: string } | null>(null);
  useEffect(() => {
    document.title = 'Team · Codifykit Sales';
  }, []);
  const list = useMemo(() => people.data?.items ?? [], [people.data]);
  const selected = list.find((u) => u.id === id) ?? list.find((u) => u.role === 'exec') ?? list[0];
  const teamTitle =
    me.data?.user.role === 'head'
      ? (me.data.user.teamName ?? 'Your team')
      : teams.data?.items.length === 1
        ? teams.data.items[0]!.name
        : 'Everyone';
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['users'] });
    void qc.invalidateQueries({ queryKey: ['live'] });
  };

  return (
    <AppShell
      action={
        <button type="button" className="pill dark" onClick={() => setAdding(true)}>
          + Add person
        </button>
      }
    >
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <aside aria-label="People" className="side" style={{ flex: '1 1 260px', maxWidth: 320, gap: 8 }}>
          <div className="row between" style={{ padding: '2px 4px 6px' }}>
            <h2 className="h-section">{teamTitle}</h2>
            <span style={{ fontSize: 13, color: color.muted }}>{list.length} people</span>
          </div>
          {people.isPending && <SkeletonList rows={5} height={64} label="Loading people" />}
          {people.error && <ErrorBox error={people.error} onRetry={() => people.refetch()} />}
          {list.map((p) => {
            const st = status(p);
            const on = p.id === selected?.id;
            return (
              <Link
                key={p.id}
                to={`/team/${p.id}`}
                aria-current={on ? 'page' : undefined}
                className="row"
                style={{
                  gap: 10,
                  padding: 10,
                  borderRadius: 18,
                  background: on ? color.bg : 'transparent',
                  opacity: p.isActive ? 1 : 0.6,
                }}
              >
                <Avatar name={p.fullName} seed={p.id} size={42} fontSize={13} />
                <div className="col grow" style={{ gap: 3 }}>
                  <span style={{ fontSize: 15, fontWeight: 500 }}>{p.fullName}</span>
                  <span className="row wrap" style={{ gap: 4 }}>
                    <span className="tag dark">{p.role === 'exec' ? 'Exec' : ROLE_LABEL[p.role]}</span>
                    <span className="tag" style={{ background: st.bg, color: st.fg }}>
                      {st.label}
                    </span>
                    {me.data?.user.role === 'admin' && p.teamName && (
                      <span className="tag">{p.teamName}</span>
                    )}
                  </span>
                </div>
              </Link>
            );
          })}
          <label className="check" style={{ padding: '8px 4px' }}>
            <input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} />
            Show disabled accounts
          </label>
        </aside>
        {selected ? (
          <Profile user={selected} onChanged={refresh} />
        ) : (
          !people.isPending && (
            <section className="panel" style={{ flex: '999 1 560px' }}>
              <Empty
                title="No one here yet"
                action={
                  <button type="button" className="btn-dark" onClick={() => setAdding(true)}>
                    Add the first person
                  </button>
                }
              >
                Add your executives — each gets a username and a one-time password.
              </Empty>
            </section>
          )
        )}
      </div>
      <AddPerson
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(u, temp) => {
          setAdding(false);
          setCreated({ user: u, temp });
          refresh();
          navigate(`/team/${u.id}`);
        }}
      />
      <Modal
        open={!!created}
        onClose={() => setCreated(null)}
        title={`${created?.user.fullName ?? ''} is added`}
      >
        {created && (
          <>
            <p style={{ fontSize: 15, color: color.inkSoft, lineHeight: 1.5 }}>
              Username <b>@{created.user.username}</b>.{' '}
              {created.user.role === 'exec'
                ? 'They sign in on the Sales app (Android) or at /m on an iPhone.'
                : 'They sign in on this website and set up two-step sign-in.'}
            </p>
            <SecretReveal
              value={created.temp}
              note="Temporary password — shown only once. They must change it at first sign-in."
            />
            <button type="button" className="btn-dark" onClick={() => setCreated(null)}>
              Done
            </button>
          </>
        )}
      </Modal>
    </AppShell>
  );
}

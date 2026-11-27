import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  color,
  dayFractionElapsed,
  fmtDayLabel,
  fmtRelativeDay,
  fmtTime,
  type DashboardLive,
  type NotificationItem,
} from '@ck/shared';
import { get, post } from '../api/client';
import { useMe } from '../api/hooks';
import { useLogout } from '../lib/auth';
import { Avatar } from './kit';
import { IconArrowUpRight, IconBell, IconGrid4, IconKey, IconLogout, IconSettings } from './icons';

const NAV: Array<{ to: string; label: string; adminOnly?: boolean; end?: boolean }> = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/leads', label: 'Leads & upload' },
  { to: '/team', label: 'Team' },
  { to: '/targets', label: 'Targets' },
  { to: '/reports', label: 'Reports' },
  { to: '/settings', label: 'Settings', adminOnly: true },
];

export function useLive(enabled = true) {
  return useQuery({
    queryKey: ['live'],
    queryFn: () => get<DashboardLive>('/dashboard/live'),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    enabled,
  });
}

function useOutside(ref: React.RefObject<HTMLElement | null>, onOut: () => void, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOut();
    };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onOut();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [ref, onOut, active]);
}

function Bell() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useOutside(wrap, () => setOpen(false), open);
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['notifications'],
    queryFn: () => get<{ items: NotificationItem[] }>('/notifications?limit=20'),
    enabled: open,
  });
  const readAll = useMutation({
    mutationFn: () => post('/notifications/read', { all: true }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['me'] });
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
  const unread = me.data?.unreadNotifications ?? 0;
  return (
    <div ref={wrap} style={{ position: 'relative' }}>
      <button
        type="button"
        className="circ"
        aria-label={unread ? `Alerts, ${unread} new` : 'Alerts'}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ position: 'relative' }}
      >
        <IconBell />
        {unread > 0 && <span className="dot-badge" />}
      </button>
      {open && (
        <div className="menu" style={{ width: 340, maxHeight: 420, overflowY: 'auto', padding: 12, gap: 8 }}>
          <div className="row between" style={{ padding: '2px 4px 6px' }}>
            <strong style={{ fontWeight: 500 }}>Alerts</strong>
            {unread > 0 && (
              <button
                type="button"
                className="tool sm"
                onClick={() => readAll.mutate()}
                style={{ minHeight: 0 }}
              >
                Mark all read
              </button>
            )}
          </div>
          {list.isPending && (
            <span className="muted" style={{ padding: 8 }}>
              Loading…
            </span>
          )}
          {list.data?.items.length === 0 && (
            <span className="muted" style={{ padding: 8 }}>
              No alerts yet.
            </span>
          )}
          {list.data?.items.map((n) => (
            <div
              key={n.id}
              style={{
                display: 'flex',
                gap: 10,
                background: n.readAt ? color.surface2 : color.lavSoft,
                borderRadius: 16,
                padding: '10px 12px',
              }}
            >
              <div className="col" style={{ gap: 2 }}>
                <span style={{ fontSize: 14, fontWeight: 500 }}>{n.title}</span>
                {n.body && <span style={{ fontSize: 12, color: color.muted }}>{n.body}</span>}
                <span style={{ fontSize: 11, color: color.muted }}>
                  {fmtRelativeDay(n.createdAt)} · {fmtTime(n.createdAt)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useOutside(wrap, () => setOpen(false), open);
  const logout = useLogout();
  const u = me.data?.user;
  if (!u) return null;
  return (
    <div ref={wrap} style={{ position: 'relative' }}>
      <button
        type="button"
        aria-label={`Account menu for ${u.fullName}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ border: 0, padding: 0, background: 'transparent', borderRadius: '50%' }}
      >
        <Avatar name={u.fullName} dark size={44} fontSize={13} />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="col" style={{ padding: '8px 14px 10px', gap: 2 }}>
            <strong style={{ fontWeight: 500 }}>{u.fullName}</strong>
            <span className="hint">
              @{u.username} · {u.role === 'admin' ? 'Admin' : `Head${u.teamName ? ` · ${u.teamName}` : ''}`}
            </span>
          </div>
          <Link to="/account" role="menuitem" onClick={() => setOpen(false)}>
            <IconKey size={18} /> Password & security
          </Link>
          {u.role === 'admin' && (
            <Link to="/settings" role="menuitem" onClick={() => setOpen(false)}>
              <IconSettings size={18} /> Settings
            </Link>
          )}
          <button type="button" role="menuitem" onClick={logout}>
            <IconLogout size={18} /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** Live bar from the NDashboard header: who's on a call and how much of the day is done. */
function LiveBar() {
  const live = useLive();
  const d = live.data;
  const onCall = d?.execs.filter((e) => e.onCall) ?? [];
  const pct = Math.round((d?.fractionElapsed ?? dayFractionElapsed()) * 100);
  const fill = Math.max(18, Math.min(100, pct));
  return (
    <div
      className="livebar"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        height: 60,
        padding: '0 8px 0 20px',
        borderRadius: 999,
        background: color.surface,
        minWidth: 0,
      }}
    >
      <span className="live-title" style={{ fontSize: 16, fontWeight: 500, whiteSpace: 'nowrap' }}>
        Live now
      </span>
      <span
        className="live-date"
        style={{
          fontSize: 13,
          padding: '6px 12px',
          borderRadius: 999,
          background: color.chip,
          whiteSpace: 'nowrap',
        }}
      >
        {fmtDayLabel(d?.now ?? Date.now())}
      </span>
      <div
        style={{
          flex: 1,
          minWidth: 120,
          height: 40,
          borderRadius: 999,
          background: color.track,
          position: 'relative',
          overflow: 'hidden',
        }}
        role="img"
        aria-label={`${onCall.length} on a call, ${pct}% of the day done`}
      >
        <div
          style={{
            position: 'absolute',
            inset: `0 ${100 - fill}% 0 0`,
            borderRadius: 999,
            background: color.blue,
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            paddingLeft: 6,
            transition: 'inset .6s ease',
            minWidth: 'fit-content',
            paddingRight: 12,
          }}
        >
          {onCall.slice(0, 3).map((e) => (
            <span
              key={e.id}
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                background: color.surface,
                fontSize: 11,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flex: 'none',
              }}
            >
              {e.fullName
                .split(/\s+/)
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </span>
          ))}
          <span
            className="live-text"
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: color.white,
              paddingLeft: 4,
              whiteSpace: 'nowrap',
            }}
          >
            {onCall.length} on a call · {pct}% of day done
          </span>
        </div>
      </div>
      <Link to="/reports" aria-label="Open reports" className="circ outline">
        <IconArrowUpRight size={18} />
      </Link>
    </div>
  );
}

function ExecStack() {
  const live = useLive();
  const execs = live.data?.execs ?? [];
  if (!execs.length) return null;
  const tints = [color.surface, color.mintSoft, color.amberSoft];
  return (
    <Link
      to="/team"
      aria-label={`${execs.length} executives`}
      style={{
        display: 'flex',
        alignItems: 'center',
        height: 48,
        padding: '0 6px 0 4px',
        borderRadius: 999,
        background: color.lav,
      }}
    >
      {execs.slice(0, 3).map((e, i) => (
        <span
          key={e.id}
          style={{
            width: 38,
            height: 38,
            marginLeft: i ? -10 : 0,
            borderRadius: '50%',
            background: tints[i],
            border: `2px solid ${color.lav}`,
            fontSize: 11,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {e.fullName
            .split(/\s+/)
            .map((p) => p[0])
            .join('')
            .slice(0, 2)
            .toUpperCase()}
        </span>
      ))}
      <span style={{ padding: '0 10px', fontSize: 14, fontWeight: 600 }}>{execs.length}</span>
    </Link>
  );
}

export function AppShell({
  live,
  action,
  children,
}: {
  live?: boolean;
  /** element on the right of the nav row (e.g. "+ Add person") */
  action?: ReactNode;
  children: ReactNode;
}) {
  const me = useMe();
  const isAdmin = me.data?.user.role === 'admin';
  return (
    <div className="frame">
      <a href="#main" className="sr-only">
        Skip to content
      </a>
      <div className="shell">
        {live && (
          <header className="live-header">
            <img src="/codifykit-icon-black.svg" alt="Codifykit" style={{ width: 40, height: 40 }} />
            <LiveBar />
            <div className="row" style={{ gap: 14 }}>
              <Bell />
              <UserMenu />
            </div>
          </header>
        )}
        <nav aria-label="Main" className="row wrap" style={{ gap: 8 }}>
          {live ? (
            <span className="circ" aria-hidden="true">
              <IconGrid4 />
            </span>
          ) : (
            <img
              src="/codifykit-icon-black.svg"
              alt="Codifykit"
              style={{ width: 40, height: 40, marginRight: 8 }}
            />
          )}
          <span style={{ fontSize: 28, fontWeight: 400, margin: live ? '0 14px 0 6px' : '0 14px 0 0' }}>
            Sales
          </span>
          {NAV.filter((n) => !n.adminOnly || isAdmin).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="pill">
              {n.label}
            </NavLink>
          ))}
          <span style={{ flex: 1 }} />
          {live ? (
            <ExecStack />
          ) : (
            <>
              {action}
              <Bell />
              <UserMenu />
            </>
          )}
        </nav>
        <main id="main" style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          {children}
        </main>
      </div>
    </div>
  );
}

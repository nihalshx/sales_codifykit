import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useMe } from '../api/hooks';
import { onAuthError, post, HttpError } from '../api/client';
import { Loading } from '../ui/kit';

/** Sends people to /login on 401 and to /setup when the account isn't finished. */
export function AuthRedirects() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const loc = useLocation();
  useEffect(
    () =>
      onAuthError((e) => {
        if (loc.pathname.startsWith('/m')) return; // the iPhone app handles its own auth
        if (e.status === 401) {
          qc.removeQueries({ queryKey: ['me'] });
          if (loc.pathname !== '/login')
            navigate(`/login?next=${encodeURIComponent(loc.pathname)}`, { replace: true });
        } else if (loc.pathname !== '/setup') navigate('/setup', { replace: true });
      }),
    [navigate, qc, loc.pathname],
  );
  return null;
}

/** Admin and Head pages. */
export function RequireStaff({ children }: { children: ReactNode }) {
  const me = useMe();
  const loc = useLocation();
  if (me.isPending) return <Loading />;
  if (me.error) {
    if (me.error instanceof HttpError && me.error.status === 401)
      return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
    return <Loading label="Can’t reach the server. Retrying…" />;
  }
  const u = me.data.user;
  if (u.role === 'exec') return <Navigate to="/m" replace />;
  if (u.mustChangePassword || u.needsTotp) return <Navigate to="/setup" replace />;
  return <>{children}</>;
}

export function useLogout() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    try {
      await post('/auth/logout');
    } catch {
      /* already signed out */
    }
    qc.clear();
    navigate('/login', { replace: true });
  };
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoginResponse, MeResponse } from '@ck/shared/app';
import { get, HttpError, loadToken, post, setToken, setUnauthorizedHandler } from './api';
import { deviceId, deviceLabel, platform } from './device';
import { store } from './storage';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (n, e) => !(e instanceof HttpError && e.status >= 400 && e.status < 500) && n < 2,
    },
  },
});

interface AuthState {
  ready: boolean;
  signedIn: boolean;
  login: (username: string, password: string, turnstileToken?: string | null) => Promise<LoginResponse>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthState>({
  ready: false,
  signedIn: false,
  login: async () => {
    throw new Error('not ready');
  },
  logout: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const qc = useQueryClient();

  const clear = useCallback(async () => {
    await setToken(null);
    await store.del('leadNumbers');
    qc.clear();
    setSignedIn(false);
  }, [qc]);

  useEffect(() => {
    void loadToken().then((t) => {
      setSignedIn(!!t);
      setReady(true);
    });
    setUnauthorizedHandler(() => void clear());
    return () => setUnauthorizedHandler(null);
  }, [clear]);

  const login = useCallback(
    async (username: string, password: string, turnstileToken?: string | null) => {
      const res = await post<LoginResponse>('/auth/login', {
        username: username.trim().toLowerCase(),
        password,
        platform,
        deviceId: await deviceId(),
        deviceLabel: deviceLabel(),
        turnstileToken: turnstileToken ?? undefined,
      });
      if (!res.token) throw new Error('Sign-in failed. Please try again.');
      await setToken(res.token);
      qc.clear();
      setSignedIn(true);
      return res;
    },
    [qc],
  );

  const logout = useCallback(async () => {
    try {
      await post('/auth/logout');
    } catch {
      /* signed out anyway */
    }
    await clear();
  }, [clear]);

  const value = useMemo(() => ({ ready, signedIn, login, logout }), [ready, signedIn, login, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export function useMe(enabled = true) {
  const { signedIn } = useAuth();
  return useQuery({
    queryKey: ['me'],
    queryFn: () => get<MeResponse>('/me'),
    enabled: signedIn && enabled,
    refetchInterval: 60_000,
  });
}

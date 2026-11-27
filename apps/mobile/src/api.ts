import type { ApiErrorBody } from '@ck/shared/app';
import { API_BASE } from './config';
import { secret, store } from './storage';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public field?: string,
    public headers?: Headers,
  ) {
    super(message);
  }
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export async function loadToken(): Promise<string | null> {
  token = await secret.get('session');
  return token;
}
export async function setToken(t: string | null) {
  token = t;
  if (t) await secret.set('session', t);
  else await secret.del('session');
}
export const hasToken = () => !!token;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
    });
  } catch {
    throw new HttpError(0, 'offline', 'No connection. Check your internet and try again.');
  }
  const data = (res.headers.get('content-type') ?? '').includes('json')
    ? await res.json().catch(() => null)
    : null;
  if (!res.ok) {
    const e = (data as ApiErrorBody | null)?.error;
    const err = new HttpError(
      res.status,
      e?.code ?? 'http_error',
      e?.message ?? `Something went wrong (${res.status}).`,
      e?.field,
      res.headers,
    );
    if (res.status === 401 && token && !path.startsWith('/auth/login')) onUnauthorized?.();
    throw err;
  }
  return data as T;
}

export const get = <T>(p: string) => api<T>('GET', p);
export const post = <T>(p: string, b?: unknown) => api<T>('POST', p, b ?? {});
export const patch = <T>(p: string, b?: unknown) => api<T>('PATCH', p, b ?? {});

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Something went wrong.';
}

// ---- Offline queue: outcomes saved while offline are sent when the connection is back ----
interface Queued {
  id: string;
  method: string;
  path: string;
  body: unknown;
  tries: number;
  next: number;
}

export async function enqueue(method: string, path: string, body: unknown) {
  const q = await store.get<Queued[]>('queue', []);
  q.push({ id: `${Date.now()}-${Math.random()}`, method, path, body, tries: 0, next: 0 });
  await store.set('queue', q);
}

export async function queueSize(): Promise<number> {
  return (await store.get<Queued[]>('queue', [])).length;
}

let flushing = false;
/** Sends queued requests with exponential backoff. 4xx answers (e.g. already saved) are dropped. */
export async function flushQueue(): Promise<number> {
  if (flushing || !token) return 0;
  flushing = true;
  let sent = 0;
  try {
    const q = await store.get<Queued[]>('queue', []);
    const keep: Queued[] = [];
    for (const item of q) {
      if (item.next > Date.now()) {
        keep.push(item);
        continue;
      }
      try {
        await api(item.method, item.path, item.body);
        sent++;
      } catch (e) {
        const he = e instanceof HttpError ? e : null;
        if (he && he.status >= 400 && he.status < 500 && he.status !== 401 && he.status !== 429) continue;
        keep.push({
          ...item,
          tries: item.tries + 1,
          next: Date.now() + Math.min(30 * 60_000, 5000 * 2 ** item.tries),
        });
      }
    }
    await store.set('queue', keep);
  } finally {
    flushing = false;
  }
  return sent;
}

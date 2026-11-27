import type { ApiErrorBody } from '@ck/shared';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public field?: string,
  ) {
    super(message);
  }
}

export type TokenSource = () => string | null;

let bearer: TokenSource | null = null;
/** The iPhone web app (/m) authenticates with a Bearer token instead of the cookie. */
export function useBearer(src: TokenSource | null) {
  bearer = src;
}

type Listener = (e: HttpError) => void;
const listeners = new Set<Listener>();
export function onAuthError(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export async function api<T>(
  method: string,
  path: string,
  body?: unknown,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (body !== undefined) headers.set('content-type', 'application/json');
  headers.set('accept', 'application/json');
  const token = bearer?.();
  if (token) headers.set('authorization', `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new HttpError(0, 'offline', 'You seem to be offline. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get('content-type') ?? '';
  const data = ct.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const e = (data as ApiErrorBody | null)?.error;
    const err = new HttpError(
      res.status,
      e?.code ?? 'http_error',
      e?.message ?? `Something went wrong (${res.status}). Please try again.`,
      e?.field,
    );
    if (
      res.status === 401 ||
      ['password_change_required', 'totp_setup_required', 'consent_required'].includes(err.code)
    ) {
      listeners.forEach((l) => l(err));
    }
    throw err;
  }
  return data as T;
}

export const get = <T>(path: string) => api<T>('GET', path);
export const post = <T>(path: string, body?: unknown) => api<T>('POST', path, body ?? {});
export const put = <T>(path: string, body?: unknown) => api<T>('PUT', path, body ?? {});
export const patch = <T>(path: string, body?: unknown) => api<T>('PATCH', path, body ?? {});
export const del = <T>(path: string) => api<T>('DELETE', path);

export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : '';
}

export function errorMessage(e: unknown): string {
  if (e instanceof HttpError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}

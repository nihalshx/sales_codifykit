import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../env';
import { ulid } from '../lib/ids';

/** Strict headers on every API response. The API only ever returns JSON or CSV. */
export const securityHeaders = createMiddleware<AppEnv>(async (c, next) => {
  c.set('requestId', ulid());
  await next();
  const h = c.res.headers;
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (!h.has('Cache-Control')) h.set('Cache-Control', 'no-store');
});

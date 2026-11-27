import { createMiddleware } from 'hono/factory';
import type { Role } from '@ck/shared';
import { isProd, type AppEnv, type Env } from '../env';
import { ApiError, forbidden, unauthorized } from '../lib/errors';
import { loadSession } from '../lib/session';
import type { AuthUser } from '../env';

export function needsTotp(env: Env, u: Pick<AuthUser, 'role' | 'totpEnabled'>): boolean {
  if (u.role === 'exec' || u.totpEnabled) return false;
  return isProd(env) || env.REQUIRE_TOTP !== 'false';
}

export function needsConsent(u: Pick<AuthUser, 'role' | 'consentedAt'>): boolean {
  return u.role === 'exec' && !u.consentedAt;
}

/**
 * Loads the session. Unless `allowIncomplete`, the user must have changed their temporary password,
 * set up 2FA (admin/head) and accepted the tracking notice (executives) before using anything else.
 */
export const requireAuth = (opts: { allowIncomplete?: boolean } = {}) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const user = await loadSession(c);
    if (!user) throw unauthorized();
    // CSRF: cookie sessions must come from our own origin for anything that changes data.
    if (user.sessionKind === 'web' && !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      const origin = c.req.header('origin');
      const host = c.req.header('x-forwarded-host') ?? c.req.header('host');
      let ok: boolean;
      try {
        ok = !!origin && !!host && new URL(origin).host === host;
      } catch {
        ok = false;
      }
      if (!ok) throw forbidden('Request blocked (cross-site).', 'csrf');
    }
    if (!opts.allowIncomplete) {
      if (user.mustChangePassword)
        throw new ApiError(403, 'password_change_required', 'Please set a new password first.');
      if (needsTotp(c.env, user))
        throw new ApiError(403, 'totp_setup_required', 'Please turn on two-step sign-in first.');
      if (needsConsent(user))
        throw new ApiError(403, 'consent_required', 'Please read and accept the call-tracking notice.');
    }
    c.set('user', user);
    await next();
  });

export const requireRole = (...roles: Role[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const u = c.get('user');
    if (!u || !roles.includes(u.role)) throw forbidden();
    await next();
  });

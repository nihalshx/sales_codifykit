import { isProd, type Env } from '../env';
import { ApiError } from './errors';

/** Verifies a Cloudflare Turnstile token on the server. Fails closed in production. */
export async function verifyTurnstile(env: Env, token: string | undefined, ip: string): Promise<void> {
  const secret = env.TURNSTILE_SECRET;
  if (!secret) {
    if (isProd(env)) throw new ApiError(500, 'config', 'Bot protection is not configured.');
    return; // local development without Turnstile
  }
  if (!token)
    throw new ApiError(400, 'turnstile_required', 'Please complete the security check.', 'turnstile');
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  form.append('remoteip', ip);
  let ok: boolean;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    const data = (await r.json()) as { success?: boolean };
    ok = data.success === true;
  } catch {
    ok = false;
  }
  if (!ok)
    throw new ApiError(400, 'turnstile_failed', 'The security check failed. Please try again.', 'turnstile');
}

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { color, gradient, type LoginResponse } from '@ck/shared';
import { post, HttpError } from '../api/client';
import { CrossGrid } from '../ui/CrossGrid';
import { Turnstile } from '../ui/Turnstile';
import { PasswordInput, PillInput, Segmented } from '../ui/kit';
import { IconShieldCheck } from '../ui/icons';

/** Admin & Head sign in — NWebLogin. */
export default function Login() {
  const [role, setRole] = useState<'admin' | 'head'>('admin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const totpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = 'Sign in · Codifykit Sales';
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!username.trim() || !password) {
      setError({ msg: 'Enter your username and password.' });
      return;
    }
    setBusy(true);
    try {
      const res = await post<LoginResponse>('/auth/login', {
        username: username.trim(),
        password,
        totp: totp.replace(/\s/g, '') || undefined,
        turnstileToken: token ?? undefined,
        platform: 'web',
        as: role,
      });
      qc.removeQueries({ queryKey: ['me'] });
      const u = res.user;
      const next = params.get('next');
      if (u.mustChangePassword || u.needsTotp) navigate('/setup', { replace: true });
      else navigate(next && next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true });
    } catch (err) {
      const he = err instanceof HttpError ? err : null;
      const code = he?.code;
      setError({
        msg: he?.message ?? 'Couldn’t sign in. Please try again.',
        field: code === 'totp_required' || code === 'totp_invalid' ? 'totp' : undefined,
      });
      if (code === 'totp_required' || code === 'totp_invalid') {
        setTotp('');
        totpRef.current?.focus();
      }
      setResetKey((k) => k + 1); // Turnstile tokens are single-use
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <section className="login-hero" style={{ background: gradient.loginBlue }}>
        <CrossGrid
          cell={20}
          logoScale={0.62}
          logoX={0.92}
          logoY={0.55}
          mask="linear-gradient(90deg, rgba(0,0,0,.18) 0%, rgba(0,0,0,.35) 40%, #000 70%)"
        />
        <img
          src="/codifykit-logo-white.svg"
          alt="Codifykit"
          style={{ position: 'relative', width: 160, height: 'auto' }}
        />
        <div
          style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 520 }}
        >
          <h1 className="login-title">
            Every call,
            <br />
            every lead,
            <br />
            in one place.
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.5, opacity: 0.92 }}>
            Upload leads, assign your team and see who is calling — live.
          </p>
        </div>
        <div style={{ position: 'relative', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span className="hero-chip">
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: color.orange }} />
            <span>
              <b>Live</b> call tracking
            </span>
          </span>
          <span className="hero-chip">
            <b>Verified</b> talk time
          </span>
          <span className="hero-chip">
            <b>One phone</b> per account
          </span>
        </div>
      </section>

      <section className="login-side">
        <form
          onSubmit={submit}
          noValidate
          style={{ width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 18 }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <h2 style={{ fontSize: 32, fontWeight: 500, letterSpacing: '-0.02em' }}>Welcome back</h2>
            <span style={{ fontSize: 15, color: color.muted }}>Sign in to the Codifykit dashboard.</span>
          </div>
          <Segmented
            label="Role"
            value={role}
            onChange={setRole}
            options={[
              { value: 'admin', label: 'Admin' },
              { value: 'head', label: 'Head' },
            ]}
          />
          <PillInput
            label="Username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={role === 'admin' ? 'admin' : 'e.g. harish.n'}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
          <PasswordInput
            label="Password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <PillInput
            ref={totpRef}
            label="6-digit code from your authenticator app"
            name="totp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={7}
            placeholder="123 456"
            style={{ fontSize: 18, letterSpacing: '.3em' }}
            value={totp}
            onChange={(e) => setTotp(e.target.value.replace(/[^\d ]/g, ''))}
            hint="First time here? Leave it empty — you’ll set it up next."
            error={error?.field === 'totp' ? error.msg : null}
          />
          <Turnstile onToken={setToken} resetKey={resetKey} />
          {error && error.field !== 'totp' && (
            <div className="alert-box" role="alert">
              {error.msg}
            </div>
          )}
          <button type="submit" className="btn-primary" disabled={busy} style={{ marginTop: 4 }}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <div className="notice">
            <span className="ic" style={{ background: color.mintSoft }}>
              <IconShieldCheck size={16} color={color.mintInk} />
            </span>
            <span>Only approved emails can open this page. Every sign-in is saved in the audit log.</span>
          </div>
        </form>
      </section>
    </div>
  );
}

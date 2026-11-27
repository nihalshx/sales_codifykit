import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import qrcode from 'qrcode-generator';
import { color, passwordSchema } from '@ck/shared';
import { post, errorMessage, HttpError } from '../api/client';
import { useMe } from '../api/hooks';
import { useLogout } from '../lib/auth';
import { Loading, PasswordInput, PillInput } from '../ui/kit';
import { IconShieldCheck } from '../ui/icons';

function Qr({ text, size = 200 }: { text: string; size?: number }) {
  const cells = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    const out: Array<[number, number]> = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) out.push([c, r]);
    return { n, out };
  }, [text]);
  const pad = 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${-pad} ${-pad} ${cells.n + pad * 2} ${cells.n + pad * 2}`}
      role="img"
      aria-label="QR code for your authenticator app"
      style={{ background: '#fff', borderRadius: 16 }}
      shapeRendering="crispEdges"
    >
      {cells.out.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={color.ink} />
      ))}
    </svg>
  );
}

/** First sign-in: set your own password, then turn on two-step sign-in (admin & heads). */
export default function Setup() {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const logout = useLogout();

  useEffect(() => {
    document.title = 'Finish setting up · Codifykit Sales';
  }, []);

  if (me.isPending) return <Loading />;
  if (me.error) {
    if (me.error instanceof HttpError && me.error.status === 401) return <Navigate to="/login" replace />;
    return <Loading label="Can’t reach the server. Retrying…" />;
  }
  const u = me.data.user;
  if (u.role === 'exec') return <Navigate to="/m" replace />;
  const step = u.mustChangePassword ? 'password' : u.needsTotp ? 'totp' : 'done';
  if (step === 'done') return <Navigate to="/" replace />;

  const refresh = () => qc.invalidateQueries({ queryKey: ['me'] });

  return (
    <div className="frame" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="panel" style={{ width: '100%', maxWidth: 520, gap: 20, padding: 26 }}>
        <div className="row between">
          <img src="/codifykit-logo-black.svg" alt="Codifykit" style={{ width: 130 }} />
          <button type="button" className="tool" onClick={logout}>
            Sign out
          </button>
        </div>
        <ol className="row" style={{ listStyle: 'none', padding: 0, margin: 0, gap: 8 }} aria-label="Steps">
          {[
            ['password', 'New password'],
            ['totp', 'Two-step sign-in'],
          ].map(([k, l], i) => (
            <li
              key={k}
              className="chip"
              aria-current={step === k ? 'step' : undefined}
              style={{
                background: step === k ? color.ink : color.chip,
                color: step === k ? color.white : color.inkSoft,
              }}
            >
              {i + 1}. {l}
            </li>
          ))}
        </ol>
        {step === 'password' ? (
          <PasswordStep onDone={refresh} />
        ) : (
          <TotpStep
            username={u.username}
            onDone={async () => {
              await refresh();
              navigate('/', { replace: true });
            }}
          />
        )}
      </div>
    </div>
  );
}

function PasswordStep({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ field?: string; msg: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    const check = passwordSchema.safeParse(next);
    if (!check.success)
      return setErr({ field: 'newPassword', msg: check.error.issues[0]?.message ?? 'Too weak' });
    if (next !== again) return setErr({ field: 'again', msg: 'The two passwords don’t match.' });
    setBusy(true);
    try {
      await post('/auth/change-password', { currentPassword: current, newPassword: next });
      onDone();
    } catch (e2) {
      setErr({ field: e2 instanceof HttpError ? e2.field : undefined, msg: errorMessage(e2) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="col" style={{ gap: 16 }}>
      <div className="col" style={{ gap: 6 }}>
        <h1 style={{ fontSize: 28, fontWeight: 500, letterSpacing: '-0.02em' }}>Set your own password</h1>
        <p className="muted" style={{ fontSize: 15, lineHeight: 1.45 }}>
          You signed in with a temporary password. Choose a new one only you know — at least 10 characters
          with a number.
        </p>
      </div>
      <div className="col" style={{ gap: 14, background: color.bg, borderRadius: 24, padding: 16 }}>
        <PasswordInput
          label="Temporary password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          error={err?.field === 'currentPassword' ? err.msg : null}
        />
        <PasswordInput
          label="New password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          error={err?.field === 'newPassword' ? err.msg : null}
        />
        <PasswordInput
          label="Type it again"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          error={err?.field === 'again' ? err.msg : null}
        />
      </div>
      {err && !['currentPassword', 'newPassword', 'again'].includes(err.field ?? '') && (
        <div className="alert-box" role="alert">
          {err.msg}
        </div>
      )}
      <button type="submit" className="btn-primary" disabled={busy}>
        {busy ? 'Saving…' : 'Save password'}
      </button>
    </form>
  );
}

function TotpStep({ username, onDone }: { username: string; onDone: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    post<{ secret: string; otpauthUrl: string }>('/auth/totp/setup')
      .then((s) => alive && setSetup(s))
      .catch((e) => alive && setErr(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await post('/auth/totp/verify', { code });
      onDone();
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="col" style={{ gap: 16 }}>
      <div className="col" style={{ gap: 6 }}>
        <h1 style={{ fontSize: 28, fontWeight: 500, letterSpacing: '-0.02em' }}>Turn on two-step sign-in</h1>
        <p className="muted" style={{ fontSize: 15, lineHeight: 1.45 }}>
          Scan this with Google Authenticator, Microsoft Authenticator or any authenticator app. You’ll enter
          the 6-digit code each time you sign in.
        </p>
      </div>
      <div
        className="row wrap"
        style={{ gap: 18, background: color.bg, borderRadius: 24, padding: 16, alignItems: 'center' }}
      >
        {setup ? (
          <Qr text={setup.otpauthUrl} size={176} />
        ) : (
          <div className="skeleton" style={{ width: 176, height: 176 }} />
        )}
        <div className="col grow" style={{ gap: 8, minWidth: 180 }}>
          <span className="hint" style={{ fontSize: 13 }}>
            Can’t scan? Type this key into the app for <b>{username}</b>:
          </span>
          <code
            style={{ fontSize: 14, fontWeight: 600, wordBreak: 'break-all', letterSpacing: '.06em' }}
            className="num"
          >
            {setup?.secret.replace(/(.{4})/g, '$1 ').trim() ?? '…'}
          </code>
        </div>
      </div>
      <PillInput
        label="6-digit code"
        soft
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))}
        style={{ fontSize: 18, letterSpacing: '.3em' }}
        error={err}
      />
      <button
        type="submit"
        className="btn-primary"
        disabled={busy || !setup || code.replace(/\s/g, '').length !== 6}
      >
        {busy ? 'Checking…' : 'Turn on'}
      </button>
      <div className="notice">
        <span className="ic" style={{ background: color.mintSoft }}>
          <IconShieldCheck size={16} color={color.mintInk} />
        </span>
        <span>Lost your phone later? The admin can reset two-step sign-in for you.</span>
      </div>
    </form>
  );
}

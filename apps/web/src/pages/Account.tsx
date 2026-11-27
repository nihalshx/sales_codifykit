import { useState, type FormEvent } from 'react';
import { color, passwordSchema } from '@ck/shared';
import { post, errorMessage, HttpError } from '../api/client';
import { useMe } from '../api/hooks';
import { AppShell } from '../ui/Shell';
import { PasswordInput } from '../ui/kit';
import { useToast } from '../ui/toast';
import { IconShieldCheck } from '../ui/icons';

export default function Account() {
  const me = useMe();
  const toast = useToast();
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
      toast('Password changed. Other devices were signed out.', 'ok');
      setCurrent('');
      setNext('');
      setAgain('');
    } catch (e2) {
      setErr({ field: e2 instanceof HttpError ? e2.field : undefined, msg: errorMessage(e2) });
    } finally {
      setBusy(false);
    }
  }

  const u = me.data?.user;
  return (
    <AppShell>
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <form onSubmit={submit} noValidate className="panel" style={{ flex: '1 1 380px', maxWidth: 560 }}>
          <h1 className="h-section" style={{ fontSize: 24 }}>
            Change password
          </h1>
          <div className="col" style={{ gap: 14 }}>
            <PasswordInput
              soft
              label="Current password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              error={err?.field === 'currentPassword' ? err.msg : null}
            />
            <PasswordInput
              soft
              label="New password"
              autoComplete="new-password"
              hint="At least 10 characters, with a number."
              value={next}
              onChange={(e) => setNext(e.target.value)}
              error={err?.field === 'newPassword' ? err.msg : null}
            />
            <PasswordInput
              soft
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
            {busy ? 'Saving…' : 'Save new password'}
          </button>
        </form>
        <section className="panel" style={{ flex: '1 1 300px', maxWidth: 440 }} aria-label="Security">
          <h2 className="h-section">Security</h2>
          <div className="notice" style={{ background: color.bg }}>
            <span className="ic" style={{ background: color.mintSoft }}>
              <IconShieldCheck size={16} color={color.mintInk} />
            </span>
            <span>
              Two-step sign-in is <b>{u?.totpEnabled ? 'on' : 'off'}</b>. If you lose your phone, ask the
              admin to reset it.
            </span>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

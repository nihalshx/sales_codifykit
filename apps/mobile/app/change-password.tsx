import { useState } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { color, passwordSchema } from '@ck/shared';
import { post, errorMessage, HttpError } from '../src/api';
import { Screen } from '../src/ui/Screen';
import { T } from '../src/ui/T';
import { ErrorText, PillInput, PrimaryButton } from '../src/ui/kit';
import { IconLock } from '../src/ui/icons';

export default function ChangePassword() {
  const qc = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ field?: string; msg: string } | null>(null);

  async function save() {
    setErr(null);
    const check = passwordSchema.safeParse(next);
    if (!check.success)
      return setErr({ field: 'newPassword', msg: check.error.issues[0]?.message ?? 'Too weak' });
    if (next !== again) return setErr({ field: 'again', msg: 'The two passwords don’t match.' });
    setBusy(true);
    try {
      await post('/auth/change-password', { currentPassword: current, newPassword: next });
      qc.removeQueries({ queryKey: ['me'] });
      router.replace('/');
    } catch (e) {
      setErr({ field: e instanceof HttpError ? e.field : undefined, msg: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }
  const lock = <IconLock size={18} color={color.muted} />;
  return (
    <Screen tabs={false} gap={16}>
      <T accessibilityRole="header" size={28} w={500} ls={-0.02}>
        Set your own password
      </T>
      <T size={15} lh={1.5} c={color.inkSoft}>
        You signed in with a temporary password. Choose a new one only you know — at least 10 characters with
        a number.
      </T>
      <PillInput
        label="Temporary password"
        icon={lock}
        secure
        value={current}
        onChangeText={setCurrent}
        error={err?.field === 'currentPassword' ? err.msg : null}
      />
      <PillInput
        label="New password"
        icon={lock}
        secure
        value={next}
        onChangeText={setNext}
        error={err?.field === 'newPassword' ? err.msg : null}
        textContentType="newPassword"
      />
      <PillInput
        label="Type it again"
        icon={lock}
        secure
        value={again}
        onChangeText={setAgain}
        error={err?.field === 'again' ? err.msg : null}
        textContentType="newPassword"
      />
      {err && !['currentPassword', 'newPassword', 'again'].includes(err.field ?? '') && (
        <ErrorText>{err.msg}</ErrorText>
      )}
      <PrimaryButton label="Save password" busy={busy} onPress={save} />
    </Screen>
  );
}

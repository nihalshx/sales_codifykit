import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { color } from '@ck/shared/app';
import { post, errorMessage } from '../src/api';
import { useAuth } from '../src/auth';
import { requestCallPermissions } from '../src/calllog';
import { Screen } from '../src/ui/Screen';
import { T } from '../src/ui/T';
import { Card, ErrorText, PrimaryButton, Btn } from '../src/ui/kit';
import { IconCheck, IconX } from '../src/ui/icons';

const TRACKED = [
  'Calls you make to your assigned leads: when, and how long (read from the phone’s call log)',
  'The outcome and notes you save after each call',
  'Your daily call count against your target, shared with your head',
];
const NOT_TRACKED = [
  'Call audio — nothing is ever recorded',
  'Calls or messages to anyone who isn’t an assigned lead',
  'Your location, contacts, photos or other apps',
];

/** First sign-in: the call-tracking notice (India DPDP Act, 2023). */
export default function Consent() {
  const qc = useQueryClient();
  const { logout } = useAuth();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await post('/me/consent', { accepted: true });
      await requestCallPermissions();
      qc.removeQueries({ queryKey: ['me'] });
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen tabs={false} gap={16}>
      <T accessibilityRole="header" size={28} w={500} ls={-0.02}>
        Before you start
      </T>
      <T size={15} lh={1.5} c={color.inkSoft}>
        Codifykit tracks your work calls so your head can see progress and help you hit your target. Please
        read what is and isn’t tracked.
      </T>
      <Card>
        <T size={15} w={500}>
          What we track
        </T>
        {TRACKED.map((t) => (
          <View key={t} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <IconCheck size={18} color={color.mintInk} />
            <T size={14} lh={1.45} style={{ flex: 1 }}>
              {t}
            </T>
          </View>
        ))}
      </Card>
      <Card>
        <T size={15} w={500}>
          What we never track
        </T>
        {NOT_TRACKED.map((t) => (
          <View key={t} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <IconX size={18} color={color.redInk} />
            <T size={14} lh={1.45} style={{ flex: 1 }}>
              {t}
            </T>
          </View>
        ))}
      </Card>
      {Platform.OS === 'android' && (
        <T size={13} lh={1.45} c={color.muted}>
          Next, Android will ask to let the app read your call log. That’s how call times are verified.
        </T>
      )}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={() => setChecked((c) => !c)}
        style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 44 }}
      >
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 7,
            borderWidth: 2,
            borderColor: color.ink,
            backgroundColor: checked ? color.ink : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {checked && <IconCheck size={16} color={color.white} />}
        </View>
        <T size={15} style={{ flex: 1 }}>
          I understand my work calls are tracked as described.
        </T>
      </Pressable>
      <ErrorText>{error}</ErrorText>
      <PrimaryButton label="Accept and continue" disabled={!checked} busy={busy} onPress={accept} />
      <Btn
        label="Sign out"
        onPress={() => void logout().then(() => router.replace('/login'))}
        bg="transparent"
        fg={color.muted}
      />
    </Screen>
  );
}

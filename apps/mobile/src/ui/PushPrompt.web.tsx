import { useState } from 'react';
import { View } from 'react-native';
import { color } from '@ck/shared/app';
import { enablePush, isStandalone, pushSupported } from '../notifications';
import { T } from './T';
import { Btn } from './kit';

/** After the first sign-in on an installed iPhone app: ask (with a tap, as iOS requires) to turn on notifications. */
export function PushPrompt() {
  const [state, setState] = useState<'ask' | 'on' | 'denied' | 'unsupported' | 'hidden'>(() =>
    pushSupported() && isStandalone() && Notification.permission === 'default' ? 'ask' : 'hidden',
  );
  if (state === 'hidden' || state === 'on') return null;
  return (
    <View style={{ backgroundColor: color.lavSoft, borderRadius: 24, padding: 16, gap: 10 }}>
      <T size={15} w={500} c={color.blueDeep}>
        {state === 'denied' ? 'Notifications are blocked' : 'Get new leads and reminders'}
      </T>
      <T size={13} lh={1.45} c={color.blueDeep}>
        {state === 'denied'
          ? 'Turn them on in Settings → Notifications → Sales.'
          : 'We’ll tell you when your head assigns leads and when a follow-up is due.'}
      </T>
      {state === 'ask' && (
        <Btn
          label="Turn on notifications"
          height={46}
          bg={color.blue}
          fg={color.white}
          onPress={async () => setState(await enablePush().catch(() => 'unsupported' as const))}
        />
      )}
    </View>
  );
}

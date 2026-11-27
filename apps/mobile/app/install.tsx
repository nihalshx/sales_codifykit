import { View } from 'react-native';
import { router } from 'expo-router';
import { color } from '@ck/shared/app';
import { Screen } from '../src/ui/Screen';
import { T } from '../src/ui/T';
import { Btn, Card } from '../src/ui/kit';

const STEPS = [
  ['Open in Safari', 'This page must be open in Safari (not Chrome or another app).'],
  ['Tap Share', 'The square with an arrow pointing up, at the bottom of the screen.'],
  ['Add to Home Screen', 'Scroll down and tap “Add to Home Screen”, then “Add”.'],
  ['Open it from the Home Screen', 'Sign in there. Allow notifications when asked (iOS 16.4 or newer).'],
];

/** iPhone install guide (§9). */
export default function Install() {
  return (
    <Screen tabs={false} gap={16}>
      <T accessibilityRole="header" size={28} w={500} ls={-0.02}>
        Install on your iPhone
      </T>
      <T size={15} lh={1.5} c={color.inkSoft}>
        The Sales app on iPhone works from your Home Screen — no App Store needed.
      </T>
      {STEPS.map(([title, body], i) => (
        <Card key={title} style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: color.ink,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <T size={15} w={600} c={color.white}>
              {i + 1}
            </T>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <T size={16} w={500}>
              {title}
            </T>
            <T size={14} lh={1.45} c={color.muted}>
              {body}
            </T>
          </View>
        </Card>
      ))}
      <T size={13} lh={1.45} c={color.muted}>
        On iPhone, call times are estimated from when you leave the app to make the call and when you come
        back.
      </T>
      <Btn label="Back to sign in" onPress={() => router.replace('/login')} />
    </Screen>
  );
}

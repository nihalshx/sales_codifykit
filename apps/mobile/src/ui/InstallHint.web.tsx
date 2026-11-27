import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { color } from '@ck/shared/app';
import { T } from './T';
import { isStandalone } from '../notifications';

/** Shown in Safari when the app isn't on the Home Screen yet. */
export function InstallHint() {
  if (typeof navigator === 'undefined' || isStandalone()) return null;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (!ios) return null;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push('/install')}
      style={{ backgroundColor: color.lavSoft, borderRadius: 18, padding: 14 }}
    >
      <T size={14} lh={1.4} c={color.blueDeep}>
        <T size={14} w={600} c={color.blueDeep}>
          Add to Home Screen
        </T>{' '}
        to get notifications and open it like an app. Show me how →
      </T>
    </Pressable>
  );
}

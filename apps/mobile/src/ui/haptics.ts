import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

// Android only: the iPhone web app has no haptics API, and a failed buzz must never break a tap.
const on = Platform.OS === 'android';

/** Light tick for primary actions. */
export function tap(): void {
  if (on) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

/** Confirms that something was saved. */
export function success(): void {
  if (on) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}

/** Flags a problem the person needs to fix. */
export function warn(): void {
  if (on) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
}

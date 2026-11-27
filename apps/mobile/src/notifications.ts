import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { fmtTime, type FollowUpItem } from '@ck/shared/app';
import { post } from './api';
import { EAS_PROJECT_ID } from './config';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function setupNotifications(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Leads and reminders',
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#2E3CFF',
    });
  }
  const perm = await Notifications.getPermissionsAsync();
  const granted = perm.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted || !EAS_PROJECT_ID) return;
  try {
    const t = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
    await post('/me/push-token', { kind: 'expo', token: t.data });
  } catch (e) {
    console.warn('push registration failed', e);
  }
}

/** Tapping a notification opens the lead. */
export function listenForTaps(): () => void {
  const open = (data: Record<string, unknown> | undefined) => {
    const leadId = typeof data?.leadId === 'string' ? data.leadId : null;
    if (leadId) router.push(`/lead/${leadId}`);
    else if (data?.type === 'new_leads') router.push('/leads');
  };
  void Notifications.getLastNotificationResponseAsync().then(
    (r) => r && open(r.notification.request.content.data),
  );
  const sub = Notifications.addNotificationResponseReceivedListener((r) =>
    open(r.notification.request.content.data),
  );
  return () => sub.remove();
}

/** Follow-ups as local reminders at their due time (re-synced on every app start). */
export async function scheduleReminders(items: FollowUpItem[]): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.content.data?.kind === 'fu')
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  const soon = items.filter((f) => Date.parse(f.dueAt) > Date.now() + 30_000).slice(0, 40);
  for (const f of soon) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Follow-up · ${f.businessName}`,
        body: `${fmtTime(f.dueAt)} · tap to open the lead`,
        data: { kind: 'fu', leadId: f.leadId },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(f.dueAt),
        channelId: 'default',
      },
    });
  }
}

// Web-only helpers (stubs on Android so shared screens type-check).
export const isStandalone = () => true;
export const pushSupported = () => false;
export async function enablePush(): Promise<'on' | 'denied' | 'unsupported'> {
  return 'unsupported';
}

// iPhone web app (iOS 16.4+, added to the Home Screen): Web Push from the server.
// Reminders are sent by the server's 15-minute job, so they can be up to 15 min late.
import { router } from 'expo-router';
import type { FollowUpItem, MeResponse } from '@ck/shared/app';
import { get, post } from './api';

function b64ToBytes(s: string): Uint8Array {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true);

export const pushSupported = () =>
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/m/' });
  } catch {
    return null;
  }
}

/** Must be called from a tap (iOS asks for permission only after a user gesture). */
export async function enablePush(): Promise<'on' | 'denied' | 'unsupported'> {
  if (!pushSupported()) return 'unsupported';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'denied';
  const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
  const me = await get<MeResponse>('/me');
  if (!me.vapidPublicKey) return 'unsupported';
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64ToBytes(me.vapidPublicKey) as BufferSource,
    }));
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await post('/me/push-token', {
    kind: 'webpush',
    subscription: { endpoint: json.endpoint, keys: json.keys },
  });
  return 'on';
}

export async function setupNotifications(): Promise<void> {
  await registerServiceWorker();
  if (pushSupported() && Notification.permission === 'granted') {
    try {
      await enablePush();
    } catch {
      /* ignore */
    }
  }
}

export function listenForTaps(): () => void {
  if (!('serviceWorker' in navigator)) return () => {};
  const h = (e: MessageEvent) => {
    const leadId = (e.data as { leadId?: string } | null)?.leadId;
    if (leadId) router.push(`/lead/${leadId}`);
  };
  navigator.serviceWorker.addEventListener('message', h);
  return () => navigator.serviceWorker.removeEventListener('message', h);
}

export async function scheduleReminders(_items: FollowUpItem[]): Promise<void> {}

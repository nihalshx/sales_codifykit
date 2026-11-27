import { PermissionsAndroid, Platform } from 'react-native';
import {
  getCallsSince,
  hasCallLogPermission,
  isCallLogAvailable,
  type CallLogEntry,
} from '../modules/call-log';
import { get, post } from './api';
import { store } from './storage';

export { hasCallLogPermission, isCallLogAvailable };

/** Asks for call-log access (Android only). Needed to measure verified call durations. */
export async function requestCallPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const res = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
    PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
  ]);
  return res[PermissionsAndroid.PERMISSIONS.READ_CALL_LOG] === PermissionsAndroid.RESULTS.GRANTED;
}

/** Newest outgoing call to `phone` since the Call button was tapped. */
export async function findCall(phone: string, tappedAt: number): Promise<CallLogEntry | null> {
  if (!hasCallLogPermission()) return null;
  const rows = await getCallsSince(tappedAt - 5000, [phone]);
  return rows.sort((a, b) => b.date - a.date)[0] ?? null;
}

/** Numbers of my assigned leads — the only numbers the call log is ever filtered by. */
export async function refreshLeadNumbers(): Promise<string[]> {
  const r = await get<{ numbers: string[] }>('/leads/numbers');
  await store.set('leadNumbers', r.numbers);
  return r.numbers;
}

/** Background sync (every ~15 min): dialler calls to assigned leads → /calls/sync. */
export async function syncCallLog(): Promise<number> {
  if (Platform.OS !== 'android' || !hasCallLogPermission()) return 0;
  let numbers = await store.get<string[]>('leadNumbers', []);
  try {
    numbers = await refreshLeadNumbers();
  } catch {
    /* offline: use the cached list */
  }
  if (!numbers.length) return 0;
  const last = await store.get<number>('lastSync', Date.now() - 24 * 3600_000);
  const rows = await getCallsSince(last - 60_000, numbers);
  let accepted = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200);
    const r = await post<{ accepted: number }>('/calls/sync', {
      entries: part.map((e) => ({
        deviceCallId: e.id,
        number: e.number,
        date: Math.round(e.date),
        duration: e.duration,
      })),
    });
    accepted += r.accepted;
  }
  const newest = rows.reduce((m, e) => Math.max(m, e.date), last);
  await store.set('lastSync', Math.max(newest, Date.now() - 5 * 60_000));
  return accepted;
}

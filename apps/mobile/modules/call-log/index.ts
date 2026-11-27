import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface CallLogEntry {
  id: string;
  /** the E.164 lead number that matched */
  number: string;
  /** epoch ms */
  date: number;
  /** seconds */
  duration: number;
  type: number;
}

interface CallLogNative {
  hasPermission(): boolean;
  getCallsSince(sinceMs: number, numbers: string[]): Promise<CallLogEntry[]>;
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<CallLogNative>('CallLog') : null;

export const isCallLogAvailable = () => !!native;
export const hasCallLogPermission = () => native?.hasPermission() ?? false;

/** Outgoing calls since `sinceMs` to the given numbers only. */
export async function getCallsSince(sinceMs: number, numbers: string[]): Promise<CallLogEntry[]> {
  if (!native || numbers.length === 0) return [];
  return native.getCallsSince(sinceMs, numbers);
}

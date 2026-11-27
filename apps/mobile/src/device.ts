import * as Application from 'expo-application';
import * as Device from 'expo-device';
import { secret } from './storage';

/** Android ID (per app signing key + device). Hashed again on the server before it's stored. */
export async function deviceId(): Promise<string> {
  const id = Application.getAndroidId?.();
  if (id && id.length >= 8) return `android:${id}`;
  let saved = await secret.get('device_id');
  if (!saved) {
    saved = `android-fallback:${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    await secret.set('device_id', saved);
  }
  return saved;
}

export function deviceLabel(): string {
  return [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || 'Android phone';
}

export const platform = 'android' as const;

import { secret } from './storage';

/** A random id kept in this Home Screen app's storage. */
export async function deviceId(): Promise<string> {
  let saved = await secret.get('device_id');
  if (!saved) {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    saved = `web:${[...b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
    await secret.set('device_id', saved);
  }
  return saved;
}

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android browser';
  return 'Browser';
}

export const platform = 'ios_pwa' as const;

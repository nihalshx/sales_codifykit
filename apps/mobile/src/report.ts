// Diagnostics for real phones: uncaught JavaScript errors, a stuck startup animation, and the first
// successful start of each version are sent to POST /api/app/log (Worker logs only, no database).
// Only the app version, OS version and phone model are included — never names, numbers or leads.
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import type { AppLogEntry } from '@ck/shared/app';
import { API_BASE, APP_VERSION } from './config';
import { store } from './storage';

const started = Date.now();
/** Milliseconds since the app's JavaScript started. */
export const sinceStart = () => Date.now() - started;

type Report = Pick<AppLogEntry, 'kind' | 'message' | 'stack' | 'fatal' | 'ms'>;

/** Sends one diagnostic. Never throws and never blocks the app. */
export function report(r: Report): Promise<void> {
  if (Platform.OS === 'web' || !API_BASE) return Promise.resolve();
  const entry: AppLogEntry = {
    ...r,
    message: r.message.slice(0, 500),
    stack: r.stack?.slice(0, 4000),
    appVersion: APP_VERSION.slice(0, 20),
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    os: String(Platform.Version).slice(0, 40),
    device: Device.modelName ? Device.modelName.slice(0, 80) : undefined,
  };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  return fetch(`${API_BASE}/api/app/log`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(entry),
    signal: ctl.signal,
  })
    .then(() => undefined)
    .catch(() => undefined)
    .finally(() => clearTimeout(timer));
}

type ErrorHandler = (error: unknown, isFatal?: boolean) => void;
interface ErrorUtilsLike {
  getGlobalHandler: () => ErrorHandler;
  setGlobalHandler: (h: ErrorHandler) => void;
}

/** Reports uncaught errors; a fatal one gets a moment to send before the app closes. */
export function installCrashReporter(): void {
  const eu = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (!eu || Platform.OS === 'web') return;
  const previous = eu.getGlobalHandler();
  eu.setGlobalHandler((error, isFatal) => {
    const e = error instanceof Error ? error : new Error(String(error));
    const sent = report({
      kind: 'js_error',
      message: `${e.name}: ${e.message}`,
      stack: e.stack,
      fatal: !!isFatal,
      ms: sinceStart(),
    });
    if (!isFatal) return previous(error, isFatal);
    let handed = false;
    const hand = () => {
      if (handed) return;
      handed = true;
      previous(error, isFatal);
    };
    void sent.finally(hand);
    setTimeout(hand, 2000);
  });
}

/** Once per installed version: confirms the app reached its first screen, and how long it took. */
export async function reportFirstStart(): Promise<void> {
  if (Platform.OS === 'web') return;
  const key = `ck.started.${APP_VERSION}`;
  if (await store.get(key, false)) return;
  await report({ kind: 'startup', message: 'first screen shown', ms: sinceStart() });
  await store.set(key, true).catch(() => undefined);
}

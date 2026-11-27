import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, o: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id: string) => void;
    };
  }
}

const SITE_KEY: string = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY || '1x00000000000000000000AA';
let loading: Promise<void> | null = null;
const load = () =>
  window.turnstile
    ? Promise.resolve()
    : (loading ??= new Promise<void>((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.async = true;
        s.onload = () => res();
        s.onerror = () => {
          loading = null;
          rej(new Error('turnstile'));
        };
        document.head.appendChild(s);
      }));

/** Turnstile on the iPhone web app (same widget as the website). */
export function TurnstileBox({
  onToken,
  resetKey = 0,
}: {
  onToken: (t: string | null) => void;
  resetKey?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const cb = useRef(onToken);
  cb.current = onToken;
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_TURNSTILE_DISABLED === '1') {
      cb.current('dev');
      return;
    }
    let off = false;
    load()
      .then(() => {
        if (off || !ref.current || !window.turnstile) return;
        id.current = window.turnstile.render(ref.current, {
          sitekey: SITE_KEY,
          size: 'flexible',
          appearance: 'interaction-only',
          callback: (t: string) => cb.current(t),
          'expired-callback': () => cb.current(null),
          'error-callback': () => cb.current(null),
        });
      })
      .catch(() => cb.current(null));
    return () => {
      off = true;
      if (id.current && window.turnstile) window.turnstile.remove(id.current);
    };
  }, []);
  useEffect(() => {
    if (resetKey && id.current && window.turnstile) {
      cb.current(null);
      window.turnstile.reset(id.current);
    }
  }, [resetKey]);
  return <div ref={ref} />;
}

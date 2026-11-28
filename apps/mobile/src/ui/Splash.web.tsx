import { useEffect } from 'react';

/**
 * iPhone web app: the startup animation is already running (public/splash.js starts it from
 * index.html before this code loads). Tell it the app is ready; it fades out once it has finished.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const s = typeof window !== 'undefined' ? window.ckSplash : undefined;
    if (!s) {
      onDone();
      return;
    }
    s.ready();
    void s.finished.then(onDone);
  }, [onDone]);
  return null;
}

declare global {
  interface Window {
    ckSplash?: { ready: () => void; finished: Promise<void> };
  }
}

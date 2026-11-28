// iPhone web app: plays the startup animation straight from index.html, before the app's
// JavaScript has even downloaded. Built into public/splash.js by scripts/build-splash.mjs.
import { bgAt, facesAt, flashAt, SPLASH, textAt } from '../ui/splashScene';

declare global {
  interface Window {
    ckSplash?: { ready: () => void; finished: Promise<void> };
  }
}

(function run() {
  const root = document.getElementById('ck-splash');
  const cv = root?.querySelector('canvas');
  const ctx = cv?.getContext('2d');
  const word = root?.querySelector<HTMLElement>('.ck-word');
  const tag = root?.querySelector<HTMLElement>('.ck-tag');
  if (!root || !cv || !ctx || !word || !tag) return;

  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const END = SPLASH.duration;
  let W = 0;
  let H = 0;
  let cx = 0;
  let cy = 0;
  let t0 = performance.now();
  let t = 0;
  let appReady = false;
  let animDone = false;
  let exiting = false;
  let raf = 0;
  let resolveFinished: () => void = () => {};
  const finished = new Promise<void>((r) => (resolveFinished = r));

  const layout = () => {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.width = `${W}px`;
    cv.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // mark, 34 px gap, wordmark (45 px), 14 px gap, tagline (20 px) — centred as one column
    cx = W / 2;
    cy = Math.round(H / 2 - 56);
    word.style.top = `${cy + SPLASH.size / 2 + 34}px`;
    tag.style.top = `${cy + SPLASH.size / 2 + 34 + 45 + 14}px`;
  };

  const draw = (time: number) => {
    ctx.fillStyle = bgAt(time);
    ctx.fillRect(0, 0, W, H);
    for (const f of facesAt(time, cx, cy)) {
      ctx.beginPath();
      ctx.moveTo(f.pts[0]!, f.pts[1]!);
      for (let i = 2; i < f.pts.length; i += 2) ctx.lineTo(f.pts[i]!, f.pts[i + 1]!);
      ctx.closePath();
      let paint: string | CanvasGradient = f.color;
      if (f.g && f.color2) {
        const gr = ctx.createLinearGradient(f.g[0]!, f.g[1]!, f.g[2]!, f.g[3]!);
        gr.addColorStop(0, f.color);
        gr.addColorStop(1, f.color2);
        paint = gr;
      }
      ctx.fillStyle = paint;
      ctx.fill();
      // hairline in the same colour closes anti-aliasing seams between neighbouring faces
      ctx.strokeStyle = paint;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    const fl = flashAt(time);
    if (fl > 0) {
      ctx.fillStyle = `rgba(255,255,255,${fl.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    const { word: w, tag: g } = textAt(time);
    word.style.opacity = String(w);
    word.style.transform = `translate(-50%, ${(1 - w) * 14}px)`;
    word.style.clipPath = `inset(0 ${(1 - w) * 100}% 0 0)`;
    tag.style.opacity = String(g);
  };

  const exit = () => {
    if (exiting || !animDone || !appReady) return;
    exiting = true;
    root.style.transition = `opacity ${SPLASH.exit}s ease, transform ${SPLASH.exit}s cubic-bezier(.2,.8,.2,1)`;
    root.style.opacity = '0';
    root.style.transform = 'scale(1.03)';
    setTimeout(
      () => {
        root.remove();
        resolveFinished();
      },
      SPLASH.exit * 1000 + 40,
    );
  };

  const frame = (now: number) => {
    t = reduce ? END : Math.min(END, (now - t0) / 1000);
    draw(t);
    if (t >= END) {
      animDone = true;
      exit();
      return;
    }
    raf = requestAnimationFrame(frame);
  };

  layout();
  draw(reduce ? END : 0); // first frame immediately — the same picture as the iOS launch image
  window.addEventListener('resize', () => {
    layout();
    draw(t);
  });
  // A tap skips to the logo.
  root.addEventListener('pointerdown', () => {
    if (t < 2.0) t0 = performance.now() - 2.0 * 1000;
  });
  // Never block the app: give up after 10 s even if it doesn't report ready.
  setTimeout(() => {
    appReady = true;
    animDone = true;
    cancelAnimationFrame(raf);
    exit();
  }, 10_000);

  window.ckSplash = {
    ready: () => {
      appReady = true;
      exit();
    },
    finished,
  };
  raf = requestAnimationFrame((now) => {
    t0 = now;
    frame(now);
  });
})();

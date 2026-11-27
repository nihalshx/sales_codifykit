import { useEffect, useRef } from 'react';
import { LOGO_MARK } from '@ck/shared';

/**
 * The login "×" grid (NWebLogin / NAppLogin): faint white crosses twinkle on blue while orange
 * crosses form three shapes in an 18 s loop — a diagonal band, the Codifykit mark, and rings.
 * Ported from the design file's canvas script. Draws one still frame when Reduce Motion is on.
 */
export function CrossGrid({
  cell = 20,
  logoScale = 0.62,
  logoX = 0.92,
  logoY = 0.55,
  mask,
}: {
  cell?: number;
  logoScale?: number;
  logoX?: number;
  logoY?: number;
  mask: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const D = cell;
    let W = 0;
    let H = 0;
    let cols = 0;
    let rows = 0;
    let mask: number[] = [];
    let seed: number[] = [];
    let cx = 0;
    let cy = 0;
    let raf = 0;
    const setup = () => {
      const p = cv.parentElement;
      if (!p) return;
      W = p.clientWidth;
      H = p.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      cv.width = W * dpr;
      cv.height = H * dpr;
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(W / D);
      rows = Math.ceil(H / D);
      const size = Math.min(cols, rows) * logoScale;
      const ox = (cols - size) * logoX;
      const oy = (rows - size) * logoY;
      cx = ox + size / 2;
      cy = oy + size / 2;
      const off = document.createElement('canvas');
      off.width = Math.max(1, cols);
      off.height = Math.max(1, rows);
      const o = off.getContext('2d');
      if (!o) return;
      o.filter = 'blur(0.5px)';
      o.translate(ox, oy);
      o.scale(size / LOGO_MARK.size, size / LOGO_MARK.size);
      o.translate(-LOGO_MARK.originX, -LOGO_MARK.originY);
      o.fillStyle = '#fff';
      o.fill(new Path2D(LOGO_MARK.d));
      const d = o.getImageData(0, 0, off.width, off.height).data;
      mask = [];
      seed = [];
      for (let i = 0; i < cols * rows; i++) {
        mask.push((d[i * 4 + 3] ?? 0) / 255);
        seed.push(Math.random());
      }
    };
    setup();
    const ro = new ResizeObserver(() => setup());
    if (cv.parentElement) ro.observe(cv.parentElement);

    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const sm = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const SEG = 6;
    const CYC = SEG * 3;
    const t0 = performance.now();
    const cross = (x: number, y: number, s: number) => {
      ctx.moveTo(x - s, y - s);
      ctx.lineTo(x + s, y + s);
      ctx.moveTo(x + s, y - s);
      ctx.lineTo(x - s, y + s);
    };
    const frame = (now: number) => {
      const t = still ? SEG * 1.5 : (now - t0) / 1000;
      const u = t % CYC;
      const seg = Math.floor(u / SEG);
      const fr = u % SEG;
      const fade = sm(SEG - 1.6, SEG, fr);
      const w = [0, 0, 0];
      w[seg] = (w[seg] ?? 0) + 1 - fade;
      w[(seg + 1) % 3] = (w[(seg + 1) % 3] ?? 0) + fade;
      const ease = sm(0, SEG, fr);
      ctx.clearRect(0, 0, W, H);
      const base: number[][] = [[], [], [], []];
      const hot: number[][] = [[], [], [], [], [], []];
      const reach = Math.hypot(cols, rows);
      const sweep = -10 + ease * (cols * 0.6 + rows + 20);
      for (let r = 0; r < rows; r++)
        for (let c2 = 0; c2 < cols; c2++) {
          const i = r * cols + c2;
          const band = Math.exp(-Math.pow(c2 * 0.6 + r - sweep, 2) / 10);
          const logo = (mask[i] ?? 0) * (0.82 + 0.18 * Math.sin(t * 1.4));
          const dist = Math.hypot(c2 - cx, r - cy);
          const rip =
            Math.pow(Math.max(0, Math.cos(dist * 0.42 - u * 1.6)), 6) * Math.exp(-dist / (reach * 0.28));
          const v = Math.min(1, w[0]! * band + w[1]! * logo + w[2]! * rip);
          if (v > 0.12) {
            hot[Math.min(5, Math.floor(v * 6))]!.push(c2, r, v);
            continue;
          }
          const sd = seed[i] ?? 0;
          const tw = Math.pow(0.5 + 0.5 * Math.sin(t * (0.5 + sd) + sd * 40), 18);
          base[Math.min(3, Math.floor(tw * 4))]!.push(c2, r);
        }
      ctx.lineCap = 'round';
      for (let b = 0; b < 4; b++) {
        const arr = base[b]!;
        if (!arr.length) continue;
        ctx.strokeStyle = `rgba(255,255,255,${(0.07 + b * 0.09).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let k = 0; k < arr.length; k += 2) cross(arr[k]! * D + D / 2, arr[k + 1]! * D + D / 2, D * 0.16);
        ctx.stroke();
      }
      for (let b = 0; b < 6; b++) {
        const arr = hot[b]!;
        if (!arr.length) continue;
        ctx.strokeStyle = `rgba(255,128,74,${(0.25 + b * 0.15).toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let k = 0; k < arr.length; k += 3)
          cross(arr[k]! * D + D / 2, arr[k + 1]! * D + D / 2, D * (0.17 + 0.07 * arr[k + 2]!));
        ctx.stroke();
      }
      if (!still && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const onVis = () => {
      if (!document.hidden && !still) {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [cell, logoScale, logoX, logoY]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        WebkitMaskImage: mask,
        maskImage: mask,
      }}
    />
  );
}

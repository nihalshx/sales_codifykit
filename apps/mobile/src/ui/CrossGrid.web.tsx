import { useEffect, useRef } from 'react';
import { LOGO_MARK } from '@ck/shared/app';
import { gridFrame, SEG, type GridGeo } from './gridMath';

/** Web (iPhone app): the same grid drawn on a 2D canvas, masked behind the headline. */
export function CrossGrid({
  width,
  height,
  cell = 15,
  logoScale = 0.78,
  logoX = 0.98,
  logoY = 0.3,
}: {
  width: number;
  height: number;
  cell?: number;
  logoScale?: number;
  logoX?: number;
  logoY?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx || !width || !height) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = width * dpr;
    cv.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const D = cell;
    const cols = Math.ceil(width / D);
    const rows = Math.ceil(height / D);
    const size = Math.min(cols, rows) * logoScale;
    const ox = (cols - size) * logoX;
    const oy = (rows - size) * logoY;
    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const o = off.getContext('2d')!;
    o.filter = 'blur(0.5px)';
    o.translate(ox, oy);
    o.scale(size / LOGO_MARK.size, size / LOGO_MARK.size);
    o.translate(-LOGO_MARK.originX, -LOGO_MARK.originY);
    o.fillStyle = '#fff';
    o.fill(new Path2D(LOGO_MARK.d));
    const data = o.getImageData(0, 0, cols, rows).data;
    const g: GridGeo = {
      cols,
      rows,
      cx: ox + size / 2,
      cy: oy + size / 2,
      mask: Array.from({ length: cols * rows }, (_, i) => (data[i * 4 + 3] ?? 0) / 255),
      seed: Array.from({ length: cols * rows }, () => Math.random()),
    };
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const cross = (x: number, y: number, s: number) => {
      ctx.moveTo(x - s, y - s);
      ctx.lineTo(x + s, y + s);
      ctx.moveTo(x + s, y - s);
      ctx.lineTo(x - s, y + s);
    };
    const t0 = performance.now();
    let raf = 0;
    const draw = (now: number) => {
      const t = still ? SEG * 1.5 : (now - t0) / 1000;
      const { base, hot } = gridFrame(g, t);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = 'round';
      base.forEach((arr, b) => {
        if (!arr.length) return;
        ctx.strokeStyle = `rgba(255,255,255,${(0.07 + b * 0.09).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let k = 0; k < arr.length; k += 2) cross(arr[k]! * D + D / 2, arr[k + 1]! * D + D / 2, D * 0.16);
        ctx.stroke();
      });
      hot.forEach((arr, b) => {
        if (!arr.length) return;
        ctx.strokeStyle = `rgba(255,128,74,${(0.25 + b * 0.15).toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let k = 0; k < arr.length; k += 3)
          cross(arr[k]! * D + D / 2, arr[k + 1]! * D + D / 2, D * (0.17 + 0.07 * arr[k + 2]!));
        ctx.stroke();
      });
      if (!still && !document.hidden) raf = requestAnimationFrame(draw);
    };
    const onVis = () => {
      if (!document.hidden && !still) {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [width, height, cell, logoScale, logoX, logoY]);
  const mask = 'linear-gradient(200deg, #000 0%, rgba(0,0,0,.55) 45%, rgba(0,0,0,.15) 75%)';
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width,
        height,
        pointerEvents: 'none',
        WebkitMaskImage: mask,
        maskImage: mask,
      }}
    />
  );
}

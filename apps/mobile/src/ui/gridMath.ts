// Shared maths for the login "×" grid (BUILD_PLAN §3 Motion). Used by the Skia (Android) and
// canvas (web) renderers so both draw exactly the same shapes.
export const SEG = 6;
export const CYC = SEG * 3;

export function smooth(a: number, b: number, x: number): number {
  'worklet';
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export interface GridGeo {
  cols: number;
  rows: number;
  cx: number;
  cy: number;
  mask: number[];
  seed: number[];
}

/** Buckets crosses into 4 faint white and 6 orange intensity bands for time t (seconds). */
export function gridFrame(g: GridGeo, t: number): { base: number[][]; hot: number[][] } {
  'worklet';
  const u = t % CYC;
  const seg = Math.floor(u / SEG);
  const fr = u % SEG;
  const fade = smooth(SEG - 1.6, SEG, fr);
  const w = [0, 0, 0];
  w[seg] = w[seg]! + 1 - fade;
  w[(seg + 1) % 3] = w[(seg + 1) % 3]! + fade;
  const ease = smooth(0, SEG, fr);
  const base: number[][] = [[], [], [], []];
  const hot: number[][] = [[], [], [], [], [], []];
  const reach = Math.hypot(g.cols, g.rows);
  const sweep = -10 + ease * (g.cols * 0.6 + g.rows + 20);
  for (let r = 0; r < g.rows; r++)
    for (let c = 0; c < g.cols; c++) {
      const i = r * g.cols + c;
      const band = Math.exp(-Math.pow(c * 0.6 + r - sweep, 2) / 10);
      const logo = (g.mask[i] ?? 0) * (0.82 + 0.18 * Math.sin(t * 1.4));
      const dist = Math.hypot(c - g.cx, r - g.cy);
      const rip =
        Math.pow(Math.max(0, Math.cos(dist * 0.42 - u * 1.6)), 6) * Math.exp(-dist / (reach * 0.28));
      const v = Math.min(1, w[0]! * band + w[1]! * logo + w[2]! * rip);
      if (v > 0.12) {
        hot[Math.min(5, Math.floor(v * 6))]!.push(c, r, v);
        continue;
      }
      const sd = g.seed[i] ?? 0;
      const tw = Math.pow(0.5 + 0.5 * Math.sin(t * (0.5 + sd) + sd * 40), 18);
      base[Math.min(3, Math.floor(tw * 4))]!.push(c, r);
    }
  return { base, hot };
}

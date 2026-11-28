// The startup animation (NAppSplash, after design/references/ref-splash-echospace-USED.mp4):
// the Codifykit mark as a real extruded solid — black faces, white lit sides — tumbling close to the
// camera over hard colour cuts, then landing flat while the wordmark wipes in.
//
// Pure maths, no DOM: the iPhone web app renders it on a <canvas> (public/splash.js, built from this
// file) and Android renders it with Skia. Functions are marked 'worklet' for the Reanimated UI thread.

export const SPLASH = {
  /** mark size in px (matches the design's 150 px box) */
  size: 150,
  /** depth of the solid relative to the mark */
  depth: 0.42,
  /** the whole sequence, seconds (tumble + wordmark + hold) */
  duration: 2.85,
  /** exit fade, seconds */
  exit: 0.38,
  ink: '#0E0E10',
  lit: '#FFFFFF',
  litSoft: '#F4F5FF',
};

// Mark geometry in the logo's own units (viewBox 68.48 69.44 329.04 329.04).
const CX = 233;
const CY = 234;
const U = 329.04;

function ring(n = 64): number[][] {
  // "C": outer arc r 144.84 around (254.0, 220.9), inner arc r 94.93, 180° each
  const ox = 254.0;
  const oy = 220.9;
  const pts: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((-44.4 - (180 * i) / n) * Math.PI) / 180;
    pts.push([ox + 144.84 * Math.cos(a), oy + 144.84 * Math.sin(a)]);
  }
  for (let i = 0; i <= n; i++) {
    const a = ((135.9 + (180 * i) / n) * Math.PI) / 180;
    pts.push([ox + 94.93 * Math.cos(a), oy + 94.93 * Math.sin(a)]);
  }
  return pts;
}

const CHEVRON = [
  [184.68, 288.05],
  [287.17, 185.56],
  [322.43, 220.81],
  [255.19, 288.05],
  [324.35, 357.22],
  [289.1, 392.47],
];

/** Polygons centred on the mark's centre, 1 unit = the mark's width. Counter-clockwise on screen. */
function polys(n = 64): number[][][] {
  const norm = (p: number[]) => [(p[0]! - CX) / U, (p[1]! - CY) / U];
  const ccw = (pts: number[][]) => {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const q = pts[(i + 1) % pts.length]!;
      a += p[0]! * q[1]! - q[0]! * p[1]!;
    }
    return a < 0 ? pts : [...pts].reverse(); // y points down: negative area = counter-clockwise on screen
  };
  return [ccw(ring(n).map(norm)), ccw(CHEVRON.map(norm))];
}

export const MARK_POLYS = polys();
/** Fewer arc segments for phones: ~half the faces per frame; smooth shading hides the difference. */
export const MARK_POLYS_LITE = polys(28);

// ---- timeline -------------------------------------------------------------------------------

// [t, scale, rotX, rotY, rotZ] — smooth (Catmull-Rom) through the keys, still at the ends.
const KEYS: number[][] = [
  [0.0, 1, 0, 0, 0],
  [0.42, 1, 0, 0, 0],
  [0.62, 1.45, 30, -16, -26],
  [0.82, 2.8, 44, -34, -20],
  [1.06, 3.15, 36, -48, -14],
  [1.28, 2.6, 12, -96, 0],
  [1.46, 1.95, -30, -178, 16],
  [1.62, 1.45, -44, -244, 20],
  [1.78, 1.12, -12, -322, 6],
  [1.92, 0.96, 6, -366, -2],
  [2.06, 1.025, -2, -358.5, 0.6],
  [2.2, 1, 0, -360, 0],
  [2.85, 1, 0, -360, 0],
];

/** Hard background cuts, as in the reference. */
const BG: Array<[number, string]> = [
  [0, '#FFFFFF'],
  [0.6, '#B9BEFF'],
  [0.74, '#2E3CFF'],
  [1.44, '#4A57FF'],
  [1.56, '#6670FF'],
  [1.7, '#B9BEFF'],
  [1.8, '#E8EAFF'],
  [1.9, '#FFFFFF'],
];

function keyAt(t: number, k: number): number {
  'worklet';
  const n = KEYS.length;
  if (t <= KEYS[0]![0]!) return KEYS[0]![k]!;
  if (t >= KEYS[n - 1]![0]!) return KEYS[n - 1]![k]!;
  let i = 0;
  while (i < n - 2 && t > KEYS[i + 1]![0]!) i++;
  const a = KEYS[i]!;
  const b = KEYS[i + 1]!;
  const h = b[0]! - a[0]!;
  const u = (t - a[0]!) / h;
  // finite-difference tangents; zero where the motion holds still
  const slope = (p: number[], q: number[]) => (q[k]! - p[k]!) / (q[0]! - p[0]!);
  const still = (x: number[], y: number[]) => x[k] === y[k];
  const prev = KEYS[i - 1];
  const next = KEYS[i + 2];
  const ma = !prev || still(prev, a) || still(a, b) ? 0 : (slope(prev, a) + slope(a, b)) / 2;
  const mb = !next || still(b, next) || still(a, b) ? 0 : (slope(a, b) + slope(b, next)) / 2;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * a[k]! +
    (u3 - 2 * u2 + u) * h * ma +
    (-2 * u3 + 3 * u2) * b[k]! +
    (u3 - u2) * h * mb
  );
}

export function bgAt(t: number): string {
  'worklet';
  let c = BG[0]![1];
  for (let i = 0; i < BG.length; i++) if (t >= BG[i]![0]) c = BG[i]![1];
  return c;
}

/** The design had a white flash at the cut to blue; the reference cuts cleanly, so it's off. */
export function flashAt(_t: number): number {
  'worklet';
  return 0;
}

const clamp01 = (x: number) => {
  'worklet';
  return x < 0 ? 0 : x > 1 ? 1 : x;
};
const easeOut = (x: number) => {
  'worklet';
  return 1 - Math.pow(1 - x, 3);
};

/** Wordmark wipe (0..1) and tagline fade (0..1). */
export function textAt(t: number): { word: number; tag: number } {
  'worklet';
  return { word: easeOut(clamp01((t - 2.0) / 0.42)), tag: easeOut(clamp01((t - 2.3) / 0.36)) };
}

export interface Face {
  pts: number[]; // x0,y0,x1,y1… in px
  color: string;
  /** Smooth-shaded side of the curved C: fill with a linear gradient color → color2 along g. */
  color2?: string;
  g?: number[]; // x0,y0,x1,y1 in px
}

/**
 * Projects the solid for time t into px around (cx, cy). Back faces are culled and the rest are
 * sorted far-to-near (painter's algorithm); lit sides are white, everything else ink.
 */
export function facesAt(t: number, cx: number, cy: number, size?: number, lite?: boolean): Face[] {
  'worklet';
  // No defaults in the parameter list: on Android's animation thread a worklet's captured module
  // values (SPLASH, MARK_POLYS…) only exist inside the body, so `size = SPLASH.size` threw
  // "Property 'SPLASH' doesn't exist" and closed the app.
  const POLYS = lite === true ? MARK_POLYS_LITE : MARK_POLYS;
  const s = keyAt(t, 1) * (size ?? SPLASH.size);
  const rx = (keyAt(t, 2) * Math.PI) / 180;
  const ry = (keyAt(t, 3) * Math.PI) / 180;
  const rz = (keyAt(t, 4) * Math.PI) / 180;
  const cX = Math.cos(rx);
  const sX = Math.sin(rx);
  const cY = Math.cos(ry);
  const sY = Math.sin(ry);
  const cZ = Math.cos(rz);
  const sZ = Math.sin(rz);
  const F = 900; // CSS perspective distance
  const half = SPLASH.depth / 2;
  // y-down screen space, z towards the viewer; same order as CSS rotateX(rotateY(rotateZ(p)))
  const rot = (x: number, y: number, z: number): number[] => {
    const x1 = x * cZ - y * sZ;
    const y1 = x * sZ + y * cZ;
    const x2 = x1 * cY + z * sY;
    const z2 = -x1 * sY + z * cY;
    const y3 = y1 * cX - z2 * sX;
    const z3 = y1 * sX + z2 * cX;
    return [x2 * s, y3 * s, z3 * s];
  };
  // rotation only (for normals)
  const rotN = (x: number, y: number, z: number): number[] => {
    const x1 = x * cZ - y * sZ;
    const y1 = x * sZ + y * cZ;
    const x2 = x1 * cY + z * sY;
    const z2 = -x1 * sY + z * cY;
    return [x2, y1 * cX - z2 * sX, y1 * sX + z2 * cX];
  };
  const proj = (p: number[]): number[] => {
    const k = F / (F - p[2]!);
    return [cx + p[0]! * k, cy + p[1]! * k];
  };
  // light from the lower left, in front (y points down) — lit sides read white, like the reference
  const L = [-0.55, 0.45, 0.7];
  // ink → white with a short ramp: flat faces read as crisp two-tone, the curved C gets a soft sheen
  // flat faces use a narrower ramp so they snap between ink and white instead of lingering grey
  const shade = (n: number[], soft: boolean) => {
    const lit = n[0]! * L[0]! + n[1]! * L[1]! + n[2]! * L[2]!;
    const x = soft
      ? Math.min(1, Math.max(0, (lit - 0.2) / 0.32))
      : Math.min(1, Math.max(0, (lit - 0.3) / 0.06));
    const f = x * x * (3 - 2 * x);
    const r = Math.round(14 + (255 - 14) * f);
    const g = Math.round(14 + (255 - 14) * f);
    const b = Math.round(16 + (255 - 16) * f);
    return `rgb(${r},${g},${b})`;
  };
  // visible when the outward normal points at the camera, which sits at (0, 0, F)
  const faces_ = (n: number[], c: number[]) => n[0]! * -c[0]! + n[1]! * -c[1]! + n[2]! * (F - c[2]!) > 0;
  const faces: Array<Face & { z: number }> = [];
  const nFront = rotN(0, 0, 1);
  const nBack = [-nFront[0]!, -nFront[1]!, -nFront[2]!];
  for (let pi = 0; pi < POLYS.length; pi++) {
    const poly = POLYS[pi]!;
    const n = poly.length;
    const front: number[][] = [];
    const back: number[][] = [];
    for (let i = 0; i < n; i++) {
      front.push(rot(poly[i]![0]!, poly[i]![1]!, half));
      back.push(rot(poly[i]![0]!, poly[i]![1]!, -half));
    }
    const centroid = (pts: number[][]) => {
      let x = 0;
      let y = 0;
      let z = 0;
      for (const p of pts) {
        x += p[0]!;
        y += p[1]!;
        z += p[2]!;
      }
      return [x / pts.length, y / pts.length, z / pts.length];
    };
    // caps: always ink, like the reference
    const fc = centroid(front);
    const bc = centroid(back);
    if (faces_(nFront, fc)) {
      const fp: number[] = [];
      for (const p of front) fp.push(...proj(p));
      faces.push({ pts: fp, color: SPLASH.ink, z: fc[2]! });
    }
    if (faces_(nBack, bc)) {
      const bp: number[] = [];
      for (const p of back) bp.push(...proj(p));
      faces.push({ pts: bp, color: SPLASH.ink, z: bc[2]! });
    }
    // sides: outward normal of edge p→q is (-dy, dx) for this winding
    const en: number[][] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const dx = poly[j]![0]! - poly[i]![0]!;
      const dy = poly[j]![1]! - poly[i]![1]!;
      const len = Math.hypot(dx, dy) || 1;
      en.push([-dy / len, dx / len]);
    }
    // auto-smooth: where neighbouring edges meet at < ~25° (the arcs) share one vertex normal so the
    // curve shades as one surface; real corners (chevron, the C's cut ends) stay crisp
    const vn: Array<number[] | null> = [];
    for (let i = 0; i < n; i++) {
      const p = en[(i + n - 1) % n]!;
      const q = en[i]!;
      if (p[0]! * q[0]! + p[1]! * q[1]! > 0.9) {
        const l = Math.hypot(p[0]! + q[0]!, p[1]! + q[1]!) || 1;
        vn.push([(p[0]! + q[0]!) / l, (p[1]! + q[1]!) / l]);
      } else vn.push(null);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const e = en[i]!;
      const nn = rotN(e[0]!, e[1]!, 0);
      const a = front[i]!;
      const b = front[j]!;
      const c = back[j]!;
      const d = back[i]!;
      const mid = [(a[0]! + c[0]!) / 2, (a[1]! + c[1]!) / 2, (a[2]! + c[2]!) / 2];
      if (!faces_(nn, mid)) continue;
      const pts = [...proj(a), ...proj(b), ...proj(c), ...proj(d)];
      const soft = vn[i] !== null || vn[j] !== null;
      const v0 = vn[i] ?? e;
      const v1 = vn[j] ?? e;
      const c0 = shade(rotN(v0[0]!, v0[1]!, 0), soft);
      const c1 = shade(rotN(v1[0]!, v1[1]!, 0), soft);
      if (c0 === c1) {
        faces.push({ pts, color: c0, z: mid[2]! });
      } else {
        // gradient isolines must run along the strip's depth edges (a–d, b–c) so neighbouring
        // strips meet with the same colour: go from a–d's midpoint straight across to b–c's line
        const g0 = proj([(a[0]! + d[0]!) / 2, (a[1]! + d[1]!) / 2, (a[2]! + d[2]!) / 2]);
        const g1 = proj([(b[0]! + c[0]!) / 2, (b[1]! + c[1]!) / 2, (b[2]! + c[2]!) / 2]);
        const ux = pts[6]! - pts[0]!;
        const uy = pts[7]! - pts[1]!;
        const ul = Math.hypot(ux, uy);
        let ex = g1[0]!;
        let ey = g1[1]!;
        if (ul > 0.5) {
          const wx = -uy / ul;
          const wy = ux / ul;
          const k = (g1[0]! - g0[0]!) * wx + (g1[1]! - g0[1]!) * wy;
          ex = g0[0]! + wx * k;
          ey = g0[1]! + wy * k;
        }
        faces.push({ pts, color: c0, color2: c1, g: [g0[0]!, g0[1]!, ex, ey], z: mid[2]! });
      }
    }
  }
  faces.sort((p, q) => p.z - q.z);
  return faces;
}

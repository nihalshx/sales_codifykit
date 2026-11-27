import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import {
  Canvas,
  Group,
  LinearGradient,
  Mask,
  Path,
  Rect,
  Skia,
  vec,
  type SkPath,
} from '@shopify/react-native-skia';
import { useDerivedValue, useFrameCallback, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { LOGO_MARK } from '@ck/shared/app';
import { gridFrame, SEG, type GridGeo } from './gridMath';

/** Android: the login "×" grid drawn with Skia on the UI thread. */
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
  const reduced = useReducedMotion();
  const geo = useMemo<GridGeo>(() => {
    const cols = Math.ceil(width / cell);
    const rows = Math.ceil(height / cell);
    const size = Math.min(cols, rows) * logoScale;
    const ox = (cols - size) * logoX;
    const oy = (rows - size) * logoY;
    const logo = Skia.Path.MakeFromSVGString(LOGO_MARK.d);
    const k = size / LOGO_MARK.size;
    const mask: number[] = [];
    const seed: number[] = [];
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        // 3×3 supersampling ≈ the design's blurred mask
        let hits = 0;
        for (const dy of [0.2, 0.5, 0.8])
          for (const dx of [0.2, 0.5, 0.8]) {
            const x = (c + dx - ox) / k + LOGO_MARK.originX;
            const y = (r + dy - oy) / k + LOGO_MARK.originY;
            if (logo?.contains(x, y)) hits++;
          }
        mask.push(hits / 9);
        seed.push(Math.random());
      }
    return { cols, rows, cx: ox + size / 2, cy: oy + size / 2, mask, seed };
  }, [width, height, cell, logoScale, logoX, logoY]);

  const t = useSharedValue(SEG * 1.5);
  useFrameCallback((f) => {
    t.value = (f.timeSinceFirstFrame ?? 0) / 1000;
  }, !reduced);

  const frame = useDerivedValue(() => {
    const { base, hot } = gridFrame(geo, t.value);
    const D = cell;
    const build = (arr: number[], stride: number, s: (k: number) => number): SkPath => {
      const p = Skia.PathBuilder.Make();
      for (let k = 0; k < arr.length; k += stride) {
        const x = arr[k]! * D + D / 2;
        const y = arr[k + 1]! * D + D / 2;
        const sz = s(k);
        p.moveTo(x - sz, y - sz);
        p.lineTo(x + sz, y + sz);
        p.moveTo(x + sz, y - sz);
        p.lineTo(x - sz, y + sz);
      }
      return p.detach();
    };
    return [
      ...base.map((a) => build(a, 2, () => D * 0.16)),
      ...hot.map((a) => build(a, 3, (k) => D * (0.17 + 0.07 * a[k + 2]!))),
    ];
  });
  const paths = Array.from({ length: 10 }, (_, i) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useDerivedValue(() => frame.value[i] ?? Skia.Path.Make()),
  );

  return (
    <Canvas style={[StyleSheet.absoluteFill, { width, height }]} pointerEvents="none">
      <Mask
        mode="luminance"
        mask={
          <Rect x={0} y={0} width={width} height={height}>
            <LinearGradient
              start={vec(width * 0.66, 0)}
              end={vec(width * 0.34, height)}
              colors={['#ffffff', 'rgba(255,255,255,0.55)', 'rgba(255,255,255,0.15)']}
              positions={[0, 0.45, 0.75]}
            />
          </Rect>
        }
      >
        <Group>
          {paths.slice(0, 4).map((p, b) => (
            <Path
              key={`b${b}`}
              path={p}
              style="stroke"
              strokeWidth={1.2}
              strokeCap="round"
              color={`rgba(255,255,255,${(0.07 + b * 0.09).toFixed(3)})`}
            />
          ))}
          {paths.slice(4).map((p, b) => (
            <Path
              key={`h${b}`}
              path={p}
              style="stroke"
              strokeWidth={1.8}
              strokeCap="round"
              color={`rgba(255,128,74,${(0.25 + b * 0.15).toFixed(3)})`}
            />
          ))}
        </Group>
      </Mask>
    </Canvas>
  );
}

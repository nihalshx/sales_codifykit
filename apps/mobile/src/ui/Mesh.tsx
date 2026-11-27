import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useId } from 'react';

interface Blob {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  color: string;
  stop?: number;
}

/** The design's radial "mesh" backgrounds, drawn with SVG so they look the same on Android and the web. */
const MESHES: Record<string, { base: string; blobs: Blob[] }> = {
  hero: {
    base: '#EEF0FF',
    blobs: [
      { cx: 0, cy: 0, rx: 0.9, ry: 0.9, color: '#B9BEFF' },
      { cx: 1, cy: 1, rx: 0.8, ry: 0.9, color: '#DCDDFB' },
    ],
  },
  lead: {
    base: '#EEF0FF',
    blobs: [
      { cx: 0, cy: 0, rx: 1, ry: 0.8, color: '#B9BEFF' },
      { cx: 1, cy: 0.3, rx: 0.8, ry: 0.8, color: '#B9BEFF', stop: 0.65 },
      { cx: 0.6, cy: 1, rx: 0.7, ry: 0.7, color: '#DCDDFB' },
    ],
  },
  outcome: {
    base: '#EEF0FF',
    blobs: [
      { cx: 0, cy: 0, rx: 1, ry: 1.2, color: '#DCDDFB' },
      { cx: 1, cy: 1, rx: 0.9, ry: 1.2, color: '#B9BEFF' },
    ],
  },
  loginBlue: {
    base: '#2430D9',
    blobs: [
      { cx: 0, cy: 0, rx: 0.9, ry: 0.5, color: '#4A57FF' },
      { cx: 1, cy: 0.4, rx: 0.8, ry: 0.5, color: '#0F1660', stop: 0.75 },
    ],
  },
};

export function Mesh({ variant, style }: { variant: keyof typeof MESHES; style?: ViewStyle }) {
  const m = MESHES[variant]!;
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: m.base }, style]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          {m.blobs.map((b, i) => (
            <RadialGradient
              key={i}
              id={`${id}g${i}`}
              cx="0"
              cy="0"
              r="1"
              fx="0"
              fy="0"
              gradientUnits="userSpaceOnUse"
              gradientTransform={`translate(${b.cx * 100} ${b.cy * 100}) scale(${b.rx * 100} ${b.ry * 100})`}
            >
              <Stop offset="0" stopColor={b.color} stopOpacity={1} />
              <Stop offset={b.stop ?? 0.7} stopColor={b.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {m.blobs.map((_, i) => (
          <Rect key={i} x="0" y="0" width="100" height="100" fill={`url(#${id}g${i})`} />
        ))}
      </Svg>
    </View>
  );
}

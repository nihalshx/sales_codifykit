import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { color, LOGO_MARK } from '@ck/shared/app';
import { T } from './T';
import { Wordmark } from './Logo';

// Keyframes from NAppSplash (percent of the 4.2 s design loop). Played once, compressed to ~2.8 s.
const SPIN: Array<[number, number, number, number, number]> = [
  // pct, scale, rotateX, rotateY, rotateZ
  [0, 1, 0, 0, 0],
  [10, 1, 0, 0, 0],
  [20, 1.35, 58, -12, -28],
  [34, 3.1, 40, -62, -18],
  [44, 2.4, -20, -130, 10],
  [52, 1.5, -55, -200, 24],
  [60, 1.05, -8, -350, 2],
  [64, 0.97, 4, -362, -1],
  [68, 1, 0, -360, 0],
];
const BG: Array<[number, string]> = [
  [0, color.white],
  [14, color.lav],
  [22, color.blue],
  [44, color.periwinkle],
  [54, color.lav],
  [58, color.white],
];
const END = 84; // the tagline is fully in at 84 %
const DURATION = 2800;
const LAYERS = 14;
const DEPTH = 26;
const SIZE = 150;
const bez = Easing.bezier(0.55, 0, 0.25, 1);

function spinAt(pct: number, k: 1 | 2 | 3 | 4): number {
  'worklet';
  for (let i = 1; i < SPIN.length; i++) {
    const a = SPIN[i - 1]!;
    const b = SPIN[i]!;
    if (pct <= b[0]) {
      const t = b[0] === a[0] ? 1 : bez.factory()((pct - a[0]) / (b[0] - a[0]));
      return a[k] + (b[k] - a[k]) * t;
    }
  }
  return SPIN[SPIN.length - 1]![k];
}

function Layer({ i, pct }: { i: number; pct: SharedValue<number> }) {
  const z = -(i / (LAYERS - 1)) * DEPTH;
  const fill = i === 0 || i === LAYERS - 1 ? color.ink : i < 3 ? color.lavGhost : color.white;
  const style = useAnimatedStyle(() => {
    const p = pct.value;
    const s = spinAt(p, 1);
    const rx = (spinAt(p, 2) * Math.PI) / 180;
    const ry = (spinAt(p, 3) * Math.PI) / 180;
    // Fake depth: offset each layer along the rotated Z axis (React Native has no preserve-3d).
    const dx = z * Math.sin(ry) * Math.cos(rx) * s;
    const dy = -z * Math.sin(rx) * s;
    return {
      transform: [
        { translateX: dx },
        { translateY: dy },
        { perspective: 900 },
        { scale: s },
        { rotateX: `${spinAt(p, 2)}deg` },
        { rotateY: `${spinAt(p, 3)}deg` },
        { rotateZ: `${spinAt(p, 4)}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={SIZE} height={SIZE} viewBox={LOGO_MARK.viewBox}>
        <Path d={LOGO_MARK.d} fill={fill} />
      </Svg>
    </Animated.View>
  );
}

/** App startup (NAppSplash): the mark tumbles in 3D over colour cuts, lands, then the wordmark wipes in. */
export function Splash({ onDone }: { onDone: () => void }) {
  const reduced = useReducedMotion();
  const pct = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      onDone();
      return;
    }
    pct.value = withTiming(END, { duration: DURATION, easing: Easing.linear }, (fin) => {
      if (fin) runOnJS(onDone)();
    });
  }, [reduced, onDone, pct]);

  const bg = useAnimatedStyle(() => {
    let c: string = BG[0]![1];
    for (const [at, col] of BG) if (pct.value >= at) c = col;
    return { backgroundColor: c };
  });
  const flash = useAnimatedStyle(() => ({
    opacity: interpolate(pct.value, [21.9, 22, 26], [0, 0.5, 0], 'clamp'),
  }));
  const word = useAnimatedStyle(() => {
    const t = Easing.bezier(0.2, 0.8, 0.2, 1).factory()(interpolate(pct.value, [64, 76], [0, 1], 'clamp'));
    return { opacity: t, transform: [{ translateY: 16 * (1 - t) }] };
  });
  const wipe = useAnimatedStyle(() => ({
    width: `${Math.round(interpolate(pct.value, [64, 76], [0, 100], 'clamp'))}%`,
  }));
  const tag = useAnimatedStyle(() => ({ opacity: interpolate(pct.value, [72, 84], [0, 1], 'clamp') }));

  if (reduced) return null;
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { alignItems: 'center', justifyContent: 'center', gap: 34, zIndex: 100 },
        bg,
      ]}
      accessibilityLabel="Codifykit startup animation"
      accessibilityRole="image"
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: color.white }, flash]}
        pointerEvents="none"
      />
      <View style={{ width: SIZE, height: SIZE }}>
        {Array.from({ length: LAYERS }, (_, k) => LAYERS - 1 - k).map((i) => (
          <Layer key={i} i={i} pct={pct} />
        ))}
      </View>
      <View style={{ alignItems: 'center', gap: 14 }}>
        <Animated.View style={[{ width: 196, overflow: 'hidden', alignItems: 'flex-start' }, word]}>
          <Animated.View style={[{ overflow: 'hidden' }, wipe]}>
            <Wordmark width={196} />
          </Animated.View>
        </Animated.View>
        <Animated.View style={tag}>
          <T size={15} c={color.slate} ls={0.02}>
            Every call counts.
          </T>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

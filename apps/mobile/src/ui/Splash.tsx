import { useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Canvas, PaintStyle, Picture, Skia, TileMode, createPicture } from '@shopify/react-native-skia';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { color } from '@ck/shared/app';
import { bgAt, facesAt, SPLASH, textAt } from './splashScene';
import { T } from './T';
import { Wordmark } from './Logo';

/** Android: the startup animation (same 3D scene as the iPhone app), drawn with Skia on the UI thread. */
export function Splash({ onDone }: { onDone: () => void }) {
  const reduced = useReducedMotion();
  const { width: W, height: H } = useWindowDimensions();
  const cy = Math.round(H / 2 - 56);
  const t = useSharedValue(reduced ? SPLASH.duration : 0);
  const fade = useSharedValue(1);

  const finish = useCallback(() => {
    fade.value = withTiming(0, { duration: SPLASH.exit * 1000, easing: Easing.out(Easing.quad) }, (fin) => {
      if (fin) runOnJS(onDone)();
    });
  }, [fade, onDone]);

  useEffect(() => {
    if (reduced) {
      finish();
      return;
    }
    t.value = withTiming(
      SPLASH.duration,
      { duration: SPLASH.duration * 1000, easing: Easing.linear },
      (fin) => {
        if (fin) runOnJS(finish)();
      },
    );
  }, [reduced, t, finish]);

  const picture = useDerivedValue(() =>
    createPicture(
      (canvas) => {
        const time = t.value;
        canvas.drawColor(Skia.Color(bgAt(time)));
        const paint = Skia.Paint();
        paint.setAntiAlias(true);
        const faces = facesAt(time, W / 2, cy);
        for (let i = 0; i < faces.length; i++) {
          const f = faces[i]!;
          const b = Skia.PathBuilder.Make();
          b.moveTo(f.pts[0]!, f.pts[1]!);
          for (let k = 2; k < f.pts.length; k += 2) b.lineTo(f.pts[k]!, f.pts[k + 1]!);
          b.close();
          const path = b.detach();
          if (f.g && f.color2) {
            paint.setShader(
              Skia.Shader.MakeLinearGradient(
                Skia.Point(f.g[0]!, f.g[1]!),
                Skia.Point(f.g[2]!, f.g[3]!),
                [Skia.Color(f.color), Skia.Color(f.color2)],
                null,
                TileMode.Clamp,
              ),
            );
          } else {
            paint.setShader(null);
            paint.setColor(Skia.Color(f.color));
          }
          paint.setStyle(PaintStyle.Fill);
          canvas.drawPath(path, paint);
          // hairline in the same paint closes anti-aliasing seams between neighbouring faces
          paint.setStyle(PaintStyle.Stroke);
          paint.setStrokeWidth(0.6);
          canvas.drawPath(path, paint);
        }
      },
      { width: W, height: H },
    ),
  );

  const word = useAnimatedStyle(() => {
    const w = textAt(t.value).word;
    return { opacity: w, transform: [{ translateY: (1 - w) * 14 }] };
  });
  const wipe = useAnimatedStyle(() => ({ width: `${Math.round(textAt(t.value).word * 100)}%` }));
  const tag = useAnimatedStyle(() => ({ opacity: textAt(t.value).tag }));
  const root = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ scale: 1 + (1 - fade.value) * 0.03 }],
  }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 100, backgroundColor: color.white }, root]}>
      <Pressable
        accessibilityLabel="Codifykit. Tap to skip the animation."
        style={StyleSheet.absoluteFill}
        onPress={() => {
          if (t.value < 2.0) {
            cancelAnimation(t);
            t.value = 2.0;
            t.value = withTiming(
              SPLASH.duration,
              { duration: (SPLASH.duration - 2.0) * 1000, easing: Easing.linear },
              (fin) => {
                if (fin) runOnJS(finish)();
              },
            );
          }
        }}
      >
        <Canvas style={StyleSheet.absoluteFill}>
          <Picture picture={picture} />
        </Canvas>
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: cy + SPLASH.size / 2 + 34,
            alignItems: 'center',
            gap: 14,
          }}
        >
          <Animated.View style={[{ width: 196, alignItems: 'flex-start' }, word]}>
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
      </Pressable>
    </Animated.View>
  );
}

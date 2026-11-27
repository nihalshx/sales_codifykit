import { Platform, type TextStyle, type ViewStyle } from 'react-native';
import { color } from '@ck/shared/app';

export { color };

export const fontFamily: Record<number, string> = {
  200: 'Outfit_200ExtraLight',
  300: 'Outfit_300Light',
  400: 'Outfit_400Regular',
  500: 'Outfit_500Medium',
  600: 'Outfit_600SemiBold',
  700: 'Outfit_700Bold',
};

export const shadowPrimary: ViewStyle = Platform.select({
  web: { boxShadow: '0 10px 24px rgba(46,60,255,.32)' } as ViewStyle,
  default: { boxShadow: '0 10px 24px rgba(46,60,255,0.32)' } as ViewStyle,
})!;

export const shadowTabbar: ViewStyle = { boxShadow: '0 10px 24px rgba(14,14,16,0.25)' } as ViewStyle;
export const shadowSoft: ViewStyle = { boxShadow: '0 2px 8px rgba(14,14,16,0.08)' } as ViewStyle;

export const text = (
  size: number,
  weight = 400,
  c: string = color.ink,
  extra: TextStyle = {},
): TextStyle => ({
  fontSize: size,
  fontFamily: fontFamily[weight] ?? fontFamily[400],
  color: c,
  ...extra,
});

/** Minimum touch target (44 px). */
export const hit = { top: 8, bottom: 8, left: 8, right: 8 };

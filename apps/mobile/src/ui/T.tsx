import { Text, type TextProps, type TextStyle } from 'react-native';
import { color, fontFamily } from './theme';

type Props = TextProps & {
  size?: number;
  w?: 200 | 300 | 400 | 500 | 600 | 700;
  c?: string;
  ls?: number;
  lh?: number;
  center?: boolean;
};

/** Text in Outfit with the design's weights. */
export function T({ size = 15, w = 400, c = color.ink, ls, lh, center, style, ...rest }: Props) {
  const s: TextStyle = {
    fontSize: size,
    fontFamily: fontFamily[w],
    color: c,
    letterSpacing: ls != null ? ls * size : undefined,
    lineHeight: lh != null ? lh * size : undefined,
    textAlign: center ? 'center' : undefined,
  };
  return <Text {...rest} style={[s, style]} maxFontSizeMultiplier={1.4} />;
}

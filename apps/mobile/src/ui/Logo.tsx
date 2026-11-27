import { SvgXml } from 'react-native-svg';
import { LOGO_BLACK, LOGO_WHITE } from './logos';

/** Wordmark; the artwork's aspect ratio is 387.5 × 89.38. */
export function Wordmark({ width, white }: { width: number; white?: boolean }) {
  return (
    <SvgXml
      xml={white ? LOGO_WHITE : LOGO_BLACK}
      width={width}
      height={(width * 89.38) / 387.5}
      accessibilityLabel="Codifykit"
      accessibilityRole="image"
    />
  );
}

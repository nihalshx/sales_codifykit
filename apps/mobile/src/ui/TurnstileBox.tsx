import { useMemo } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { API_BASE } from '../config';

/**
 * Cloudflare Turnstile on Android: a tiny page on our own site renders the widget and posts the
 * token back. Invisible unless Cloudflare needs the person to tick a box.
 */
export function TurnstileBox({
  onToken,
  resetKey = 0,
}: {
  onToken: (t: string | null) => void;
  resetKey?: number;
}) {
  const uri = useMemo(() => `${API_BASE}/turnstile.html?r=${resetKey}`, [resetKey]);
  if (!API_BASE) return null;
  return (
    <View style={{ height: 70, marginHorizontal: -4 }}>
      <WebView
        key={resetKey}
        source={{ uri }}
        originWhitelist={[API_BASE]}
        javaScriptEnabled
        style={{ backgroundColor: 'transparent' }}
        onMessage={(e) => {
          const d = e.nativeEvent.data;
          onToken(d && d !== 'error' && d !== 'expired' ? d : null);
        }}
        setSupportMultipleWindows={false}
      />
    </View>
  );
}

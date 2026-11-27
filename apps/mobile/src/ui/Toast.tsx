import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from './theme';
import { T } from './T';

type Kind = 'info' | 'ok' | 'error';
const Ctx = createContext<(t: string, k?: Kind) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ t: string; k: Kind } | null>(null);
  const insets = useSafeAreaInsets();
  const show = useCallback((t: string, k: Kind = 'info') => {
    setMsg({ t, k });
    setTimeout(() => setMsg((m) => (m?.t === t ? null : m)), k === 'error' ? 5000 : 3000);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {msg && (
        <View
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 18,
            right: 18,
            top: insets.top + 12,
            backgroundColor:
              msg.k === 'error' ? color.redInk : msg.k === 'ok' ? color.mintInkDeep : color.ink,
            borderRadius: 18,
            padding: 14,
            zIndex: 200,
          }}
        >
          <T size={14} c={color.white}>
            {msg.t}
          </T>
        </View>
      )}
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);

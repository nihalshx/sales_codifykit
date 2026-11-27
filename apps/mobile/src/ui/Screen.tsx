import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from './theme';

/** Grey app background, 18 px gutters, room for the floating tab bar. */
export function Screen({
  children,
  tabs = true,
  refreshing,
  onRefresh,
  gap = 14,
  style,
  scroll = true,
}: {
  children: ReactNode;
  tabs?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  gap?: number;
  style?: StyleProp<ViewStyle>;
  scroll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const pad = {
    paddingTop: insets.top + 18,
    paddingHorizontal: 18,
    paddingBottom: tabs ? 110 + insets.bottom : 24 + insets.bottom,
    gap,
  };
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: color.bg }, pad, style]}>{children}</View>;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.bg }}
      contentContainerStyle={[pad, style]}
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={color.blue} />
        ) : undefined
      }
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { color, shadowTabbar } from './theme';
import { IconCalendarCheck, IconChart, IconHome, IconUsers } from './icons';

const ICONS: Record<string, (p: { color: string }) => React.ReactElement> = {
  today: (p) => <IconHome color={p.color} />,
  leads: (p) => <IconUsers color={p.color} />,
  'follow-ups': (p) => <IconCalendarCheck color={p.color} />,
  stats: (p) => <IconChart color={p.color} />,
};
const LABELS: Record<string, string> = {
  today: 'Today',
  leads: 'Leads',
  'follow-ups': 'Follow-ups',
  stats: 'My stats',
};

/** Floating black pill, 64 px, 18 px from the bottom; the active tab is a 48 px white circle. */
export function FloatingTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        {
          position: 'absolute',
          left: 18,
          right: 18,
          bottom: 18 + Math.max(0, insets.bottom - 8),
          height: 64,
          borderRadius: 999,
          backgroundColor: color.ink,
          flexDirection: 'row',
          justifyContent: 'space-around',
          alignItems: 'center',
        },
        shadowTabbar,
      ]}
    >
      {state.routes.map((r, i) => {
        const on = state.index === i;
        const Icon = ICONS[r.name];
        if (!Icon) return null;
        return (
          <Pressable
            key={r.key}
            accessibilityRole="tab"
            accessibilityLabel={LABELS[r.name]}
            accessibilityState={{ selected: on }}
            onPress={() => {
              const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
              if (!on && !e.defaultPrevented) navigateToTab(r.key);
            }}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? color.surface : 'transparent',
            }}
          >
            <Icon color={on ? color.ink : color.white} />
          </Pressable>
        );
      })}
    </View>
  );
}

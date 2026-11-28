import { useId, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { initials, scoreStyle, STATUS_LABEL, STATUS_STYLE, type LeadStatus } from '@ck/shared/app';
import { color, fontFamily, shadowPrimary } from './theme';
import { T } from './T';
import { IconEye } from './icons';
import { tap } from './haptics';

/** PrimaryButton: pill, blue gradient, white 500 text, primary shadow. */
export function PrimaryButton({
  label,
  onPress,
  disabled,
  busy,
  height = 56,
  icon,
  right,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  height?: number;
  icon?: ReactNode;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  // unique per button: a duplicate gradient id in a hidden screen would blank this one on the web
  const gid = `pb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        {
          height,
          borderRadius: 999,
          overflow: 'visible',
          opacity: disabled ? 0.6 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        disabled ? null : shadowPrimary,
        style,
      ]}
    >
      <View style={[StyleSheet.absoluteFill, { borderRadius: 999, overflow: 'hidden' }]}>
        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 10 10">
          <Defs>
            <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color.blueTop} />
              <Stop offset="1" stopColor={color.blue} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="10" height="10" fill={`url(#${gid})`} />
        </Svg>
      </View>
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: right ? 'space-between' : 'center',
          gap: 8,
          paddingLeft: right ? 22 : 16,
          paddingRight: right ? 8 : 16,
        }}
      >
        {busy ? <ActivityIndicator color={color.white} /> : icon}
        <T size={17} w={500} c={color.white} numberOfLines={1} style={{ flexShrink: 1 }}>
          {label}
        </T>
        {right}
      </View>
    </Pressable>
  );
}

export function Btn({
  label,
  onPress,
  bg = color.surface,
  fg = color.ink,
  height = 52,
  disabled,
  style,
  icon,
  ...rest
}: {
  label: string;
  onPress: () => void;
  bg?: string;
  fg?: string;
  height?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: ReactNode;
} & Omit<PressableProps, 'style' | 'onPress'>) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        {
          height,
          minHeight: 44,
          borderRadius: 999,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          paddingHorizontal: 18,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
      {...rest}
    >
      {icon}
      <T size={15} w={500} c={fg}>
        {label}
      </T>
    </Pressable>
  );
}

export function CircleBtn({
  onPress,
  label,
  children,
  bg = color.surface,
  size = 44,
  border,
}: {
  onPress?: () => void;
  label: string;
  children: ReactNode;
  bg?: string;
  size?: number;
  border?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={size < 44 ? (44 - size) / 2 : 0}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: border ? 1 : 0,
        borderColor: border,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

export function StatusChip({
  status,
  label,
  size = 12,
}: {
  status: LeadStatus;
  label?: string;
  size?: number;
}) {
  const s = STATUS_STYLE[status];
  return (
    <View
      style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: color[s.bg] }}
    >
      <T size={size} w={600} c={color[s.fg]}>
        {label ?? STATUS_LABEL[status]}
      </T>
    </View>
  );
}

export function ScorePill({ score }: { score: number }) {
  const s = scoreStyle(score);
  return (
    <View
      style={{
        width: 44,
        height: 32,
        borderRadius: 999,
        backgroundColor: color[s.bg],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <T size={13} w={600} c={color[s.fg]}>
        {score}
      </T>
    </View>
  );
}

const TINTS: Array<[string, string]> = [
  [color.lavSoft, color.blueDeep],
  [color.mintSoft, color.mintInk],
  [color.amberSoft, color.amberInk],
];
export function Avatar({
  name,
  i = 0,
  size = 44,
  bg,
  fg,
}: {
  name: string;
  i?: number;
  size?: number;
  bg?: string;
  fg?: string;
}) {
  const [b, f] = TINTS[i % TINTS.length]!;
  return (
    <View
      importantForAccessibility="no"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg ?? b,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <T size={Math.round(size * 0.34)} w={600} c={fg ?? f}>
        {initials(name)}
      </T>
    </View>
  );
}

/** PillInput: 54 px pill, white, icon on the left. */
export function PillInput({
  label,
  icon,
  error,
  secure,
  ...rest
}: TextInputProps & { label: string; icon?: ReactNode; error?: string | null; secure?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <T size={14} w={500} nativeID={`${label}-label`}>
        {label}
      </T>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          height: 54,
          paddingLeft: 18,
          paddingRight: secure ? 8 : 18,
          borderRadius: 999,
          backgroundColor: color.surface,
          borderWidth: error ? 2 : 0,
          borderColor: color.red,
        }}
      >
        {icon}
        <TextInput
          accessibilityLabel={label}
          accessibilityLabelledBy={`${label}-label`}
          placeholderTextColor={color.faint}
          secureTextEntry={secure && !show}
          autoCapitalize="none"
          autoCorrect={false}
          style={
            {
              flex: 1,
              height: '100%',
              fontSize: 16,
              fontFamily: fontFamily[400],
              color: color.ink,
              letterSpacing: secure && !show ? 1.3 : 0,
              outlineStyle: 'none',
            } as never
          }
          {...rest}
        />
        {secure && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={show ? 'Hide password' : 'Show password'}
            onPress={() => setShow((s) => !s)}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <IconEye color={color.muted} />
          </Pressable>
        )}
      </View>
      {error ? (
        <T size={13} w={500} c={color.redInk} accessibilityLiveRegion="polite">
          {error}
        </T>
      ) : null}
    </View>
  );
}

export function Card({
  children,
  style,
  bg = color.surface,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  bg?: string;
}) {
  return (
    <View style={[{ backgroundColor: bg, borderRadius: 24, padding: 16, gap: 10 }, style]}>{children}</View>
  );
}

export function Notice({
  children,
  icon,
  iconBg = color.lavSoft,
}: {
  children: ReactNode;
  icon: ReactNode;
  iconBg?: string;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 12,
        alignItems: 'flex-start',
        padding: 14,
        paddingHorizontal: 16,
        borderRadius: 20,
        backgroundColor: color.surface,
      }}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          backgroundColor: iconBg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {icon}
      </View>
      <T size={13} lh={1.45} c={color.inkSoft} style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <View
      accessibilityRole="alert"
      style={{ backgroundColor: color.redSoft, borderRadius: 18, padding: 12, paddingHorizontal: 16 }}
    >
      <T size={14} lh={1.4} c={color.redInk}>
        {children}
      </T>
    </View>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <View
      style={{ alignItems: 'center', padding: 28, gap: 10 }}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
    >
      <ActivityIndicator color={color.blue} />
      <T size={14} c={color.muted}>
        {label}
      </T>
    </View>
  );
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <View
      style={{ alignItems: 'center', padding: 24, gap: 6, backgroundColor: color.surface, borderRadius: 24 }}
    >
      <T size={16} w={500}>
        {title}
      </T>
      {body ? (
        <T size={14} c={color.muted} center>
          {body}
        </T>
      ) : null}
    </View>
  );
}

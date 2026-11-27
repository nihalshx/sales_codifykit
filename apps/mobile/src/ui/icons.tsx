import Svg, { Circle, Path, Rect } from 'react-native-svg';

type P = { size?: number; color?: string; sw?: number };
const S = ({ size = 20, color = '#0E0E10', sw = 1.8, children }: P & { children: React.ReactNode }) => (
  <Svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={sw}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </Svg>
);

export const IconHome = (p: P) => (
  <S {...p}>
    <Path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
  </S>
);
export const IconUsers = (p: P) => (
  <S {...p}>
    <Circle cx="9" cy="8" r="3.5" />
    <Path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6" />
  </S>
);
export const IconCalendarCheck = (p: P) => (
  <S {...p}>
    <Rect x="3" y="4" width="18" height="17" rx="3" />
    <Path d="M8 2v4M16 2v4M3 10h18M8 15l2.5 2.5L16 13" />
  </S>
);
export const IconCalendar = (p: P) => (
  <S {...p}>
    <Rect x="3" y="4" width="18" height="17" rx="3" />
    <Path d="M8 2v4M16 2v4M3 10h18" />
  </S>
);
export const IconChart = (p: P) => (
  <S {...p}>
    <Path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </S>
);
export const IconBell = (p: P) => (
  <S {...p}>
    <Path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
  </S>
);
export const IconArrow = (p: P) => (
  <S sw={2} {...p}>
    <Path d="M7 17L17 7M9 7h8v8" />
  </S>
);
export const IconBack = (p: P) => (
  <S sw={2} {...p}>
    <Path d="M15 18l-6-6 6-6" />
  </S>
);
export const IconSearch = (p: P) => (
  <S sw={2} {...p}>
    <Circle cx="11" cy="11" r="7" />
    <Path d="M21 21l-4.3-4.3" />
  </S>
);
export const IconFilter = (p: P) => (
  <S sw={2} {...p}>
    <Path d="M4 6h16M7 12h10M10 18h4" />
  </S>
);
export const IconPhone = (p: P) => (
  <S sw={2} {...p}>
    <Path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
  </S>
);
export const IconWhatsApp = (p: P) => (
  <S sw={2} {...p}>
    <Path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.5A8.4 8.4 0 1 1 21 11.5z" />
  </S>
);
export const IconUser = (p: P) => (
  <S {...p}>
    <Circle cx="12" cy="8" r="4" />
    <Path d="M4 21a8 8 0 0 1 16 0" />
  </S>
);
export const IconLock = (p: P) => (
  <S {...p}>
    <Rect x="5" y="11" width="14" height="10" rx="2" />
    <Path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </S>
);
export const IconEye = (p: P) => (
  <S {...p}>
    <Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <Circle cx="12" cy="12" r="3" />
  </S>
);
export const IconShield = (p: P) => (
  <S sw={2} {...p}>
    <Path d="M12 2l8 4v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6z" />
  </S>
);
export const IconDots = ({ size = 18, color = '#0E0E10' }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Circle cx="5" cy="12" r="1.8" />
    <Circle cx="12" cy="12" r="1.8" />
    <Circle cx="19" cy="12" r="1.8" />
  </Svg>
);
export const IconCheck = (p: P) => (
  <S sw={2.2} {...p}>
    <Path d="M5 12.5l4.5 4.5L19 7.5" />
  </S>
);
export const IconX = (p: P) => (
  <S sw={2} {...p}>
    <Path d="M6 6l12 12M18 6L6 18" />
  </S>
);

// Design tokens from the approved "New style" (BUILD_PLAN §3).
// Every colour used by the web app, PWA and Android app comes from here.
export const color = {
  ink: '#0E0E10', // text, tab bar
  inkSoft: '#34343E',
  inkMid: '#4A4A55', // secondary text on tinted hero cards
  muted: '#6A6A72', // secondary text (passes 4.5:1 on white)
  faint: '#8A8A92', // pending / disabled labels
  bg: '#F4F4F2', // app/page background
  bgOuter: '#E9E9E6', // web outer frame, segmented track
  surface: '#FFFFFF',
  surface2: '#F6F6F4',
  line: '#ECECEA',
  lineStrong: '#E4E4E0', // chip & tool borders
  divider: '#E2E2DE',
  ringIdle: '#D6D6D1',
  chip: '#F1F1EE', // neutral chip
  chipNew: '#EFEFEC', // "New" status chip, table rows
  track: '#EDEDEA', // live bar track
  dotIdle: '#A3A3AB',
  // brand blues
  blue: '#2E3CFF', // primary accent, primary buttons
  blueTop: '#4A57FF', // button gradient top
  blueDeep: '#2430D9',
  blueNight: '#0F1660',
  blueInk: '#1A2390',
  periwinkle: '#6670FF',
  lav: '#DCDDFB',
  lavSoft: '#E8EAFF',
  lavMid: '#B9BEFF',
  lavBar: '#C9CDFF',
  lavMist: '#EEF0FF',
  lavGhost: '#F4F5FF',
  slate: '#4A4F6E', // splash tagline
  // accent
  orange: '#FF804A', // login grid shapes, small accent dots
  // status
  mint: '#8BEFA9',
  mintSoft: '#DDF7E8',
  mintInk: '#0F6B37',
  mintInkDeep: '#0B4A26',
  green: '#2FBF71',
  amber: '#E0A030',
  amberSoft: '#FFEBCF',
  amberInk: '#7A4A00',
  redSoft: '#FFE0DC',
  redInk: '#A1261C',
  redInkDeep: '#6E140C',
  red: '#F0574A',
  redChip: '#FFB4AC',
  white: '#FFFFFF',
} as const;

export type ColorToken = keyof typeof color;

export const radius = { chip: 8, field: 999, card: 24, panel: 26, frame: 32, hero: 28, pill: 999 } as const;

export const shadow = {
  primary: '0 10px 24px rgba(46,60,255,.32)',
  tabbar: '0 10px 24px rgba(14,14,16,.25)',
  segment: '0 2px 8px rgba(14,14,16,.08)',
  pop: '0 24px 60px rgba(14,14,16,.18)',
} as const;

export const gradient = {
  primaryButton: 'linear-gradient(180deg,#4A57FF 0%,#2E3CFF 100%)',
  heroMesh:
    'radial-gradient(90% 90% at 0% 0%,#B9BEFF 0%,rgba(185,190,255,0) 70%), radial-gradient(80% 90% at 100% 100%,#DCDDFB 0%,rgba(220,221,251,0) 70%), #EEF0FF',
  uploadMesh:
    'radial-gradient(60% 120% at 0% 0%,#B9BEFF 0%,rgba(185,190,255,0) 70%), radial-gradient(50% 120% at 100% 100%,#DCDDFB 0%,rgba(220,221,251,0) 70%), #EEF0FF',
  leadMesh:
    'radial-gradient(100% 80% at 0% 0%,#B9BEFF 0%,rgba(185,190,255,0) 70%), radial-gradient(80% 80% at 100% 30%,#B9BEFF 0%,rgba(185,190,255,0) 65%), radial-gradient(70% 70% at 60% 100%,#DCDDFB 0%,rgba(220,221,251,0) 70%), #EEF0FF',
  outcomeMesh:
    'radial-gradient(100% 120% at 0% 0%,#DCDDFB 0%,rgba(220,221,251,0) 70%), radial-gradient(90% 120% at 100% 100%,#B9BEFF 0%,rgba(185,190,255,0) 70%), #EEF0FF',
  loginBlue:
    'radial-gradient(80% 60% at 0% 0%,#4A57FF 0%,rgba(74,87,255,0) 70%), radial-gradient(70% 70% at 100% 100%,#0F1660 0%,rgba(15,22,96,0) 75%), #2430D9',
  appLoginBlue:
    'radial-gradient(90% 50% at 0% 0%,#4A57FF 0%,rgba(74,87,255,0) 70%), radial-gradient(80% 50% at 100% 40%,#0F1660 0%,rgba(15,22,96,0) 75%), #2430D9',
} as const;

export const font = {
  family: 'Outfit, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  weights: [200, 300, 400, 500, 600, 700] as const,
} as const;

/** The Codifykit mark ("C" ring + "K" chevron) for animations. */
export const LOGO_MARK = {
  viewBox: '68.48 69.44 329.04 329.04',
  size: 329.04,
  originX: 68.48,
  originY: 69.44,
  d: 'M357.45 119.52A144.84 144.84 0 1 0 150.55 322.27L185.84 286.97A94.93 94.93 0 1 1 322.15 154.82ZM184.68 288.05L287.17 185.56L322.43 220.81L255.19 288.05L324.35 357.22L289.1 392.47Z',
} as const;

/** Flattens tokens into CSS custom properties: --c-blue, --r-card, --sh-primary, --g-heroMesh. */
export function cssVariables(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(color)) vars[`--c-${k}`] = v;
  for (const [k, v] of Object.entries(radius)) vars[`--r-${k}`] = `${v}px`;
  for (const [k, v] of Object.entries(shadow)) vars[`--sh-${k}`] = v;
  for (const [k, v] of Object.entries(gradient)) vars[`--g-${k}`] = v;
  vars['--font'] = font.family;
  return vars;
}

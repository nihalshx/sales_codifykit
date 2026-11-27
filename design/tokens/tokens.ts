// packages/shared/src/tokens.ts
export const color = {
  ink: '#0E0E10',          // text, tab bar
  inkSoft: '#34343E',
  muted: '#6A6A72',        // secondary text (passes 4.5:1 on white)
  bg: '#F4F4F2',           // app/page background
  bgOuter: '#E9E9E6',      // web outer frame
  surface: '#FFFFFF',
  surface2: '#F6F6F4',
  line: '#ECECEA',
  // brand blues
  blue: '#2E3CFF',         // primary accent, primary buttons
  blueTop: '#4A57FF',      // button gradient top
  blueDeep: '#2430D9', blueNight: '#0F1660', blueInk: '#1A2390',
  periwinkle: '#6670FF',
  lav: '#DCDDFB', lavSoft: '#E8EAFF', lavMid: '#B9BEFF', lavBar: '#C9CDFF',
  // accent
  orange: '#FF804A',       // login grid shapes, small accent dots
  // status
  mint: '#8BEFA9', mintSoft: '#DDF7E8', mintInk: '#0F6B37', mintInkDeep: '#0B4A26',
  amberSoft: '#FFEBCF', amberInk: '#7A4A00',
  redSoft: '#FFE0DC', redInk: '#A1261C', red: '#F0574A', redChip: '#FFB4AC',
};
export const radius = { chip: 8, field: 999, card: 24, panel: 26, frame: 32, hero: 28, pill: 999 };
export const shadow = {
  primary: '0 10px 24px rgba(46,60,255,.32)',
  tabbar: '0 10px 24px rgba(14,14,16,.25)',
};
export const gradient = {
  primaryButton: 'linear-gradient(180deg,#4A57FF 0%,#2E3CFF 100%)',
  heroMesh: 'radial-gradient(90% 90% at 0% 0%,#B9BEFF 0%,rgba(185,190,255,0) 70%), radial-gradient(80% 90% at 100% 100%,#DCDDFB 0%,rgba(220,221,251,0) 70%), #EEF0FF',
  loginBlue: 'radial-gradient(80% 60% at 0% 0%,#4A57FF 0%,rgba(74,87,255,0) 70%), radial-gradient(70% 70% at 100% 100%,#0F1660 0%,rgba(15,22,96,0) 75%), #2430D9',
};

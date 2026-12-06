/**
 * Masi Abhi design tokens — the single source of truth for web (CSS variables,
 * consumed by Tailwind + shadcn) and mobile (React Native StyleSheet theme).
 *
 * Values mirror `design-source/masi.css` 1:1. Change them here, then run
 * `pnpm tokens:css` to regenerate `tokens.css`.
 */

export const colors = {
  // Surfaces & text
  bg: '#FAF7F2',
  surface: '#FFFFFF',
  ink: '#14211F',
  muted: '#5B6764',
  faint: '#8A928F',
  line: '#E8E2D8',
  line2: '#F1EDE6',
  fill: '#F1EDE6',
  fill2: '#EFEAE2',

  // Brand — teal
  primary: '#0E5A52',
  primary2: '#13685F',
  primarySoft: '#E3F0ED',
  primaryTint: '#F6FBFA',
  onPrimaryMuted: '#D4E8E3',

  // Brand — marigold
  accent: '#F4B03E',
  accentSoft: '#FDF1DC',
  accentInk: '#8A5A08',
  accentIcon: '#A86A0B',

  // Status
  success: '#1E7A46',
  successSoft: '#E6F4EC',
  successInk: '#1E5E3A',
  danger: '#B42318',
  danger2: '#C8372D',
  dangerSoft: '#FBE4E1',
  dangerLine: '#E7B5AF',
  info: '#1F6FB2',
  infoSoft: '#E3EEF8',

  // Component-specific
  white: '#FFFFFF',
  controlBorder: '#C9C2B6',
  switchOff: '#D9D3C9',
  disabledBg: '#E6E1D8',
  disabledInk: '#7D8582',
  skeleton: '#EAE4DA',
  uploadBorder: '#CFC7BA',
  uploadBg: '#FDFBF8',
  slotOffBg: '#F3EFE8',
  slotOffInk: '#A9A398',
  calendarDisabled: '#C4BEB4',
  avatarBg: '#F3E2CB',
  mapBg: '#E4ECE3',
  notificationDot: '#E0662F',
  live: '#5EE29A',
  scrim: 'rgba(20,33,31,0.52)',

  // Admin dashboard
  sidebar: '#0B4A44',
  sidebar2: '#13685F',
  sidebarInk: '#CFE3DF',
  sidebarLabel: '#8DB5AE',
  tableHead: '#FBF9F5',

  // Charts — colour-blind safe, validated
  chart1: '#008A78',
  chart2: '#C9790E',
  chart3: '#5B6FD6',
} as const;

export type ColorToken = keyof typeof colors;

/** 4px grid. */
export const space = {
  0: 0,
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  2.5: 10,
  3: 12,
  3.5: 14,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
} as const;

export const radius = {
  xs: 8, // tags
  sm: 10,
  md: 14, // inputs, buttons
  lg: 18, // cards
  xl: 22, // hero cards
  xxl: 28, // sheets, modals
  pill: 999,
} as const;

export const fontFamily = {
  sans: 'Plus Jakarta Sans',
  urdu: 'Noto Nastaliq Urdu',
} as const;

export const fontWeight = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
} as const;

export type FontWeight = (typeof fontWeight)[keyof typeof fontWeight];

export interface TextStyleToken {
  fontSize: number;
  lineHeight: number;
  fontWeight: FontWeight;
  letterSpacing?: number;
  uppercase?: boolean;
}

/** Type scale. `lineHeight` is in px; `letterSpacing` in px at the given size. */
export const typography = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: 800, letterSpacing: -0.56 },
  h1: { fontSize: 22, lineHeight: 28, fontWeight: 800, letterSpacing: -0.22 },
  appBarTitle: { fontSize: 18, lineHeight: 23, fontWeight: 800 },
  h2: { fontSize: 17, lineHeight: 22, fontWeight: 800 },
  h3: { fontSize: 15, lineHeight: 20, fontWeight: 700 },
  bodyLg: { fontSize: 16, lineHeight: 22, fontWeight: 500 },
  body: { fontSize: 14, lineHeight: 21, fontWeight: 500 },
  sm: { fontSize: 13, lineHeight: 19, fontWeight: 500 },
  cap: { fontSize: 12, lineHeight: 17, fontWeight: 500 },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: 800, letterSpacing: 0.66, uppercase: true },
  label: { fontSize: 13, lineHeight: 17, fontWeight: 700 },
  tab: { fontSize: 11, lineHeight: 14, fontWeight: 600 },
} as const satisfies Record<string, TextStyleToken>;

export type TypographyToken = keyof typeof typography;

/**
 * Urdu (Nastaliq) needs much taller lines than Latin text at the same size.
 * Multiply `lineHeight` by this when the Urdu script is active.
 */
export const urduLineHeightFactor = 1.75;

export const size = {
  screenWidth: 390,
  screenHeight: 844,
  gutter: 20,
  appBar: 76,
  tabBar: 80,
  touchTarget: 44,
  workerTouchTarget: 52,
  button: { lg: 56, md: 52, sm: 40, xs: 32 },
  iconButton: { sm: 36, md: 44, lg: 52 },
  iconBox: { sm: 32, md: 40, lg: 48, xl: 64, xxl: 88 },
  input: 52,
  textArea: 112,
  otp: { width: 56, height: 64 },
  avatar: [32, 40, 48, 56, 64, 80, 104] as const,
  icon: { xs: 14, sm: 16, md: 18, default: 20, lg: 22, xl: 24, xxl: 28 },
  listRowMin: 64,
  chip: 38,
  tag: 24,
  switch: { width: 48, height: 28, knob: 22 },
  sheetGrabber: { width: 40, height: 5 },
  adminSidebar: 248,
} as const;

export const shadow = {
  1: { offsetY: 1, blur: 3, color: 'rgba(20,33,31,0.08)' },
  2: { offsetY: 8, blur: 24, color: 'rgba(20,33,31,0.12)' },
} as const;

export const tokens = {
  colors,
  space,
  radius,
  fontFamily,
  fontWeight,
  typography,
  size,
  shadow,
} as const;
export type Tokens = typeof tokens;

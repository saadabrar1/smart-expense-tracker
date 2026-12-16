import { useColorScheme } from 'react-native';

/**
 * Design tokens from the approved green redesign: warm off-white ground, white cards with a
 * hairline border, deep green accent and dark green headings. Contrast-checked: secondary text
 * and accent text pass 4.5:1 on their backgrounds in both modes.
 */
const light = {
  dark: false,
  bg: '#F4F4EF',
  card: '#FFFFFF',
  border: '#E4E6DF',
  /** Card outline: none in light (white on warm grey is enough), a hairline in dark. */
  cardEdge: '#FFFFFF',
  sheet: '#F4F4EF',
  label: '#111A17',
  heading: '#0F2B24',
  sec: '#5D6863',
  ter: '#B9BFBA',
  sep: '#ECEEE8',
  fill: '#E8ECE7',
  bar: '#FAFAF7',
  accent: '#0B6E55',
  accentFill: '#0E7A5F',
  accentTint: '#E2F1EA',
  barSoft: '#C6E4D7',
  /** Selected segment: a raised neutral thumb, so filters never look like the green primary action. */
  thumb: '#FFFFFF',
  /** Compact title bar once content scrolls under it. */
  topBar: '#FBFBF8',
  warn: '#9A5B00',
  warnBg: '#FDEBD2',
  income: '#1E7F35',
  danger: '#C8102E',
  dangerBg: '#FDECEE',
  hero: '#0D5D48',
  heroDeep: '#0A4537',
  key: '#FFFFFF',
  switchOn: '#0E7A5F',
  switchOff: '#D3D8D4',
  switchThumbOff: '#5D6863',
  indigo: '#4F46E5',
  indigoBg: '#ECECFD',
  blue: '#1D4ED8',
  blueBg: '#DBEAFE',
};

export type Theme = typeof light;

const dark: Theme = {
  dark: true,
  bg: '#0B0F0D',
  card: '#151B18',
  border: '#232B27',
  cardEdge: '#232B27',
  sheet: '#0B0F0D',
  label: '#EEF2EF',
  heading: '#EEF2EF',
  sec: '#A3AEA8',
  ter: '#56615B',
  sep: '#232B27',
  fill: '#1F2723',
  bar: '#101512',
  accent: '#5FD0A8',
  accentFill: '#118565',
  accentTint: 'rgba(95,208,168,0.14)',
  barSoft: '#24493D',
  thumb: '#2E3833',
  topBar: '#141A17',
  warn: '#FFB340',
  warnBg: 'rgba(255,159,10,0.16)',
  income: '#4ADE80',
  danger: '#FF6B6B',
  dangerBg: 'rgba(255,107,107,0.12)',
  hero: '#0F4F40',
  heroDeep: '#0B3B30',
  key: '#1C2420',
  switchOn: '#118565',
  switchOff: '#2E3833',
  switchThumbOff: '#A3AEA8',
  indigo: '#A5B4FC',
  indigoBg: 'rgba(129,140,248,0.16)',
  blue: '#93C5FD',
  blueBg: 'rgba(96,165,250,0.16)',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

/** Type scale: large title 34, title2 22, title3 20, body 17, subhead 15, footnote 13, caption 12. */
export const type = {
  largeTitle: { fontSize: 34, fontWeight: '700' as const, letterSpacing: -0.5 },
  title2: { fontSize: 22, fontWeight: '700' as const },
  title3: { fontSize: 20, fontWeight: '700' as const },
  headline: { fontSize: 17, fontWeight: '600' as const },
  body: { fontSize: 17 },
  callout: { fontSize: 16 },
  subhead: { fontSize: 15 },
  footnote: { fontSize: 13 },
  caption: { fontSize: 12 },
};

/** Small uppercase group heading (section labels in lists and settings). */
export const overline = { fontSize: 13, fontWeight: '700' as const, letterSpacing: 0.6, textTransform: 'uppercase' as const };

/** Three radii only: cards and tiles, controls inside them, and fully rounded pills. */
export const RADIUS = { card: 16, control: 12, pill: 999 };

export const pkr = (n: number) => `Rs ${Math.round(n).toLocaleString('en-US')}`;
/** Paisa kept when present ("Rs 23.44", "Rs 1,000"), for itemised amounts that must add up. */
export const pkrExact = (n: number) =>
  `Rs ${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

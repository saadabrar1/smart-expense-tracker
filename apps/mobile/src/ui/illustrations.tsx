import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTheme } from './theme';

/** Line illustrations for onboarding and review screens. Decorative: hidden from screen readers. */

const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const };

/** Phone with alert cards and a shield (onboarding). */
export function PhoneShieldArt({ size = 220 }: { size?: number }) {
  const t = useTheme();
  const ink = t.accentFill;
  const soft = t.barSoft;
  return (
    <Svg width={size} height={size * 0.72} viewBox="0 0 220 158" {...hidden}>
      <Path d="M30 96c0-40 34-74 80-74 38 0 70 24 76 58 6 34-24 66-74 70-48 4-82-20-82-54z" fill={t.accentTint} />
      <Rect x="70" y="10" width="76" height="140" rx="14" fill={t.card} stroke={ink} strokeWidth="4" />
      <Rect x="80" y="34" width="56" height="22" rx="5" fill={t.accentTint} />
      <Rect x="86" y="40" width="10" height="10" rx="2" stroke={ink} strokeWidth="2.5" fill="none" />
      <Path d="M101 42h28M101 48h20" stroke={soft} strokeWidth="3" strokeLinecap="round" />
      <Rect x="80" y="62" width="56" height="22" rx="5" fill={t.accentTint} />
      <Rect x="86" y="68" width="10" height="10" rx="2" stroke={soft} strokeWidth="2.5" fill="none" />
      <Path d="M101 70h28M101 76h20" stroke={soft} strokeWidth="3" strokeLinecap="round" />
      <Path d="M150 92l26 9v18c0 15-11 24-26 28-15-4-26-13-26-28v-18z" fill={ink} />
      <Path d="M140 119l7 7 14-15" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d="M166 30l8-8M172 44l10-2M160 22l2-10M44 110l-12 4M48 124l-8 8" stroke={ink} strokeWidth="3.5" strokeLinecap="round" />
    </Svg>
  );
}

/** Warning triangle in a soft amber circle (alert we couldn't read). */
export function WarningArt({ size = 104 }: { size?: number }) {
  const t = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 104 104" {...hidden}>
      <Circle cx="50" cy="54" r="46" fill={t.warnBg} />
      <Path d="M50 30l24 42H26z" stroke={t.warn} strokeWidth="4.5" strokeLinejoin="round" fill="none" />
      <Path d="M50 46v12M50 65h.01" stroke={t.warn} strokeWidth="4.5" strokeLinecap="round" />
      <Path d="M80 14l4-8M88 24l9-3M76 6l1-4" stroke={t.warn} strokeWidth="3.5" strokeLinecap="round" />
    </Svg>
  );
}

/** Receipt with a check mark in a mint circle (review queue empty). */
export function ReceiptDoneArt({ size = 190 }: { size?: number }) {
  const t = useTheme();
  const ink = t.heading;
  return (
    <Svg width={size} height={size} viewBox="0 0 190 190" {...hidden}>
      <Circle cx="95" cy="95" r="88" fill={t.accentTint} />
      <Path d="M58 52a6 6 0 016-6h56a6 6 0 016 6v84l-10-8-10 8-10-8-10 8-10-8-10 8-8-6z" fill={t.card} stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      <Path d="M74 70h40M74 84h34M74 98h22" stroke={t.barSoft} strokeWidth="6" strokeLinecap="round" />
      <Circle cx="128" cy="124" r="22" fill={t.accentFill} stroke={t.card} strokeWidth="4" />
      <Path d="M118 124l7 7 13-14" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d="M140 46l6-8M148 58l10-3M136 36l1-9" stroke={t.accentFill} strokeWidth="3.5" strokeLinecap="round" />
    </Svg>
  );
}

/** Shield with a padlock in a mint circle (share screen header). */
export function ShieldLockArt({ size = 96 }: { size?: number }) {
  const t = useTheme();
  const ink = t.accentFill;
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96" {...hidden}>
      <Circle cx="48" cy="48" r="46" fill={t.accentTint} />
      <Path d="M48 20l24 8v17c0 15-10 25-24 30-14-5-24-15-24-30V28z" stroke={ink} strokeWidth="4" strokeLinejoin="round" fill="none" />
      <Rect x="38" y="44" width="20" height="16" rx="3" stroke={ink} strokeWidth="3.5" fill="none" />
      <Path d="M42 44v-4a6 6 0 0112 0v4" stroke={ink} strokeWidth="3.5" fill="none" />
    </Svg>
  );
}

/** Message card with a padlock (sharing unavailable). */
export function CardLockArt({ size = 200 }: { size?: number }) {
  const t = useTheme();
  const ink = t.accentFill;
  return (
    <Svg width={size} height={size * 0.62} viewBox="0 0 200 124" {...hidden}>
      <Rect x="20" y="22" width="120" height="86" rx="12" fill={t.accentTint} transform="rotate(-6 80 65)" />
      <Rect x="40" y="18" width="120" height="86" rx="12" fill={t.card} stroke={t.barSoft} strokeWidth="4" />
      <Path d="M58 42h70M58 58h54M58 74h38" stroke={t.barSoft} strokeWidth="6" strokeLinecap="round" />
      <Rect x="128" y="74" width="40" height="34" rx="7" fill={t.card} stroke={ink} strokeWidth="4" />
      <Path d="M136 74v-8a12 12 0 0124 0v8M148 88v8" stroke={ink} strokeWidth="4" strokeLinecap="round" fill="none" />
      <Path d="M168 22l6-8M176 36l9-2M162 12l1-8" stroke={ink} strokeWidth="3.5" strokeLinecap="round" />
    </Svg>
  );
}

/** SpendWise mark: a green wallet with its clasp. */
export function BrandMark({ size = 40 }: { size?: number }) {
  const t = useTheme();
  return (
    <Svg width={size} height={size * 0.86} viewBox="0 0 44 38" {...hidden}>
      <Path d="M6 10L30 2a3 3 0 013.8 2L35 9z" fill={t.dark ? '#5FD0A8' : '#13916F'} />
      <Rect x="2" y="9" width="38" height="27" rx="6" fill={t.accentFill} />
      <Rect x="26" y="17" width="16" height="11" rx="4" fill={t.dark ? '#0B5C48' : '#0A5F49'} />
      <Circle cx="32" cy="22.5" r="2.6" fill="#FFFFFF" />
    </Svg>
  );
}

/** Wallet with a coin among leaves (login). */
export function WalletCoinArt({ size = 220 }: { size?: number }) {
  const t = useTheme();
  const wallet = t.accentFill;
  const deep = t.dark ? '#0B5C48' : '#0A6650';
  const leaf = t.dark ? '#3E8F6F' : '#8CC9A8';
  return (
    <Svg width={size} height={size * 0.7} viewBox="0 0 220 154" {...hidden}>
      <Path d="M28 104c-12-34 10-70 52-80 34-8 54 2 74-8 26-12 52 14 46 44-4 22-2 34-14 52-14 20-50 26-90 24-36-2-60-8-68-32z" fill={t.accentTint} />
      <Path d="M30 142c0-6 36-11 80-11s80 5 80 11-36 9-80 9-80-3-80-9z" fill={t.dark ? 'rgba(95,208,168,0.18)' : '#CFE7DA'} />
      {/* leaves */}
      <Path d="M44 128C40 96 44 62 56 38" stroke={leaf} strokeWidth="3" fill="none" strokeLinecap="round" />
      <Path d="M56 38c8 6 9 18 0 24-8-6-8-18 0-24z" fill={leaf} />
      <Path d="M47 70c10-2 18 6 16 16-10 2-18-6-16-16z" fill={leaf} />
      <Path d="M45 82c-10-4-20 2-20 12 10 4 20-2 20-12z" fill={leaf} />
      <Path d="M44 106c-10-2-18 6-16 15 10 2 18-6 16-15z" fill={leaf} />
      {/* wallet */}
      <Rect x="66" y="40" width="96" height="94" rx="12" fill={deep} />
      <Rect x="62" y="48" width="96" height="88" rx="12" fill={wallet} />
      <Rect x="70" y="56" width="80" height="72" rx="8" stroke="rgba(255,255,255,0.35)" strokeWidth="2" strokeDasharray="5 4" fill="none" />
      <Rect x="128" y="76" width="40" height="30" rx="12" fill={deep} />
      <Circle cx="142" cy="91" r="5" fill="#FFFFFF" />
      {/* coin */}
      <Circle cx="168" cy="118" r="23" fill="#E8B21C" />
      <Circle cx="168" cy="118" r="18" fill="#F6C83B" stroke="#E8B21C" strokeWidth="2" />
      <Path d="M174 109c-2-2-4-3-7-3-4 0-6 2-6 5 0 7 13 4 13 11 0 3-3 5-7 5-3 0-6-1-8-3M167 102v32" stroke="#A9740A" strokeWidth="3" strokeLinecap="round" fill="none" />
      {/* sparkle */}
      <Path d="M182 58l3-10M190 66l9-6M192 78l10 0" stroke={wallet} strokeWidth="3.5" strokeLinecap="round" />
    </Svg>
  );
}

/** Google's multi-colour "G", for the Continue with Google button. */
export function GoogleG({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" {...hidden}>
      <Path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <Path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <Path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <Path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </Svg>
  );
}

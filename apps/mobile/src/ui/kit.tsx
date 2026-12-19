import { useRef, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Switch, type LayoutChangeEvent, type ScrollViewInstance, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useScrollToTop } from 'expo-router';
import Svg, { Circle, Path } from 'react-native-svg';
import { countedSpend, type Category } from '@smart-expense/engine';
import { RADIUS, pkr, type, useTheme, type Theme } from './theme';
import { styleFor, type CategoryIcon as CategoryIconData, type CategoryStyle } from './categories';
import type { StoredTransaction } from '../transactions';

export function Icon({ d, size = 20, color, strokeWidth = 2 }: { d: string; size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no">
      <Path d={d} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export const GLYPHS = {
  plus: 'M12 5v14M5 12h14',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM19 11a7 7 0 0 1-14 0M12 18v3',
  chevron: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  close: 'M8 8l8 8M16 8l-8 8',
  warning: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  info: 'M12 8v5M12 16h.01M12 21a9 9 0 100-18 9 9 0 000 18z',
  check: 'M5 12l5 5 9-10',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-3.5-3.5',
  phone: 'M8 2h8a1 1 0 011 1v18a1 1 0 01-1 1H8a1 1 0 01-1-1V3a1 1 0 011-1zM11 18h2',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  forward: 'M4 12h14M12 6l6 6-6 6',
  wallet: 'M3 7h18v12H3zM3 11h18M7 15h3',
  card: 'M3 6h18v12H3zM3 10h18M7 15h4',
  calendar: 'M4 5h16v15H4zM4 9h16M9 3v4M15 3v4',
  trend: 'M3 17l6-6 4 4 8-8',
  bars: 'M6 20v-6M12 20V6M18 20v-9',
  clock: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  backspace: 'M21 5H9l-6 7 6 7h12zM18 9l-6 6M12 9l6 6',
  home: 'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  chart: 'M4 20V11M10 20V5M16 20v-6M21 20H3',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.4 2.6a7 7 0 00-2 1.2l-2.5-1-2 3.4 2.1 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.4-2.6a7 7 0 002-1.2l2.5 1 2-3.4-2.1-1.6c.1-.4.2-.8.2-1.2z',
  trendUp: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  bank: 'M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18',
  chat: 'M4 5h16v11H9l-5 4z',
  web: 'M3 5h18v11H3zM8 20h8M12 16v4',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  info2: 'M12 11v6M12 7h.01M12 21a9 9 0 100-18 9 9 0 000 18z',
  refresh: 'M20 12a8 8 0 11-2.3-5.7M20 4v5h-5',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5',
  people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6M16 4.3a3.5 3.5 0 010 6.4M18 14.4c2.1.8 3.5 2.9 3.5 5.6',
  lock: 'M6 11h12a1 1 0 011 1v8a1 1 0 01-1 1H6a1 1 0 01-1-1v-8a1 1 0 011-1zM8 11V8a4 4 0 018 0v3',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeOff: 'M3 3l18 18M10.6 5.1A10 10 0 0112 5c6.4 0 10 7 10 7a17 17 0 01-3.2 4.1M6.6 6.6A17 17 0 002 12s3.6 7 10 7a9.7 9.7 0 005.4-1.6M9.9 9.9a3 3 0 004.2 4.2',
  logout: 'M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 16l-4-4 4-4M6 12h10',
};

/**
 * Scrollable tab screen with a large title. The status bar always sits on an opaque backdrop,
 * and a compact title bar fades in once the large title has scrolled away.
 */
export function Screen({ title, overline, right, children }: { title: string; overline?: string; right?: ReactNode; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(0)).current;
  // Tapping the active tab again scrolls back to the top (and to the filters on Activity).
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);
  // The large title starts sliding under the status bar at `top`; the compact bar takes over right then,
  // so there is never a half-hidden title with no title bar.
  const top = overline ? 36 : 18;
  const compact = y.interpolate({ inputRange: [top - 8, top + 6], outputRange: [0, 1], extrapolate: 'clamp' });
  const large = y.interpolate({ inputRange: [top - 8, top + 6], outputRange: [1, 0], extrapolate: 'clamp' });
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Animated.ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: insets.top + 18, paddingHorizontal: 16, paddingBottom: 32, gap: 14 }}
        contentInsetAdjustmentBehavior="never"
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: 4, marginBottom: 2 }}>
          <Animated.View style={{ opacity: large }}>
            {overline ? <Text style={{ fontSize: 13, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', color: t.sec }}>{overline}</Text> : null}
            <Text accessibilityRole="header" style={[type.largeTitle, { color: t.heading }]}>{title}</Text>
          </Animated.View>
          {right}
        </View>
        {children}
      </Animated.ScrollView>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: t.bg }} />
      <Animated.View
        pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 48, paddingTop: insets.top, opacity: compact,
          alignItems: 'center', justifyContent: 'center', backgroundColor: t.topBar, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border,
          // A raised bar, so content clearly passes *under* it instead of looking cut in half.
          elevation: 4, shadowColor: '#000', shadowOpacity: t.dark ? 0.4 : 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
        }}
      >
        <Text style={{ fontSize: 17, fontWeight: '600', color: t.heading }}>{title}</Text>
      </Animated.View>
    </View>
  );
}

export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const t = useTheme();
  return (
    <View style={[{ backgroundColor: t.card, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge, overflow: 'hidden' }, padded && { padding: 16 }, style]}>
      {children}
    </View>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4, marginTop: 6, marginBottom: -4 }}>
      <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '600', color: t.heading }}>{children}</Text>
      {action}
    </View>
  );
}

export function TextButton({ label, onPress, color, bold, icon }: { label: string; onPress: () => void; color?: string; bold?: boolean; icon?: string }) {
  const t = useTheme();
  const fg = color ?? t.accent;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.5 : 1 })}
    >
      {icon ? <Icon d={icon} size={22} color={fg} strokeWidth={2.2} /> : null}
      {label ? <Text style={[type.body, { color: fg, fontWeight: bold ? '700' : '600' }]}>{label}</Text> : null}
    </Pressable>
  );
}

/** Icon-only header button (e.g. back chevron), 44pt target. */
export function IconButton({ icon, label, onPress, color }: { icon: string; label: string; onPress: () => void; color?: string }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8}
      style={({ pressed }) => ({ width: 44, height: 44, justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
      <Icon d={icon} size={26} color={color ?? t.accent} strokeWidth={2.4} />
    </Pressable>
  );
}

type ButtonKind = 'primary' | 'outline' | 'tinted' | 'plain' | 'danger' | 'destructive';

export function CapsuleButton({ label, onPress, kind = 'primary', disabled, icon }: {
  label: string; onPress: () => void; kind?: ButtonKind; disabled?: boolean; icon?: string;
}) {
  const t = useTheme();
  const look: Record<ButtonKind, { bg: string; fg: string; border?: string }> = {
    primary: { bg: t.accentFill, fg: '#FFFFFF' },
    outline: { bg: 'transparent', fg: t.accent, border: t.accentFill },
    tinted: { bg: t.accentTint, fg: t.accent },
    plain: { bg: 'transparent', fg: t.sec },
    danger: { bg: t.dangerBg, fg: t.danger },
    destructive: { bg: t.danger, fg: t.dark ? '#1A0B0D' : '#FFFFFF' },
  };
  // Disabled keeps readable (4.5:1) text; the grey fill is what says "not yet".
  const l = disabled && kind !== 'plain' ? { bg: t.fill, fg: t.sec, border: undefined } : look[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: kind === 'plain' ? 44 : 54, borderRadius: RADIUS.pill, backgroundColor: l.bg, alignItems: 'center', justifyContent: 'center',
        flexDirection: 'row', gap: 8, borderWidth: l.border ? 1.5 : 0, borderColor: l.border,
        opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      {icon ? <Icon d={icon} size={20} color={l.fg} strokeWidth={2.2} /> : null}
      <Text style={{ color: l.fg, fontSize: kind === 'plain' ? 16 : 17, fontWeight: kind === 'plain' ? '500' : '600', textAlign: 'center' }} maxFontSizeMultiplier={1.8}>{label}</Text>
    </Pressable>
  );
}

/** A category's glyph: the supplied filled icon, or a stroke arrow for Income and Transfers. */
export function CategoryIcon({ icon, size, color }: { icon: CategoryIconData; size: number; color: string }) {
  if (!icon.filled) return <Icon d={icon.d} size={size} color={color} strokeWidth={2.6} />;
  return (
    <Svg width={size} height={size} viewBox={icon.box} accessibilityElementsHidden importantForAccessibility="no">
      <Path d={icon.d} fill={color} fillRule="evenodd" />
    </Svg>
  );
}

/** A category's tile, the same on every screen: its own tint with its own glyph. `wide` is the picker's shape. */
export function CategoryTile({ s, size = 40, wide }: { s: CategoryStyle; size?: number; wide?: boolean }) {
  const t = useTheme();
  const fg = categoryFg(s, t);
  const h = size;
  const w = wide ? Math.round(size * 1.4) : size;
  return (
    <View style={{ width: w, height: h, borderRadius: h * 0.3, backgroundColor: t.dark ? fg.replace('hsl(', 'hsla(').replace(')', ', 0.16)') : s.bg, alignItems: 'center', justifyContent: 'center' }}>
      <CategoryIcon icon={s.icon} size={Math.round(h * 0.62)} color={fg} />
    </View>
  );
}

/** Rounded-square tinted icon tile: the one icon container used across the app. */
export function IconTile({ d, fg, bg, size = 40 }: { d: string; fg: string; bg: string; size?: number }) {
  const t = useTheme();
  // Pastel tiles glare on dark cards, so dark mode tints the tile with its own icon colour instead:
  // each category keeps a coloured tile you can scan by.
  const tile = t.dark && bg.startsWith('#') && fg.startsWith('#') ? withAlpha(fg, 0.16) : bg;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: tile, alignItems: 'center', justifyContent: 'center' }}>
      <Icon d={d} size={Math.round(size * 0.52)} color={fg} />
    </View>
  );
}

/**
 * Status or action. A status ("On", "Connected") is plain text with a tick, so it never looks
 * pressable; only an action ("Connect", "Allow") is a solid pill.
 */
export function Pill({ label, tone = 'neutral' }: { label: string; tone?: 'on' | 'neutral' | 'action' }) {
  const t = useTheme();
  if (tone !== 'action') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 }}>
        {tone === 'on' ? <Icon d={GLYPHS.check} size={16} color={t.accent} strokeWidth={2.6} /> : null}
        <Text style={{ fontSize: 15, fontWeight: tone === 'on' ? '600' : '500', color: tone === 'on' ? t.accent : t.sec }}>{label}</Text>
      </View>
    );
  }
  const look = { on: [t.accentTint, t.accent], neutral: [t.fill, t.sec], action: [t.accentFill, '#FFFFFF'] }[tone];
  return (
    <View style={{ paddingHorizontal: 14, minHeight: 32, minWidth: 64, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: look[0] }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: look[1] }}>{label}</Text>
    </View>
  );
}

/** Segmented control; the selected segment is a raised neutral thumb. One style app-wide. */
export function Segmented<K extends string>({ options, value, onChange, label }: {
  options: [K, string][]; value: K; onChange: (k: K) => void; label: string;
}) {
  const t = useTheme();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: 'row', gap: 4, padding: 3, borderRadius: RADIUS.control + 3, backgroundColor: t.fill }}>
      {options.map(([k, text]) => {
        const on = k === value;
        return (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(k)}
            style={[
              { flex: 1, minHeight: 36, borderRadius: RADIUS.control - 2, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.thumb : 'transparent' },
              on && { elevation: 2, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
            ]}
          >
            <Text style={{ fontSize: 15, fontWeight: on ? '600' : '500', color: on ? t.heading : t.sec }}>{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Progress ring (spent vs safe-to-spend). */
export function Ring({ pct, color, track, size = 88, stroke = 9, children }: {
  pct: number; color: string; track: string; size?: number; stroke?: number; children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no">
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${(circ * clamped) / 100} ${circ}`} rotation={-90} origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      {children}
    </View>
  );
}

/** Spending is the default, so only money in gets a sign. */
export function amountText(tx: Pick<StoredTransaction, 'direction' | 'amount'>): string {
  return `${tx.direction === 'credit' ? '+' : ''}${pkr(tx.amount)}`;
}

/** Merchant for display: SMS senders often shout ("CITY MART"), so all-caps names are title-cased. */
export function displayName(tx: Pick<StoredTransaction, 'merchant' | 'category'>): string {
  const n = tx.merchant ?? styleFor(tx.category).short;
  return /[a-z]/.test(n) || n.length <= 4 ? n : n.toLowerCase().replace(/(^|[\s&(/-])(\w)/g, (_, a, b) => a + b.toUpperCase());
}

/** #RRGGBB with an alpha, as rgba(). */
function withAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** The same hue as a #RRGGBB colour, at a set saturation (at least) and lightness. */
function retone(hex: string, minSat: number, light: number): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l0 = (max + min) / 2;
  const s0 = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  // Greys (like Other) stay grey; colours get enough saturation to read as themselves.
  const sat = s0 < 0.12 ? s0 : Math.max(s0, minSat);
  return `hsl(${Math.round(h * 60)}, ${Math.round(sat * 100)}%, ${Math.round(light * 100)}%)`;
}

/** Category icon colour. The supplied colours are deep; dark mode keeps each hue but makes it bright enough to read. */
export function categoryFg(s: CategoryStyle, t: Theme): string {
  return t.dark ? retone(s.fg, 0.6, 0.7) : s.fg;
}

/** How a transfer between own accounts shows in lists: the move isn't counted, its fee/tax is. */
export function transferNote(tx: Pick<StoredTransaction, 'direction' | 'amount' | 'isTransfer' | 'breakdown'> & { category?: string }, short = false): string {
  // Udhaar (lent / borrowed and repayments): a balance with a person, never spending or income.
  if (tx.category === 'Lent' || tx.category === 'Borrowed') return short ? 'Udhaar' : 'Udhaar, not counted';
  const fee = countedSpend(tx);
  if (fee > 0) return `Transfer · ${pkr(fee)} fee${short ? '' : ' counted'}`;
  return short ? 'Transfer' : 'Transfer, not counted';
}

export function sourceLabel(tx: Pick<StoredTransaction, 'source' | 'parsedBy'>): string {
  if (tx.parsedBy === 'user-fix') return 'From alert';
  if (tx.source === 'manual') return 'Added by you';
  if (tx.source === 'email') return 'Gmail';
  return 'SMS / app alert';
}

export function TxRow({ tx, subtitle, onPress, last }: { tx: StoredTransaction; subtitle: string; onPress: () => void; last?: boolean }) {
  const t = useTheme();
  const s = styleFor(tx.category);
  const color = tx.direction === 'credit' ? t.income : tx.isTransfer ? t.sec : t.label;
  const name = displayName(tx);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${amountText(tx)}, ${subtitle}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 10, paddingHorizontal: 14,
        backgroundColor: pressed ? t.fill : 'transparent',
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: t.sep,
      })}
    >
      <CategoryTile s={s} size={42} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: t.label }}>{name}</Text>
        <Text numberOfLines={1} style={[type.footnote, { color: t.sec }]}>{subtitle}</Text>
      </View>
      <Text style={{ fontSize: 16, fontWeight: '600', color }}>{amountText(tx)}</Text>
    </Pressable>
  );
}

/** Sheet top bar: leading action, centred title, trailing action. */
export function SheetHeader({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12, minHeight: 56 }}>
      <View style={{ minWidth: 72, alignItems: 'flex-start' }}>{left}</View>
      <Text accessibilityRole="header" numberOfLines={1} style={{ fontSize: 17, fontWeight: '600', color: t.heading, flexShrink: 1 }}>{title}</Text>
      <View style={{ minWidth: 72, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

export function EmptyState({ title, body, art }: { title: string; body: string; art?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24, gap: 8 }}>
      {art ? <View style={{ marginBottom: 16 }}>{art}</View> : null}
      <Text accessibilityRole="header" style={{ fontSize: art ? 24 : 17, fontWeight: art ? '700' : '600', color: t.heading, textAlign: 'center' }}>{title}</Text>
      <Text style={[type.subhead, { color: t.sec, textAlign: 'center', lineHeight: 22 }]}>{body}</Text>
    </View>
  );
}

/** Four-column category picker that fits all categories without scrolling (Add, transaction details). */
export function CategoryGrid({ categories, value, onChange, compact }: { categories: Category[]; value: string; onChange: (c: Category) => void; compact?: boolean }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - 32 - 3 * 8) / 4);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {categories.map(c => {
        const s = styleFor(c);
        const on = c === value;
        return (
          <Pressable
            key={c} accessibilityRole="button" accessibilityLabel={c} accessibilityState={{ selected: on }} onPress={() => onChange(c)}
            style={({ pressed }) => ({
              width: tile, minHeight: compact ? 60 : 68, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 4, paddingHorizontal: 4, borderRadius: RADIUS.control,
              borderWidth: on ? 2 : 1, borderColor: on ? t.accentFill : t.border,
              backgroundColor: pressed ? t.fill : t.card,
            })}
          >
            <CategoryTile s={s} size={compact ? 30 : 34} wide />
            <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={{ fontSize: 12, fontWeight: on ? '600' : '500', color: on ? t.accent : t.label }}>{s.short}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One-row, horizontally scrolling chip picker. The selected chip is tinted and outlined, not solid green. */
export function CategoryChips({ categories, value, onChange, disabled }: { categories: Category[]; value: string; onChange: (c: Category) => void; disabled?: boolean }) {
  const t = useTheme();
  const reveal = useRevealSelected();
  return (
    <ScrollView ref={reveal.ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16, flexGrow: 0 }}>
      {categories.map(c => {
        const s = styleFor(c);
        const on = c === value;
        return (
          <Pressable
            key={c} onLayout={on ? reveal.onLayout : undefined} disabled={disabled} accessibilityRole="button" accessibilityLabel={s.short} accessibilityState={{ selected: on, disabled: !!disabled }} onPress={() => onChange(c)}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: RADIUS.pill,
              ...chipLook(t, on, pressed),
            })}
          >
            <CategoryIcon icon={s.icon} size={18} color={categoryFg(s, t)} />
            <Text style={{ fontSize: 15, fontWeight: on ? '600' : '500', color: on ? t.accent : t.label }}>{s.short}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** For a horizontal chip row: scrolls once so the initially selected chip is in view. */
export function useRevealSelected() {
  const ref = useRef<ScrollViewInstance>(null);
  const done = useRef(false);
  const onLayout = (e: LayoutChangeEvent) => {
    if (done.current) return;
    done.current = true;
    // Only when the chip starts past the first screen-width-ish of the row.
    if (e.nativeEvent.layout.x > 220) ref.current?.scrollTo({ x: e.nativeEvent.layout.x - 48, animated: false });
  };
  return { ref, onLayout };
}

/** Shared look for selectable chips (categories, dates). */
export function chipLook(t: Theme, on: boolean, pressed: boolean) {
  return {
    backgroundColor: on ? t.accentTint : pressed ? t.border : t.fill,
    borderWidth: 1.5, borderColor: on ? t.accentFill : 'transparent',
  };
}

/** App switch: a dark thumb when off, so the off state is visible on a white card. */
export function AppSwitch({ value, onValueChange, label }: { value: boolean; onValueChange: (v: boolean) => void; label: string }) {
  const t = useTheme();
  return (
    <Switch
      accessibilityLabel={label} value={value} onValueChange={onValueChange}
      trackColor={{ true: t.switchOn, false: t.switchOff }} thumbColor={value ? '#FFFFFF' : t.switchThumbOff} ios_backgroundColor={t.switchOff}
    />
  );
}

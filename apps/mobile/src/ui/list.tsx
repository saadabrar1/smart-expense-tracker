import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { GLYPHS, Icon, IconTile, Pill } from './kit';
import { RADIUS, overline, type, useTheme } from './theme';

/** Grouped list pieces shared by Settings and the personal screens (budgets, goals, customise). */

export function Group({ title, footer, children }: { title: string; footer?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={[overline, { color: t.sec, paddingHorizontal: 6, marginTop: 6 }]}>{title}</Text>
      <View style={{ backgroundColor: t.card, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge, overflow: 'hidden' }}>{children}</View>
      {footer ? <Text style={[type.footnote, { color: t.sec, paddingHorizontal: 6, lineHeight: 19 }]}>{footer}</Text> : null}
    </View>
  );
}

export function Row({ icon, fg, bg, label, sub, right, onPress, last, destructive }: {
  icon: string; fg: string; bg: string; label: string; sub?: string; right?: ReactNode; onPress?: () => void; last?: boolean; destructive?: boolean;
}) {
  const t = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 8, paddingHorizontal: 14, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: t.sep }}>
      <IconTile d={icon} fg={fg} bg={bg} size={40} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, fontWeight: '500', color: destructive ? t.danger : t.label }}>{label}</Text>
        {sub ? <Text style={[type.footnote, { color: t.sec, lineHeight: 18 }]}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ backgroundColor: pressed ? t.fill : 'transparent' })}>
      {body}
    </Pressable>
  );
}

export function Chevron() {
  const t = useTheme();
  return <Icon d={GLYPHS.chevron} size={16} color={t.sec} strokeWidth={2.4} />;
}

/** A source's state. A status ("On") is text plus a chevron to its settings; an action ("Connect") is a solid pill. */
export function Value({ text, pill }: { text: string; pill: 'on' | 'neutral' | 'action' }) {
  if (pill === 'action') return <Pill label={text} tone="action" />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Pill label={text} tone={pill} />
      <Chevron />
    </View>
  );
}

/** Number field that saves on blur; empty means "not set". A filled, borderless field like search, so it never reads as a button. */
export function NumberField({ value, placeholder, onSave, label, max, prefix }: { value: number | null; placeholder: string; onSave: (n: number | null) => void; label: string; max?: number; prefix?: string }) {
  const t = useTheme();
  const [text, setText] = useState(value != null ? String(value) : '');
  useEffect(() => setText(value != null ? String(value) : ''), [value]);
  const commit = () => {
    const n = text.trim() ? Number(text.replace(/[^0-9.]/g, '')) : null;
    if (n != null && (!Number.isFinite(n) || n < 0 || (max != null && n > max))) {
      setText(value != null ? String(value) : '');
      return;
    }
    onSave(n);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, width: 120, minHeight: 40, paddingHorizontal: 12, borderRadius: RADIUS.control, backgroundColor: t.fill }}>
      {prefix && text ? <Text style={{ fontSize: 16, color: t.sec }}>{prefix}</Text> : null}
      <TextInput
        accessibilityLabel={label} value={text} onChangeText={setText} onEndEditing={commit} onSubmitEditing={commit}
        placeholder={placeholder} placeholderTextColor={t.sec} keyboardType="number-pad" returnKeyType="done"
        style={{ flex: 1, minHeight: 40, textAlign: 'right', fontSize: 16, fontWeight: '500', color: t.label, paddingVertical: 0 }}
      />
    </View>
  );
}


/** Thin progress bar for a budget or goal. `share` can pass 1 (over budget): the bar stays full. */
export function ProgressBar({ share, color, label }: { share: number; color: string; label: string }) {
  const t = useTheme();
  const pct = Math.round(Math.max(0, Math.min(1, share)) * 100);
  return (
    <View
      accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ height: 6, borderRadius: 3, backgroundColor: t.fill, overflow: 'hidden' }}
    >
      <View style={{ width: `${pct}%`, height: 6, borderRadius: 3, backgroundColor: color }} />
    </View>
  );
}

/** Colour for a budget's state: green while fine, amber when close or on pace to go over, red when over. */
export function budgetColor(state: 'ok' | 'pace' | 'near' | 'over', t: ReturnType<typeof useTheme>): string {
  return state === 'over' ? t.danger : state === 'ok' ? t.accentFill : t.warn;
}

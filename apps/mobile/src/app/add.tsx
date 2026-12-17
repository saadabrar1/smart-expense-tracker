import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Category, Direction } from '@smart-expense/engine';
import { useAppData } from '../data/AppData';
import { CapsuleButton, CategoryChips, CategoryGrid, GLYPHS, Icon, Segmented, SheetHeader, TextButton, chipLook, useRevealSelected } from '../ui/kit';
import { PICKER_CATEGORIES } from '../ui/categories';
import { pickerOrder } from '../personal';
import { RADIUS, overline, useTheme } from '../ui/theme';
import { validateFix } from '../review/review';
import { pressKey } from '../keypad';
import { dayLabel, startOfDay } from '../insights';
import { markVoiceEditSaved } from '../voiceEdits';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'] as const;
const DAY = 86_400_000;
/** Days offered once "Earlier" is opened. */
const MAX_DAYS_BACK = 60;
const EDIT_CATEGORIES: Category[] = [...PICKER_CATEGORIES, 'Transfers'];

/** Whole days between `d` and today (0 = today). */
const daysAgo = (d: Date, now: Date) => Math.round((startOfDay(now).getTime() - startOfDay(d).getTime()) / DAY);

export default function AddExpense() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  // merchant/category/days: a voice entry the user chose to edit before saving.
  const params = useLocalSearchParams<{ alert?: string; amount?: string; direction?: Direction; edit?: string; merchant?: string; category?: Category; days?: string; voiceItem?: string }>();
  const { txs, settings, addTransaction, updateTransaction, showToast } = useAppData();
  const editing = params.edit ? txs.find(x => x.key === params.edit) : undefined;
  // The user's own most-used categories first; ones they hid are left out.
  const ordered = (selected?: string) => pickerOrder(editing ? EDIT_CATEGORIES : PICKER_CATEGORIES, txs, settings.hiddenCategories, new Date(), selected);
  const now = new Date();

  const [amount, setAmount] = useState(editing ? String(editing.amount) : params.amount ?? '');
  const [direction, setDirection] = useState<Direction>(editing?.direction ?? params.direction ?? 'debit');
  const [merchant, setMerchant] = useState(editing?.merchant ?? params.merchant ?? '');
  const [category, setCategory] = useState<Category>((editing?.category as Category) ?? params.category ?? (params.alert ? 'Other' : ordered()[0]));
  const [offset, setOffset] = useState(editing ? daysAgo(new Date(editing.occurredAt), now) : Number(params.days) || 0);
  const [saving, setSaving] = useState(false);
  const [earlier, setEarlier] = useState(false);
  const revealDate = useRevealSelected();

  const value = amount ? Number(amount.replace(/\.$/, '')) : null;
  const valid = validateFix({ amount: value, merchant }) == null;
  const display = amount
    ? `Rs ${Number(amount.replace(/\.$/, '') || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}${amount.endsWith('.') ? '.' : ''}`
    : 'Rs 0';

  // The last week; "Earlier" opens the last two months. Editing something older adds its own day.
  const offsets = Array.from({ length: earlier ? MAX_DAYS_BACK + 1 : 7 }, (_, i) => i);
  if (!offsets.includes(offset)) offsets.push(offset);
  const occurredAt = () => {
    const base = editing ? new Date(editing.occurredAt) : now;
    const d = new Date(startOfDay(now).getTime() - offset * DAY);
    d.setHours(base.getHours(), base.getMinutes(), 0, 0);
    return d;
  };

  const save = async () => {
    if (!valid || saving || value == null) return;
    setSaving(true);
    try {
      if (editing) {
        await updateTransaction(editing.key, { amount: value, direction, merchant, category, occurredAt: occurredAt() });
        showToast('Changes saved');
      } else {
        await addTransaction({ amount: value, direction, merchant, category, fromAlertId: params.alert, occurredAt: offset ? occurredAt() : undefined });
        showToast(`Added ${display}`);
        if (params.voiceItem) markVoiceEditSaved(params.voiceItem);
      }
      router.back();
    } finally {
      setSaving(false);
    }
  };

  const fromAlert = !!params.alert;
  const noun = direction === 'credit' ? 'income' : 'expense';
  const title = editing ? 'Edit transaction' : fromAlert ? 'Add from alert' : `Add ${noun}`;

  return (
    <View style={{ flex: 1, backgroundColor: t.sheet }}>
      <SheetHeader title={title} left={<TextButton label="Cancel" onPress={() => router.back()} />}
        right={editing || fromAlert ? undefined : <TextButton label="Paste SMS" onPress={() => router.replace('/paste')} />} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8, gap: 12 }} keyboardShouldPersistTaps="handled">
        {fromAlert ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 14, borderRadius: RADIUS.control, backgroundColor: t.accentTint }}>
            <Icon d={GLYPHS.bank} size={20} color={t.accent} />
            <Text style={{ fontSize: 16, fontWeight: '600', color: t.heading }}>From bank alert</Text>
          </View>
        ) : null}
        <Text
          accessibilityLabel={`Amount ${display}`} accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1} maxFontSizeMultiplier={1.2}
          style={{ textAlign: 'center', fontSize: 44, fontWeight: '700', letterSpacing: -0.5, color: amount ? t.heading : t.sec, paddingVertical: 2 }}
        >{display}</Text>
        <Segmented<Direction> label="Direction" value={direction} onChange={setDirection} options={[['debit', 'Money out'], ['credit', 'Money in']]} />
        <Text accessibilityRole="header" style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4 }]}>Merchant or note</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingLeft: 14, paddingRight: 6, borderRadius: RADIUS.control, backgroundColor: t.fill }}>
          <TextInput
            accessibilityLabel="Merchant or note" value={merchant} onChangeText={setMerchant} placeholder="e.g. Chai dhaba"
            placeholderTextColor={t.sec} returnKeyType="done"
            style={{ flex: 1, minHeight: 44, fontSize: 17, color: t.label }}
          />
          {merchant ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear merchant" onPress={() => setMerchant('')} hitSlop={6}
              style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.ter, alignItems: 'center', justifyContent: 'center' }}>
                <Icon d={GLYPHS.close} size={14} color={t.card} strokeWidth={2.6} />
              </View>
            </Pressable>
          ) : null}
        </View>

        <Text accessibilityRole="header" style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4 }]}>Category</Text>
        {/* All categories at once (no hunting in a sideways row). Money in is always Income. */}
        {direction === 'debit'
          ? <CategoryGrid compact categories={ordered(category)} value={category} onChange={setCategory} />
          : <CategoryChips categories={['Income']} value="Income" onChange={() => undefined} disabled />}

        <Text accessibilityRole="header" style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4 }]}>Date</Text>
        <ScrollView ref={revealDate.ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16, flexGrow: 0 }}>
          {offsets.map(o => {
            const on = o === offset;
            return (
              <Pressable key={o} onLayout={on ? revealDate.onLayout : undefined} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setOffset(o)}
                style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 14, borderRadius: RADIUS.pill, justifyContent: 'center', ...chipLook(t, on, pressed) })}>
                <Text style={{ fontSize: 15, fontWeight: on ? '600' : '500', color: on ? t.accent : t.label }}>{dayLabel(new Date(startOfDay(now).getTime() - o * DAY), now)}</Text>
              </Pressable>
            );
          })}
          {!earlier ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Show earlier dates" onPress={() => setEarlier(true)}
              style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 14, borderRadius: RADIUS.pill, flexDirection: 'row', alignItems: 'center', gap: 4, ...chipLook(t, false, pressed) })}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: t.accent }}>Earlier</Text>
              <Icon d={GLYPHS.chevron} size={14} color={t.accent} strokeWidth={2.6} />
            </Pressable>
          ) : null}
        </ScrollView>
      </ScrollView>
      <View style={{ gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 10, backgroundColor: t.sheet }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
          {KEYS.map(k => (
            <Pressable
              key={k} accessibilityRole="button" accessibilityLabel={k === 'del' ? 'Delete digit' : k === '.' ? 'Decimal point' : k}
              onPress={() => setAmount(a => pressKey(a, k))}
              style={({ pressed }) => ({
                width: '31.9%', minHeight: 50, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center',
                backgroundColor: pressed ? t.fill : t.key,
              })}
            >
              {k === 'del' ? <Icon d={GLYPHS.backspace} size={24} color={t.label} /> : <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 24, fontWeight: '500', color: t.label }}>{k}</Text>}
            </Pressable>
          ))}
        </View>
        <CapsuleButton label={editing ? 'Save changes' : fromAlert ? 'Save transaction' : `Save ${noun}`} onPress={save} disabled={!valid || saving} />
      </View>
    </View>
  );
}

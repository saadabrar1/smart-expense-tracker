import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayId, type UdhaarEntry, type UdhaarKind } from '@smart-expense/engine';
import { useAppData } from '../data/AppData';
import { CapsuleButton, GLYPHS, Icon, Segmented, SheetHeader, TextButton, chipLook } from '../ui/kit';
import { RADIUS, overline, pkr, useTheme } from '../ui/theme';
import { pressKey } from '../keypad';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'] as const;
const DAY = 86_400_000;

const KIND_TITLE: Record<UdhaarKind, string> = {
  lent: 'Money you lent',
  borrowed: 'Money you borrowed',
  'repaid-to-me': 'They paid you back',
  'repaid-by-me': 'You paid back',
};

/** Due-date choices: none, or a few common spans from today. */
function dueChoices(now: Date): [string, string | null][] {
  const at = (days: number) => dayId(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  const inMonth = dayId(new Date(now.getFullYear(), now.getMonth() + 1, now.getDate()));
  return [['No date', null], ['Tomorrow', at(1)], ['In a week', at(7)], ['In 2 weeks', at(14)], ['In a month', inMonth]];
}

const prettyDay = (id: string) =>
  new Date(`${id}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Add udhaar: lent / borrowed (with an optional due date), or a repayment. Opened from People,
 * a person's page, voice entry (pre-filled), or a bank transaction ("Record as udhaar").
 */
export default function AddUdhaar() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ person?: string; kind?: UdhaarKind; amount?: string; dueOn?: string; txKey?: string; source?: UdhaarEntry['source']; days?: string }>();
  const { txs, people, addUdhaar, showToast } = useAppData();
  const tx = params.txKey ? txs.find(x => x.key === params.txKey) : undefined;
  const now = new Date();

  // Which choices make sense: a bank transaction already says which way the money went.
  const kinds: [UdhaarKind, string][] = tx
    ? tx.direction === 'debit' ? [['lent', 'I lent it'], ['repaid-by-me', 'I paid back']] : [['borrowed', 'I borrowed it'], ['repaid-to-me', 'They paid me back']]
    : params.kind === 'repaid-to-me' || params.kind === 'repaid-by-me'
      ? [['repaid-to-me', 'They paid back'], ['repaid-by-me', 'I paid back']]
      : [['lent', 'I lent'], ['borrowed', 'I borrowed']];
  const [kind, setKind] = useState<UdhaarKind>(params.kind && kinds.some(k => k[0] === params.kind) ? params.kind : kinds[0][0]);
  const [person, setPerson] = useState(params.person ?? tx?.merchant ?? '');
  const [amount, setAmount] = useState(params.amount ?? (tx ? String(tx.amount) : ''));
  const [dueOn, setDueOn] = useState<string | null>(params.dueOn || null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const value = amount ? Number(amount.replace(/\.$/, '')) : null;
  const valid = value != null && value > 0 && value <= 100_000_000 && person.trim().length > 0;
  const display = amount ? `Rs ${Number(amount.replace(/\.$/, '') || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}${amount.endsWith('.') ? '.' : ''}` : 'Rs 0';
  const hasDue = kind === 'lent' || kind === 'borrowed';
  const choices = dueChoices(now);
  if (dueOn && !choices.some(c => c[1] === dueOn)) choices.push([prettyDay(dueOn), dueOn]);
  // Existing people first, so the same person isn't typed twice with another spelling.
  const suggestions = people.filter(p => !person.trim() || p.name.toLowerCase().includes(person.trim().toLowerCase())).slice(0, 6);
  const daysAgo = Number(params.days) || 0;

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    try {
      const date = daysAgo ? new Date(now.getTime() - daysAgo * DAY) : undefined;
      await addUdhaar({ person, kind, amount: value!, dueOn: hasDue ? dueOn : null, note, date, source: tx ? 'bank' : params.source ?? 'manual', txKey: tx?.key ?? null });
      showToast(`${KIND_TITLE[kind]}: ${pkr(value!)} · ${person.trim()}`);
      router.back();
    } finally {
      setSaving(false);
    }
  };

  const label = (text: string) => <Text accessibilityRole="header" style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4 }]}>{text}</Text>;

  return (
    <View style={{ flex: 1, backgroundColor: t.sheet }}>
      <SheetHeader title={tx ? 'Record as udhaar' : 'Add udhaar'} left={<TextButton label="Cancel" onPress={() => router.back()} />} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8, gap: 12 }} keyboardShouldPersistTaps="handled">
        {tx ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 14, borderRadius: RADIUS.control, backgroundColor: t.accentTint }}>
            <Icon d={GLYPHS.bank} size={20} color={t.accent} />
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: t.heading }}>From your bank: {tx.direction === 'debit' ? 'money sent' : 'money received'}</Text>
          </View>
        ) : null}
        <Text accessibilityLabel={`Amount ${display}`} accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1} maxFontSizeMultiplier={1.2}
          style={{ textAlign: 'center', fontSize: 44, fontWeight: '700', letterSpacing: -0.5, color: amount ? t.heading : t.sec, paddingVertical: 2 }}>{display}</Text>
        <Segmented<UdhaarKind> label="What happened" value={kind} onChange={setKind} options={kinds} />

        {label('Person')}
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: 14, borderRadius: RADIUS.control, backgroundColor: t.fill }}>
          <Icon d={GLYPHS.user} size={18} color={t.sec} />
          <TextInput accessibilityLabel="Person's name" value={person} onChangeText={setPerson} placeholder="e.g. Ali"
            placeholderTextColor={t.sec} returnKeyType="done" autoCapitalize="words"
            style={{ flex: 1, minHeight: 44, fontSize: 17, color: t.label, marginLeft: 8 }} />
        </View>
        {suggestions.length && !tx ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {suggestions.map(p => {
              const on = p.name === person;
              return (
                <Pressable key={p.key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setPerson(p.name)}
                  style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 12, borderRadius: RADIUS.pill, justifyContent: 'center', ...chipLook(t, on, pressed) })}>
                  <Text style={{ fontSize: 15, fontWeight: on ? '600' : '500', color: on ? t.accent : t.label }}>{p.name}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {hasDue ? (
          <>
            {label(kind === 'lent' ? 'They will pay back by' : 'You will pay back by')}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16, flexGrow: 0 }}>
              {choices.map(([text, id]) => {
                const on = id === dueOn;
                return (
                  <Pressable key={text} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setDueOn(id)}
                    style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 14, borderRadius: RADIUS.pill, justifyContent: 'center', ...chipLook(t, on, pressed) })}>
                    <Text style={{ fontSize: 15, fontWeight: on ? '600' : '500', color: on ? t.accent : t.label }}>{text}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {dueOn ? <Text style={{ fontSize: 13, color: t.sec, paddingHorizontal: 4 }}>Due {prettyDay(dueOn)}. You'll get a reminder.</Text> : null}
          </>
        ) : null}

        {label('Note (optional)')}
        <TextInput accessibilityLabel="Note" value={note} onChangeText={setNote} placeholder="e.g. for the bike repair" placeholderTextColor={t.sec}
          style={{ minHeight: 46, paddingHorizontal: 14, borderRadius: RADIUS.control, backgroundColor: t.fill, fontSize: 17, color: t.label }} />
        <Text style={{ fontSize: 13, lineHeight: 18, color: t.sec, paddingHorizontal: 4 }}>
          Udhaar is never counted as spending or income. Repayments you owe before payday are kept out of "Safe to spend".
        </Text>
      </ScrollView>
      <View style={{ gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 10, backgroundColor: t.sheet }}>
        {tx ? null : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
            {KEYS.map(k => (
              <Pressable key={k} accessibilityRole="button" accessibilityLabel={k === 'del' ? 'Delete digit' : k === '.' ? 'Decimal point' : k}
                onPress={() => setAmount(a => pressKey(a, k))}
                style={({ pressed }) => ({ width: '31.9%', minHeight: 46, borderRadius: RADIUS.control, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.fill : t.key })}>
                {k === 'del' ? <Icon d={GLYPHS.backspace} size={24} color={t.label} /> : <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 24, fontWeight: '500', color: t.label }}>{k}</Text>}
              </Pressable>
            ))}
          </View>
        )}
        <CapsuleButton label="Save udhaar" onPress={save} disabled={!valid || saving} />
      </View>
    </View>
  );
}

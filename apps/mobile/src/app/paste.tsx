import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CapsuleButton, SheetHeader, TextButton } from '../ui/kit';
import { RADIUS, type, useTheme } from '../ui/theme';
import { readPastedMessage } from '../paste';

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

const WHY: Record<string, string> = {
  empty: 'Paste a bank SMS or wallet alert first.',
  otp: "That looks like a one-time code, not a payment. Codes aren't recorded.",
  'no-amount': "There's no amount in Rs or PKR in that message.",
  'not-a-payment': "That message doesn't look like a payment. You can add it yourself instead.",
};

/** Paste a bank message → the Add screen, filled in for the user to check and save. */
export default function PasteScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const read = () => {
    const now = new Date();
    const r = readPastedMessage(text, now);
    if (!r.ok) { setError(WHY[r.reason]); return; }
    // The Add screen offers up to 60 days back.
    const days = Math.min(60, Math.max(0, Math.round((startOfDay(now) - startOfDay(r.occurredAt)) / DAY)));
    router.replace({
      pathname: '/add',
      params: { amount: String(r.amount), direction: r.direction, merchant: r.merchant, category: r.category, days: String(days) },
    });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.sheet }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SheetHeader title="Paste bank message" left={<TextButton label="Cancel" onPress={() => router.back()} />} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingBottom: insets.bottom + 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Text style={[type.subhead, { color: t.sec, lineHeight: 21, paddingHorizontal: 4 }]}>
          Copy a bank SMS or wallet alert, paste it here, and SpendWise fills in the amount, merchant and date. The message is read on this phone and not saved.
        </Text>
        <TextInput
          accessibilityLabel="Bank message" value={text} onChangeText={v => { setText(v); setError(null); }}
          placeholder="Long-press here and tap Paste" placeholderTextColor={t.sec} multiline autoFocus textAlignVertical="top"
          style={{ minHeight: 160, padding: 14, borderRadius: RADIUS.control, backgroundColor: t.fill, fontSize: 16, lineHeight: 22, color: t.label }}
        />
        {error ? <Text accessibilityLiveRegion="polite" style={[type.subhead, { color: t.danger, paddingHorizontal: 4 }]}>{error}</Text> : null}
        <View style={{ marginTop: 'auto' }}>
          <CapsuleButton label="Read message" onPress={read} disabled={!text.trim()} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

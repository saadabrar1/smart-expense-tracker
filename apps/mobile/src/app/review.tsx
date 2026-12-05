import { useState } from 'react';
import { Linking, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useAppData } from '../data/AppData';
import { CapsuleButton, EmptyState, GLYPHS, Icon, IconTile, SheetHeader, TextButton } from '../ui/kit';
import { CardLockArt, ReceiptDoneArt, ShieldLockArt, WarningArt } from '../ui/illustrations';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RADIUS, type, useTheme } from '../ui/theme';
import { buildSampleMailUrl, guessFromText, redact } from '../review/review';

/** Where shared samples go. Set EXPO_PUBLIC_SAMPLES_EMAIL in apps/mobile/.env */
const SAMPLES_EMAIL = process.env.EXPO_PUBLIC_SAMPLES_EMAIL ?? '';
const APP_VERSION = Constants.expoConfig?.version ?? 'unknown';

export default function Review() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { unparsed, resolveAlert, showToast } = useAppData();
  const items = [...unparsed].sort((a, b) => b.receivedAt - a.receivedAt);
  const alert = items[0];
  const [step, setStep] = useState<'view' | 'share'>('view');
  const [sample, setSample] = useState('');

  const done = <TextButton label="Done" bold onPress={() => router.back()} />;

  if (!alert) {
    return (
      <View style={{ flex: 1, backgroundColor: t.sheet }}>
        {/* Nothing to do here, so no big button: just the usual Done. */}
        <SheetHeader title="Review" right={done} />
        <View style={{ flex: 1, justifyContent: 'center', paddingBottom: insets.bottom + 56 }}>
          <EmptyState art={<ReceiptDoneArt size={140} />} title="You're all caught up" body="No alerts need your review right now." />
        </View>
      </View>
    );
  }

  const when = new Date(alert.receivedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const addIt = () => {
    const g = guessFromText(alert.text);
    router.replace({ pathname: '/add', params: { alert: alert.id, amount: g.amount != null ? String(g.amount) : '', direction: g.direction } });
  };
  const startShare = () => {
    setSample(redact(alert.text));
    setStep('share');
  };
  const openDraft = async () => {
    const url = buildSampleMailUrl({ to: SAMPLES_EMAIL, sender: alert.from, source: alert.source, text: sample, appVersion: APP_VERSION });
    try {
      await Linking.openURL(url);
    } catch {
      await Share.share({ message: `To: ${SAMPLES_EMAIL}\nSender: ${alert.from}\n\n${sample}` });
    }
    setStep('view');
    showToast('Thank you for helping!');
  };
  const dismiss = async () => {
    await resolveAlert(alert.id);
    showToast('Removed');
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.sheet }}>
      <SheetHeader
        title={step === 'share' ? 'Share anonymised' : items.length > 1 ? `Review alert 1 of ${items.length}` : 'Review alert'}
        left={step === 'share' ? <TextButton label="Back" icon={GLYPHS.arrowLeft} onPress={() => setStep('view')} /> : undefined}
        right={done}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }} keyboardShouldPersistTaps="handled">
        {step === 'view' ? (
          <>
            <View style={{ alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <WarningArt />
              <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: '700', color: t.heading, textAlign: 'center' }}>We couldn't read this alert</Text>
              <Text style={[type.subhead, { color: t.sec, lineHeight: 22, textAlign: 'center' }]}>This looks like a money alert, but your bank's format is new to us.</Text>
            </View>
            <View style={{ backgroundColor: t.card, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge, padding: 16, gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <IconTile d={GLYPHS.bank} fg={t.accent} bg={t.accentTint} size={34} />
                <Text numberOfLines={1} style={[type.footnote, { flex: 1, color: t.sec }]}>{alert.from} · {when} · {alert.source === 'email' ? 'Email' : 'SMS / app'}</Text>
              </View>
              <Text selectable style={{ fontFamily: 'monospace', fontSize: 16, lineHeight: 24, color: t.label }}>{alert.text}</Text>
            </View>
            <View style={{ gap: 12, marginTop: 8 }}>
              <CapsuleButton label="Add it myself" onPress={addIt} />
              <CapsuleButton label="Help us support this bank" kind="outline" icon={GLYPHS.chat} onPress={startShare} />
              <CapsuleButton label="Not a transaction" kind="plain" onPress={dismiss} />
            </View>
          </>
        ) : SAMPLES_EMAIL ? (
          <>
            <View style={{ alignItems: 'center' }}><ShieldLockArt /></View>
            <View style={{ flexDirection: 'row', gap: 12, backgroundColor: t.card, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge, padding: 14 }}>
              <Icon d={GLYPHS.shield} size={20} color={t.accent} />
              <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: t.sec }}>
                We removed account numbers, phone numbers, emails and names where we could.{' '}
                <Text style={{ color: t.label, fontWeight: '600' }}>Check and edit below.</Text> Nothing is sent until you press Send in your email app.
                {alert.source === 'email' ? ' This alert came from your Gmail.' : ''}
              </Text>
            </View>
            <TextInput
              accessibilityLabel="Anonymised copy" value={sample} onChangeText={setSample} multiline textAlignVertical="top"
              style={{ minHeight: 140, padding: 14, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, fontFamily: 'monospace', fontSize: 15, lineHeight: 22, color: t.label }}
            />
            <CapsuleButton label="Open email draft" icon={GLYPHS.mail} onPress={openDraft} disabled={!sample.trim()} />
            <CapsuleButton label="Back to review" kind="outline" onPress={() => setStep('view')} />
          </>
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: 8 }}>
              <ShieldLockArt />
              <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: '700', color: t.heading, textAlign: 'center' }}>Sharing isn't available yet</Text>
              <Text style={[type.subhead, { color: t.sec, lineHeight: 22, textAlign: 'center' }]}>
                This version isn't set up to share anonymised samples. You can still add your transaction manually.
              </Text>
            </View>
            <View style={{ alignItems: 'center', marginVertical: 8 }}><CardLockArt /></View>
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
              <Icon d={GLYPHS.shield} size={18} color={t.sec} />
              <Text style={[type.subhead, { color: t.sec }]}>Your original messages stay on this device.</Text>
            </View>
            <View style={{ marginTop: 8 }}>
              <CapsuleButton label="Back to review" onPress={() => setStep('view')} />
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

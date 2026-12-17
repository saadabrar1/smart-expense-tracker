import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppData } from '../data/AppData';
import { CapsuleButton, GLYPHS, Icon, IconTile, Pill } from '../ui/kit';
import { PhoneShieldArt } from '../ui/illustrations';
import { RADIUS, type, useTheme } from '../ui/theme';

function SourceRow({ icon, fg, bg, title, body, done, action, onPress, last }: {
  icon: string; fg: string; bg: string; title: string; body: string; done: boolean; action: string; onPress: () => void; last?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: t.sep }}>
      <IconTile d={icon} fg={fg} bg={bg} size={48} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 17, fontWeight: '600', color: t.label }}>{title}</Text>
        <Text style={[type.footnote, { color: t.sec, lineHeight: 18 }]}>{body}</Text>
      </View>
      {done ? (
        <View accessible accessibilityLabel={`${title} is on`}><Pill label="On" tone="on" /></View>
      ) : (
        // Same pill as Settings' Connect; hitSlop keeps the target at 44pt.
        <Pressable accessibilityRole="button" accessibilityLabel={`${action} ${title}`} onPress={onPress} hitSlop={8}
          style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
          <Pill label={action} tone="action" />
        </Pressable>
      )}
    </View>
  );
}

export default function Onboarding() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const d = useAppData();
  const connected = (d.notifAvailable && d.notifAccess) || !!d.gmailEmail;
  // Reopened from Settings: not a first run, so no "one-time setup" or "get started".
  const returning = d.settings.onboarded;

  const finish = async () => {
    await d.updateSettings({ onboarded: true });
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const connectGmail = async () => {
    const r = await d.connectGmail();
    if (r.status === 'missing-permission') Alert.alert('Gmail not connected', 'Tick the Gmail box on the Google screen so we can read bank alert emails.');
    else if (r.status === 'error') Alert.alert('Could not connect', r.message);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingHorizontal: 20, gap: 20 }}>
        {/* Content sits in the middle of the free space; the button stays at the bottom. */}
        <View style={{ marginTop: 'auto', alignItems: 'center' }}>
          <PhoneShieldArt size={180} />
        </View>
        <View style={{ gap: 8 }}>
          {returning ? null : <Text style={{ fontSize: 13, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: t.accent }}>One-time setup</Text>}
          <Text accessibilityRole="header" style={{ fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.5, color: t.heading }}>
            {returning ? 'Your sources' : 'Find your spending automatically'}
          </Text>
          <Text style={[type.body, { color: t.sec, lineHeight: 24 }]}>Connect a source or add expenses manually.</Text>
        </View>

        <View style={{ backgroundColor: t.card, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge, overflow: 'hidden' }}>
          {d.notifAvailable ? (
            <SourceRow icon={GLYPHS.phone} fg={t.accent} bg={t.accentTint} title="Bank SMS & wallet alerts"
              body="Reads HBL, Meezan, JazzCash, Easypaisa and other bank alerts as they arrive."
              done={d.notifAccess} action="Allow" onPress={() => router.push('/notif-access')} />
          ) : null}
          <SourceRow icon={GLYPHS.mail} fg={t.danger} bg={t.dangerBg} title="Gmail" body="Imports 90 days of bank alert emails. Read on this phone only."
            done={!!d.gmailEmail} action="Connect" onPress={connectGmail} last />
        </View>

        <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 4 }}>
          <Icon d={GLYPHS.shield} size={20} color={t.sec} />
          <Text style={[type.subhead, { flex: 1, color: t.sec, lineHeight: 21 }]}>Your messages stay on this phone. Only the amount, merchant and date are kept.</Text>
        </View>

        {/* One way forward: Continue once a source is on, otherwise an honest "Skip for now". */}
        <View style={{ marginTop: 'auto', paddingTop: 8 }}>
          {returning ? <CapsuleButton label="Done" onPress={finish} />
            : connected ? <CapsuleButton label="Get started" onPress={finish} /> : <CapsuleButton label="Skip for now" kind="outline" onPress={finish} />}
        </View>
      </ScrollView>
    </View>
  );
}

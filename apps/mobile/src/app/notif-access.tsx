import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppData } from '../data/AppData';
import { CapsuleButton, GLYPHS, Icon, SheetHeader, TextButton } from '../ui/kit';
import { RADIUS, type, useTheme } from '../ui/theme';

/**
 * Prominent disclosure shown right before Android's Notification access settings, as Google Play
 * requires for sensitive access: what is read, what is kept, where it goes, then a clear choice.
 */
const POINTS: { icon: string; title: string; body: string }[] = [
  { icon: GLYPHS.phone, title: 'What SpendWise reads',
    body: 'Android lets SpendWise see the notifications that apps on this phone show, including SMS. SpendWise looks only for bank and wallet alerts that contain an amount in rupees.' },
  { icon: GLYPHS.check, title: 'What it keeps',
    body: 'The amount, merchant, date, account ending and balance of each payment. Everything else, including chats, OTP codes and personal messages, is ignored and not stored.' },
  { icon: GLYPHS.shield, title: 'Where it goes',
    body: 'Alerts are read on this phone, and their text is never uploaded or shared. The payments found in them are saved to your SpendWise account, so they are there when you log in on another phone.' },
  { icon: GLYPHS.gear, title: 'Your choice',
    body: 'You can turn this off any time in Settings → SMS & wallet alerts.' },
];

export default function NotificationAccessScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const d = useAppData();

  const agree = () => {
    router.back();
    d.openNotificationSettings();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.sheet }}>
      <SheetHeader title="Bank SMS & wallet alerts" left={<TextButton label="Cancel" onPress={() => router.back()} />} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16, gap: 20 }}>
        <Text style={[type.body, { color: t.sec, lineHeight: 24 }]}>
          To record payments automatically, SpendWise needs Notification access. Please read how it is used.
        </Text>
        <View style={{ backgroundColor: t.card, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge, padding: 16, gap: 18 }}>
          {POINTS.map(p => (
            <View key={p.title} style={{ flexDirection: 'row', gap: 14 }}>
              <Icon d={p.icon} size={22} color={t.accent} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '600', color: t.label }}>{p.title}</Text>
                <Text style={[type.subhead, { color: t.sec, lineHeight: 21 }]}>{p.body}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      {/* Both choices stay in view on every screen size, so declining is as easy as agreeing. */}
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, gap: 10, borderTopWidth: 1, borderTopColor: t.cardEdge }}>
        <Text style={[type.footnote, { color: t.sec, textAlign: 'center' }]}>Next, Android opens Notification access. Turn on SpendWise there.</Text>
        <CapsuleButton label="Agree and continue" onPress={agree} />
        <CapsuleButton label="Not now" kind="outline" onPress={() => router.back()} />
      </View>
    </View>
  );
}

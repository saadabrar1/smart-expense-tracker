import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppData } from '../data/AppData';
import { AppSwitch, CategoryTile, GLYPHS, SheetHeader, TextButton } from '../ui/kit';
import { Group, Row } from '../ui/list';
import { PICKER_CATEGORIES, styleFor } from '../ui/categories';
import { type, useTheme } from '../ui/theme';
import type { HomeCards } from '../store';

const CARDS: { key: keyof HomeCards; label: string; sub: string; icon: string }[] = [
  { key: 'budget', label: 'Budget', sub: "This month's spending against your limits", icon: GLYPHS.wallet },
  { key: 'upcoming', label: 'Upcoming payments', sub: 'Bills you pay every month, before they are due', icon: GLYPHS.calendar },
  { key: 'goals', label: 'Goals', sub: 'Progress towards what you are saving for', icon: GLYPHS.trendUp },
  { key: 'summary', label: 'Week and month totals', sub: 'Compared with your usual spending', icon: GLYPHS.bars },
  { key: 'recent', label: 'Recent transactions', sub: 'The last three', icon: GLYPHS.list },
];

export default function PersonalizeScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { settings, updateSettings } = useAppData();
  const hidden = new Set(settings.hiddenCategories);
  const shown = PICKER_CATEGORIES.filter(c => !hidden.has(c)).length;

  const setCard = (key: keyof HomeCards) => (on: boolean) => updateSettings({ home: { ...settings.home, [key]: on } });
  const setCategory = (c: string) => (on: boolean) =>
    updateSettings({ hiddenCategories: on ? settings.hiddenCategories.filter(x => x !== c) : [...settings.hiddenCategories, c] });

  return (
    <View style={{ flex: 1, backgroundColor: t.sheet }}>
      <SheetHeader title="Customize" right={<TextButton label="Done" bold onPress={() => router.back()} />} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 14 }}>
        <Group title="Today screen" footer="Safe to spend and alerts that need you are always shown.">
          {CARDS.map((c, i) => (
            <Row key={c.key} icon={c.icon} fg={t.accent} bg={t.accentTint} label={c.label} sub={c.sub} last={i === CARDS.length - 1}
              right={<AppSwitch label={`Show ${c.label} on Today`} value={settings.home[c.key]} onValueChange={setCard(c.key)} />} />
          ))}
        </Group>

        {settings.mutedPayees.length ? (
          <Group title="Payment reminders turned off">
            {settings.mutedPayees.map((id, i) => (
              <Row key={id} icon={GLYPHS.calendar} fg={t.sec} bg={t.fill} label={id.replace(/\b\w/g, ch => ch.toUpperCase())} last={i === settings.mutedPayees.length - 1}
                right={<TextButton label="Remind again" bold onPress={() => updateSettings({ mutedPayees: settings.mutedPayees.filter(x => x !== id) })} />} />
            ))}
          </Group>
        ) : null}

        <Group title="Categories when adding" footer="Turn off categories you never use. The ones you pick most come first. Transactions already in a category keep it.">
          {PICKER_CATEGORIES.map((c, i) => {
            const s = styleFor(c);
            const on = !hidden.has(c);
            return (
              <View key={c} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 8, paddingHorizontal: 14, borderBottomWidth: i === PICKER_CATEGORIES.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: t.sep }}>
                <CategoryTile s={s} size={36} />
                <Text style={{ flex: 1, fontSize: 17, fontWeight: '500', color: t.label }}>{s.short}</Text>
                {/* "Other" is the fallback for anything unrecognised, and one category must stay. */}
                {c === 'Other'
                  ? <Text style={[type.footnote, { color: t.sec }]}>Always shown</Text>
                  : <AppSwitch label={`Show ${s.short} when adding`} value={on} onValueChange={v => (v || shown > 2) && setCategory(c)(v)} />}
              </View>
            );
          })}
        </Group>
      </ScrollView>
    </View>
  );
}

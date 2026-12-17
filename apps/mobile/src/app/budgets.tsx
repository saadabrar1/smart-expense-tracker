import { useMemo } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { budgetProgress, spentThisMonth, suggestBudgets, type BudgetProgress, type Budgets } from '@smart-expense/engine';
import { useAppData } from '../data/AppData';
import { CapsuleButton, CategoryTile, SheetHeader, TextButton } from '../ui/kit';
import { Group, NumberField, ProgressBar, budgetColor } from '../ui/list';
import { PICKER_CATEGORIES, styleFor } from '../ui/categories';
import { RADIUS, pkr, type, useTheme } from '../ui/theme';

function stateText(b: BudgetProgress): string {
  if (b.state === 'over') return `${pkr(b.spent - b.limit)} over`;
  if (b.state === 'pace') return `${pkr(b.left)} left · on pace for ${pkr(b.projected)}`;
  return `${pkr(b.left)} left`;
}

export default function BudgetsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { txs, settings, updateSettings, showToast } = useAppData();
  const now = new Date();
  const { budgets } = settings;
  const month = now.toLocaleDateString('en-GB', { month: 'long' });

  const suggestion = useMemo(() => suggestBudgets(txs, new Date()), [txs]);
  const progress = budgetProgress(txs, budgets, now, settings.alerts.budgetAt);
  const total = progress.find(p => p.category === null);
  const byCat = new Map(progress.filter(p => p.category).map(p => [p.category!, p]));
  const spent = new Map(spentThisMonth(txs, now).map(s => [s.category, s.amount]));
  // Categories with a limit first, then what was spent on this month, then the rest; hidden ones only if they have a limit.
  const rows = PICKER_CATEGORIES
    .filter(c => !settings.hiddenCategories.includes(c) || budgets.byCategory[c])
    .map((c, i) => ({ c, i, has: budgets.byCategory[c] ? 1 : 0, spent: spent.get(c) ?? 0 }))
    .sort((a, b) => b.has - a.has || b.spent - a.spent || a.i - b.i);

  const save = (next: Budgets) => updateSettings({ budgets: next });
  const setCategory = (c: string, n: number | null) => {
    const byCategory = { ...budgets.byCategory };
    if (n) byCategory[c] = n;
    else delete byCategory[c];
    save({ ...budgets, byCategory });
  };
  const noneSet = !budgets.total && !Object.keys(budgets.byCategory).length;
  const useSuggested = () => {
    save({ total: suggestion.total, byCategory: { ...budgets.byCategory, ...suggestion.byCategory } });
    showToast('Budgets set from your spending');
  };

  // Limits save when their field loses focus: close the keyboard first so a just-typed limit isn't lost.
  const done = () => {
    Keyboard.dismiss();
    setTimeout(() => router.back(), 120);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.sheet }}>
      <SheetHeader title="Budgets" right={<TextButton label="Done" bold onPress={done} />} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 14 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {suggestion.months > 0 && noneSet ? (
          <View style={{ gap: 10, padding: 16, borderRadius: RADIUS.card, backgroundColor: t.accentTint }}>
            <Text style={[type.headline, { color: t.heading }]}>Suggested from your spending</Text>
            <Text style={[type.subhead, { color: t.sec, lineHeight: 21 }]}>
              Based on your average month over the last {suggestion.months === 1 ? 'month' : `${suggestion.months} months`}
              {suggestion.total ? `: about ${pkr(suggestion.total)} a month in total` : ''}, across {Object.keys(suggestion.byCategory).length} categories. You can change any of them.
            </Text>
            <CapsuleButton label="Use suggested budgets" onPress={useSuggested} />
          </View>
        ) : null}

        <Group title={`Monthly budget · ${month}`} footer="Spending only: money you move between your own accounts doesn't count, only its fees.">
          <View style={{ padding: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 17, fontWeight: '500', color: t.label }}>All spending</Text>
                <Text style={[type.footnote, { color: t.sec }]}>
                  {total ? `${pkr(total.spent)} spent · ${stateText(total)}` : `${pkr([...spent.values()].reduce((a, b) => a + b, 0))} spent so far`}
                </Text>
              </View>
              <NumberField label="Monthly budget in rupees" prefix="Rs" value={budgets.total} placeholder={suggestion.total ? String(suggestion.total) : 'No limit'}
                onSave={n => save({ ...budgets, total: n || null })} />
            </View>
            {total ? <ProgressBar share={total.share} color={budgetColor(total.state, t)} label={`${Math.round(total.share * 100)} percent of monthly budget used`} /> : null}
          </View>
        </Group>

        <Group title="By category" footer={suggestion.months > 0 ? 'Empty fields show the suggested limit. Clear a field to remove its limit.' : 'Clear a field to remove its limit.'}>
          {rows.map(({ c }, i) => {
            const s = styleFor(c);
            const b = byCat.get(c);
            const hint = suggestion.byCategory[c];
            return (
              <View key={c} style={{ padding: 14, gap: 10, borderBottomWidth: i === rows.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: t.sep }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <CategoryTile s={s} size={36} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: '500', color: t.label }}>{s.short}</Text>
                    <Text style={[type.footnote, { color: b?.state === 'over' ? t.danger : t.sec }]}>
                      {b ? `${pkr(b.spent)} of ${pkr(b.limit)} · ${stateText(b)}` : `${pkr(spent.get(c) ?? 0)} this month`}
                    </Text>
                  </View>
                  <NumberField label={`${s.short} budget in rupees`} prefix="Rs" value={budgets.byCategory[c] ?? null} placeholder={hint ? String(hint) : 'No limit'}
                    onSave={n => setCategory(c, n)} />
                </View>
                {b ? <ProgressBar share={b.share} color={budgetColor(b.state, t)} label={`${Math.round(b.share * 100)} percent of ${s.short} budget used`} /> : null}
              </View>
            );
          })}
        </Group>
      </ScrollView>
    </View>
  );
}

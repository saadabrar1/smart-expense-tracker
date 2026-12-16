import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { router } from 'expo-router';
import { useAppData } from '../../data/AppData';
import { countedSpend, spendCategory } from '@smart-expense/engine';
import { Card, EmptyState, GLYPHS, Icon, CategoryTile, IconTile, Screen, Segmented, SectionTitle, categoryFg } from '../../ui/kit';
import { styleFor } from '../../ui/categories';
import { pkr, type, useTheme } from '../../ui/theme';
import { dailySpend, startOfDay, warningEnabled } from '../../insights';
import { warningDetail, warningTitle } from '../../warnings';

type Period = 'week' | 'month';
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CHART_H = 170;
const DAY = 86_400_000;
const short = (n: number) => (n >= 1000 ? `Rs ${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : pkr(n));

export default function Insights() {
  const t = useTheme();
  const { txs, insight, settings } = useAppData();
  const [period, setPeriod] = useState<Period>('week');
  const [sel, setSel] = useState<number | null>(null);
  const [chartW, setChartW] = useState(0);
  const [touched, setTouched] = useState(false);

  const days = useMemo(() => dailySpend(txs, new Date(), period === 'week' ? 7 : 30), [txs, period]);
  const avg = insight?.avgDaily30 ?? 0;
  const max = Math.max(1, avg, ...days.map(d => d.total));
  // Nothing is selected at first: the card shows the whole period. Touching the chart picks a day.
  const selected = sel != null && sel < days.length ? sel : null;
  const warnings = (insight?.warnings ?? []).filter(w => warningEnabled(w, settings.warnings));
  const span = period === 'week' ? 7 : 30;
  // "Where it went" follows the Week/Month switch, so everything under it covers the same days.
  const byCategory = useMemo(() => {
    const from = startOfDay(new Date()).getTime() - (span - 1) * DAY;
    const m = new Map<string, number>();
    for (const x of txs) {
      const spent = countedSpend(x);
      if (!spent || Date.parse(x.occurredAt) < from) continue;
      // A transfer's fee/tax is reported as Bank Charges.
      const c = spendCategory(x);
      m.set(c, (m.get(c) ?? 0) + spent);
    }
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    return [...m.entries()].map(([category, amount]) => ({ category, amount, share: total ? amount / total : 0 })).sort((a, b) => b.amount - a.amount);
  }, [txs, span]);
  const showCategory = (category: string) => router.push({ pathname: '/activity', params: { category } });

  if (!insight) {
    return (
      <Screen title="Insights">
        <EmptyState title="Insights appear after a few days" body="Once some transactions come in, you'll see daily spending, trends and warnings here." />
      </Screen>
    );
  }

  const week = period === 'week';
  const gap = week ? 10 : 3;
  const avgPct = Math.min(100, (avg / max) * 100);
  const dateLabel = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const day = selected != null ? days[selected] : null;
  const periodTotal = days.reduce((a, d) => a + d.total, 0);

  // Tap or drag anywhere on the chart to pick the day under the finger: month bars are too thin to hit one by one.
  const pickAt = (e: GestureResponderEvent) => {
    if (!chartW) return;
    setTouched(true);
    setSel(Math.max(0, Math.min(days.length - 1, Math.floor((e.nativeEvent.locationX / chartW) * days.length))));
  };

  return (
    <Screen title="Insights">
      {/* Named by what they cover (rolling days), so they never clash with Today's calendar-month card. */}
      <Segmented<Period> label="Period" value={period} onChange={p => { setPeriod(p); setSel(null); }} options={[['week', 'Last 7 days'], ['month', 'Last 30 days']]} />

      <Card style={{ gap: 14 }}>
        <View>
          <Text style={[type.subhead, { color: t.sec, fontWeight: '500' }]}>
            {!day ? `Spent in the last ${span} days` : selected === days.length - 1 ? 'Today' : day.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
          </Text>
          <Text style={{ fontSize: 34, fontWeight: '700', letterSpacing: -0.5, color: t.heading }}>{pkr(day ? day.total : periodTotal)}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 16, borderTopWidth: 2, borderStyle: 'dashed', borderColor: t.accentFill }} />
            <Text style={[type.subhead, { color: t.sec }]}>Average {pkr(avg)} a day</Text>
          </View>
        </View>

        <Text style={{ alignSelf: 'flex-end', fontSize: 12, color: t.sec, marginBottom: -8 }} accessibilityElementsHidden importantForAccessibility="no">{short(max)}</Text>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={day ? `Daily spending chart. ${day.date.toDateString()}, ${pkr(day.total)}` : `Daily spending chart, last ${span} days`}
          accessibilityHint="Swipe up or down to move between days"
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={e => setSel(Math.max(0, Math.min(days.length - 1, (selected ?? days.length - 1) + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
          onLayout={e => setChartW(e.nativeEvent.layout.width)}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={pickAt}
          onResponderMove={pickAt}
          style={{ height: CHART_H }}
        >
          {/* Top gridline with the scale. */}
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, borderTopWidth: 1, borderColor: t.sep }} />
          <View pointerEvents="none" style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap, borderBottomWidth: 1, borderColor: t.sep }}>
            {days.map((d, i) => (
              <View key={d.date.toISOString()} style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
                {/* All bars are full colour; once a day is picked, the others step back. */}
                {d.total > 0 ? (
                  <View style={{
                    width: '100%', maxWidth: 32,
                    height: `${Math.max(2, (d.total / max) * 100)}%`,
                    backgroundColor: selected == null || i === selected ? t.accentFill : t.barSoft,
                    borderTopLeftRadius: 4, borderTopRightRadius: 4,
                  }} />
                ) : (
                  // A zero day is a small grey stub: "nothing spent", not missing data.
                  <View style={{ width: '100%', maxWidth: 32, height: 3, borderRadius: 2, backgroundColor: i === selected ? t.accentFill : t.ter }} />
                )}
              </View>
            ))}
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: `${avgPct}%`, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: t.accentFill }} />
        </View>

        {week ? (
          <View style={{ flexDirection: 'row', gap }}>
            {days.map((d, i) => (
              <Text key={d.date.toISOString()} numberOfLines={1} style={{
                flex: 1, textAlign: 'center', fontSize: 13,
                color: i === selected ? t.heading : t.sec, fontWeight: i === selected ? '700' : '500',
              }}>
                {i === days.length - 1 ? 'Today' : WD[d.date.getDay()]}
              </Text>
            ))}
          </View>
        ) : (
          <View style={{ height: 18 }}>
            {days.map((d, i) => {
              const fromEnd = days.length - 1 - i;
              if (fromEnd % 7) return null;
              // The last label hugs the right edge, the others centre on their bar.
              const edge = fromEnd === 0
                ? { right: 0, textAlign: 'right' as const }
                : { left: `${((i + 0.5) / days.length) * 100}%` as const, marginLeft: -28, width: 56, textAlign: 'center' as const };
              return (
                <Text key={d.date.toISOString()} numberOfLines={1} style={{ position: 'absolute', fontSize: 12, color: t.sec, fontWeight: '500', ...edge }}>
                  {fromEnd === 0 ? 'Today' : dateLabel(d.date)}
                </Text>
              );
            })}
          </View>
        )}
        {touched ? null : <Text style={[type.caption, { color: t.sec, textAlign: 'center' }]}>Tap or drag across the chart to see a day</Text>}
      </Card>

      {warnings.length ? <SectionTitle action={<Text style={[type.footnote, { color: t.sec }]}>Last 7 days</Text>}>Heads up</SectionTitle> : null}
      {warnings.map((w, i) => {
        // A category warning leads to the payments behind it.
        const cat = w.type === 'category-spike' ? w.category : null;
        return (
          <Pressable key={i} disabled={!cat} accessibilityRole={cat ? 'button' : undefined} accessibilityHint={cat ? `Shows your ${styleFor(cat).short} payments` : undefined}
            onPress={() => cat && showCategory(cat)}
            style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 16, borderWidth: 1, borderColor: t.cardEdge, backgroundColor: pressed ? t.fill : t.card })}>
            <IconTile d={GLYPHS.warning} fg={t.warn} bg={t.warnBg} size={40} />
            {/* Same words as the card on Today. */}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 16, fontWeight: '600', color: t.label }}>{warningTitle(w)}</Text>
              <Text style={[type.footnote, { color: t.sec, lineHeight: 18 }]}>{warningDetail(w)}</Text>
            </View>
            {cat ? <Icon d={GLYPHS.chevron} size={16} color={t.sec} strokeWidth={2.5} /> : null}
          </Pressable>
        );
      })}

      <SectionTitle action={<Text style={[type.footnote, { color: t.sec }]}>{week ? 'Last 7 days' : 'Last 30 days'}</Text>}>Where it went</SectionTitle>
      {byCategory.length === 0 ? (
        <Card><Text style={[type.subhead, { color: t.sec }]}>No spending in the last {span} days.</Text></Card>
      ) : (
        <Card padded={false}>
          {byCategory.slice(0, 8).map((c, i, a) => {
            const s = styleFor(c.category);
            return (
              <Pressable
                key={c.category} accessibilityRole="button" accessibilityLabel={`${s.short}, ${pkr(c.amount)}, ${Math.round(c.share * 100)} percent`} accessibilityHint="Shows these payments"
                onPress={() => showCategory(c.category)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: pressed ? t.fill : 'transparent', borderBottomWidth: i === a.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: t.sep })}
              >
                <CategoryTile s={s} size={36} />
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                    <Text style={{ flex: 1, fontSize: 15, fontWeight: '500', color: t.label }}>{s.short}</Text>
                    <Text style={{ fontSize: 13, color: t.sec }}>{Math.round(c.share * 100)}%</Text>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: t.label }}>{pkr(c.amount)}</Text>
                  </View>
                  {/* Bar length is the share of the total, the same number as the percentage beside it. */}
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: t.fill, overflow: 'hidden' }}>
                    <View style={{ height: '100%', width: `${Math.max(2, c.share * 100)}%`, borderRadius: 3, backgroundColor: categoryFg(s, t) }} />
                  </View>
                </View>
                <Icon d={GLYPHS.chevron} size={14} color={t.sec} strokeWidth={2.5} />
              </Pressable>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useAppData } from '../../data/AppData';
import { countedSpend } from '@smart-expense/engine';
import { Card, EmptyState, GLYPHS, Icon, Screen, Segmented, TxRow, transferNote } from '../../ui/kit';
import { styleFor } from '../../ui/categories';
import { RADIUS, pkr, useTheme } from '../../ui/theme';
import { dayLabel, timeLabel } from '../../insights';
import type { StoredTransaction } from '../../transactions';

type Filter = 'all' | 'debit' | 'credit';
const MAX_ROWS = 300;

export default function Activity() {
  const t = useTheme();
  const { txs } = useAppData();
  // Insights opens this tab with ?category=… to show one category's payments.
  const { category } = useLocalSearchParams<{ category?: string }>();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  const { sections, capped } = useMemo(() => {
    const now = new Date();
    const q = query.trim().toLowerCase();
    const matches = txs
      .filter(x => filter === 'all' || x.direction === filter)
      .filter(x => !category || x.category === category)
      .filter(x => !q || `${x.merchant ?? ''} ${x.category} ${styleFor(x.category).short} ${x.amount}`.toLowerCase().includes(q));
    const out: { title: string; month: string | null; total: number; rows: StoredTransaction[] }[] = [];
    let lastMonth = `${now.getFullYear()}-${now.getMonth()}`;
    for (const x of matches.slice(0, MAX_ROWS)) {
      const d = new Date(x.occurredAt);
      const title = dayLabel(d, now);
      let s = out[out.length - 1];
      if (!s || s.title !== title) {
        // A month heading each time the list crosses into an earlier month.
        const m = `${d.getFullYear()}-${d.getMonth()}`;
        const month = m !== lastMonth ? d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : null;
        lastMonth = m;
        out.push((s = { title, month, total: 0, rows: [] }));
      }
      s.rows.push(x);
      s.total += countedSpend(x);
    }
    return { sections: out, capped: matches.length > MAX_ROWS };
  }, [txs, filter, query, category]);

  return (
    <Screen title="Activity">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 42, paddingLeft: 12, paddingRight: 4, borderRadius: RADIUS.control, backgroundColor: t.fill }}>
        <Icon d={GLYPHS.search} size={18} color={t.sec} strokeWidth={2.2} />
        <TextInput
          accessibilityLabel="Search transactions" placeholder="Merchant, category or amount" placeholderTextColor={t.sec}
          value={query} onChangeText={setQuery} returnKeyType="search"
          style={{ flex: 1, fontSize: 16, color: t.label, paddingVertical: 6 }}
        />
        {query ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={6}
            style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: t.ter, alignItems: 'center', justifyContent: 'center' }}>
              <Icon d={GLYPHS.close} size={12} color={t.card} strokeWidth={2.6} />
            </View>
          </Pressable>
        ) : null}
      </View>
      <Segmented<Filter> label="Filter" value={filter} onChange={setFilter} options={[['all', 'All'], ['debit', 'Money out'], ['credit', 'Money in']]} />

      {category ? (
        <Pressable
          accessibilityRole="button" accessibilityLabel={`Showing ${styleFor(category).short} only. Remove filter`}
          onPress={() => router.setParams({ category: undefined })}
          style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingLeft: 14, paddingRight: 10, borderRadius: RADIUS.pill, backgroundColor: t.accentTint, opacity: pressed ? 0.7 : 1 })}
        >
          <Text style={{ fontSize: 15, fontWeight: '600', color: t.accent }}>{styleFor(category).short}</Text>
          <Icon d={GLYPHS.close} size={16} color={t.accent} strokeWidth={2.4} />
        </Pressable>
      ) : null}

      {sections.length === 0 ? (
        <EmptyState title={query || category ? 'No matches' : 'Nothing here yet'} body={query || category ? 'Try another merchant, category or amount.' : 'Transactions from SMS, wallet apps, Gmail and ones you add appear here.'} />
      ) : (
        // One list. Each day is a light heading line, not a band, so short days don't double the list.
        <Card padded={false}>
          {sections.map((s, si) => (
            <View key={s.title} style={{ borderTopWidth: si ? StyleSheet.hairlineWidth : 0, borderTopColor: t.border }}>
              {s.month ? (
                <Text accessibilityRole="header" style={{ paddingHorizontal: 14, paddingTop: 16, fontSize: 17, fontWeight: '700', color: t.heading }}>{s.month}</Text>
              ) : null}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 2 }}>
                <Text accessibilityRole="header" style={{ fontSize: 13, fontWeight: '600', color: t.sec }}>{s.title}</Text>
                {/* A day total only adds information when there is more than one payment. */}
                {s.total && s.rows.length > 1 ? <Text style={{ fontSize: 13, color: t.sec }} accessibilityLabel={`Spent ${pkr(s.total)}`}>{pkr(s.total)} spent</Text> : null}
              </View>
              {s.rows.map((x, i) => (
                <TxRow
                  key={x.key} tx={x} last={i === s.rows.length - 1}
                  subtitle={`${x.isTransfer ? transferNote(x) : styleFor(x.category).short} · ${timeLabel(new Date(x.occurredAt))}`}
                  onPress={() => router.push({ pathname: '/tx/[key]', params: { key: x.key } })}
                />
              ))}
            </View>
          ))}
        </Card>
      )}
      {capped ? (
        <Text style={{ fontSize: 13, color: t.sec, textAlign: 'center', paddingHorizontal: 16 }}>
          Showing the latest {MAX_ROWS}. Search or filter to find older payments.
        </Text>
      ) : null}
    </Screen>
  );
}

import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Category } from '@smart-expense/engine';
import { useAppData } from '../../data/AppData';
import { AppSwitch, CapsuleButton, CategoryGrid, EmptyState, CategoryTile, GLYPHS, SheetHeader, TextButton, TxRow, amountText, categoryFg, displayName, sourceLabel, transferNote } from '../../ui/kit';
import { PICKER_CATEGORIES, styleFor } from '../../ui/categories';
import { pickerOrder } from '../../personal';
import { RADIUS, overline, pkr, pkrExact, type, useTheme } from '../../ui/theme';
import { dayLabel, timeLabel } from '../../insights';

const ALL: Category[] = [...PICKER_CATEGORIES, 'Income', 'Transfers'];
const OTHERS_SHOWN = 3;

export default function TransactionDetail() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { key } = useLocalSearchParams<{ key: string }>();
  const { txs, settings, udhaar, setCategory, deleteTransaction, showToast } = useAppData();
  const tx = txs.find(x => x.key === key);
  const linked = tx ? udhaar.find(e => e.txKey === tx.key) : undefined;
  const [always, setAlways] = useState(false);
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // "More at …" swaps the shown transaction in place; start each one fresh.
  useEffect(() => { setAlways(false); setPicking(false); setConfirming(false); }, [key]);

  // Done is the one header action (the usual place to close a sheet); Edit lives in the content.
  const done = <TextButton label="Done" bold onPress={() => router.back()} />;
  if (!tx) {
    return (
      <View style={{ flex: 1, backgroundColor: t.sheet }}>
        <SheetHeader title="Transaction" right={done} />
        <EmptyState title="Transaction not found" body="It may have been deleted." />
      </View>
    );
  }

  const s = styleFor(tx.category);
  const now = new Date();
  const when = new Date(tx.occurredAt);
  const name = displayName(tx);
  const pick = async (c: Category) => {
    setPicking(false);
    await setCategory(tx.key, c, always);
    if (always && tx.merchant) showToast(`${name} → ${styleFor(c).short}`);
  };
  const toggleAlways = async (on: boolean) => {
    setAlways(on);
    if (on && tx.merchant) {
      await setCategory(tx.key, tx.category as Category, true);
      showToast(`Always ${s.short} for ${name}`);
    }
  };
  const remove = async () => {
    await deleteTransaction(tx.key);
    showToast('Transaction deleted');
    router.back();
  };

  // Other payments to the same merchant: context that a single row can't give.
  const others = tx.merchant
    ? txs.filter(x => x.key !== tx.key && x.merchant?.toLowerCase() === tx.merchant?.toLowerCase())
    : [];
  const othersTotal = others.filter(x => x.direction === 'debit').reduce((a, x) => a + x.amount, 0);

  const row = (last?: boolean) => ({
    flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, minHeight: 52, paddingHorizontal: 16,
    borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: t.sep,
  });
  const infoRow = (label: string, value: string, last?: boolean) => (
    <View style={[row(last), { justifyContent: 'space-between' }]}>
      <Text style={[type.body, { color: t.label }]}>{label}</Text>
      <Text numberOfLines={1} style={[type.body, { color: t.sec, flexShrink: 1 }]}>{value}</Text>
    </View>
  );
  const card = { backgroundColor: t.card, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge, overflow: 'hidden' as const };
  const groupTitle = (text: string) => <Text accessibilityRole="header" style={[overline, { color: t.sec, paddingHorizontal: 4 }]}>{text}</Text>;
  const canAlways = !!tx.merchant && tx.direction === 'debit';
  const fromAlert = tx.source !== 'manual';

  return (
    <View style={{ flex: 1, backgroundColor: t.sheet }}>
      <SheetHeader title="Transaction" right={done} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 16 }}>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Text style={{ fontSize: 20, fontWeight: '600', color: t.heading, textAlign: 'center' }}>{name}</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 40, fontWeight: '700', letterSpacing: -0.5, color: tx.direction === 'credit' ? t.income : t.heading }}>{amountText(tx)}</Text>
          <Text style={[type.subhead, { color: t.sec }]}>
            {dayLabel(when, now)} · {timeLabel(when)}{tx.isTransfer ? ` · ${transferNote(tx)}` : ''}
          </Text>
        </View>
        <CapsuleButton label="Edit amount, date or name" kind="tinted" icon={GLYPHS.pencil} onPress={() => router.push({ pathname: '/add', params: { edit: tx.key } })} />
        {linked ? (
          <CapsuleButton label={`Udhaar with ${linked.person}`} kind="plain" icon={GLYPHS.people}
            onPress={() => router.push({ pathname: '/person/[key]', params: { key: linked.person } })} />
        ) : !tx.isTransfer ? (
          // A loan sent by Raast, or money borrowed into the account: record it against the person.
          <CapsuleButton label="Record as udhaar" kind="plain" icon={GLYPHS.people}
            onPress={() => router.push({ pathname: '/udhaar-add', params: { txKey: tx.key } })} />
        ) : null}

        {tx.breakdown ? (
          <View style={{ gap: 8 }}>
            {groupTitle('Breakdown')}
            <View style={card} accessible accessibilityLabel={[
              `Payment ${pkrExact(tx.breakdown.base)}`,
              ...tx.breakdown.charges.map(c => `${c.label} ${pkrExact(c.amount)}`),
              `Total deducted ${pkrExact(tx.amount)}`,
            ].join(', ')}>
              {infoRow('Payment', pkrExact(tx.breakdown.base))}
              {tx.breakdown.charges.map((c, i) => <View key={`${c.label}-${i}`}>{infoRow(c.label, pkrExact(c.amount))}</View>)}
              <View style={[row(true), { justifyContent: 'space-between' }]}>
                <Text style={[type.body, { color: t.label, fontWeight: '600' }]}>Total deducted</Text>
                <Text style={[type.body, { color: t.label, fontWeight: '600' }]}>{pkrExact(tx.amount)}</Text>
              </View>
            </View>
          </View>
        ) : null}

        <View style={card}>
          {/* Only rows that have something to say. */}
          {infoRow('Source', sourceLabel(tx), !fromAlert && !tx.accountHint && tx.balance == null)}
          {fromAlert && tx.sender ? infoRow('From', tx.sender, !tx.accountHint && tx.balance == null) : null}
          {tx.accountHint ? infoRow('Account', `••••${tx.accountHint}`, tx.balance == null) : null}
          {tx.balance != null ? infoRow('Balance after', pkr(tx.balance), true) : null}
        </View>

        {/* The category and its "always" rule live together; the picker opens right under them. */}
        <View style={{ gap: 8 }}>
          {groupTitle('Category')}
          <View style={card}>
            <View style={[row(!canAlways), { paddingLeft: 14, paddingRight: 10, minHeight: 60 }]}>
              <CategoryTile s={s} size={36} />
              <Text style={[type.body, { flex: 1, color: t.label, fontWeight: '500' }]}>{s.short}</Text>
              <TextButton label={picking ? 'Close' : 'Change'} onPress={() => setPicking(p => !p)} />
            </View>
            {canAlways ? (
              <View style={[row(true), { paddingVertical: 8 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { color: t.label }]}>Always use for {name}</Text>
                  <Text style={[type.footnote, { color: t.sec }]}>Applies to past and future payments here</Text>
                </View>
                <AppSwitch label={`Always use this category for ${tx.merchant}`} value={always} onValueChange={toggleAlways} />
              </View>
            ) : null}
          </View>
          {picking ? <CategoryGrid categories={pickerOrder(ALL, txs, settings.hiddenCategories, new Date(), tx.category)} value={tx.category} onChange={pick} /> : null}
        </View>

        {others.length ? (
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              {groupTitle(`More at ${name}`)}
              <Text style={[type.footnote, { color: t.sec, paddingHorizontal: 4 }]}>
                {others.length} more{othersTotal ? ` · ${pkr(othersTotal)}` : ''}
              </Text>
            </View>
            <View style={card}>
              {others.slice(0, OTHERS_SHOWN).map((x, i, a) => (
                <TxRow key={x.key} tx={x} last={i === a.length - 1} subtitle={`${dayLabel(new Date(x.occurredAt), now)} · ${styleFor(x.category).short}`}
                  onPress={() => router.setParams({ key: x.key })} />
              ))}
            </View>
          </View>
        ) : null}

        {/* Delete is a quiet text action at the end, and confirms in place. */}
        <View style={{ alignItems: 'center', gap: 10, marginTop: 4 }}>
          {confirming ? (
            <View style={{ alignSelf: 'stretch', gap: 10 }}>
              <Text accessibilityLiveRegion="polite" style={[type.subhead, { color: t.label, textAlign: 'center' }]}>
                Delete {amountText(tx)} at {name}? This can't be undone.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}><CapsuleButton label="Cancel" kind="outline" onPress={() => setConfirming(false)} /></View>
                <View style={{ flex: 1 }}><CapsuleButton label="Delete" kind="destructive" onPress={remove} /></View>
              </View>
            </View>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => setConfirming(true)} hitSlop={8}
              style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, opacity: pressed ? 0.5 : 1 })}>
              <Text style={[type.body, { color: t.danger, fontWeight: '600' }]}>Delete transaction</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

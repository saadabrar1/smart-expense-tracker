import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { UDHAAR_LABEL, findPerson, type UdhaarEntry } from '@smart-expense/engine';
import { useAppData } from '../../data/AppData';
import { CapsuleButton, EmptyState, GLYPHS, Icon, SheetHeader, TextButton } from '../../ui/kit';
import { RADIUS, overline, pkr, type, useTheme } from '../../ui/theme';
import { Avatar, balanceColor, dueText } from '../../ui/people';

/** One person's udhaar: the balance, what is due, quick actions, and every entry. */
export default function PersonScreen() {
  const t = useTheme();
  const { key } = useLocalSearchParams<{ key: string }>();
  const { people, txs, settleUp, deleteUdhaarEntry, showToast } = useAppData();
  const p = findPerson(people, key ?? '');
  const done = <TextButton label="Done" bold onPress={() => router.back()} />;

  if (!p) {
    return (
      <View style={{ flex: 1, backgroundColor: t.sheet }}>
        <SheetHeader title="Udhaar" right={done} />
        <EmptyState title="Nothing here" body="This person has no udhaar entries any more." />
      </View>
    );
  }

  const add = (kind: UdhaarEntry['kind'], amount?: number) =>
    router.push({ pathname: '/udhaar-add', params: { person: p.name, kind, ...(amount ? { amount: String(amount) } : {}) } });

  const headline = p.settled ? 'All settled' : p.net > 0 ? `${p.name} owes you` : `You owe ${p.name}`;
  const dues = [...p.duesIn.map(d => ({ d, dir: 'in' as const })), ...p.duesOut.map(d => ({ d, dir: 'out' as const }))]
    .sort((a, b) => a.d.daysUntil - b.d.daysUntil);

  const confirmSettle = () =>
    Alert.alert(`Settle up with ${p.name}?`, `Records ${p.net > 0 ? `${p.name} paying you` : `you paying ${p.name}`} ${pkr(Math.abs(p.net))}, so the balance is zero.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Settle up', onPress: () => settleUp(p.key) },
    ]);

  const entryMenu = (e: UdhaarEntry) => {
    const tx = e.txKey ? txs.find(x => x.key === e.txKey) : undefined;
    Alert.alert(`${UDHAAR_LABEL[e.kind]} ${pkr(e.amount)}`, e.note ?? undefined, [
      ...(tx ? [{ text: 'Open bank transaction', onPress: () => router.push({ pathname: '/tx/[key]', params: { key: tx.key } }) }] : []),
      {
        text: 'Delete entry', style: 'destructive' as const,
        onPress: async () => { await deleteUdhaarEntry(e.id); showToast('Entry deleted'); },
      },
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.sheet }}>
      <SheetHeader title="" right={done} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 16 }}>
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Avatar name={p.name} size={64} />
          <Text accessibilityRole="header" style={[type.title2, { color: t.heading, textAlign: 'center' }]}>{p.name}</Text>
          <Text style={[type.subhead, { color: t.sec }]}>{headline}</Text>
          {p.settled ? null : (
            <Text style={{ fontSize: 40, fontWeight: '800', letterSpacing: -0.5, color: balanceColor(p, t) }}>{pkr(Math.abs(p.net))}</Text>
          )}
        </View>

        {dues.length ? (
          <View style={{ gap: 8 }}>
            {dues.map(({ d, dir }) => (
              <View key={`${dir}:${d.dueOn}`} style={{
                flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: RADIUS.control,
                backgroundColor: d.daysUntil < 0 ? t.dangerBg : t.warnBg,
              }}>
                <Icon d={GLYPHS.clock} size={18} color={d.daysUntil < 0 ? t.danger : t.warn} />
                <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: d.daysUntil < 0 ? t.danger : t.warn }}>
                  {pkr(d.amount)} {dir === 'in' ? 'to get back' : 'to repay'}, {dueText(d)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={{ gap: 10 }}>
          {p.owesMe > 0 ? <CapsuleButton label={`${p.name} paid me back`} onPress={() => add('repaid-to-me', p.owesMe)} /> : null}
          {p.iOwe > 0 ? <CapsuleButton label={`I paid ${p.name} back`} onPress={() => add('repaid-by-me', p.iOwe)} /> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><CapsuleButton label="Lend more" kind="tinted" onPress={() => add('lent')} /></View>
            <View style={{ flex: 1 }}><CapsuleButton label="Borrow more" kind="tinted" onPress={() => add('borrowed')} /></View>
          </View>
          {p.settled ? null : <CapsuleButton label="Settle up" kind="plain" onPress={confirmSettle} />}
        </View>

        <Text accessibilityRole="header" style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4, marginBottom: -8 }]}>History</Text>
        <View style={{ backgroundColor: t.card, borderRadius: RADIUS.card, overflow: 'hidden' }}>
          {p.entries.map((e, i) => {
            const plus = e.kind === 'lent' || e.kind === 'repaid-by-me';
            const when = new Date(e.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
            return (
              <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`${UDHAAR_LABEL[e.kind]} ${pkr(e.amount)}, ${when}`} onPress={() => entryMenu(e)}
                style={({ pressed }) => ({
                  flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 16, paddingVertical: 8,
                  backgroundColor: pressed ? t.fill : 'transparent', borderBottomWidth: i === p.entries.length - 1 ? 0 : 0.5, borderBottomColor: t.sep,
                })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: t.label }}>{UDHAAR_LABEL[e.kind]}</Text>
                  <Text numberOfLines={1} style={[type.footnote, { color: t.sec }]}>
                    {when}{e.dueOn ? ` · due ${new Date(`${e.dueOn}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}
                    {e.txKey ? ' · from bank' : ''}{e.note ? ` · ${e.note}` : ''}
                  </Text>
                </View>
                <Text style={{ fontSize: 15, fontWeight: '700', color: plus ? t.income : t.warn }}>{plus ? '+' : '−'}{pkr(e.amount)}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={{ fontSize: 13, lineHeight: 18, color: t.sec, paddingHorizontal: 4 }}>
          + means {p.name} owes you more (or you owe less). Tap an entry to delete it.
        </Text>
      </ScrollView>
    </View>
  );
}

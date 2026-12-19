import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { PersonLedger } from '@smart-expense/engine';
import { Avatar, balanceColor, balanceLine, dueText } from '../../ui/people';
import { useAppData } from '../../data/AppData';
import { Card, CapsuleButton, EmptyState, GLYPHS, Icon, IconButton, Screen, SectionTitle } from '../../ui/kit';
import { RADIUS, pkr, type, useTheme } from '../../ui/theme';

const openPerson = (key: string) => router.push({ pathname: '/person/[key]', params: { key } });

function PersonRow({ p, last }: { p: PersonLedger; last: boolean }) {
  const t = useTheme();
  const overdue = [...p.duesIn, ...p.duesOut].some(d => d.daysUntil < 0);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${p.name}, ${balanceLine(p)}${p.settled ? '' : `, ${pkr(Math.abs(p.net))}`}`}
      onPress={() => openPerson(p.key)}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10, paddingHorizontal: 16,
        backgroundColor: pressed ? t.fill : 'transparent', borderBottomWidth: last ? 0 : 0.5, borderBottomColor: t.sep,
      })}>
      <Avatar name={p.name} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: t.label }}>{p.name}</Text>
        <Text numberOfLines={1} style={[type.footnote, { color: overdue ? t.danger : t.sec }]}>{balanceLine(p)}</Text>
      </View>
      {p.settled ? null : <Text style={{ fontSize: 16, fontWeight: '700', color: balanceColor(p, t) }}>{pkr(Math.abs(p.net))}</Text>}
    </Pressable>
  );
}

export default function People() {
  const t = useTheme();
  const { people, udhaarTotals: totals } = useAppData();
  const open = people.filter(p => !p.settled);
  const settled = people.filter(p => p.settled);
  // Dues in the next 7 days or overdue, both directions, soonest first.
  const soon = people
    .flatMap(p => [
      ...p.duesIn.map(d => ({ p, d, dir: 'in' as const })),
      ...p.duesOut.map(d => ({ p, d, dir: 'out' as const })),
    ])
    .filter(x => x.d.daysUntil <= 7)
    .sort((a, b) => a.d.daysUntil - b.d.daysUntil)
    .slice(0, 5);

  const actions = (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <IconButton icon={GLYPHS.mic} label="Add udhaar by voice" onPress={() => router.push('/voice')} />
      <IconButton icon={GLYPHS.plus} label="Add udhaar" onPress={() => router.push('/udhaar-add')} />
    </View>
  );

  if (!people.length) {
    return (
      <Screen title="People" overline="Udhaar" right={actions}>
        <EmptyState
          title="Keep track of udhaar"
          body={'Money you lend or borrow, with who and when it comes back.\nSay it: "Ali se 5000 udhaar liye" or "I lent Sara 2000 till Friday".'}
        />
        <CapsuleButton label="Add udhaar" icon={GLYPHS.plus} onPress={() => router.push('/udhaar-add')} />
        <CapsuleButton label="Say it" icon={GLYPHS.mic} kind="tinted" onPress={() => router.push('/voice')} />
      </Screen>
    );
  }

  const tile = (label: string, amount: number, color: string, note: string | null) => (
    <Card style={{ flex: 1, gap: 4 }}>
      <Text style={[type.footnote, { color: t.sec }]}>{label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 24, fontWeight: '700', color: amount ? color : t.sec }}>{pkr(amount)}</Text>
      <Text numberOfLines={1} style={[type.caption, { color: note ? t.danger : t.sec, fontWeight: note ? '600' : '400' }]}>{note ?? ' '}</Text>
    </Card>
  );

  return (
    <Screen title="People" overline="Udhaar" right={actions}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {tile("You'll get", totals.owedToMe, t.income, totals.overdueIn ? `${pkr(totals.overdueIn)} overdue` : null)}
        {tile('You owe', totals.iOwe, t.warn, totals.overdueOut ? `${pkr(totals.overdueOut)} overdue` : null)}
      </View>

      {soon.length ? (
        <>
          <SectionTitle>Due soon</SectionTitle>
          <Card padded={false}>
            {soon.map(({ p, d, dir }, i) => (
              <Pressable key={`${p.key}:${dir}:${d.dueOn}`} accessibilityRole="button" onPress={() => openPerson(p.key)}
                style={({ pressed }) => ({
                  flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8,
                  backgroundColor: pressed ? t.fill : 'transparent', borderBottomWidth: i === soon.length - 1 ? 0 : 0.5, borderBottomColor: t.sep,
                })}>
                <View style={{ width: 32, height: 32, borderRadius: RADIUS.pill, backgroundColor: d.daysUntil < 0 ? t.dangerBg : t.warnBg, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon d={GLYPHS.clock} size={17} color={d.daysUntil < 0 ? t.danger : t.warn} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: t.label }}>
                    {dir === 'in' ? `${p.name} pays you back` : `You repay ${p.name}`}
                  </Text>
                  <Text style={[type.footnote, { color: d.daysUntil < 0 ? t.danger : t.sec }]}>{dueText(d)}</Text>
                </View>
                <Text style={{ fontSize: 15, fontWeight: '700', color: dir === 'in' ? t.income : t.warn }}>{pkr(d.amount)}</Text>
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      {open.length ? (
        <>
          <SectionTitle>Open balances</SectionTitle>
          <Card padded={false}>{open.map((p, i) => <PersonRow key={p.key} p={p} last={i === open.length - 1} />)}</Card>
        </>
      ) : null}

      {settled.length ? (
        <>
          <SectionTitle>Settled</SectionTitle>
          <Card padded={false}>{settled.map((p, i) => <PersonRow key={p.key} p={p} last={i === settled.length - 1} />)}</Card>
        </>
      ) : null}
    </Screen>
  );
}

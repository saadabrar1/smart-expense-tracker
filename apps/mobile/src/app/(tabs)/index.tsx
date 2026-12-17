import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useAppData } from '../../data/AppData';
import { countedSpend } from '@smart-expense/engine';
import { Card, CapsuleButton, GLYPHS, Icon, IconTile, Ring, Screen, SectionTitle, TextButton, TxRow, transferNote } from '../../ui/kit';
import { styleFor } from '../../ui/categories';
import { RADIUS, pkr, type, useTheme } from '../../ui/theme';
import { dayLabel, startOfDay, timeLabel, warningEnabled } from '../../insights';
import { warningDetail, warningTitle } from '../../warnings';

const openTx = (key: string) => router.push({ pathname: '/tx/[key]', params: { key } });

const ON_HERO = 'rgba(236,246,241,0.82)';
const DAY = 86_400_000;

/** Time for today's rows, the day for older ones, so nothing older reads as today. */
function whenLabel(d: Date, now: Date): string {
  const day = dayLabel(d, now);
  return day === 'Today' ? timeLabel(d) : day === 'Yesterday' ? `Yesterday, ${timeLabel(d)}` : day;
}

export default function Today() {
  const t = useTheme();
  const { txs, unparsed, insight, settings, updateSettings } = useAppData();
  const now = new Date();
  const today0 = startOfDay(now).getTime();
  const spentToday = txs
    .filter(x => Date.parse(x.occurredAt) >= today0)
    .reduce((s, x) => s + countedSpend(x), 0);
  const safe = insight?.safeToSpendPerDay ?? null;
  const pct = safe ? Math.round((spentToday / safe) * 100) : 0;
  const warning = insight?.warnings.find(w => warningEnabled(w, settings.warnings));
  const spent = (from: number) => txs
    .filter(x => Date.parse(x.occurredAt) >= from)
    .reduce((sum, x) => sum + countedSpend(x), 0);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const spentWeek = spent(today0 - 6 * DAY);
  const spentMonth = spent(monthStart.getTime());
  // Same stretch of last month (1st up to today's date), so early in the month the card still compares.
  const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevEnd = new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), new Date(now.getFullYear(), now.getMonth(), 0).getDate()) + 1);
  const spentPrevToDate = txs
    .filter(x => Date.parse(x.occurredAt) >= prevStart.getTime() && Date.parse(x.occurredAt) < prevEnd.getTime())
    .reduce((sum, x) => sum + countedSpend(x), 0);
  const prevLabel = `${now.getDate()} ${prevStart.toLocaleDateString('en-GB', { month: 'short' })}`;
  const paceUp = insight && insight.avgDaily30 > 0 ? Math.round((insight.avgDaily7 / insight.avgDaily30 - 1) * 100) : 0;

  const addButton = (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Pressable
        accessibilityRole="button" accessibilityLabel="Add by voice" onPress={() => router.push('/voice')}
        style={({ pressed }) => ({ width: 48, height: 48, borderRadius: RADIUS.pill, backgroundColor: t.accentTint, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
      >
        <Icon d={GLYPHS.mic} size={24} color={t.accent} strokeWidth={2.2} />
      </Pressable>
      <Pressable
        accessibilityRole="button" accessibilityLabel="Add expense" onPress={() => router.push('/add')}
        style={({ pressed }) => ({ width: 48, height: 48, borderRadius: RADIUS.pill, backgroundColor: t.accentFill, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
      >
        <Icon d={GLYPHS.plus} size={24} color="#FFFFFF" strokeWidth={2.5} />
      </Pressable>
    </View>
  );

  return (
    <Screen title="Today" overline={now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} right={addButton}>
      {/* Hero: one flat brand colour. */}
      <View style={{ borderRadius: RADIUS.card, overflow: 'hidden', backgroundColor: t.hero }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 20 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[type.subhead, { color: ON_HERO, fontWeight: '500' }]}>{safe != null ? 'Safe to spend today' : 'Spent today'}</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 42, fontWeight: '800', letterSpacing: -0.5, color: '#FFFFFF' }}>
              {safe != null ? pkr(Math.max(0, safe - spentToday)) : pkr(spentToday)}
            </Text>
            <Text style={[type.subhead, { color: ON_HERO }]}>
              {safe != null ? `${pkr(spentToday)} of ${pkr(safe)} used` : insight ? `Usually ${pkr(insight.avgDaily30)} a day` : 'Nothing yet today'}
            </Text>
          </View>
          {safe != null ? (
            <View accessible accessibilityLabel={`${Math.min(pct, 100)} percent of today's safe amount used`}>
              <Ring pct={pct} color={pct >= 90 ? '#FFB340' : '#7FE0BC'} track="rgba(255,255,255,0.16)">
                <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '700' }}>{Math.min(pct, 999)}%</Text>
                <Text style={{ color: ON_HERO, fontSize: 11 }}>used</Text>
              </Ring>
            </View>
          ) : null}
        </View>
        {/* A quiet footer link, so setup never outweighs the number above it. It can be closed for good. */}
        {safe == null && !settings.budgetHintHidden ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.22)' }}>
            <Pressable
              accessibilityRole="button" accessibilityLabel="Set balance and payday to see what is safe to spend" onPress={() => router.push('/settings')}
              style={({ pressed }) => ({
                flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingLeft: 20,
                backgroundColor: pressed ? 'rgba(255,255,255,0.08)' : 'transparent',
              })}
            >
              <Icon d={GLYPHS.wallet} size={18} color="#FFFFFF" />
              <Text style={{ flex: 1, color: '#FFFFFF', fontSize: 15, fontWeight: '600' }}>Set balance & payday for a daily budget</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button" accessibilityLabel="Hide this tip" onPress={() => updateSettings({ budgetHintHidden: true })}
              style={({ pressed }) => ({ width: 52, minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
            >
              <Icon d={GLYPHS.close} size={18} color={ON_HERO} strokeWidth={2.4} />
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Top warning as a short headline; the full explanation is on Insights. */}
      {warning ? (
        <Pressable accessibilityRole="button" accessibilityHint="Opens Insights" onPress={() => router.push('/insights')} style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge,
          backgroundColor: pressed ? t.fill : t.card,
        })}>
          <IconTile d={GLYPHS.warning} fg={t.warn} bg={t.warnBg} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: t.label }}>{warningTitle(warning)}</Text>
            <Text style={[type.footnote, { color: t.sec, lineHeight: 18 }]}>
              {warningDetail(warning)}
              {/* Says outright why this can sit next to a "below usual" total. */}
              {warning.type === 'category-spike' && paceUp < 0 ? '. Total spending is still down.' : ''}
            </Text>
          </View>
          <Icon d={GLYPHS.chevron} size={16} color={t.sec} strokeWidth={2.5} />
        </Pressable>
      ) : null}

      {/* Alerts we couldn't read */}
      {unparsed.length > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/review')} style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge,
          backgroundColor: pressed ? t.fill : t.card,
        })}>
          <IconTile d={GLYPHS.info} fg={t.warn} bg={t.warnBg} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: t.label }}>{unparsed.length} alert{unparsed.length === 1 ? '' : 's'} need you</Text>
            <Text style={[type.footnote, { color: t.sec }]}>We couldn't read {unparsed.length === 1 ? 'it' : 'them'} yet</Text>
          </View>
          <Icon d={GLYPHS.chevron} size={16} color={t.sec} strokeWidth={2.5} />
        </Pressable>
      ) : null}

      {insight ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Card style={{ flex: 1, gap: 2 }}>
            <Text style={[type.subhead, { color: t.sec }]}>Last 7 days</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 24, fontWeight: '700', color: t.heading }}>{pkr(spentWeek)}</Text>
            <Text style={[type.footnote, { color: paceUp > 0 ? t.warn : paceUp < 0 ? t.income : t.sec, fontWeight: '600' }]}>
              {paceUp > 0 ? `${paceUp}% above usual` : paceUp < 0 ? `${-paceUp}% below usual` : 'About usual'}
            </Text>
          </Card>
          <Card style={{ flex: 1, gap: 2 }}>
            <Text style={[type.subhead, { color: t.sec }]}>{now.toLocaleDateString('en-GB', { month: 'long' })}</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 24, fontWeight: '700', color: t.heading }}>{pkr(spentMonth)}</Text>
            <Text style={[type.footnote, { color: t.sec, fontWeight: '600' }]}>{pkr(spentPrevToDate)} by {prevLabel}</Text>
          </Card>
        </View>
      ) : null}

      {txs.length ? (
        <>
          <SectionTitle action={<TextButton label="See all" onPress={() => router.push('/activity')} />}>Recent</SectionTitle>
          <Card padded={false}>
            {/* A short glance; the full list is one tab away. */}
            {txs.slice(0, 3).map((x, i, a) => (
              <TxRow key={x.key} tx={x} last={i === a.length - 1} subtitle={`${x.isTransfer ? transferNote(x, true) : styleFor(x.category).short} · ${whenLabel(new Date(x.occurredAt), now)}`} onPress={() => openTx(x.key)} />
            ))}
          </Card>
        </>
      ) : (
        <Card style={{ gap: 12 }}>
          <Text style={[type.headline, { color: t.heading }]}>No transactions yet</Text>
          <Text style={[type.subhead, { color: t.sec, lineHeight: 21 }]}>
            Connect bank SMS, wallet alerts or Gmail and your spending appears here automatically. You can also add expenses yourself.
          </Text>
          <CapsuleButton label="Connect sources" onPress={() => router.push('/onboarding')} />
          <CapsuleButton label="Add an expense" kind="outline" onPress={() => router.push('/add')} />
        </Card>
      )}
    </Screen>
  );
}

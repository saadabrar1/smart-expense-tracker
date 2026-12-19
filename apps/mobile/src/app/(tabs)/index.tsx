import { useMemo } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useAppData } from '../../data/AppData';
import { budgetProgress, countedSpend, describeAlert, findUpcoming, goalProgress, suggestBudgets } from '@smart-expense/engine';
import { alertRoute } from '../../personal';
import { ProgressBar, budgetColor } from '../../ui/list';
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
  const { txs, unparsed, insight, alerts, settings, updateSettings, showToast, balance, udhaarTotals: udhaar, udhaarDueBeforePayday } = useAppData();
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

  const home = settings.home;
  const topAlert = alerts[0];
  const budgets = budgetProgress(txs, settings.budgets, now, settings.alerts.budgetAt);
  const overall = budgets.find(b => b.category === null);
  // Categories needing attention first, then the fullest.
  const catBudgets = budgets.filter(b => b.category).sort((a, b) => (b.state !== 'ok' ? 1 : 0) - (a.state !== 'ok' ? 1 : 0) || b.share - a.share).slice(0, 3);
  const suggestion = useMemo(() => (budgets.length ? null : suggestBudgets(txs, new Date())), [txs, budgets.length]);
  const muted = new Set(settings.mutedPayees);
  const upcoming = useMemo(() => findUpcoming(txs, new Date(), 14), [txs]).filter(p => !muted.has(p.id)).slice(0, 3);
  const savingsGoals = settings.goals.slice(0, 2);
  const onPayment = (p: (typeof upcoming)[number]) =>
    Alert.alert(p.merchant, `Usually ${pkr(p.amount)}, paid around the same date each month for ${p.months} months.`, [
      { text: 'Close', style: 'cancel' },
      { text: 'Stop reminding me', onPress: () => { updateSettings({ mutedPayees: [...settings.mutedPayees, p.id] }); showToast('Reminders off for ' + p.merchant); } },
    ]);
  const dueLabel = (d: number) => (d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : `In ${d} days`);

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
        {/* The balance now: it goes down as you spend and up as money comes in. */}
        {balance ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Balance ${pkr(balance.balance)}`} onPress={() => router.push('/settings')}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, paddingHorizontal: 20,
              borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.22)', backgroundColor: pressed ? 'rgba(255,255,255,0.08)' : 'transparent',
            })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon d={GLYPHS.wallet} size={18} color={ON_HERO} />
              <Text style={{ color: ON_HERO, fontSize: 15, fontWeight: '500' }}>Balance</Text>
            </View>
            <Text style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '700' }}>{pkr(balance.balance)}</Text>
          </Pressable>
        ) : null}
        {safe != null && udhaarDueBeforePayday > 0 ? (
          <Text style={{ color: ON_HERO, fontSize: 13, paddingHorizontal: 20, paddingBottom: 12 }}>
            {pkr(udhaarDueBeforePayday)} kept aside for udhaar you repay before payday
          </Text>
        ) : null}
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

      {/* The most urgent personal alert: budget, payment, unusual expense or goal. */}
      {topAlert ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(alertRoute(topAlert) as never)} style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge,
          backgroundColor: pressed ? t.fill : t.card,
        })}>
          <IconTile
            d={topAlert.kind === 'upcoming' ? GLYPHS.calendar : topAlert.kind === 'goal' ? GLYPHS.trendUp : topAlert.kind === 'unusual' ? GLYPHS.search : topAlert.kind === 'udhaar' ? GLYPHS.people : GLYPHS.wallet}
            fg={topAlert.kind === 'budget' && topAlert.budget.state === 'over' ? t.danger : t.warn}
            bg={topAlert.kind === 'budget' && topAlert.budget.state === 'over' ? t.dangerBg : t.warnBg} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: t.label }}>{describeAlert(topAlert).title}</Text>
            <Text style={[type.footnote, { color: t.sec, lineHeight: 18 }]}>
              {describeAlert(topAlert).body}{alerts.length > 1 ? ` · ${alerts.length - 1} more alert${alerts.length === 2 ? '' : 's'} below` : ''}
            </Text>
          </View>
          <Icon d={GLYPHS.chevron} size={16} color={t.sec} strokeWidth={2.5} />
        </Pressable>
      ) : null}

      {/* Udhaar at a glance: who owes you, whom you owe. */}
      {udhaar.open > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Udhaar: you'll get ${pkr(udhaar.owedToMe)}, you owe ${pkr(udhaar.iOwe)}`}
          onPress={() => router.push('/people')} style={({ pressed }) => ({
            flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge,
            backgroundColor: pressed ? t.fill : t.card,
          })}>
          <IconTile d={GLYPHS.people} fg={t.accent} bg={t.accentTint} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: t.label }}>Udhaar</Text>
            <Text style={[type.footnote, { color: t.sec }]}>
              {udhaar.owedToMe ? `You'll get ${pkr(udhaar.owedToMe)}` : ''}{udhaar.owedToMe && udhaar.iOwe ? ' · ' : ''}{udhaar.iOwe ? `You owe ${pkr(udhaar.iOwe)}` : ''}
              {udhaar.overdueIn || udhaar.overdueOut ? ' · overdue' : ''}
            </Text>
          </View>
          <Icon d={GLYPHS.chevron} size={16} color={t.sec} strokeWidth={2.5} />
        </Pressable>
      ) : null}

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

      {home.budget && overall ? (
        <Pressable accessibilityRole="button" accessibilityHint="Opens Budgets" onPress={() => router.push('/budgets')}>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <Text style={[type.subhead, { color: t.sec }]}>{now.toLocaleDateString('en-GB', { month: 'long' })} budget</Text>
              <Text style={[type.footnote, { color: overall.state === 'over' ? t.danger : t.sec, fontWeight: '600' }]}>
                {overall.state === 'over' ? `${pkr(overall.spent - overall.limit)} over` : `${pkr(overall.left)} left`}
              </Text>
            </View>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 22, fontWeight: '700', color: t.heading }}>{pkr(overall.spent)} <Text style={{ fontSize: 15, fontWeight: '500', color: t.sec }}>of {pkr(overall.limit)}</Text></Text>
            <ProgressBar share={overall.share} color={budgetColor(overall.state, t)} label={`${Math.round(overall.share * 100)} percent of monthly budget used`} />
            {catBudgets.map(b => (
              <View key={b.category} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[type.footnote, { color: t.label, fontWeight: '500' }]}>{styleFor(b.category!).short}</Text>
                  <Text style={[type.footnote, { color: b.state === 'over' ? t.danger : t.sec }]}>{pkr(b.spent)} of {pkr(b.limit)}</Text>
                </View>
                <ProgressBar share={b.share} color={budgetColor(b.state, t)} label={`${styleFor(b.category!).short}: ${Math.round(b.share * 100)} percent used`} />
              </View>
            ))}
          </Card>
        </Pressable>
      ) : home.budget && budgets.length ? (
        <Pressable accessibilityRole="button" accessibilityHint="Opens Budgets" onPress={() => router.push('/budgets')}>
          <Card style={{ gap: 10 }}>
            <Text style={[type.subhead, { color: t.sec }]}>Budgets this month</Text>
            {catBudgets.map(b => (
              <View key={b.category} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[type.footnote, { color: t.label, fontWeight: '500' }]}>{styleFor(b.category!).short}</Text>
                  <Text style={[type.footnote, { color: b.state === 'over' ? t.danger : t.sec }]}>{pkr(b.spent)} of {pkr(b.limit)}</Text>
                </View>
                <ProgressBar share={b.share} color={budgetColor(b.state, t)} label={`${styleFor(b.category!).short}: ${Math.round(b.share * 100)} percent used`} />
              </View>
            ))}
          </Card>
        </Pressable>
      ) : home.budget && suggestion?.months ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/budgets')} style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge,
          backgroundColor: pressed ? t.fill : t.card,
        })}>
          <IconTile d={GLYPHS.wallet} fg={t.accent} bg={t.accentTint} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: t.label }}>Set a monthly budget</Text>
            <Text style={[type.footnote, { color: t.sec, lineHeight: 18 }]}>
              {suggestion.total ? `You usually spend about ${pkr(suggestion.total)} a month. We can suggest limits.` : 'We can suggest limits from your spending.'}
            </Text>
          </View>
          <Icon d={GLYPHS.chevron} size={16} color={t.sec} strokeWidth={2.5} />
        </Pressable>
      ) : null}

      {home.upcoming && upcoming.length ? (
        <>
          <SectionTitle>Coming up</SectionTitle>
          <Card padded={false}>
            {upcoming.map((p, i) => (
              <Pressable key={p.id} accessibilityRole="button" accessibilityHint="Shows details and lets you stop reminders" onPress={() => onPayment(p)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 14, paddingVertical: 10,
                  backgroundColor: pressed ? t.fill : 'transparent', borderBottomWidth: i === upcoming.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: t.sep })}>
                <IconTile d={GLYPHS.calendar} fg={p.daysUntil <= 1 ? t.warn : t.accent} bg={p.daysUntil <= 1 ? t.warnBg : t.accentTint} size={36} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '500', color: t.label }}>{p.merchant}</Text>
                  <Text style={[type.footnote, { color: p.daysUntil <= 1 ? t.warn : t.sec }]}>
                    {dueLabel(p.daysUntil)} · {p.dueOn.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                  </Text>
                </View>
                <Text style={{ fontSize: 16, fontWeight: '600', color: t.label }}>~{pkr(p.amount)}</Text>
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      {home.goals && savingsGoals.length ? (
        <>
          <SectionTitle action={<TextButton label="All goals" onPress={() => router.push('/goals')} />}>Goals</SectionTitle>
          <Pressable accessibilityRole="button" accessibilityHint="Opens Goals" onPress={() => router.push('/goals')}>
            <Card style={{ gap: 14 }}>
              {savingsGoals.map(g => {
                const p = goalProgress(g, now, null);
                return (
                  <View key={g.id} style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, fontWeight: '500', color: t.label }}>{g.name}</Text>
                      <Text style={[type.footnote, { color: t.sec }]}>{pkr(g.saved)} of {pkr(g.target)}</Text>
                    </View>
                    <ProgressBar share={p.share} color={t.accentFill} label={`${Math.round(p.share * 100)} percent of ${g.name} saved`} />
                  </View>
                );
              })}
            </Card>
          </Pressable>
        </>
      ) : null}

      {insight && home.summary ? (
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

      {txs.length ? (home.recent ? (
        <>
          <SectionTitle action={<TextButton label="See all" onPress={() => router.push('/activity')} />}>Recent</SectionTitle>
          <Card padded={false}>
            {/* A short glance; the full list is one tab away. */}
            {txs.slice(0, 3).map((x, i, a) => (
              <TxRow key={x.key} tx={x} last={i === a.length - 1} subtitle={`${x.isTransfer ? transferNote(x, true) : styleFor(x.category).short} · ${whenLabel(new Date(x.occurredAt), now)}`} onPress={() => openTx(x.key)} />
            ))}
          </Card>
        </>
      ) : null) : (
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

import { useCallback, useState } from 'react';
import { Alert, Linking, Share, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useAppData } from '../../data/AppData';
import { AppSwitch, GLYPHS, Screen, Segmented } from '../../ui/kit';
import { askForNotifications, notificationsAllowed } from '../../alerts/notify';
import { Chevron, Group, NumberField, Row, Value } from '../../ui/list';
import { pkr, type, useTheme } from '../../ui/theme';
import type { Settings } from '../../store';
import { LEGAL_TITLES, openLegal, type LegalDoc } from '../../legal';

export default function SettingsScreen() {
  const t = useTheme();
  const d = useAppData();
  const s = d.settings;
  const alertBalance = d.txs.find(x => x.balance != null)?.balance ?? null;

  const toggle = (key: keyof Settings['warnings']) => (on: boolean) => d.updateSettings({ warnings: { ...s.warnings, [key]: on } });
  const SWITCH_LABELS: Record<keyof Settings['warnings'], string> = {
    runout: 'Money may run out', pace: 'Spending faster than usual', jump: 'A category jumps', daily: 'Daily summary',
  };
  const sw = (key: keyof Settings['warnings']) => <AppSwitch label={SWITCH_LABELS[key]} value={s.warnings[key]} onValueChange={toggle(key)} />;

  const alerts = s.alerts;
  const setAlert = (patch: Partial<Settings['alerts']>) => d.updateSettings({ alerts: { ...alerts, ...patch } });
  const alertSwitch = (key: 'budget' | 'upcoming' | 'unusual' | 'goals' | 'udhaar', label: string) =>
    <AppSwitch label={label} value={alerts[key]} onValueChange={on => setAlert({ [key]: on })} />;
  const budgetCount = (s.budgets.total ? 1 : 0) + Object.keys(s.budgets.byCategory).length;

  // Phone notifications: re-checked whenever Settings is shown (the user may have changed it in Android settings).
  const [notifOn, setNotifOn] = useState<boolean | null>(null);
  useFocusEffect(useCallback(() => { notificationsAllowed().then(setNotifOn).catch(() => setNotifOn(false)); }, []));
  const onNotifications = async () => {
    if (notifOn) { Linking.openSettings(); return; }
    const ok = await askForNotifications();
    setNotifOn(ok);
    if (!ok) Alert.alert('Notifications are off', 'Turn on notifications for SpendWise in your phone settings to get alerts.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open settings', onPress: () => Linking.openSettings() },
    ]);
  };

  const onGmail = () => {
    if (!d.gmailEmail) {
      d.connectGmail().then(r => {
        if (r.status === 'missing-permission') Alert.alert('Gmail not connected', 'Tick the Gmail box on the Google screen so we can read bank alert emails.');
        else if (r.status === 'error') Alert.alert('Could not connect', r.message);
      });
      return;
    }
    Alert.alert('Gmail', d.gmailEmail, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sync now', onPress: () => d.syncGmail() },
      { text: 'Disconnect', style: 'destructive', onPress: () => d.disconnectGmail() },
    ]);
  };

  const onExport = async () => {
    if (!d.txs.length) { d.showToast('Nothing to export yet'); return; }
    // Merchant text comes from bank messages: a leading = + - @ (or tab/CR) would run as a spreadsheet
    // formula, so such cells get a ' prefix that keeps them plain text.
    const esc = (raw: string) => {
      const v = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    };
    // Amount is the total deducted; Payment + Tax + Fees itemise it (Payment = Amount when nothing was itemised).
    const part = (x: (typeof d.txs)[number], kind: 'tax' | 'fee') =>
      String(Math.round((x.breakdown?.charges ?? []).filter(c => c.kind === kind).reduce((a, c) => a + c.amount, 0) * 100) / 100);
    const lines = ['Date,Merchant,Category,Direction,Amount (PKR),Payment (PKR),Tax (PKR),Fees (PKR),Source'].concat(
      d.txs.map(x => [
        x.occurredAt, x.merchant ?? '', x.category, x.direction, String(x.amount),
        String(x.breakdown?.base ?? x.amount), part(x, 'tax'), part(x, 'fee'), x.source,
      ].map(esc).join(',')),
    );
    await Share.share({ title: 'Transactions.csv', message: lines.join('\n') });
  };

  const onLogOut = () =>
    Alert.alert('Log out?', 'Your data is saved to your account. Log in again to see it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => { d.signOut(); } },
    ]);

  // Two steps: what is deleted, then a last confirmation. Required by Google Play and the App Store.
  const [deleting, setDeleting] = useState(false);
  const onDeleteAccount = () =>
    Alert.alert('Delete your account?', 'This permanently deletes your SpendWise account and everything saved to it: transactions, budgets, goals and settings. It also clears this phone. This can\'t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', style: 'destructive', onPress: () =>
        Alert.alert('Delete account permanently?', d.session?.user.email ?? undefined, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete account', style: 'destructive', onPress: async () => {
            setDeleting(true);
            const r = await d.deleteAccount();
            setDeleting(false);
            if (r.ok) d.showToast('Account deleted');
            else Alert.alert('Account not deleted', r.message);
          } },
        ]) },
    ]);

  const openDoc = (doc: LegalDoc) => {
    if (!openLegal(doc)) d.showToast(`${LEGAL_TITLES[doc]} isn't published yet`);
  };

  const onDeleteAll = () =>
    Alert.alert('Delete all data on this phone?', "Removes this phone's transactions, settings and Gmail connection, and logs you out. What's saved to your account stays; Gmail transactions are only on this phone and can't be recovered.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await d.clearAll(); d.showToast('All data deleted'); } },
    ]);

  return (
    <Screen title="Settings">
      {d.session ? (
        <Group title="Account" footer="Synced to your account, except Gmail transactions, which stay on this phone.">
          <Row icon={GLYPHS.user} fg={t.accent} bg={t.accentTint} label={d.accountName ?? d.session.user.email ?? 'Your account'} sub={d.session.user.email} />
          <Row icon={GLYPHS.logout} fg={t.danger} bg={t.dangerBg} label="Log out" destructive onPress={onLogOut} />
          <Row icon={GLYPHS.trash} fg={t.danger} bg={t.dangerBg} label={deleting ? 'Deleting account…' : 'Delete account'}
            sub="Permanently removes your account and its data" destructive last onPress={deleting ? undefined : onDeleteAccount} />
        </Group>
      ) : null}
      <Group title="Connected sources" footer="Messages are read on this phone. Only the amount, merchant and date are kept. Email forwarding is set up from the web dashboard.">
        {d.notifAvailable ? (
          <Row icon={GLYPHS.phone} fg={t.accent} bg={t.accentTint} label="SMS & wallet alerts" sub="Bank SMS, JazzCash, Easypaisa, bank apps"
            right={<Value text={d.notifAccess ? 'On' : 'Off'} pill={d.notifAccess ? 'on' : 'neutral'} />}
            onPress={d.notifAccess ? d.openNotificationSettings : () => router.push('/notif-access')} />
        ) : (
          <Row icon={GLYPHS.phone} fg={t.sec} bg={t.fill} label="SMS & wallet alerts" sub="Android only, in the full app build" />
        )}
        <Row icon={GLYPHS.mail} fg={t.danger} bg={t.dangerBg} label="Gmail" sub={d.gmailEmail ?? 'Import bank alert emails'}
          right={<Value text={d.syncing ? 'Syncing…' : d.gmailEmail ? 'Connected' : 'Connect'} pill={d.syncing ? 'neutral' : d.gmailEmail ? 'on' : 'action'} />} onPress={onGmail} />
        <Row icon={GLYPHS.refresh} fg={t.accent} bg={t.accentTint} label="Set up sources again" right={<Chevron />} onPress={() => router.push('/onboarding')} last />
      </Group>

      <Group title="Money setup" footer={
        d.balance?.from === 'manual'
          ? `Since you set it: ${pkr(d.balance.moneyIn)} came in, ${pkr(d.balance.moneyOut)} went out. Type a new amount any time to correct it.`
          : d.balance?.from === 'alert'
            ? `Started from ${pkr(d.balance.start)} in your latest bank alert, then updated with every transaction. Type your total to use that instead.`
            : alertBalance != null ? `Using ${pkr(alertBalance)} from your latest bank alert.` : 'Set it once; it then goes down as you spend and up as money comes in.'
      }>
        <Row icon={GLYPHS.card} fg={t.accent} bg={t.accentTint} label="Current balance"
          sub={d.balance ? 'Updates as you spend and receive' : 'All your money now'}
          right={<NumberField label="Current balance in rupees" prefix="Rs"
            value={d.balance ? Math.round(d.balance.balance) : s.balance}
            placeholder={alertBalance != null ? 'From alerts' : 'Not set'}
            onSave={n => d.updateSettings({ balance: n, balanceSetAt: n == null ? null : new Date().toISOString() })} />} />
        <Row icon={GLYPHS.calendar} fg={t.warn} bg={t.warnBg} label="Payday" sub={d.payday ? `Next: ${d.payday.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}` : 'Day of the month'} last
          right={<NumberField label="Payday, day of month" value={s.paydayDay} placeholder="Not set" max={31} onSave={n => d.updateSettings({ paydayDay: n ? Math.round(n) || null : null })} />} />
      </Group>

      <Group title="Personal" footer="Worked out from your own transactions.">
        <Row icon={GLYPHS.wallet} fg={t.accent} bg={t.accentTint} label="Budgets" onPress={() => router.push('/budgets')}
          sub={budgetCount ? (s.budgets.total ? `${pkr(s.budgets.total)} a month${budgetCount > 1 ? ` · ${budgetCount - 1} categor${budgetCount === 2 ? 'y' : 'ies'}` : ''}` : `${budgetCount} categor${budgetCount === 1 ? 'y' : 'ies'}`) : 'Monthly limits, suggested from your spending'}
          right={<Chevron />} />
        <Row icon={GLYPHS.trendUp} fg={t.income} bg={t.accentTint} label="Goals" onPress={() => router.push('/goals')}
          sub={s.goals.length ? `${s.goals.length} goal${s.goals.length === 1 ? '' : 's'}` : 'Save towards something'} right={<Chevron />} />
        <Row icon={GLYPHS.gear} fg={t.indigo} bg={t.indigoBg} label="Customize" sub="Today screen and categories" onPress={() => router.push('/personalize')} right={<Chevron />} last />
      </Group>

      <Group title="Alerts" footer={notifOn === false ? 'Alerts show in the app. Allow notifications to get them on your phone too.' : undefined}>
        <Row icon={GLYPHS.info} fg={t.accent} bg={t.accentTint} label="Phone notifications" sub={notifOn ? 'Alerts are sent to your phone' : 'Off: alerts show only in the app'}
          right={<Value text={notifOn ? 'On' : 'Allow'} pill={notifOn ? 'on' : 'action'} />} onPress={onNotifications} />
        <Row icon={GLYPHS.wallet} fg={t.danger} bg={t.dangerBg} label="Budget limits" sub="When a budget is nearly used or over" right={alertSwitch('budget', 'Budget limit alerts')} />
        {alerts.budget ? (
          <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 6, borderBottomWidth: 0 }}>
            <Text style={[type.footnote, { color: t.sec }]}>Alert when this much is used</Text>
            <Segmented<string> label="Budget alert level" value={String(alerts.budgetAt)} onChange={v => setAlert({ budgetAt: Number(v) })}
              options={[['0.7', '70%'], ['0.8', '80%'], ['0.9', '90%']]} />
          </View>
        ) : null}
        <Row icon={GLYPHS.calendar} fg={t.warn} bg={t.warnBg} label="Upcoming payments" sub="Bills you pay every month" right={alertSwitch('upcoming', 'Upcoming payment alerts')} />
        {alerts.upcoming ? (
          <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 6 }}>
            <Text style={[type.footnote, { color: t.sec }]}>Remind me before</Text>
            <Segmented<string> label="Days before a payment" value={String(alerts.upcomingDays)} onChange={v => setAlert({ upcomingDays: Number(v) })}
              options={[['1', '1 day'], ['3', '3 days'], ['7', '1 week']]} />
          </View>
        ) : null}
        <Row icon={GLYPHS.search} fg={t.blue} bg={t.blueBg} label="Unusual expenses" sub="Far more than you usually pay" right={alertSwitch('unusual', 'Unusual expense alerts')} />
        <Row icon={GLYPHS.trendUp} fg={t.income} bg={t.accentTint} label="Goals" sub="Reached, or falling behind" right={alertSwitch('goals', 'Goal alerts')} />
        <Row icon={GLYPHS.people} fg={t.accent} bg={t.accentTint} label="Udhaar due dates" sub="Money to get back, and repayments due" right={alertSwitch('udhaar', 'Udhaar reminders')} />
        <Row icon={GLYPHS.warning} fg={t.warn} bg={t.warnBg} label="Money may run out" sub="Before your next payday" right={sw('runout')} />
        <Row icon={GLYPHS.trendUp} fg={t.accent} bg={t.accentTint} label="Spending faster than usual" sub="This week above your 30-day average" right={sw('pace')} />
        <Row icon={GLYPHS.bars} fg={t.indigo} bg={t.indigoBg} label="A category jumps" sub="e.g. Clothing doubles in a week" right={sw('jump')} />
        <Row icon={GLYPHS.clock} fg={t.blue} bg={t.blueBg} label="Daily summary" sub="Every day at 9 pm" right={sw('daily')} last />
      </Group>

      <Group title="Data" footer="Delete clears this phone and logs you out. Data saved to your account stays.">
        <Row icon={GLYPHS.download} fg={t.accent} bg={t.accentTint} label="Export transactions" sub="Shares them as CSV text for a spreadsheet" onPress={onExport} />
        {/* An action rather than a page, so no chevron. */}
        <Row icon={GLYPHS.trash} fg={t.danger} bg={t.dangerBg} label="Delete all data on this phone" destructive last onPress={onDeleteAll} />
      </Group>

      <Group title="About">
        <Row icon={GLYPHS.shield} fg={t.accent} bg={t.accentTint} label="Privacy Policy" right={<Chevron />} onPress={() => openDoc('privacy')} />
        <Row icon={GLYPHS.info} fg={t.accent} bg={t.accentTint} label="Terms of Service" right={<Chevron />} onPress={() => openDoc('terms')} last />
      </Group>

      <Text style={[type.footnote, { color: t.sec, textAlign: 'center', marginTop: 8 }]}>Version {Constants.expoConfig?.version ?? '—'}</Text>
    </Screen>
  );
}

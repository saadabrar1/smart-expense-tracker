import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useAppData } from '../../data/AppData';
import { AppSwitch, GLYPHS, Icon, IconTile, Pill, Screen } from '../../ui/kit';
import { RADIUS, overline, pkr, type, useTheme } from '../../ui/theme';
import type { Settings } from '../../store';

function Group({ title, footer, children }: { title: string; footer?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={[overline, { color: t.sec, paddingHorizontal: 6, marginTop: 6 }]}>{title}</Text>
      <View style={{ backgroundColor: t.card, borderRadius: RADIUS.card, borderWidth: 1, borderColor: t.cardEdge, overflow: 'hidden' }}>{children}</View>
      {footer ? <Text style={[type.footnote, { color: t.sec, paddingHorizontal: 6, lineHeight: 19 }]}>{footer}</Text> : null}
    </View>
  );
}

function Row({ icon, fg, bg, label, sub, right, onPress, last, destructive }: {
  icon: string; fg: string; bg: string; label: string; sub?: string; right?: ReactNode; onPress?: () => void; last?: boolean; destructive?: boolean;
}) {
  const t = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 8, paddingHorizontal: 14, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: t.sep }}>
      <IconTile d={icon} fg={fg} bg={bg} size={40} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, fontWeight: '500', color: destructive ? t.danger : t.label }}>{label}</Text>
        {sub ? <Text style={[type.footnote, { color: t.sec, lineHeight: 18 }]}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ backgroundColor: pressed ? t.fill : 'transparent' })}>
      {body}
    </Pressable>
  );
}

function Chevron() {
  const t = useTheme();
  return <Icon d={GLYPHS.chevron} size={16} color={t.sec} strokeWidth={2.4} />;
}

/** A source's state. A status ("On") is text plus a chevron to its settings; an action ("Connect") is a solid pill. */
function Value({ text, pill }: { text: string; pill: 'on' | 'neutral' | 'action' }) {
  if (pill === 'action') return <Pill label={text} tone="action" />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Pill label={text} tone={pill} />
      <Chevron />
    </View>
  );
}

/** Number field that saves on blur; empty means "not set". A filled, borderless field like search, so it never reads as a button. */
function NumberField({ value, placeholder, onSave, label, max, prefix }: { value: number | null; placeholder: string; onSave: (n: number | null) => void; label: string; max?: number; prefix?: string }) {
  const t = useTheme();
  const [text, setText] = useState(value != null ? String(value) : '');
  useEffect(() => setText(value != null ? String(value) : ''), [value]);
  const commit = () => {
    const n = text.trim() ? Number(text.replace(/[^0-9.]/g, '')) : null;
    if (n != null && (!Number.isFinite(n) || n < 0 || (max != null && n > max))) {
      setText(value != null ? String(value) : '');
      return;
    }
    onSave(n);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, width: 120, minHeight: 40, paddingHorizontal: 12, borderRadius: RADIUS.control, backgroundColor: t.fill }}>
      {prefix && text ? <Text style={{ fontSize: 16, color: t.sec }}>{prefix}</Text> : null}
      <TextInput
        accessibilityLabel={label} value={text} onChangeText={setText} onEndEditing={commit} onSubmitEditing={commit}
        placeholder={placeholder} placeholderTextColor={t.sec} keyboardType="number-pad" returnKeyType="done"
        style={{ flex: 1, minHeight: 40, textAlign: 'right', fontSize: 16, fontWeight: '500', color: t.label, paddingVertical: 0 }}
      />
    </View>
  );
}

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
          <Row icon={GLYPHS.logout} fg={t.danger} bg={t.dangerBg} label="Log out" destructive last onPress={onLogOut} />
        </Group>
      ) : null}
      <Group title="Connected sources" footer="Messages are read on this phone. Only the amount, merchant and date are kept. Email forwarding is set up from the web dashboard.">
        {d.notifAvailable ? (
          <Row icon={GLYPHS.phone} fg={t.accent} bg={t.accentTint} label="SMS & wallet alerts" sub="Bank SMS, JazzCash, Easypaisa, bank apps"
            right={<Value text={d.notifAccess ? 'On' : 'Off'} pill={d.notifAccess ? 'on' : 'neutral'} />} onPress={d.openNotificationSettings} />
        ) : (
          <Row icon={GLYPHS.phone} fg={t.sec} bg={t.fill} label="SMS & wallet alerts" sub="Android only, in the full app build" />
        )}
        <Row icon={GLYPHS.mail} fg={t.danger} bg={t.dangerBg} label="Gmail" sub={d.gmailEmail ?? 'Import bank alert emails'}
          right={<Value text={d.syncing ? 'Syncing…' : d.gmailEmail ? 'Connected' : 'Connect'} pill={d.syncing ? 'neutral' : d.gmailEmail ? 'on' : 'action'} />} onPress={onGmail} />
        <Row icon={GLYPHS.refresh} fg={t.accent} bg={t.accentTint} label="Set up sources again" right={<Chevron />} onPress={() => router.push('/onboarding')} last />
      </Group>

      <Group title="Money setup" footer={s.balance == null && alertBalance != null ? `Using ${pkr(alertBalance)} from your latest bank alert.` : 'Used to work out what is safe to spend until payday.'}>
        <Row icon={GLYPHS.card} fg={t.accent} bg={t.accentTint} label="Current balance" sub="In your main account now"
          right={<NumberField label="Current balance in rupees" prefix="Rs" value={s.balance} placeholder={alertBalance != null ? 'From alerts' : 'Not set'} onSave={n => d.updateSettings({ balance: n })} />} />
        <Row icon={GLYPHS.calendar} fg={t.warn} bg={t.warnBg} label="Payday" sub={d.payday ? `Next: ${d.payday.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}` : 'Day of the month'} last
          right={<NumberField label="Payday, day of month" value={s.paydayDay} placeholder="Not set" max={31} onSave={n => d.updateSettings({ paydayDay: n ? Math.round(n) || null : null })} />} />
      </Group>

      <Group title="Alerts">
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

      <Text style={[type.footnote, { color: t.sec, textAlign: 'center', marginTop: 8 }]}>Version {Constants.expoConfig?.version ?? '—'}</Text>
    </Screen>
  );
}

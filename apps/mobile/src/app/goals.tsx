import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { averageMonthlySavings, goalProgress, type Goal } from '@smart-expense/engine';
import { useAppData } from '../data/AppData';
import { CapsuleButton, Card, EmptyState, GLYPHS, Icon, SheetHeader, TextButton, chipLook } from '../ui/kit';
import { ProgressBar } from '../ui/list';
import { RADIUS, overline, pkr, type, useTheme } from '../ui/theme';

/** Deadline choices: end of the month that many months from now; 0 = no deadline. */
const SPANS: [number, string][] = [[0, 'No date'], [3, '3 months'], [6, '6 months'], [12, '1 year'], [24, '2 years']];

function deadlineIn(months: number, now: Date): string | null {
  if (!months) return null;
  const end = new Date(now.getFullYear(), now.getMonth() + months, 0);
  return `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
}
const dateText = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
const digits = (s: string) => Number(s.replace(/[^0-9]/g, '')) || 0;

function MoneyInput({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (s: string) => void; placeholder: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4 }]}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 46, paddingHorizontal: 14, borderRadius: RADIUS.control, backgroundColor: t.fill }}>
        <Text style={{ fontSize: 17, color: t.sec }}>Rs</Text>
        <TextInput
          accessibilityLabel={`${label} in rupees`} value={value} onChangeText={s => onChange(s.replace(/[^0-9]/g, ''))} keyboardType="number-pad"
          placeholder={placeholder} placeholderTextColor={t.sec} style={{ flex: 1, minHeight: 44, fontSize: 17, color: t.label }}
        />
      </View>
    </View>
  );
}

/** Add or edit form. */
function GoalForm({ goal, onSave, onCancel, onDelete }: { goal: Goal | null; onSave: (g: Goal) => void; onCancel: () => void; onDelete?: () => void }) {
  const t = useTheme();
  const now = new Date();
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(goal ? String(goal.target) : '');
  const [saved, setSaved] = useState(goal ? String(goal.saved) : '');
  // Editing keeps the current deadline until another span is picked.
  const [span, setSpan] = useState<number | 'keep'>(goal?.deadline ? 'keep' : goal ? 0 : 6);
  const ok = name.trim().length > 0 && digits(target) > 0;
  const submit = () => onSave({
    id: goal?.id ?? `g${Date.now().toString(36)}`,
    name: name.trim().slice(0, 60),
    target: digits(target),
    saved: Math.min(digits(saved), 1e12),
    deadline: span === 'keep' ? goal!.deadline : deadlineIn(span, now),
  });
  return (
    <Card style={{ gap: 14 }}>
      <Text accessibilityRole="header" style={[type.headline, { color: t.heading }]}>{goal ? 'Edit goal' : 'New goal'}</Text>
      <View style={{ gap: 6 }}>
        <Text style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4 }]}>Saving for</Text>
        <TextInput
          accessibilityLabel="Goal name" value={name} onChangeText={setName} placeholder="e.g. Motorbike, Emergency fund" maxLength={60}
          placeholderTextColor={t.sec} style={{ minHeight: 46, paddingHorizontal: 14, borderRadius: RADIUS.control, backgroundColor: t.fill, fontSize: 17, color: t.label }}
        />
      </View>
      <MoneyInput label="Target" value={target} onChange={setTarget} placeholder="150000" />
      <MoneyInput label="Saved so far" value={saved} onChange={setSaved} placeholder="0" />
      <View style={{ gap: 6 }}>
        <Text style={[overline, { fontSize: 12, color: t.sec, paddingHorizontal: 4 }]}>Reach it by</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {goal?.deadline ? <Chip label={dateText(goal.deadline)} on={span === 'keep'} onPress={() => setSpan('keep')} /> : null}
          {SPANS.map(([m, label]) => <Chip key={m} label={label} on={span === m} onPress={() => setSpan(m)} />)}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        <CapsuleButton label={goal ? 'Save changes' : 'Add goal'} onPress={submit} disabled={!ok} />
        <CapsuleButton label="Cancel" kind="outline" onPress={onCancel} />
        {onDelete ? <TextButton label="Delete goal" color={t.danger} onPress={onDelete} /> : null}
      </View>
    </Card>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 14, borderRadius: RADIUS.pill, justifyContent: 'center', ...chipLook(t, on, pressed) })}>
      <Text style={{ fontSize: 15, fontWeight: on ? '600' : '500', color: on ? t.accent : t.label }}>{label}</Text>
    </Pressable>
  );
}

export default function GoalsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { txs, settings, updateSettings, showToast } = useAppData();
  const now = new Date();
  const [editing, setEditing] = useState<string | 'new' | null>(settings.goals.length ? null : 'new');
  const [adding, setAdding] = useState<Record<string, string>>({});
  const savings = useMemo(() => averageMonthlySavings(txs, new Date()), [txs]);

  const saveGoals = (goals: Goal[]) => updateSettings({ goals });
  const upsert = (g: Goal) => {
    const exists = settings.goals.some(x => x.id === g.id);
    saveGoals(exists ? settings.goals.map(x => (x.id === g.id ? g : x)) : [...settings.goals, g]);
    setEditing(null);
    showToast(exists ? 'Goal updated' : 'Goal added');
  };
  const remove = (g: Goal) =>
    Alert.alert(`Delete "${g.name}"?`, 'The goal and the amount saved towards it are removed from the app. Your transactions are not affected.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { saveGoals(settings.goals.filter(x => x.id !== g.id)); setEditing(null); showToast('Goal deleted'); } },
    ]);
  const addMoney = (g: Goal) => {
    const n = digits(adding[g.id] ?? '');
    if (!n) return;
    saveGoals(settings.goals.map(x => (x.id === g.id ? { ...x, saved: x.saved + n } : x)));
    setAdding(a => ({ ...a, [g.id]: '' }));
    showToast(`Added ${pkr(n)} to ${g.name}`);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.sheet }}>
      <SheetHeader title="Goals" right={<TextButton label="Done" bold onPress={() => router.back()} />} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 14 }} keyboardShouldPersistTaps="handled">
        {savings != null ? (
          <Text style={[type.subhead, { color: t.sec, paddingHorizontal: 4, lineHeight: 21 }]}>
            {savings > 0
              ? `Money in minus spending has averaged ${pkr(savings)} a month recently. Goals compare against this.`
              : `Recently you've spent ${pkr(-savings)} a month more than came in, so there is nothing left over for goals yet.`}
          </Text>
        ) : null}

        {!settings.goals.length && editing !== 'new' ? (
          <EmptyState title="No goals yet" body="Save towards something: a bike, a trip, an emergency fund. We'll show what to put aside each month." />
        ) : null}

        {settings.goals.map(g => {
          if (editing === g.id) return <GoalForm key={g.id} goal={g} onSave={upsert} onCancel={() => setEditing(null)} onDelete={() => remove(g)} />;
          const p = goalProgress(g, now, savings);
          const status = p.reached ? 'Reached' : p.overdue ? 'Deadline passed' : p.onTrack === false ? 'Behind plan' : p.onTrack ? 'On track' : null;
          const statusColor = p.reached || p.onTrack ? t.income : t.warn;
          return (
            <Card key={g.id} style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[type.headline, { color: t.heading }]}>{g.name}</Text>
                  <Text style={[type.subhead, { color: t.sec }]}>{pkr(g.saved)} of {pkr(g.target)}{g.deadline ? ` · by ${dateText(g.deadline)}` : ''}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${g.name}`} onPress={() => setEditing(g.id)} hitSlop={6}
                  style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.fill : 'transparent' })}>
                  <Icon d={GLYPHS.pencil} size={18} color={t.accent} />
                </Pressable>
              </View>
              <ProgressBar share={p.share} color={p.reached || p.onTrack !== false ? t.accentFill : t.warn} label={`${Math.round(p.share * 100)} percent of ${g.name} saved`} />
              <Text style={[type.footnote, { color: t.sec, lineHeight: 18 }]}>
                {status ? <Text style={{ color: statusColor, fontWeight: '600' }}>{status}. </Text> : null}
                {p.reached ? 'Well done.' : p.perMonth != null && !p.overdue ? `Put aside ${pkr(p.perMonth)} a month to make it.` : `${pkr(p.remaining)} to go.`}
              </Text>
              {!p.reached ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: RADIUS.control, backgroundColor: t.fill }}>
                    <Text style={{ fontSize: 16, color: t.sec }}>Rs</Text>
                    <TextInput
                      accessibilityLabel={`Amount to add to ${g.name}`} value={adding[g.id] ?? ''} keyboardType="number-pad" placeholder="Add saved money"
                      placeholderTextColor={t.sec} onChangeText={s => setAdding(a => ({ ...a, [g.id]: s.replace(/[^0-9]/g, '') }))} onSubmitEditing={() => addMoney(g)}
                      style={{ flex: 1, minHeight: 42, fontSize: 16, color: t.label }}
                    />
                  </View>
                  <TextButton label="Add" bold onPress={() => addMoney(g)} />
                </View>
              ) : null}
            </Card>
          );
        })}

        {editing === 'new'
          ? <GoalForm goal={null} onSave={upsert} onCancel={() => setEditing(null)} />
          : editing === null ? <CapsuleButton label="Add a goal" kind={settings.goals.length ? 'outline' : 'primary'} onPress={() => setEditing('new')} /> : null}
      </ScrollView>
    </View>
  );
}

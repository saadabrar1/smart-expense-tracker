import { Text, View } from 'react-native';
import type { Due, PersonLedger } from '@smart-expense/engine';
import { useTheme, type Theme } from './theme';

/** Shared pieces of the People tab and a person's page. */

/** "due today", "due tomorrow", "due Fri 26 Dec", "3 days overdue". */
export function dueText(d: Due): string {
  if (d.daysUntil < 0) return `${-d.daysUntil} day${d.daysUntil === -1 ? '' : 's'} overdue`;
  if (d.daysUntil === 0) return 'due today';
  if (d.daysUntil === 1) return 'due tomorrow';
  return `due ${new Date(`${d.dueOn}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`;
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const t = useTheme();
  const initials = name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.accentTint, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.4, fontWeight: '700', color: t.accent }}>{initials}</Text>
    </View>
  );
}

/** One line under a person's name: who owes whom, and the next date. */
export function balanceLine(p: PersonLedger): string {
  if (p.settled) return 'All settled';
  const next = p.net > 0 ? p.duesIn[0] : p.duesOut[0];
  return `${p.net > 0 ? 'Owes you' : 'You owe'}${next ? ` · ${dueText(next)}` : ''}`;
}

export function balanceColor(p: PersonLedger, t: Theme): string {
  return p.settled ? t.sec : p.net > 0 ? t.income : t.warn;
}


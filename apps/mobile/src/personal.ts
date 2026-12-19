import { personalAlerts, udhaarLedger, udhaarReminders, type Category, type PersonalAlert, type UdhaarEntry } from '@smart-expense/engine';
import type { Settings } from './store.ts';
import type { StoredTransaction } from './transactions.ts';

/**
 * The user's own alerts and picker order, from their settings and transactions.
 * Pure (no React Native imports) so it runs under node --test.
 */

export function alertsFor(txs: StoredTransaction[], s: Settings, now: Date, udhaar: UdhaarEntry[] = []): PersonalAlert[] {
  const reminders = udhaar.length ? udhaarReminders(udhaarLedger(udhaar, now), now) : [];
  return personalAlerts(txs, { budgets: s.budgets, goals: s.goals, prefs: s.alerts, mutedPayees: s.mutedPayees, udhaar: reminders }, now);
}

/** Alerts not yet sent as a phone notification. */
export function unsent(alerts: PersonalAlert[], sent: string[]): PersonalAlert[] {
  const done = new Set(sent);
  return alerts.filter(a => !done.has(a.id));
}

/**
 * Categories for a picker: the ones this user picks most (last 90 days) first, then the usual
 * order; hidden ones left out, except the one already chosen so an edit never loses it.
 */
export function pickerOrder(all: Category[], txs: StoredTransaction[], hidden: string[], now: Date, selected?: string): Category[] {
  const since = now.getTime() - 90 * 86_400_000;
  const uses = new Map<string, number>();
  for (const t of txs) {
    if (Date.parse(t.occurredAt) >= since) uses.set(t.category, (uses.get(t.category) ?? 0) + 1);
  }
  const off = new Set(hidden);
  return all
    .map((c, i) => ({ c, i, n: uses.get(c) ?? 0 }))
    .filter(x => !off.has(x.c) || x.c === selected)
    // 'Other' stays last: it's the fallback, not a habit.
    .sort((a, b) => (a.c === 'Other' ? 1 : 0) - (b.c === 'Other' ? 1 : 0) || b.n - a.n || a.i - b.i)
    .map(x => x.c);
}

/** Screen an alert opens when tapped. */
export function alertRoute(a: PersonalAlert): string {
  switch (a.kind) {
    case 'budget': return '/budgets';
    case 'goal': return '/goals';
    case 'unusual': return a.expense.key ? `/tx/${encodeURIComponent(a.expense.key)}` : '/activity';
    case 'upcoming': return '/';
    case 'udhaar': return `/person/${encodeURIComponent(a.reminder.personKey)}`;
  }
}

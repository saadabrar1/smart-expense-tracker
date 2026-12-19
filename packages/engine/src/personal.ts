import { countedSpend, spendCategory } from './transfers.ts';
import { isNotCounted } from './categorizer.ts';
import { describeReminder, type UdhaarReminder } from './udhaar.ts';
import type { Breakdown } from './types.ts';

/**
 * Personal money tools, all worked out from the user's own transactions: budgets (and limits
 * suggested from past months), payments that come back every month, unusually large expenses,
 * savings goals, and the alerts these raise. Pure: no storage, no clock (`now` is passed in).
 */

const DAY = 86_400_000;

/** What these calculations need from a transaction (stored ones have an ISO date string). */
export interface Spendable {
  amount: number;
  direction: 'debit' | 'credit';
  category: string;
  merchant?: string | null;
  isTransfer?: boolean;
  breakdown?: Breakdown | null;
  occurredAt: Date | string;
  key?: string;
}

/** Categories that are never spending to budget for or payments to remind about. */
const NOT_SPENDING = new Set(['Income', 'Transfers']);

const time = (t: Spendable) => (typeof t.occurredAt === 'string' ? Date.parse(t.occurredAt) : t.occurredAt.getTime());
const spendOf = (t: Spendable) => countedSpend({ ...t, isTransfer: !!t.isTransfer, breakdown: t.breakdown ?? undefined });
const categoryOf = (t: Spendable) => spendCategory({ ...t, isTransfer: !!t.isTransfer, breakdown: t.breakdown ?? undefined });

const monthStart = (d: Date, add = 0) => new Date(d.getFullYear(), d.getMonth() + add, 1);
const daysInMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Rounds a limit up to a friendly figure: Rs 100 steps below 2,000, Rs 500 steps above. */
const friendly = (n: number) => (n < 2000 ? Math.ceil(n / 100) * 100 : Math.ceil(n / 500) * 500);

/** "2026-12" for a date, in local time. */
export function monthId(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * The full months before this one that the data covers (newest first, at most `max`). A month the
 * history starts part-way through only counts if it starts in its first week, so a new account's
 * first half-month doesn't drag the averages down.
 */
export function coveredMonths(txs: Spendable[], now: Date, max = 3): Date[] {
  if (!txs.length) return [];
  const first = new Date(Math.min(...txs.map(time)));
  const out: Date[] = [];
  for (let i = 1; i <= max; i++) {
    const m = monthStart(now, -i);
    const covered = first < m || (first.getFullYear() === m.getFullYear() && first.getMonth() === m.getMonth() && first.getDate() <= 7);
    if (!covered) break;
    out.push(m);
  }
  return out;
}

function spendIn(txs: Spendable[], from: Date, to: Date) {
  const byCategory = new Map<string, number>();
  let total = 0;
  for (const t of txs) {
    const at = time(t);
    if (at < from.getTime() || at >= to.getTime()) continue;
    const s = spendOf(t);
    if (s <= 0) continue;
    total += s;
    byCategory.set(categoryOf(t), (byCategory.get(categoryOf(t)) ?? 0) + s);
  }
  return { total, byCategory };
}

// ── Budgets ───────────────────────────────────────────────────────────────────────────────────

/** Monthly limits: one overall, and per category. */
export interface Budgets {
  total: number | null;
  byCategory: Record<string, number>;
}

export interface BudgetSuggestion extends Budgets {
  /** How many full months the suggestion is based on (0: too little history to suggest). */
  months: number;
}

/**
 * Limits suggested from what the user really spends: the average month over the last (up to)
 * three full months, for categories spent on in at least half of them, rounded up a little.
 */
export function suggestBudgets(txs: Spendable[], now: Date): BudgetSuggestion {
  const months = coveredMonths(txs, now);
  if (!months.length) return { total: null, byCategory: {}, months: 0 };
  const perMonth = months.map(m => spendIn(txs, m, monthStart(m, 1)));
  const categories = new Set(perMonth.flatMap(p => [...p.byCategory.keys()]));
  const byCategory: Record<string, number> = {};
  for (const c of categories) {
    if (NOT_SPENDING.has(c)) continue;
    const amounts = perMonth.map(p => p.byCategory.get(c) ?? 0);
    if (amounts.filter(a => a > 0).length < Math.ceil(months.length / 2)) continue;
    const avg = amounts.reduce((a, b) => a + b, 0) / months.length;
    if (avg >= 300) byCategory[c] = friendly(avg * 1.05);
  }
  const avgTotal = perMonth.reduce((a, p) => a + p.total, 0) / months.length;
  return { total: avgTotal > 0 ? Math.ceil((avgTotal * 1.05) / 1000) * 1000 : null, byCategory, months: months.length };
}

export type BudgetState = 'ok' | 'pace' | 'near' | 'over';

export interface BudgetProgress {
  /** A category, or null for the overall budget. */
  category: string | null;
  limit: number;
  spent: number;
  /** spent / limit (can exceed 1). */
  share: number;
  /** Where this month ends at the pace so far. */
  projected: number;
  left: number;
  state: BudgetState;
}

/**
 * This month's spending against each limit. `alertAt` is the share at which a budget is "near"
 * (0.8 = 80%). "pace" means it's still under, but on course to go over by month end.
 */
export function budgetProgress(txs: Spendable[], budgets: Budgets, now: Date, alertAt = 0.8): BudgetProgress[] {
  const from = monthStart(now);
  const { total, byCategory } = spendIn(txs, from, new Date(now.getTime() + 1));
  const days = daysInMonth(now);
  // Days gone, counting today as a whole day so a morning doesn't look like a spending spree.
  const elapsed = Math.min(days, now.getDate());
  const one = (category: string | null, limit: number, spent: number): BudgetProgress => {
    const projected = (spent / elapsed) * days;
    const share = spent / limit;
    const state: BudgetState =
      spent > limit ? 'over' : share >= alertAt ? 'near' : elapsed >= 7 && projected > limit * 1.1 ? 'pace' : 'ok';
    return { category, limit, spent, share, projected, left: Math.max(0, limit - spent), state };
  };
  const out: BudgetProgress[] = [];
  if (budgets.total && budgets.total > 0) out.push(one(null, budgets.total, total));
  for (const [c, limit] of Object.entries(budgets.byCategory)) {
    if (limit > 0) out.push(one(c, limit, byCategory.get(c) ?? 0));
  }
  return out;
}

/** This month's spending per category, biggest first: to show what has no budget yet. */
export function spentThisMonth(txs: Spendable[], now: Date): { category: string; amount: number }[] {
  const { byCategory } = spendIn(txs, monthStart(now), new Date(now.getTime() + 1));
  return [...byCategory.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

// ── Payments that come back every month ──────────────────────────────────────────────────────

export interface UpcomingPayment {
  /** Stable id for the payee, to hide its reminders. */
  id: string;
  merchant: string;
  category: string;
  /** The last amount paid. */
  amount: number;
  dueOn: Date;
  /** Whole days from today (0 = today). */
  daysUntil: number;
  /** Months it was seen in. */
  months: number;
}

/** "K-Electric Bill 0423" and "K-ELECTRIC BILL" are one payee. */
export function payeeId(merchant: string): string {
  return merchant.toLowerCase().replace(/[^a-z؀-ۿ ]+/g, ' ').trim().split(/\s+/).slice(0, 3).join(' ');
}

/** Everyday spending is frequent, not a bill: these aren't reminded even if they repeat. */
const EVERYDAY = new Set(['Food & Dining', 'Groceries', 'Transport', 'Fuel', 'Shopping', 'Clothing', 'Cash Withdrawal', 'Bank Charges', 'Other']);

/**
 * Payments seen once a month around the same date for a similar amount in at least two of the
 * last six months, and paid within the last 45 days, with the date the next one is expected.
 */
export function findUpcoming(txs: Spendable[], now: Date, withinDays = 31): UpcomingPayment[] {
  const since = monthStart(now, -6).getTime();
  const groups = new Map<string, Spendable[]>();
  for (const t of txs) {
    if (t.direction !== 'debit' || t.isTransfer || !t.merchant?.trim()) continue;
    if (NOT_SPENDING.has(t.category) || EVERYDAY.has(t.category) || time(t) < since || time(t) > now.getTime()) continue;
    const id = payeeId(t.merchant);
    if (!id) continue;
    groups.set(id, [...(groups.get(id) ?? []), t]);
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const out: UpcomingPayment[] = [];
  for (const [id, list] of groups) {
    const byMonth = new Map<string, Spendable[]>();
    for (const t of list) byMonth.set(monthId(new Date(time(t))), [...(byMonth.get(monthId(new Date(time(t)))) ?? []), t]);
    if (byMonth.size < 2 || [...byMonth.values()].some(m => m.length > 2)) continue;
    const sorted = [...list].sort((a, b) => time(a) - time(b));
    const last = sorted[sorted.length - 1];
    if (now.getTime() - time(last) > 45 * DAY) continue;
    const days = sorted.map(t => new Date(time(t)).getDate());
    const day = Math.round(median(days));
    if (days.some(d => Math.abs(d - day) > 5)) continue;
    const amounts = sorted.map(t => t.amount);
    const typical = median(amounts);
    const spread = last.category === 'Bills & Utilities' ? 0.6 : 0.3;
    if (amounts.some(a => Math.abs(a - typical) > typical * spread)) continue;

    const paidThisMonth = byMonth.has(monthId(now));
    const at = (m: Date) => new Date(m.getFullYear(), m.getMonth(), Math.min(day, daysInMonth(m)));
    // Paid this month, or its date has passed with no payment seen (often an auto-debit with no
    // alert): the next one is next month's.
    let dueOn = at(monthStart(now));
    if (paidThisMonth || dueOn < today) dueOn = at(monthStart(now, 1));
    const daysUntil = Math.round((dueOn.getTime() - today.getTime()) / DAY);
    if (daysUntil > withinDays) continue;
    out.push({ id, merchant: last.merchant!.trim(), category: last.category, amount: last.amount, dueOn, daysUntil, months: byMonth.size });
  }
  return out.sort((a, b) => a.dueOn.getTime() - b.dueOn.getTime());
}

// ── Unusual expenses ─────────────────────────────────────────────────────────────────────────

export interface UnusualExpense {
  key: string | null;
  merchant: string | null;
  category: string;
  amount: number;
  occurredAt: Date;
  /** What is normal: the usual payment in this category or at this merchant. */
  typical: number;
  /** Compared with the merchant's own past payments, or the category's. */
  basis: 'merchant' | 'category';
}

/**
 * Expenses in the last `days` days that are far bigger than usual: at least twice this merchant's
 * usual payment, or three times the category's, compared with the 90 days before each, and at
 * least Rs 2,000 so small change never raises an alert.
 */
export function findUnusual(txs: Spendable[], now: Date, days = 7): UnusualExpense[] {
  const spends = txs.filter(t => spendOf(t) > 0 && !t.isTransfer && !NOT_SPENDING.has(t.category));
  const recent = spends.filter(t => time(t) > now.getTime() - days * DAY && time(t) <= now.getTime());
  const out: UnusualExpense[] = [];
  for (const t of recent) {
    if (t.amount < 2000) continue;
    const before = spends.filter(p => p !== t && time(p) < time(t) && time(p) >= time(t) - 90 * DAY);
    const id = t.merchant ? payeeId(t.merchant) : '';
    const sameMerchant = id ? before.filter(p => p.merchant && payeeId(p.merchant) === id) : [];
    const sameCategory = before.filter(p => p.category === t.category);
    let found: UnusualExpense | null = null;
    if (sameMerchant.length >= 2) {
      const typical = median(sameMerchant.map(p => p.amount));
      if (t.amount >= typical * 2 && t.amount - typical >= 1000) found = { ...base(t), typical, basis: 'merchant' };
    } else if (sameCategory.length >= 3) {
      const typical = median(sameCategory.map(p => p.amount));
      if (t.amount >= typical * 3 && t.amount - typical >= 2000) found = { ...base(t), typical, basis: 'category' };
    }
    if (found) out.push(found);
  }
  return out.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
}

const base = (t: Spendable) => ({
  key: t.key ?? null, merchant: t.merchant ?? null, category: t.category, amount: t.amount, occurredAt: new Date(time(t)),
});

// ── Goals ────────────────────────────────────────────────────────────────────────────────────

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  /** "2027-06-30", or null for no deadline. */
  deadline: string | null;
}

/** Money in minus spending, per month, averaged over the last (up to) three full months. */
export function averageMonthlySavings(txs: Spendable[], now: Date): number | null {
  const months = coveredMonths(txs, now);
  if (!months.length) return null;
  let net = 0;
  for (const m of months) {
    const to = monthStart(m, 1);
    for (const t of txs) {
      const at = time(t);
      if (at < m.getTime() || at >= to.getTime()) continue;
      if (t.direction === 'credit' && !t.isTransfer && !isNotCounted(t.category)) net += t.amount;
      else net -= spendOf(t);
    }
  }
  return net / months.length;
}

export interface GoalProgress {
  share: number;
  remaining: number;
  reached: boolean;
  /** Whole months to the deadline (at least 1), or null without one. */
  monthsLeft: number | null;
  /** What has to be put aside each month to make the deadline. */
  perMonth: number | null;
  /** Whether the average monthly savings cover perMonth (null: no deadline or no history). */
  onTrack: boolean | null;
  overdue: boolean;
}

export function goalProgress(goal: Goal, now: Date, monthlySavings: number | null): GoalProgress {
  const remaining = Math.max(0, goal.target - goal.saved);
  const reached = remaining === 0;
  let monthsLeft: number | null = null;
  let overdue = false;
  if (goal.deadline) {
    const end = new Date(`${goal.deadline}T23:59:59`);
    overdue = end.getTime() < now.getTime();
    monthsLeft = Math.max(1, (end.getFullYear() - now.getFullYear()) * 12 + end.getMonth() - now.getMonth() + (end.getDate() >= now.getDate() ? 0 : -1) + 1);
  }
  const perMonth = monthsLeft != null && !reached ? Math.ceil(remaining / monthsLeft) : null;
  const onTrack = reached ? true : perMonth == null || monthlySavings == null ? null : !overdue && monthlySavings >= perMonth;
  return { share: goal.target > 0 ? Math.min(1, goal.saved / goal.target) : 0, remaining, reached, monthsLeft, perMonth, onTrack, overdue };
}

// ── Alerts ───────────────────────────────────────────────────────────────────────────────────

export interface AlertPrefs {
  budget: boolean;
  /** Share of a budget that triggers the "near" alert (0.5–1). */
  budgetAt: number;
  upcoming: boolean;
  /** How many days before a payment to remind. */
  upcomingDays: number;
  unusual: boolean;
  goals: boolean;
  /** Udhaar dues: money to get back that is due, money to repay soon. */
  udhaar: boolean;
}

export const DEFAULT_ALERT_PREFS: AlertPrefs = { budget: true, budgetAt: 0.8, upcoming: true, upcomingDays: 3, unusual: true, goals: true, udhaar: true };

export type PersonalAlert =
  | { kind: 'budget'; id: string; budget: BudgetProgress }
  | { kind: 'upcoming'; id: string; payment: UpcomingPayment }
  | { kind: 'unusual'; id: string; expense: UnusualExpense }
  | { kind: 'goal'; id: string; goal: Goal; progress: GoalProgress; state: 'reached' | 'behind' | 'overdue' }
  | { kind: 'udhaar'; id: string; reminder: UdhaarReminder };

export interface AlertInput {
  budgets: Budgets;
  goals: Goal[];
  prefs: AlertPrefs;
  /** Payee ids the user stopped reminders for. */
  mutedPayees?: string[];
  /** Udhaar dues worth a reminder (udhaarReminders). */
  udhaar?: UdhaarReminder[];
}

/**
 * What deserves the user's attention now, most urgent first. Each alert has an id that stays the
 * same while the situation does, so a phone notification is sent once, not on every check.
 */
export function personalAlerts(txs: Spendable[], input: AlertInput, now: Date): PersonalAlert[] {
  const { prefs } = input;
  const month = monthId(now);
  const out: PersonalAlert[] = [];
  if (prefs.budget) {
    for (const b of budgetProgress(txs, input.budgets, now, prefs.budgetAt)) {
      if (b.state === 'ok') continue;
      out.push({ kind: 'budget', id: `budget:${b.category ?? 'total'}:${month}:${b.state}`, budget: b });
    }
  }
  if (prefs.upcoming) {
    const muted = new Set(input.mutedPayees ?? []);
    for (const p of findUpcoming(txs, now, prefs.upcomingDays)) {
      if (!muted.has(p.id)) out.push({ kind: 'upcoming', id: `upcoming:${p.id}:${p.dueOn.toDateString()}`, payment: p });
    }
  }
  if (prefs.unusual) {
    for (const u of findUnusual(txs, now)) {
      out.push({ kind: 'unusual', id: `unusual:${u.key ?? `${u.merchant}:${u.occurredAt.getTime()}`}`, expense: u });
    }
  }
  if (prefs.goals) {
    const savings = averageMonthlySavings(txs, now);
    for (const g of input.goals) {
      const p = goalProgress(g, now, savings);
      const state = p.reached ? 'reached' : p.overdue ? 'overdue' : p.onTrack === false ? 'behind' : null;
      if (state) out.push({ kind: 'goal', id: `goal:${g.id}:${state}:${state === 'reached' ? '' : month}`, goal: g, progress: p, state });
    }
  }
  if (prefs.udhaar !== false) {
    for (const r of input.udhaar ?? []) out.push({ kind: 'udhaar', id: r.id, reminder: r });
  }
  const rank = (a: PersonalAlert) =>
    a.kind === 'budget' ? (a.budget.state === 'over' ? 0 : a.budget.state === 'near' ? 2 : 4)
      : a.kind === 'upcoming' ? (a.payment.daysUntil <= 1 ? 1 : 3)
        : a.kind === 'unusual' ? 2
          : a.kind === 'udhaar' ? (a.reminder.daysUntil < 0 || a.reminder.direction === 'out' ? 1 : 3) : 5;
  return out.sort((a, b) => rank(a) - rank(b));
}

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;
const dueText = (d: number) => (d === 0 ? 'is due today' : d === 1 ? 'is due tomorrow' : `is due in ${d} days`);

/** Title and one-line detail for an alert: the same words on screen and in phone notifications. */
export function describeAlert(a: PersonalAlert): { title: string; body: string } {
  switch (a.kind) {
    case 'budget': {
      const b = a.budget;
      const name = b.category ?? 'Monthly budget';
      if (b.state === 'over') return { title: `${name}: over budget`, body: `${rs(b.spent)} spent of your ${rs(b.limit)} limit, ${rs(b.spent - b.limit)} over.` };
      if (b.state === 'near') return { title: `${name}: ${Math.round(b.share * 100)}% used`, body: `${rs(b.left)} left of ${rs(b.limit)} for this month.` };
      return { title: `${name}: heading over budget`, body: `At this pace you'll spend about ${rs(b.projected)} this month, above your ${rs(b.limit)} limit.` };
    }
    case 'upcoming': {
      const p = a.payment;
      return { title: `${p.merchant} ${dueText(p.daysUntil)}`, body: `Usually ${rs(p.amount)}, paid around the ${ordinal(p.dueOn.getDate())} of each month.` };
    }
    case 'unusual': {
      const u = a.expense;
      const where = u.merchant ?? u.category;
      return {
        title: `Unusual expense: ${rs(u.amount)}`,
        body: `${where}: ${u.basis === 'merchant' ? 'you usually pay' : `a ${u.category} payment is usually`} about ${rs(u.typical)}.`,
      };
    }
    case 'udhaar':
      return describeReminder(a.reminder);
    case 'goal': {
      const { goal: g, progress: p } = a;
      if (a.state === 'reached') return { title: `Goal reached: ${g.name}`, body: `You've saved ${rs(g.saved)} of ${rs(g.target)}.` };
      if (a.state === 'overdue') return { title: `${g.name}: deadline passed`, body: `${rs(p.remaining)} still to go. Set a new date to keep tracking it.` };
      return { title: `${g.name}: behind plan`, body: `Needs ${rs(p.perMonth ?? 0)} a month; you've been saving less than that.` };
    }
  }
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${s}`;
}

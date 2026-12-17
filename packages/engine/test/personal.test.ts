import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  averageMonthlySavings, budgetProgress, coveredMonths, describeAlert, DEFAULT_ALERT_PREFS, findUnusual, findUpcoming,
  goalProgress, payeeId, personalAlerts, suggestBudgets, type Spendable,
} from '../src/index.ts';

// SYNTHETIC spending history. "now" is 17 Dec 2026, 18:00 local time.
const now = new Date(2026, 11, 17, 18, 0);
const on = (m: number, d: number, h = 12) => new Date(2026, m, d, h);
let n = 0;
const spend = (amount: number, category: string, at: Date, merchant: string | null = null): Spendable =>
  ({ amount, direction: 'debit', category, merchant, occurredAt: at, key: `k${n++}` });
const income = (amount: number, at: Date): Spendable => ({ amount, direction: 'credit', category: 'Income', merchant: 'Salary', occurredAt: at });

/** Sep–Nov: salary 100k; food ~12k, groceries ~20k, K-Electric ~6k on the 10th, Netflix on the 5th. */
function history(): Spendable[] {
  const out: Spendable[] = [];
  for (const m of [8, 9, 10]) {
    out.push(income(100_000, on(m, 1)));
    out.push(spend(6000 + m * 100, 'Food & Dining', on(m, 8)), spend(6000, 'Food & Dining', on(m, 20)));
    out.push(spend(10_000, 'Groceries', on(m, 3)), spend(10_000, 'Groceries', on(m, 18)));
    out.push(spend(5500 + m * 50, 'Bills & Utilities', on(m, 10), `K-Electric Bill ${m}042`));
    out.push(spend(1100, 'Entertainment', on(m, 5), 'NETFLIX.COM'));
  }
  return out;
}

test('only full months count as history; a first half-month does not', () => {
  assert.equal(coveredMonths(history(), now).length, 3);
  assert.equal(coveredMonths([spend(100, 'Food & Dining', on(10, 15))], now).length, 0, 'started mid-November');
  assert.equal(coveredMonths([spend(100, 'Food & Dining', on(10, 4))], now).length, 1, 'started in the first week');
  assert.deepEqual(coveredMonths([], now), []);
});

test('suggested budgets come from the average month, rounded up a little', () => {
  const s = suggestBudgets(history(), now);
  assert.equal(s.months, 3);
  // Food averages 12,900 → +5% = 13,545 → 14,000
  assert.equal(s.byCategory['Food & Dining'], 14_000);
  assert.equal(s.byCategory.Groceries, 21_000);
  assert.equal(s.byCategory.Entertainment, 1200);
  assert.equal(s.byCategory.Income, undefined, 'income is never budgeted');
  assert.ok(s.total! >= 40_000 && s.total! % 1000 === 0);
});

test('no history: nothing is suggested', () => {
  assert.deepEqual(suggestBudgets([], now), { total: null, byCategory: {}, months: 0 });
});

test('a category spent on once in three months gets no suggested limit', () => {
  const s = suggestBudgets([...history(), spend(9000, 'Clothing', on(9, 12))], now);
  assert.equal(s.byCategory.Clothing, undefined);
});

test('budget progress: ok, near, over and heading over', () => {
  const txs = [
    spend(9000, 'Food & Dining', on(11, 2)),
    spend(17_000, 'Groceries', on(11, 5)),
    spend(4000, 'Transport', on(11, 9)),
    spend(1500, 'Health', on(11, 15)),
    spend(99_999, 'Groceries', on(10, 30)), // last month: not counted
  ];
  const p = budgetProgress(txs, { total: 40_000, byCategory: { 'Food & Dining': 8000, Groceries: 20_000, Transport: 6000, Health: 5000 } }, now);
  const by = (c: string | null) => p.find(x => x.category === c)!;
  assert.equal(by('Food & Dining').state, 'over');
  assert.equal(by('Groceries').state, 'near', '85% used');
  assert.equal(by('Transport').state, 'pace', 'Rs 4,000 in 17 days → ~7,300 by month end');
  assert.equal(by('Health').state, 'ok');
  assert.equal(by(null).spent, 31_500);
  assert.equal(by(null).left, 8500);
});

test('a transfer between own accounts counts only its fee toward budgets', () => {
  const transfer: Spendable = {
    amount: 50_000, direction: 'debit', category: 'Transfers', isTransfer: true, occurredAt: on(11, 3),
    breakdown: { base: 49_950, charges: [{ kind: 'fee', label: 'Fee', amount: 50 }] },
  };
  const [total] = budgetProgress([transfer], { total: 10_000, byCategory: {} }, now);
  assert.equal(total.spent, 50);
});

test('monthly bills are found with the date they are next due', () => {
  const up = findUpcoming(history(), now);
  const ke = up.find(p => p.merchant.startsWith('K-Electric'))!;
  assert.ok(ke, 'K-Electric found');
  assert.equal(ke.id, 'k electric bill');
  // Paid on the 10th each month; the 10th of December has passed unpaid, so the next is 10 Jan.
  assert.equal(ke.dueOn.getMonth(), 0);
  assert.equal(ke.dueOn.getDate(), 10);
  const nf = up.find(p => p.merchant === 'NETFLIX.COM')!;
  assert.equal(nf.dueOn.getDate(), 5);
});

test('a bill due in a few days is reminded; groceries, even monthly, are not', () => {
  const at = new Date(2026, 11, 8, 9);
  const up = findUpcoming(history(), at, 3);
  assert.deepEqual(up.map(p => p.merchant), ['K-Electric Bill 10042']);
  assert.equal(up[0].daysUntil, 2);
  assert.match(describeAlert({ kind: 'upcoming', id: 'x', payment: up[0] }).title, /due in 2 days/);
});

test('a bill already paid this month is due next month', () => {
  const txs = [...history(), spend(6100, 'Bills & Utilities', on(11, 9), 'K-Electric Bill 11042')];
  const ke = findUpcoming(txs, now).find(p => p.id === 'k electric bill')!;
  assert.equal(ke.dueOn.getMonth(), 0);
  assert.equal(ke.amount, 6100);
});

test('payments on scattered dates or with wild amounts are not bills', () => {
  const txs = [
    spend(2000, 'Health', on(9, 2), 'City Pharmacy'), spend(2000, 'Health', on(10, 25), 'City Pharmacy'),
    spend(1000, 'Education', on(9, 6), 'Books Co'), spend(9000, 'Education', on(10, 6), 'Books Co'),
  ];
  assert.deepEqual(findUpcoming(txs, now), []);
});

test('one payment is not a pattern', () => {
  assert.deepEqual(findUpcoming([spend(3000, 'Rent', on(10, 1), 'Landlord')], now), []);
});

test('payee ids ignore account numbers and case', () => {
  assert.equal(payeeId('K-ELECTRIC BILL 0423'), payeeId('K-Electric Bill 9981'));
});

test('an expense far above this merchant\'s usual is unusual', () => {
  const txs = [...history(), spend(18_000, 'Bills & Utilities', on(11, 15), 'K-Electric Bill 12042')];
  const u = findUnusual(txs, now);
  assert.equal(u.length, 1);
  assert.equal(u[0].basis, 'merchant');
  assert.equal(u[0].amount, 18_000);
  assert.match(describeAlert({ kind: 'unusual', id: 'x', expense: u[0] }).body, /usually pay about Rs 5,975/);
});

test('an expense far above the category\'s usual is unusual', () => {
  const txs = [...history(), spend(45_000, 'Groceries', on(11, 16), 'Imtiaz')];
  const u = findUnusual(txs, now);
  assert.equal(u.length, 1);
  assert.equal(u[0].basis, 'category');
  assert.equal(u[0].typical, 10_000);
});

test('normal or small expenses, older ones and transfers are never unusual', () => {
  const txs = [
    ...history(),
    spend(11_000, 'Groceries', on(11, 16), 'Imtiaz'),
    spend(1900, 'Food & Dining', on(11, 16), 'Cafe'),
    spend(90_000, 'Groceries', on(11, 1), 'Imtiaz'), // more than 7 days ago
    { amount: 200_000, direction: 'debit', category: 'Transfers', isTransfer: true, occurredAt: on(11, 16) } as Spendable,
  ];
  assert.deepEqual(findUnusual(txs, now), []);
});

test('average monthly savings is income minus spending over full months', () => {
  // Each month: 100,000 in; food 6,800–7,000 + 6,000, groceries 20,000, K-E ~6,000, Netflix 1,100.
  const s = averageMonthlySavings(history(), now)!;
  assert.ok(s > 60_000 && s < 70_000, String(s));
  assert.equal(averageMonthlySavings([], now), null);
});

test('goal progress: what to save per month and whether that is on track', () => {
  const goal = { id: 'g1', name: 'Bike', target: 150_000, saved: 30_000, deadline: '2027-06-30' };
  const p = goalProgress(goal, now, 25_000);
  assert.equal(p.remaining, 120_000);
  assert.equal(p.monthsLeft, 7); // Dec → Jun, counting this month
  assert.equal(p.perMonth, Math.ceil(120_000 / 7));
  assert.equal(p.onTrack, true);
  assert.equal(goalProgress(goal, now, 10_000).onTrack, false);
  assert.equal(goalProgress({ ...goal, deadline: null }, now, 10_000).onTrack, null);
  assert.equal(goalProgress({ ...goal, saved: 150_000 }, now, 0).reached, true);
  assert.equal(goalProgress({ ...goal, deadline: '2026-11-30' }, now, 99_999).overdue, true);
});

test('alerts: most urgent first, each with a stable id, and switched off ones are left out', () => {
  const txs = [
    ...history(),
    spend(14_000, 'Food & Dining', on(11, 12)),
    spend(18_000, 'Bills & Utilities', on(11, 15), 'K-Electric Bill 12042'),
  ];
  const input = {
    budgets: { total: null, byCategory: { 'Food & Dining': 12_000 } },
    goals: [{ id: 'g1', name: 'Bike', target: 900_000, saved: 0, deadline: '2027-01-31' }],
    prefs: DEFAULT_ALERT_PREFS,
  };
  const a = personalAlerts(txs, input, now);
  assert.deepEqual(a.map(x => x.kind), ['budget', 'unusual', 'goal']);
  assert.equal(a[0].id, 'budget:Food & Dining:2026-12:over');
  assert.deepEqual(personalAlerts(txs, input, now).map(x => x.id), a.map(x => x.id), 'same situation, same ids');
  assert.equal(describeAlert(a[0]).title, 'Food & Dining: over budget');
  assert.equal(describeAlert(a[2]).title, 'Bike: behind plan');

  const off = personalAlerts(txs, { ...input, prefs: { ...DEFAULT_ALERT_PREFS, budget: false, unusual: false, goals: false } }, now);
  assert.deepEqual(off, []);
});

test('muted payees get no reminder', () => {
  const at = new Date(2026, 11, 8, 9);
  const input = { budgets: { total: null, byCategory: {} }, goals: [], prefs: DEFAULT_ALERT_PREFS };
  assert.equal(personalAlerts(history(), input, at).filter(a => a.kind === 'upcoming').length, 1);
  assert.equal(personalAlerts(history(), { ...input, mutedPayees: ['k electric bill'] }, at).filter(a => a.kind === 'upcoming').length, 0);
});

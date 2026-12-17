import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ALERT_PREFS, type Category } from '@smart-expense/engine';
import { alertRoute, alertsFor, pickerOrder, unsent } from '../src/personal.ts';
import type { Settings } from '../src/store.ts';
import type { StoredTransaction } from '../src/transactions.ts';

const now = new Date(2026, 11, 17, 18, 0);
let n = 0;
const tx = (category: string, amount: number, at: Date, merchant: string | null = null): StoredTransaction => ({
  key: `k${n++}`, amount, currency: 'PKR', direction: 'debit', merchant, balance: null, accountHint: null, isTransfer: false,
  reference: null, counterpartyHint: null, bankCategory: null, occurredAt: at.toISOString(), sender: 'HBL', source: 'manual',
  parsedBy: 'manual', confidence: 1, category: category as Category, categorizedBy: 'user-rule', breakdown: null,
});

const settings = (over: Partial<Settings> = {}): Settings => ({
  balance: null, paydayDay: null, warnings: { runout: true, pace: true, jump: true, daily: false }, onboarded: true, budgetHintHidden: false,
  budgets: { total: null, byCategory: {} }, goals: [], alerts: DEFAULT_ALERT_PREFS, mutedPayees: [],
  home: { budget: true, upcoming: true, goals: true, summary: true, recent: true }, hiddenCategories: [], ...over,
});

test('alerts come from the user\'s own budgets and transactions', () => {
  const txs = [tx('Food & Dining', 9000, new Date(2026, 11, 3))];
  const a = alertsFor(txs, settings({ budgets: { total: null, byCategory: { 'Food & Dining': 8000 } } }), now);
  assert.equal(a.length, 1);
  assert.equal(a[0].kind, 'budget');
  assert.equal(alertRoute(a[0]), '/budgets');
  assert.deepEqual(alertsFor(txs, settings(), now), [], 'no budget, no budget alert');
  const off = settings({ budgets: { total: null, byCategory: { 'Food & Dining': 8000 } }, alerts: { ...DEFAULT_ALERT_PREFS, budget: false } });
  assert.deepEqual(alertsFor(txs, off, now), [], 'switched off');
});

test('the budget alert level setting decides when "near" fires', () => {
  const txs = [tx('Groceries', 7500, new Date(2026, 11, 3))];
  const s = (budgetAt: number) => settings({ budgets: { total: null, byCategory: { Groceries: 10_000 } }, alerts: { ...DEFAULT_ALERT_PREFS, budgetAt } });
  // On the 28th, so the pace (about Rs 8,300 by month end) is within the limit.
  const late = new Date(2026, 11, 28, 18, 0);
  assert.equal(alertsFor(txs, s(0.7), late).length, 1, '75% used, alert at 70%');
  assert.equal(alertsFor(txs, s(0.8), late).length, 0, '75% used, alert at 80%');
  assert.equal(alertsFor(txs, s(0.8), now)[0]?.id, 'budget:Groceries:2026-12:pace', 'mid-month the same spending is on pace to go over');
});

test('each alert is sent once', () => {
  const txs = [tx('Food & Dining', 9000, new Date(2026, 11, 3))];
  const a = alertsFor(txs, settings({ budgets: { total: null, byCategory: { 'Food & Dining': 8000 } } }), now);
  assert.equal(unsent(a, []).length, 1);
  assert.equal(unsent(a, [a[0].id]).length, 0);
});

test('an unusual expense opens its transaction', () => {
  const txs = [
    ...[1, 2, 3, 4].map(m => tx('Groceries', 5000, new Date(2026, 7 + m, 10), 'Imtiaz')),
    tx('Groceries', 30_000, new Date(2026, 11, 16), 'Imtiaz'),
  ];
  const a = alertsFor(txs, settings(), now).find(x => x.kind === 'unusual')!;
  assert.ok(a);
  assert.equal(alertRoute(a), `/tx/${encodeURIComponent(txs[4].key)}`);
});

test('pickers put the user\'s most-used categories first and leave hidden ones out', () => {
  const all: Category[] = ['Food & Dining', 'Groceries', 'Transport', 'Fuel', 'Other'];
  const txs = [
    tx('Fuel', 100, new Date(2026, 11, 1)), tx('Fuel', 100, new Date(2026, 11, 2)), tx('Transport', 100, new Date(2026, 11, 3)),
    tx('Other', 100, new Date(2026, 11, 4)), tx('Other', 100, new Date(2026, 11, 5)), tx('Other', 100, new Date(2026, 11, 6)),
    tx('Groceries', 100, new Date(2026, 1, 1)), // older than 90 days: not a habit any more
  ];
  assert.deepEqual(pickerOrder(all, txs, [], now), ['Fuel', 'Transport', 'Food & Dining', 'Groceries', 'Other']);
  assert.deepEqual(pickerOrder(all, txs, ['Groceries', 'Transport'], now), ['Fuel', 'Food & Dining', 'Other']);
  assert.deepEqual(pickerOrder(all, txs, ['Groceries'], now, 'Groceries'), ['Fuel', 'Transport', 'Food & Dining', 'Groceries', 'Other'], 'the chosen one stays');
});

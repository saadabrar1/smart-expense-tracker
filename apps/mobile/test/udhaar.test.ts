import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { UdhaarEntry } from '@smart-expense/engine';
import { applyLinks, unlink, udhaarCategory, withMatchedRepayments } from '../src/udhaar.ts';
import { mergeTransactions, type StoredTransaction } from '../src/transactions.ts';
import { fromUdhaarRow, toUdhaarRow, udhaarFingerprint, udhaarSyncable } from '../src/cloud/udhaarRows.ts';
import { alertsFor, alertRoute } from '../src/personal.ts';
import { DEFAULT_SETTINGS } from '../src/store.ts';

const NOW = new Date(2026, 11, 19, 10);
const iso = (d: number) => new Date(2026, 11, d, 12).toISOString();

const stx = (key: string, amount: number, direction: 'debit' | 'credit', merchant: string, d: number, extra: Partial<StoredTransaction> = {}): StoredTransaction => ({
  key, amount, currency: 'PKR', direction, merchant, balance: null, accountHint: null, isTransfer: false,
  occurredAt: iso(d), sender: 'BANK', source: 'notification', parsedBy: 't', confidence: 1,
  category: direction === 'credit' ? 'Income' : 'Other', categorizedBy: 'fallback', ...extra,
});
const entry = (id: string, person: string, kind: UdhaarEntry['kind'], amount: number, d: number, extra: Partial<UdhaarEntry> = {}): UdhaarEntry => ({
  id, person, kind, amount, date: iso(d), dueOn: null, note: null, source: 'manual', txKey: null, ...extra,
});

test('linked bank transactions become Lent / Borrowed and leave spending and income', () => {
  assert.equal(udhaarCategory('lent'), 'Lent');
  assert.equal(udhaarCategory('repaid-to-me'), 'Lent');
  assert.equal(udhaarCategory('borrowed'), 'Borrowed');
  assert.equal(udhaarCategory('repaid-by-me'), 'Borrowed');
  const txs = [stx('k1', 5000, 'debit', 'BILAL AHMED', 10), stx('k2', 300, 'debit', 'KFC', 11)];
  const linked = applyLinks(txs, [entry('u1', 'Bilal', 'lent', 5000, 10, { txKey: 'k1' })]);
  assert.equal(linked[0].category, 'Lent');
  assert.equal(linked[0].isTransfer, true);
  assert.equal(linked[0].categorizedBy, 'user-rule');
  assert.equal(linked[1], txs[1], 'others untouched');
  assert.equal(applyLinks(linked, [entry('u1', 'Bilal', 'lent', 5000, 10, { txKey: 'k1' })]), linked, 'no change, same array');
});

test('the merge keeps a linked transaction as udhaar (not "Transfers", not spending)', () => {
  const [lent] = applyLinks([stx('k1', 5000, 'debit', 'BILAL AHMED', 10)], [entry('u1', 'Bilal', 'lent', 5000, 10, { txKey: 'k1' })]);
  const merged = mergeTransactions([lent], []);
  assert.equal(merged[0].category, 'Lent');
  assert.equal(merged[0].isTransfer, true);
});

test('deleting the udhaar entry gives the transaction an ordinary category back', () => {
  const [lent] = applyLinks([stx('k1', 1200, 'debit', 'Foodpanda', 10)], [entry('u1', 'X', 'lent', 1200, 10, { txKey: 'k1' })]);
  const back = unlink(lent, new Map());
  assert.equal(back.isTransfer, false);
  assert.equal(back.category, 'Food & Dining');
});

test('repayments by bank are matched once and their transactions linked', () => {
  const entries = [entry('u1', 'Bilal', 'lent', 5000, 5)];
  const txs = [stx('k9', 2000, 'credit', 'BILAL AHMED', 15), stx('k8', 900, 'credit', 'ACME SALARY', 15)];
  const m = withMatchedRepayments(txs, entries, NOW);
  assert.deepEqual(m.found.map(f => [f.txKey, f.kind, f.amount]), [['k9', 'repaid-to-me', 2000]]);
  assert.equal(m.txs.find(t => t.key === 'k9')!.category, 'Lent', 'a repayment is not income');
  assert.equal(m.txs.find(t => t.key === 'k8')!.category, 'Income');
  const again = withMatchedRepayments(m.txs, m.entries, NOW);
  assert.equal(again.found.length, 0);
});

test('udhaar rows: round trip, fingerprint, Gmail-derived entries stay on the phone', () => {
  const e = entry('u:1', 'Sara Khan', 'borrowed', 3000.5, 10, { dueOn: '2026-12-25', note: 'rent share', source: 'voice' });
  const row = toUdhaarRow(e);
  assert.deepEqual(fromUdhaarRow(row), e);
  assert.equal(udhaarFingerprint(row), udhaarFingerprint(toUdhaarRow(fromUdhaarRow(row))));
  assert.notEqual(udhaarFingerprint(row), udhaarFingerprint({ ...row, amount: 3001 }));
  assert.equal(toUdhaarRow({ ...e, kind: 'repaid-by-me' }).due_on, null, 'repayments carry no due date');
  assert.equal(fromUdhaarRow({ ...row, due_on: '2026-12-25T00:00:00+00:00' as string }).dueOn, '2026-12-25');
  assert.equal(udhaarSyncable(e), true);
  assert.equal(udhaarSyncable({ ...e, phoneOnly: true }), false);
});

test('udhaar dues show up as alerts (and can be switched off); tapping opens the person', () => {
  const entries = [entry('u1', 'Ali', 'lent', 2000, 1, { dueOn: '2026-12-17' })];
  const on = alertsFor([], DEFAULT_SETTINGS, NOW, entries).filter(a => a.kind === 'udhaar');
  assert.equal(on.length, 1);
  assert.equal(alertRoute(on[0]), '/person/ali');
  const off = alertsFor([], { ...DEFAULT_SETTINGS, alerts: { ...DEFAULT_SETTINGS.alerts, udhaar: false } }, NOW, entries);
  assert.equal(off.filter(a => a.kind === 'udhaar').length, 0);
});

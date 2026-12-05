import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CategorizedTransaction } from '@smart-expense/engine';
import { mergeTransactions } from '../src/transactions.ts';

const at = new Date('2026-11-26T12:00:00Z');
const base: CategorizedTransaction = {
  amount: 1500, currency: 'PKR', direction: 'debit', merchant: 'CHAI DHABA', balance: null, accountHint: null,
  isTransfer: false, occurredAt: at, sender: 'BANK', source: 'notification', parsedBy: 'heuristic', confidence: 0.75,
  category: 'Other', categorizedBy: 'fallback',
};
// The same payment arriving later as a richer email copy (higher confidence, more fields).
const richer: CategorizedTransaction = {
  ...base, source: 'email', parsedBy: 'labelled', confidence: 0.98, accountHint: '1234', balance: 20000, reference: 'FT1',
  occurredAt: new Date(at.getTime() + 60_000),
};

test('merge: a category the user chose survives a richer copy of the same payment', () => {
  const [first] = mergeTransactions([], [base]);
  const corrected = { ...first, category: 'Food & Dining', categorizedBy: 'user-rule' as const };
  const merged = mergeTransactions([corrected], [richer]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].category, 'Food & Dining');
  assert.equal(merged[0].categorizedBy, 'user-rule');
  assert.equal(merged[0].accountHint, '1234'); // still gains the richer copy's details
  assert.equal(merged[0].key, first.key);
});

test('merge: a payment the user marked "not a transfer" stays counted', () => {
  // Detected as a transfer to an own account; the user re-categorised it as spending.
  const own = { ...base, accountHint: '9999', reference: 'A1', occurredAt: new Date(at.getTime() - 86_400_000) };
  const sent = { ...base, counterpartyHint: '9999', isTransfer: true, category: 'Transfers', categorizedBy: 'keyword' as const };
  const stored = mergeTransactions([], [own, sent]);
  const fixed = stored.map(t => t.counterpartyHint === '9999' ? { ...t, isTransfer: false, category: 'Food & Dining', categorizedBy: 'user-rule' as const } : t);
  const merged = mergeTransactions(fixed, [{ ...richer, counterpartyHint: '9999', isTransfer: true, category: 'Transfers', categorizedBy: 'keyword' }]);
  const t = merged.find(x => x.counterpartyHint === '9999')!;
  assert.equal(t.category, 'Food & Dining');
  assert.equal(t.isTransfer, false);
});

test('merge: without a user choice, the richer copy\'s category still wins', () => {
  const merged = mergeTransactions(mergeTransactions([], [base]), [{ ...richer, category: 'Food & Dining', categorizedBy: 'bank' }]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].category, 'Food & Dining');
});

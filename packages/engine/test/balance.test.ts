import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runningBalance, balanceEffect, computeInsight, type CategorizedTransaction, type UdhaarEntry } from '../src/index.ts';

const at = (d: number, h = 12) => new Date(2026, 11, d, h);
const tx = (d: number, amount: number, direction: 'debit' | 'credit', extra: Partial<CategorizedTransaction> = {}): CategorizedTransaction => ({
  amount, currency: 'PKR', direction, merchant: 'X', balance: null, accountHint: null, isTransfer: false,
  occurredAt: at(d), sender: 'B', source: 'notification', parsedBy: 't', confidence: 1,
  category: direction === 'credit' ? 'Income' : 'Food & Dining', categorizedBy: 'dictionary', ...extra,
});

test('a typed balance goes down with spending and up with money in after it was set', () => {
  const txs = [
    tx(5, 9999, 'debit'),          // before the balance was set: already in it
    tx(11, 1500, 'debit'),
    tx(12, 30000, 'credit'),       // salary
    tx(13, 800, 'debit'),
  ];
  const r = runningBalance(txs, { amount: 20000, at: at(10) })!;
  assert.equal(r.from, 'manual');
  assert.equal(r.moneyIn, 30000);
  assert.equal(r.moneyOut, 2300);
  assert.equal(r.balance, 47700);
});

test('own-account transfers cost only their fee; udhaar moves money (cash ones too)', () => {
  const ownTransfer = tx(11, 5000, 'debit', { isTransfer: true, category: 'Transfers', breakdown: { charges: [{ kind: 'fee', label: 'IBFT fee', amount: 25 }] } as CategorizedTransaction['breakdown'] });
  const ownArrival = tx(11, 5000, 'credit', { isTransfer: true, category: 'Transfers' });
  const loanByBank = tx(12, 2000, 'debit', { isTransfer: true, category: 'Lent' });
  assert.equal(balanceEffect(ownTransfer), -25);
  assert.equal(balanceEffect(ownArrival), 0);
  assert.equal(balanceEffect(loanByBank), -2000, 'money lent by bank leaves the balance');
  const cash: UdhaarEntry = { id: 'u1', person: 'Ali', kind: 'borrowed', amount: 3000, date: at(13).toISOString(), dueOn: null, note: null, source: 'manual', txKey: null };
  const linked: UdhaarEntry = { ...cash, id: 'u2', kind: 'lent', amount: 2000, txKey: 'k' };
  const r = runningBalance([ownTransfer, ownArrival, loanByBank], { amount: 10000, at: at(10) }, [cash, linked])!;
  assert.equal(r.balance, 10000 - 25 - 2000 + 3000, 'the linked entry is not counted twice');
});

test('no typed balance: start from the latest bank alert balance, then keep counting', () => {
  const txs = [
    tx(10, 500, 'debit', { balance: 40000 }),
    tx(12, 700, 'debit', { balance: 39300 }),  // latest alert with a balance
    tx(13, 1000, 'debit'),                     // SMS without a balance
    tx(14, 5000, 'credit'),
  ];
  const r = runningBalance(txs, null)!;
  assert.equal(r.from, 'alert');
  assert.equal(r.balance, 39300 - 1000 + 5000);
  assert.equal(runningBalance([tx(10, 500, 'debit')], null), null, 'nothing to start from');
});

test('a typed balance wins over alert balances (it is all your money, an alert is one account)', () => {
  const r = runningBalance([tx(12, 700, 'debit', { balance: 999 })], { amount: 20000, at: at(10) })!;
  assert.equal(r.balance, 19300);
});

test('safe to spend with a running balance: today\'s spending is not taken twice', () => {
  const now = new Date(2026, 11, 19, 20);
  const today = tx(19, 1000, 'debit', { occurredAt: new Date(2026, 11, 19, 9) });
  const r = runningBalance([today], { amount: 11000, at: new Date(2026, 11, 18) })!;
  assert.equal(r.balance, 10000);
  const ins = computeInsight([tx(10, 1000, 'debit'), today], { now, balance: r.balance, balanceAsOf: now, nextIncomeOn: new Date(2026, 11, 30) });
  // (10,000 left + 1,000 already spent today) over 11 days = 1,000 a day.
  assert.equal(Math.round(ins.safeToSpendPerDay!), 1000);
});

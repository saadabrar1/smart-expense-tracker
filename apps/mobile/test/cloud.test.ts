import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fingerprint, fromRow, rulesToPush, syncable, toRow } from '../src/cloud/rows.ts';
import type { StoredTransaction } from '../src/transactions.ts';

const tx: StoredTransaction = {
  key: 'hbl|480|chai & co.|1764506100000',
  amount: 480, currency: 'PKR', direction: 'debit', merchant: 'Chai & Co.',
  balance: 12500, accountHint: '1234', isTransfer: false, reference: 'FT123', counterpartyHint: null, bankCategory: null,
  occurredAt: '2026-11-30T09:35:00.000Z', sender: 'HBL', source: 'notification', parsedBy: 'hbl-v1', confidence: 0.95,
  category: 'Food & Dining', categorizedBy: 'dictionary', breakdown: null,
};

test('a transaction survives the round trip to a row and back', () => {
  assert.deepEqual(fromRow(toRow(tx)), tx);
});

test('the server sending numbers back as strings does not look like a change', () => {
  const row = toRow(tx);
  const fromServer = { ...row, amount: '480.00' as unknown as number, balance: '12500.00' as unknown as number, occurred_at: '2026-11-30T09:35:00+00:00' };
  assert.equal(fingerprint(fromServer), fingerprint(row));
});

test('any edit changes the fingerprint', () => {
  const base = fingerprint(toRow(tx));
  assert.notEqual(fingerprint(toRow({ ...tx, amount: 481 })), base);
  assert.notEqual(fingerprint(toRow({ ...tx, category: 'Groceries' })), base);
  assert.notEqual(fingerprint(toRow({ ...tx, merchant: 'Chai Co' })), base);
  assert.notEqual(fingerprint(toRow({ ...tx, occurredAt: '2026-11-30T09:36:00.000Z' })), base);
});

test('Gmail transactions never leave the phone; SMS and manual ones sync', () => {
  assert.equal(syncable({ source: 'email' }), false);
  assert.equal(syncable({ source: 'notification' }), true);
  assert.equal(syncable({ source: 'manual' }), true);
});

test('rows carry no raw message text', () => {
  const keys = Object.keys(toRow(tx));
  for (const banned of ['body', 'text', 'raw', 'message', 'snippet']) {
    assert.ok(!keys.some(k => k.includes(banned)), `row has a ${banned} field`);
  }
});

test('category rules learned from Gmail are never uploaded', () => {
  const local = new Map([['chai & co.', 'Food & Dining'], ['daraz', 'Shopping'], ['k-electric', 'Bills & Utilities']]);
  const remote = new Map([['k-electric', 'Bills & Utilities']]);
  const phoneOnly = new Set(['daraz']);
  assert.deepEqual(rulesToPush(local, remote, phoneOnly), [['chai & co.', 'Food & Dining']]);
});

test('a tax/fee breakdown round-trips, and the database key order does not look like a change', () => {
  const withTax = { ...tx, amount: 519, breakdown: { base: 480, charges: [{ kind: 'tax' as const, label: 'FED', amount: 39 }] } };
  assert.deepEqual(fromRow(toRow(withTax)), withTax);
  // Postgres jsonb returns keys in its own order and may send numbers as they were stored.
  const fromDb = { ...toRow(withTax), breakdown: JSON.parse('{"charges":[{"amount":39,"label":"FED","kind":"tax"}],"base":480}') };
  assert.equal(fingerprint(toRow(fromRow(fromDb))), fingerprint(toRow(withTax)));
});

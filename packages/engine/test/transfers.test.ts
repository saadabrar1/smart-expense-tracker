import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  categorize, computeInsight, countedSpend, institutionOf, pairOwnTransfers, parseMessage, spendCategory,
  type CategorizedTransaction, type RawMessage,
} from '../src/index.ts';

// SYNTHETIC alerts in typical bank/wallet wording — NOT copies of any real format.
const t0 = new Date('2026-12-16T10:00:00+05:00');
const later = (min: number) => new Date(t0.getTime() + min * 60_000);
function read(sender: string, body: string, at = t0): CategorizedTransaction {
  const m: RawMessage = { sender, body, receivedAt: at, source: 'notification' };
  const r = parseMessage(m);
  assert.equal(r.kind, 'transaction', `expected a transaction, got ${JSON.stringify(r)} for: ${body}`);
  return categorize((r as { tx: CategorizedTransaction }).tx);
}
const spentOn = (txs: CategorizedTransaction[]) => txs.reduce((a, t) => a + countedSpend(t), 0);

test('institutions are recognised from senders, emails, app packages and merchant text', () => {
  assert.equal(institutionOf('HBL'), 'hbl');
  assert.equal(institutionOf('alerts@hbl.com'), 'hbl');
  assert.equal(institutionOf('JazzCash'), 'jazzcash');
  assert.equal(institutionOf('com.techlogix.mobilinkcustomer'), 'jazzcash');
  assert.equal(institutionOf('e.statement@telenorbank.pk'), 'easypaisa');
  assert.equal(institutionOf('Bank Al Habib'), 'bahl');
  assert.equal(institutionOf('KHAADI DOLMEN MALL'), null);
});

test('HBL → JazzCash Rs 10,000: neither income nor expense', () => {
  const out = read('HBL', 'PKR 10,000 transferred to JazzCash 0300xxxx567 from A/C xx1234.');
  const inn = read('JazzCash', 'You have received Rs. 10,000 from HBL in your JazzCash account xx4567.', later(1));
  assert.equal(out.isTransfer, false); // alone, nothing proves the wallet is the user's
  assert.equal(inn.category, 'Income');

  const [a, b] = pairOwnTransfers([out, inn]);
  assert.equal(a.isTransfer, true);
  assert.equal(b.isTransfer, true);
  assert.equal(spentOn([a, b]), 0);
  assert.equal(countedSpend(b), 0);
});

test('the transfer fee and tax still count, under Bank Charges', () => {
  const out = read('HBL', 'PKR 10,000 transferred to JazzCash 0300xxxx567 from A/C xx1234. Charges PKR 20 + FED PKR 3.');
  const inn = read('JazzCash', 'You have received Rs. 10,000 from HBL in your JazzCash account xx4567.', later(2));
  const [a] = pairOwnTransfers([out, inn]);
  assert.equal(a.isTransfer, true);
  assert.equal(a.amount, 10023);
  assert.equal(countedSpend(a), 23);
  assert.equal(spendCategory(a), 'Bank Charges');
});

test('a fee shown only as the difference between sent and received is still recorded', () => {
  const out = read('HBL', 'PKR 10,023 debited from A/C xx1234 for transfer to JazzCash 0300xxxx567.');
  const inn = read('JazzCash', 'You have received Rs. 10,000 from HBL in your JazzCash account xx4567.', later(1));
  const [a] = pairOwnTransfers([out, inn]);
  assert.equal(a.isTransfer, true);
  assert.deepEqual(a.breakdown, { base: 10000, charges: [{ kind: 'fee', label: 'Transfer fee', amount: 23 }] });
  assert.equal(countedSpend(a), 23);
});

test('own name on either side proves the accounts are the user’s', () => {
  const out = read('MEEZAN', 'PKR 5,000 sent to AHMAD KHAN via RAAST from A/C xx9911.');
  const inn = read('SadaPay', 'Rs. 5,000 received from AHMED KHAN.', later(3));
  const [a, b] = pairOwnTransfers([out, inn], ['Ahmed Khan']);
  assert.equal(a.isTransfer && b.isTransfer, true);
});

test('received account digits matching the debit’s receiving account prove it too', () => {
  const out: CategorizedTransaction = { ...read('HBL', 'PKR 7,500 transferred from A/C xx1234 to A/C xx5566.'), counterpartyHint: '5566' };
  const inn = read('UBL', 'PKR 7,500 credited to your A/C xx5566.', later(5));
  const [a, b] = pairOwnTransfers([out, inn]);
  assert.equal(a.isTransfer && b.isTransfer, true);
});

test('same amount out and in, with nothing linking them, stays expense and income', () => {
  const rent = read('HBL', 'PKR 10,000 transferred to KAMRAN BUTT from A/C xx1234.');
  const client = read('JazzCash', 'You have received Rs. 10,000 from SARA ALI.', later(10));
  const [a, b] = pairOwnTransfers([rent, client], ['Ahmed Khan']);
  assert.equal(a.isTransfer, false);
  assert.equal(b.isTransfer, false);
  assert.equal(spentOn([a, b]), 10000);
});

test('too far apart in time, or the same account, is not a transfer', () => {
  const out = read('HBL', 'PKR 10,000 transferred to JazzCash 0300xxxx567 from A/C xx1234.');
  const late = read('JazzCash', 'You have received Rs. 10,000 from HBL.', later(180));
  assert.equal(pairOwnTransfers([out, late])[1].isTransfer, false);
  const refund = read('HBL', 'PKR 10,000 credited to A/C xx1234 from HBL.', later(2));
  assert.equal(pairOwnTransfers([out, refund])[1].isTransfer, false);
});

test('a category the user chose is never overridden', () => {
  const out = read('HBL', 'PKR 10,000 transferred to JazzCash 0300xxxx567 from A/C xx1234.');
  const inn: CategorizedTransaction = { ...read('JazzCash', 'You have received Rs. 10,000 from HBL.', later(1)), categorizedBy: 'user-rule' };
  const [, b] = pairOwnTransfers([out, inn]);
  assert.equal(b.isTransfer, false);
});

test('forecast counts transfer fees but not the transferred money', () => {
  const out = read('HBL', 'PKR 10,000 transferred to JazzCash 0300xxxx567 from A/C xx1234. Charges PKR 20.', t0);
  const inn = read('JazzCash', 'You have received Rs. 10,000 from HBL.', later(1));
  const food = read('BANK', 'PKR 500 spent at FOODPANDA on card ending 1111.', t0);
  const paired = pairOwnTransfers([out, inn, food]).map(t => categorize({ ...t }));
  const ins = computeInsight(paired, { now: later(30) });
  assert.equal(ins.spentToday, 520);
});

test('the sender name stops before "in your … account"', () => {
  assert.equal(read('JazzCash', 'You have received Rs. 6,000 from SARA ALI in your JazzCash account xx4567.').merchant, 'SARA ALI');
});

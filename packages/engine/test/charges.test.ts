import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categorize, combineCopies, isSameTransaction, parseMessage, type ParsedTransaction, type RawMessage } from '../src/index.ts';

// SYNTHETIC messages in typical bank SMS wording — NOT copies of any real bank's format.
const at = new Date('2026-12-16T10:00:00+05:00');
const sms = (body: string): RawMessage => ({ sender: 'BANK', body, receivedAt: at, source: 'notification' });
function read(body: string): ParsedTransaction {
  const r = parseMessage(sms(body));
  assert.equal(r.kind, 'transaction', `expected a transaction, got ${JSON.stringify(r)} for: ${body}`);
  return (r as { tx: ParsedTransaction }).tx;
}

test('Rs 1,000 payment with Rs 39 tax is recorded as Rs 1,039 with a breakdown', () => {
  const t = read('Rs. 1,000 paid to K-Electric from A/C xx1234. Tax Rs. 39 deducted. Avl Bal Rs. 8,961.');
  assert.equal(t.amount, 1039);
  assert.deepEqual(t.breakdown, { base: 1000, charges: [{ kind: 'tax', label: 'Tax', amount: 39 }] });
  assert.equal(t.balance, 8961);
  assert.equal(t.merchant, 'K-Electric');
  assert.equal(categorize(t).category, 'Bills & Utilities');
});

test('several taxes and fees, written either way round', () => {
  const t = read('PKR 25,000 transferred to ALI RAZA via IBFT. Charges PKR 50 + FED PKR 8.');
  assert.equal(t.amount, 25058);
  assert.deepEqual(t.breakdown?.charges, [
    { kind: 'fee', label: 'Charges', amount: 50 },
    { kind: 'tax', label: 'FED', amount: 8 },
  ]);
  const w = read('Rs 20,000 withdrawn from ATM, card ending 1234. Rs 120 withholding tax applied.');
  assert.equal(w.amount, 20120);
  assert.deepEqual(w.breakdown, { base: 20000, charges: [{ kind: 'tax', label: 'Withholding tax', amount: 120 }] });
  assert.equal(categorize(w).category, 'Cash Withdrawal');
});

test('a stated total wins, and the payment is what is left after the charges', () => {
  const t = read('Payment of Rs. 2,500 to PTCL successful. Service charges Rs. 25, Total deduction Rs. 2,525.');
  assert.equal(t.amount, 2525);
  assert.equal(t.breakdown?.base, 2500);
});

test('an amount that already includes the tax is not counted twice', () => {
  const t = read('Rs. 1,039 debited from A/C xx1234 for SNGPL bill (incl. tax Rs. 39).');
  assert.equal(t.amount, 1039);
  assert.deepEqual(t.breakdown, { base: 1000, charges: [{ kind: 'tax', label: 'Tax', amount: 39 }] });
});

test('the charge does not relabel the payment as a bank charge', () => {
  const t = categorize(read('PKR 25,000 transferred to ALI RAZA via IBFT. IBFT charges PKR 23.'));
  assert.notEqual(t.category, 'Bank Charges');
  assert.equal(t.amount, 25023);
});

test('alerts that are only a fee or tax have no breakdown', () => {
  for (const body of [
    'Annual Fee of PKR 3,500 has been charged to your Credit Card ending 4321.',
    'Rs. 600 withholding tax deducted on cash withdrawal from A/C xx1234.',
    'Rs. 23.44 debited from A/C xx1234 as IBFT charges.',
  ]) assert.equal(read(body).breakdown ?? null, null, body);
});

test('zero charges and plain purchases are unchanged', () => {
  const z = read('Rs. 500 paid to FOODPANDA. Fee Rs. 0.00.');
  assert.equal(z.amount, 500);
  assert.equal(z.breakdown ?? null, null);
  const p = read('PKR 4,500.00 spent at KHAADI DOLMEN MALL on card ending 1234. Avl Bal PKR 52,300.50');
  assert.equal(p.amount, 4500);
  assert.equal(p.breakdown ?? null, null);
});

test('a merchant alert for Rs 1,000 and the bank alert for Rs 1,039 are one transaction', () => {
  const bank = read('Rs. 1,000 paid to K-Electric from A/C xx1234. Tax Rs. 39 deducted.');
  const app: ParsedTransaction = { ...bank, amount: 1000, breakdown: null, sender: 'K-Electric app', confidence: 0.99, reference: null };
  assert.ok(isSameTransaction(app, bank));
  const merged = combineCopies(app, bank);
  assert.equal(merged.amount, 1039);
  assert.equal(merged.breakdown?.base, 1000);
});

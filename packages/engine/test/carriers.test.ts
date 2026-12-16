import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carrierOf, categorize, isSameTransaction, parseMessage, type ParsedTransaction, type RawMessage } from '../src/index.ts';

// SYNTHETIC messages in typical carrier wording — NOT copies of real carrier SMS.
// Replace/extend with anonymised real samples as they are collected.
const at = new Date('2026-12-16T10:00:00+05:00');
const sms = (sender: string, body: string): RawMessage => ({ sender, body, receivedAt: at, source: 'notification' });

function expense(r: ReturnType<typeof parseMessage>): ParsedTransaction {
  assert.equal(r.kind, 'transaction', `expected an expense, got ${JSON.stringify(r)}`);
  const t = (r as { tx: ParsedTransaction }).tx;
  assert.equal(t.direction, 'debit');
  assert.equal(t.isTransfer, false);
  return t;
}
const ignored = (r: ReturnType<typeof parseMessage>) =>
  assert.ok(r.kind === 'ignored' && r.reason !== 'failed', `expected ignored, got ${JSON.stringify(r)}`);

test('carriers are recognised by sender, never wallets or banks of the same group', () => {
  assert.equal(carrierOf({ sender: 'Jazz', body: '' }), 'Jazz');
  assert.equal(carrierOf({ sender: 'JAZZ Info', body: '' }), 'Jazz');
  assert.equal(carrierOf({ sender: 'ZONG', body: '' }), 'Zong');
  assert.equal(carrierOf({ sender: 'Ufone', body: '' }), 'Ufone');
  assert.equal(carrierOf({ sender: 'Telenor', body: '' }), 'Telenor');
  assert.equal(carrierOf({ sender: 'JazzCash', body: '' }), null);
  assert.equal(carrierOf({ sender: 'Telenor Bank', body: '' }), null);
  assert.equal(carrierOf({ sender: 'e.statement@telenorbank.pk', body: '' }), null);
  assert.equal(carrierOf({ sender: 'com.techlogix.mobilinkcustomer', body: '' }), null);
  // Short code: only when the carrier is named and it doesn't read like a bank alert.
  assert.equal(carrierOf({ sender: '4444', body: 'Dear Zong customer, your account has been recharged with Rs.100' }), 'Zong');
  assert.equal(carrierOf({ sender: '8287', body: 'Rs.100 debited from A/C xx1234 for Jazz mobile load' }), null);
});

test('recharges from all four carriers are expenses in Mobile & Internet', () => {
  const cases: [string, string, number][] = [
    ['Jazz', 'Your account has been recharged with Rs.100. Your new balance is Rs.112.40', 100],
    ['ZONG', 'Recharge of Rs. 500 successful. Current balance Rs. 538.20. Dial *310# for packages.', 500],
    ['Ufone', 'You have received a recharge of Rs 250. Balance: Rs 260.75', 250],
    ['Telenor', 'Easyload of PKR 1,000 received successfully. Your balance is PKR 1,021.00', 1000],
  ];
  for (const [sender, body, amount] of cases) {
    const t = expense(parseMessage(sms(sender, body)));
    assert.equal(t.amount, amount, body);
    assert.match(t.merchant!, /recharge$/);
    assert.equal(categorize(t).category, 'Mobile & Internet', body);
  }
});

test('free balance, bonus credit and free internet are never income', () => {
  ignored(parseMessage(sms('Jazz', 'Congratulations! You have received Rs.50 free balance valid for 3 days.')));
  ignored(parseMessage(sms('Zong', 'You have received bonus credit of Rs. 20. Enjoy!')));
  ignored(parseMessage(sms('Ufone', 'Recharge Rs.100 and get 2GB free internet. Recharge now!')));
  ignored(parseMessage(sms('Telenor', 'Your account has been recharged with Rs.30 bonus balance on your birthday.')));
  ignored(parseMessage(sms('Jazz', 'You have received cashback of Rs 25 on your recharge.')));
});

test('offers and package adverts are ignored', () => {
  ignored(parseMessage(sms('Jazz', 'Get Weekly Mega Offer: 30GB + 1500 mins for just Rs.250. Dial *453# to subscribe.')));
  ignored(parseMessage(sms('ZONG', 'Limited time offer! Monthly bundle only Rs 999. Reply Y to subscribe.')));
  ignored(parseMessage(sms('Telenor', 'Subscribe now to Easycard for Rs. 600 and enjoy unlimited calls. Visit https://telenor.example')));
});

test('advance/emergency balance and shared balance are not income or spending', () => {
  ignored(parseMessage(sms('Jazz', 'You have received Rs.50 Advance balance. Rs.55 will be deducted on your next recharge.')));
  ignored(parseMessage(sms('Ufone', 'Your Udhaar balance of Rs. 30 has been credited.')));
  ignored(parseMessage(sms('Zong', 'You have received Rs.100 balance from 03001234567 via balance share.')));
  ignored(parseMessage(sms('Telenor', 'Your account has been recharged with Rs.200 by 03451234567.')));
});

test('balance inquiries, usage and expiry notices are ignored', () => {
  ignored(parseMessage(sms('Jazz', 'Your current balance is Rs.45.20 and validity is till 31-12-2026.')));
  ignored(parseMessage(sms('Zong', 'Your remaining internet is 1.2GB. Rs.5 per MB will apply after the bundle ends.')));
});

test('packages bought from airtime balance are not counted again', () => {
  ignored(parseMessage(sms('Jazz', 'You have successfully subscribed to Weekly Super Max. Rs.250 has been deducted from your balance.')));
  ignored(parseMessage(sms('Ufone', 'Your Super Card has been renewed for Rs. 699. Valid till 15-01-2027.')));
});

test('packages paid with money are expenses', () => {
  const t = expense(parseMessage(sms('Telenor', 'You have successfully subscribed to Monthly Easycard for Rs. 600, paid via Easypaisa.')));
  assert.equal(t.amount, 600);
  assert.equal(t.merchant, 'Telenor package');
  assert.equal(categorize(t).category, 'Mobile & Internet');
  const z = expense(parseMessage(sms('ZONG', 'Your Monthly Premium package has been activated. Rs 1,200 charged to your debit card.')));
  assert.equal(z.amount, 1200);
});

test('unclear recharge wording goes to review instead of being guessed', () => {
  const r = parseMessage(sms('Jazz', 'Recharge request for Rs.100 received for processing.'));
  assert.deepEqual(r, { kind: 'ignored', reason: 'failed' });
});

test('a recharge paid from a wallet is counted once (wallet alert and carrier SMS merge)', () => {
  const carrier = expense(parseMessage(sms('Jazz', 'Your account has been recharged with Rs.100. Your new balance is Rs.112.40')));
  const wallet: ParsedTransaction = { ...carrier, merchant: 'Mobile Load', sender: 'Easypaisa', parsedBy: 'wallet', reference: '123' };
  assert.ok(isSameTransaction(carrier, { ...wallet, occurredAt: new Date(at.getTime() + 60_000) }));
});

test('bank and wallet alerts that mention a carrier still go to the bank parsers', () => {
  const t = expense(parseMessage(sms('8287', 'Rs.100 debited from A/C xx1234 for Jazz mobile load. Avl Bal Rs.5,000')));
  assert.equal(t.amount, 100);
  assert.notEqual(t.parsedBy.startsWith('pk.carrier'), true);
});

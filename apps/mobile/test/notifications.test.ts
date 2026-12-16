import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processCaptured, processBatch, toRawMessage, type CapturedNotification } from '../src/notifications/process.ts';
import { mergeTransactions } from '../src/transactions.ts';
import { syncGmail, EMPTY_STATE } from '../src/gmail/sync.ts';
import type { GmailClient, GmailMessage } from '../src/gmail/api.ts';

// SYNTHETIC alert text (generic wording) — not any real bank's format.
let seq = 0;
const at = new Date('2026-11-26T12:00:00Z').getTime();
const notif = (packageName: string, title: string | null, text: string, whenMs = at): CapturedNotification =>
  ({ id: `n${++seq}`, packageName, title, text, postedAt: whenMs, key: `k${seq}`, whenMs });

const SMS = 'com.google.android.apps.messaging';

test('bank SMS: sender id is the title, text is parsed', () => {
  const o = processCaptured(notif(SMS, 'BANKX', 'PKR 3,200.00 spent at GUL AHMED on card ending 1234. Avl Bal PKR 40,000.'));
  assert.equal(o.kind, 'transaction');
  if (o.kind !== 'transaction') return;
  assert.equal(o.tx.sender, 'BANKX');
  assert.equal(o.tx.amount, 3200);
  assert.equal(o.tx.category, 'Clothing');
  assert.equal(o.tx.source, 'notification');
  assert.equal(o.tx.occurredAt.getTime(), at);
});

test('wallet app notification: title carries the amount', () => {
  const n = notif('com.example.wallet', 'Rs. 1,500 sent', 'Money transferred to Ali Raza successfully.');
  assert.equal(toRawMessage(n).body, 'Rs. 1,500 sent. Money transferred to Ali Raza successfully.');
  assert.equal(toRawMessage(n).sender, 'com.example.wallet');
  const o = processCaptured(n);
  assert.equal(o.kind, 'transaction');
  if (o.kind === 'transaction') assert.equal(o.tx.amount, 1500);
});

test('personal SMS from a phone number, OTPs and Android-15 redacted alerts are skipped', () => {
  assert.deepEqual(processCaptured(notif(SMS, '+92 300 1234567', 'Bhai Rs 500 sent kar diye')), { kind: 'skipped', id: `n${seq}`, reason: 'personal-sms' });
  assert.equal((processCaptured(notif(SMS, 'BANKX', 'Your OTP for Rs. 2,000 is 123456. Do not share.')) as { reason: string }).reason, 'otp');
  assert.equal((processCaptured(notif(SMS, 'BANKX', 'Sensitive notification content hidden')) as { reason: string }).reason, 'redacted');
});

test('short-code senders are not mistaken for phone numbers', () => {
  assert.equal(processCaptured(notif(SMS, '8287', 'Rs. 750 debited from A/C xx5678 at FOODPANDA.')).kind, 'transaction');
});

test('unparseable money-looking alert is reported for review, everything is acked', () => {
  const items = [
    notif(SMS, 'BANKX', 'Rs. 99 something unusual happened.'),
    notif(SMS, 'BANKX', 'PKR 1,000 debited from A/C xx1234 at KFC.'),
  ];
  const r = processBatch(items);
  assert.equal(r.transactions.length, 1);
  assert.equal(r.unparsed.length, 1);
  assert.equal(r.unparsed[0].sender, 'BANKX');
  assert.match(r.unparsed[0].text, /Rs. 99 something unusual/);
  assert.deepEqual(r.ackIds, items.map(i => i.id));
});

test('same purchase via SMS notification and Gmail is stored once', async () => {
  const sms = processBatch([notif(SMS, 'BANKX', 'PKR 4,500 spent at KHAADI on card ending 1234.', at)]);
  const b64 = (s: string) => Buffer.from(s).toString('base64url');
  const email: GmailMessage = {
    id: 'g1', threadId: 'g1', internalDate: String(at + 3 * 60_000),
    payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'alerts@bank.example' }, { name: 'Subject', value: 'Transaction Alert' }], body: { data: b64('Dear customer, PKR 4,500.00 was spent at KHAADI using card ending 1234.') } },
  };
  const gmail: GmailClient = { listMessageIds: async () => ({ ids: ['g1'] }), getMessage: async () => email };
  const fromEmail = await syncGmail({ gmail, state: EMPTY_STATE });

  const stored = mergeTransactions(mergeTransactions([], sms.transactions), fromEmail.transactions);
  assert.equal(stored.length, 1);
});

// ---- Gmail app notifications ----
const GMAIL = 'com.google.android.gm';
const gmailNotif = (preview: string, whenMs = at) =>
  notif(GMAIL, 'Bank Alerts', `Transaction Alert\n${preview}`, whenMs);

test('Gmail notification with Gmail connected → trigger a sync, do not parse the preview', () => {
  const n = gmailNotif('PKR 2,000 spent at KFC on card ending 1234.');
  const r = processBatch([n], { gmailConnected: true });
  assert.equal(r.transactions.length, 0);
  assert.deepEqual(r.gmailTriggers.map(t => t.id), [n.id]);
  assert.deepEqual(r.ackIds, [n.id]);
});

test('Gmail notification without Gmail connected → parse the preview (sender = display name)', () => {
  const n = gmailNotif('Dear customer, PKR 2,000 spent at KFC.');
  assert.equal(toRawMessage(n).sender, 'Bank Alerts');
  assert.equal(toRawMessage(n).body, 'Transaction Alert\nDear customer, PKR 2,000 spent at KFC.');
  const r = processBatch([n], { gmailConnected: false });
  assert.equal(r.gmailTriggers.length, 0);
  assert.equal(r.transactions.length, 1);
  assert.equal(r.transactions[0].amount, 2000);
  assert.equal(r.transactions[0].category, 'Food & Dining');
});

test('preview without account number still dedupes against the full email / SMS with one', () => {
  const sms = processBatch([notif(SMS, 'BANKX', 'PKR 2,000 spent at KFC on card ending 1234.', at)]).transactions;
  const preview = processBatch([gmailNotif('PKR 2,000 spent at KFC.', at + 4 * 60_000)]).transactions;
  assert.equal(preview[0].accountHint, null);
  const stored = mergeTransactions(mergeTransactions([], preview), sms);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].accountHint, '1234', 'keeps the richer copy');
});

test('different accounts or > 10 minutes apart stay separate', () => {
  const a = processBatch([notif(SMS, 'BANKX', 'PKR 500 debited from A/C xx1111 at KFC.', at)]).transactions;
  const b = processBatch([notif(SMS, 'BANKX', 'PKR 500 debited from A/C xx2222 at KFC.', at + 60_000)]).transactions;
  const c = processBatch([notif(SMS, 'BANKX', 'PKR 500 debited from A/C xx1111 at KFC.', at + 30 * 60_000)]).transactions;
  assert.equal(mergeTransactions([], [...a, ...b, ...c]).length, 3);
});

test('carrier SMS through the capture pipeline: recharges recorded, free balance and offers skipped', () => {
  const n = (id: string, title: string, text: string) => ({
    id, packageName: 'com.google.android.apps.messaging', title, text, postedAt: 0, key: id, whenMs: Date.parse('2026-12-16T10:00:00+05:00'),
  });
  const r = processBatch([
    n('1', 'Jazz', 'Your account has been recharged with Rs.100. Your new balance is Rs.112.40'),
    n('2', 'Jazz', 'Congratulations! You have received Rs.50 free balance valid for 3 days.'),
    n('3', 'ZONG', 'Get Monthly bundle for just Rs.999. Dial *6464# to subscribe.'),
    n('4', 'Telenor', 'You have successfully subscribed to Weekly Easycard. Rs.250 has been deducted from your balance.'),
  ]);
  assert.equal(r.transactions.length, 1);
  assert.equal(r.transactions[0].amount, 100);
  assert.equal(r.transactions[0].direction, 'debit');
  assert.equal(r.transactions[0].category, 'Mobile & Internet');
  assert.equal(r.unparsed.length, 0);
  assert.deepEqual(r.ackIds, ['1', '2', '3', '4']);
});

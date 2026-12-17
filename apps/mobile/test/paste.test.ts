import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPastedMessage } from '../src/paste.ts';

// SYNTHETIC alert text (generic wording), not any real bank's format.
const now = new Date('2026-12-17T12:00:00Z');

test('reads a pasted debit alert', () => {
  const r = readPastedMessage('Dear Customer, Rs. 1,250.00 has been debited from your a/c **1234 at Test Mart on 16-Dec-2026.', now);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.amount, 1250);
  assert.equal(r.direction, 'debit');
  assert.ok(r.occurredAt.getTime() <= now.getTime());
});

test('reads a pasted credit alert', () => {
  const r = readPastedMessage('PKR 5,000 received in your account from Test Person.', now);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.direction, 'credit');
});

test('empty text and OTPs are refused', () => {
  assert.deepEqual(readPastedMessage('   ', now), { ok: false, reason: 'empty' });
  const otp = readPastedMessage('Your OTP is 482913 for a payment of Rs. 500. Do not share it.', now);
  assert.equal(otp.ok, false);
});

test('text without an amount is refused', () => {
  assert.deepEqual(readPastedMessage('Hello, see you tomorrow', now), { ok: false, reason: 'no-amount' });
});

test('keeps the date written in the message', () => {
  const day = (text: string) => {
    const r = readPastedMessage(text, now);
    assert.equal(r.ok, true, text);
    return r.ok ? `${r.occurredAt.getFullYear()}-${r.occurredAt.getMonth() + 1}-${r.occurredAt.getDate()}` : '';
  };
  assert.equal(day('Rs. 1,250 debited from your a/c 1234 at Test Mart on 16-Dec-2026.'), '2026-12-16');
  assert.equal(day('Rs. 900 debited at Test Mart on 15 Dec 2026'), '2026-12-15');
  assert.equal(day('Rs. 900 debited at Test Mart on 14/12/2026'), '2026-12-14');
  assert.equal(day('Rs. 900 debited at Test Mart on 13-12-2026 10:15'), '2026-12-13');
  assert.equal(day('Rs. 900 debited at Test Mart'), '2026-12-17'); // no date: now
});

test('a date in the future is not believed', () => {
  const r = readPastedMessage('Rs. 900 debited at Test Mart on 20-Dec-2026', now);
  assert.ok(r.ok && r.occurredAt.getTime() === now.getTime());
});

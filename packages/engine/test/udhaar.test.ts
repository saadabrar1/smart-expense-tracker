import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseUdhaar, udhaarLedger, udhaarTotals, dueBy, settleUpEntry, matchRepayments, udhaarReminders,
  describeReminder, namesMatch, findPerson, signedAmount, isNotCounted, type UdhaarEntry,
} from '../src/index.ts';

const NOW = new Date(2026, 11, 19, 10); // Saturday 19 Dec 2026

let seq = 0;
const e = (person: string, kind: UdhaarEntry['kind'], amount: number, day: number, dueOn: string | null = null, extra: Partial<UdhaarEntry> = {}): UdhaarEntry => ({
  id: `t${++seq}`, person, kind, amount, date: new Date(2026, 11, day, 12).toISOString(), dueOn, note: null, source: 'manual', txKey: null, ...extra,
});

// ── Voice ─────────────────────────────────────────────────────────────────────────────────────

test('voice: borrowed and lent, Roman Urdu, English and Urdu', () => {
  assert.deepEqual(parseUdhaar('Ali se 5000 udhaar liye', NOW), { kind: 'borrowed', person: 'Ali', amount: 5000, dueOn: null, daysAgo: 0 });
  assert.deepEqual(parseUdhaar('Ahmed ko 2000 udhaar diye friday tak', NOW), { kind: 'lent', person: 'Ahmed', amount: 2000, dueOn: '2026-12-25', daysAgo: 0 });
  assert.deepEqual(parseUdhaar('I borrowed 3000 from Sara', NOW), { kind: 'borrowed', person: 'Sara', amount: 3000, dueOn: null, daysAgo: 0 });
  assert.deepEqual(parseUdhaar('I lent Bilal 1500 by next week', NOW), { kind: 'lent', person: 'Bilal', amount: 1500, dueOn: '2026-12-26', daysAgo: 0 });
  assert.equal(parseUdhaar('علی سے 5000 ادھار لیے', NOW)?.kind, 'borrowed');
  assert.equal(parseUdhaar('علی سے 5000 ادھار لیے', NOW)?.person, 'علی');
  assert.equal(parseUdhaar('احمد کو 2000 ادھار دیے', NOW)?.kind, 'lent');
});

test('voice: owed balances and repayments', () => {
  assert.equal(parseUdhaar('Ali owes me 2500', NOW)?.kind, 'lent');
  assert.deepEqual(parseUdhaar('I owe Usman 4000 by 25th', NOW), { kind: 'borrowed', person: 'Usman', amount: 4000, dueOn: '2026-12-25', daysAgo: 0 });
  assert.deepEqual(parseUdhaar('Hamza se 3000 lene hain agle mahine', NOW), { kind: 'lent', person: 'Hamza', amount: 3000, dueOn: '2027-01-19', daysAgo: 0 });
  assert.equal(parseUdhaar('Ahmed ne 1000 wapas kiye', NOW)?.kind, 'repaid-to-me');
  assert.equal(parseUdhaar('maine Ali ko 2000 wapas kiye', NOW)?.kind, 'repaid-by-me');
  assert.equal(parseUdhaar('Bilal paid me back 500', NOW)?.kind, 'repaid-to-me');
  assert.equal(parseUdhaar('I paid back Sara 1000', NOW)?.kind, 'repaid-by-me');
  assert.equal(parseUdhaar('Ahmed ne 1000 wapas kiye friday tak', NOW)?.dueOn, null, 'repayments carry no due date');
});

test('voice: due dates in several forms; the date number is not the amount', () => {
  assert.equal(parseUdhaar('Ali ko 2000 udhaar diye 5 din mein', NOW)?.dueOn, '2026-12-24');
  assert.equal(parseUdhaar('lent Ali 2000 due in 2 weeks', NOW)?.dueOn, '2027-01-02');
  assert.equal(parseUdhaar('Ali se 3000 udhaar liye kal tak dene hain', NOW)?.dueOn, '2026-12-20');
  const d = parseUdhaar('Sara ko 700 udhaar diye 28 tareekh tak', NOW)!;
  assert.equal(d.dueOn, '2026-12-28');
  assert.equal(d.amount, 700);
  assert.equal(parseUdhaar('kal Ali se 1000 udhaar liye', NOW)?.daysAgo, 1, '"kal" alone = yesterday');
});

test('voice: ordinary spending is not udhaar', () => {
  assert.equal(parseUdhaar('500 ki chai pi', NOW), null);
  assert.equal(parseUdhaar('gave Ali 2000', NOW), null);
  assert.equal(parseUdhaar('spent 1200 on petrol', NOW), null);
  assert.equal(parseUdhaar('salary 150000 aayi', NOW), null);
});

// ── Ledger ────────────────────────────────────────────────────────────────────────────────────

test('ledger: balances net per person; spellings of one person group together', () => {
  const entries = [
    e('Ali', 'lent', 5000, 1, '2026-12-15'),
    e('Ali', 'repaid-to-me', 2000, 10),
    e('ALI', 'borrowed', 500, 12),
    e('Sara Khan', 'borrowed', 3000, 5, '2026-12-22'),
    e('Bilal', 'lent', 1000, 2),
    e('Bilal', 'repaid-to-me', 1000, 8),
  ];
  const ledger = udhaarLedger(entries, NOW);
  const ali = findPerson(ledger, 'ali')!;
  assert.equal(ali.net, 2500);
  assert.equal(ali.owesMe, 2500);
  assert.equal(ali.iOwe, 0);
  assert.deepEqual(ali.duesIn, [{ dueOn: '2026-12-15', amount: 2500, daysUntil: -4 }], 'overdue, capped at the net');
  const sara = findPerson(ledger, 'Sara')!;
  assert.equal(sara.iOwe, 3000);
  assert.deepEqual(sara.duesOut, [{ dueOn: '2026-12-22', amount: 3000, daysUntil: 3 }]);
  const bilal = findPerson(ledger, 'Bilal')!;
  assert.equal(bilal.settled, true);
  assert.equal(ledger[ledger.length - 1].key, bilal.key, 'settled people last');
  assert.equal(ledger[0].key, ali.key, 'overdue first');

  const t = udhaarTotals(ledger);
  assert.deepEqual(t, { owedToMe: 2500, iOwe: 3000, open: 2, overdueIn: 2500, overdueOut: 0 });
});

test('ledger: repayments go to the loan due first', () => {
  const ledger = udhaarLedger([
    e('Ahmed', 'lent', 1000, 1, '2026-12-30'),
    e('Ahmed', 'lent', 2000, 2, '2026-12-20'),
    e('Ahmed', 'repaid-to-me', 1500, 3),
  ], NOW);
  assert.deepEqual(ledger[0].duesIn.map(d => [d.dueOn, d.amount]), [['2026-12-20', 500], ['2026-12-30', 1000]]);
});

test('dueBy: what I must repay before payday, and what I should get back', () => {
  const ledger = udhaarLedger([
    e('Sara', 'borrowed', 3000, 5, '2026-12-22'),
    e('Usman', 'borrowed', 4000, 5, '2027-01-10'),
    e('Ali', 'lent', 2000, 1, '2026-12-18'),
  ], NOW);
  assert.deepEqual(dueBy(ledger, new Date(2027, 0, 1)), { out: 3000, in: 2000 });
  assert.deepEqual(dueBy(ledger, new Date(2027, 0, 15)), { out: 7000, in: 2000 });
});

test('settle up zeroes the balance in the right direction', () => {
  const ledger = udhaarLedger([e('Sara', 'borrowed', 3000, 5), e('Sara', 'repaid-by-me', 1000, 9)], NOW);
  const s = settleUpEntry(ledger[0], NOW, 'x')!;
  assert.equal(s.kind, 'repaid-by-me');
  assert.equal(s.amount, 2000);
  const after = udhaarLedger([e('Sara', 'borrowed', 3000, 5), e('Sara', 'repaid-by-me', 1000, 9), s], NOW);
  assert.equal(after[0].settled, true);
  assert.equal(settleUpEntry(after[0], NOW), null);
});

// ── Bank repayments ───────────────────────────────────────────────────────────────────────────

test('matchRepayments: money in from someone who owes me, money out to someone I owe', () => {
  const entries = [e('Bilal', 'lent', 5000, 10), e('Sara', 'borrowed', 3000, 10)];
  const txs = [
    { key: 'k1', amount: 2000, direction: 'credit' as const, merchant: 'BILAL AHMED', isTransfer: false, occurredAt: new Date(2026, 11, 15).toISOString(), source: 'notification' },
    { key: 'k2', amount: 3000, direction: 'debit' as const, merchant: 'SARA KHAN', isTransfer: false, occurredAt: new Date(2026, 11, 16).toISOString(), source: 'email' },
    // Too much: more than Bilal owes after k1.
    { key: 'k3', amount: 9000, direction: 'credit' as const, merchant: 'Bilal', isTransfer: false, occurredAt: new Date(2026, 11, 17).toISOString(), source: 'notification' },
    // Before the loan existed.
    { key: 'k4', amount: 500, direction: 'credit' as const, merchant: 'Bilal', isTransfer: false, occurredAt: new Date(2026, 10, 1).toISOString(), source: 'notification' },
    // Someone not in the ledger.
    { key: 'k5', amount: 500, direction: 'credit' as const, merchant: 'Usman Tariq', isTransfer: false, occurredAt: new Date(2026, 11, 17).toISOString(), source: 'notification' },
    // Own-account transfer.
    { key: 'k6', amount: 500, direction: 'credit' as const, merchant: 'Bilal', isTransfer: true, occurredAt: new Date(2026, 11, 17).toISOString(), source: 'notification' },
  ];
  const found = matchRepayments(txs, entries, NOW);
  assert.deepEqual(found.map(f => [f.txKey, f.kind, f.amount]), [['k1', 'repaid-to-me', 2000], ['k2', 'repaid-by-me', 3000]]);
  assert.equal(found[1].phoneOnly, true, 'from a Gmail transaction: stays on the phone');
  assert.equal(found[0].id, 'u:tx:k1', 'stable id, so a second run adds nothing');
  assert.deepEqual(matchRepayments(txs, [...entries, ...found], NOW), [], 'already linked');
});

test('namesMatch: short name said by the user vs full name written by the bank', () => {
  assert.equal(namesMatch('Bilal', 'BILAL AHMED'), true);
  assert.equal(namesMatch('Ahmed Khan', 'AHMAD KHAN'), true, 'one letter apart');
  assert.equal(namesMatch('Ali', 'Bilal'), false);
  assert.equal(namesMatch('Sara', 'Usman Tariq'), false);
});

// ── Reminders and categories ──────────────────────────────────────────────────────────────────

test('reminders: ask for money due today/overdue; repay what is due tomorrow', () => {
  const ledger = udhaarLedger([
    e('Ali', 'lent', 2000, 1, '2026-12-17'),
    e('Sara', 'borrowed', 3000, 5, '2026-12-20'),
    e('Usman', 'borrowed', 1000, 5, '2026-12-30'),
    e('Hamza', 'lent', 500, 5, '2026-12-25'),
  ], NOW);
  const r = udhaarReminders(ledger, NOW);
  assert.deepEqual(r.map(x => [x.person, x.direction, x.daysUntil]), [['Ali', 'in', -2], ['Sara', 'out', 1]]);
  assert.equal(describeReminder(r[0]).title, 'Ali owes you Rs 2,000');
  assert.match(describeReminder(r[0]).body, /2 days overdue/);
  assert.equal(describeReminder(r[1]).title, 'Repay Sara Rs 3,000');
  assert.match(describeReminder(r[1]).body, /due tomorrow/);
  assert.notEqual(r[0].id, udhaarReminders(udhaarLedger([e('Ali', 'lent', 2000, 1, '2026-12-17')], new Date(2026, 11, 17, 9)), new Date(2026, 11, 17, 9))[0].id,
    'a new stage (today → overdue) is a new reminder');
});

test('Lent and Borrowed are never spending or income', () => {
  assert.equal(isNotCounted('Lent'), true);
  assert.equal(isNotCounted('Borrowed'), true);
  assert.equal(isNotCounted('Transfers'), true);
  assert.equal(isNotCounted('Food & Dining'), false);
  assert.equal(signedAmount({ kind: 'lent', amount: 5 }), 5);
  assert.equal(signedAmount({ kind: 'repaid-to-me', amount: 5 }), -5);
});

test('safe to spend leaves out repayments due before payday', async () => {
  const { computeInsight } = await import('../src/index.ts');
  const now = new Date(2026, 11, 19, 10);
  const spend = (d: number, amount: number) => ({
    amount, currency: 'PKR', direction: 'debit' as const, merchant: 'X', balance: null, accountHint: null, isTransfer: false,
    occurredAt: new Date(2026, 11, d, 9), sender: 'B', source: 'manual' as const, parsedBy: 't', confidence: 1,
    category: 'Food & Dining', categorizedBy: 'dictionary' as const,
  });
  const txs = [spend(10, 1000), spend(15, 1000)];
  const payday = new Date(2026, 11, 29);
  const base = computeInsight(txs, { now, balance: 20000, nextIncomeOn: payday });
  const withDues = computeInsight(txs, { now, balance: 20000, nextIncomeOn: payday, committed: 5000 });
  assert.equal(Math.round(base.safeToSpendPerDay!), 2000);
  assert.equal(Math.round(withDues.safeToSpendPerDay!), 1500);
  assert.ok(withDues.runwayDays! < base.runwayDays!);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categorize, parseMessage, type CategorizedTransaction, type RawMessage } from '../src/index.ts';

// SYNTHETIC messages in typical bank SMS wording — NOT copies of any real bank's format.
// Replace/extend with anonymised real samples as they are collected.
const at = new Date('2026-12-16T10:00:00+05:00');
const sms = (body: string, sender = 'BANK'): RawMessage => ({ sender, body, receivedAt: at, source: 'notification' });

function read(body: string): CategorizedTransaction {
  const r = parseMessage(sms(body));
  assert.equal(r.kind, 'transaction', `expected a transaction, got ${JSON.stringify(r)} for: ${body}`);
  return categorize((r as { tx: CategorizedTransaction }).tx);
}
function spending(body: string, category: string, merchant: string, amount: number) {
  const t = read(body);
  assert.equal(t.direction, 'debit', body);
  assert.equal(t.isTransfer, false, body);
  assert.equal(t.category, category, body);
  assert.equal(t.merchant, merchant, body);
  assert.equal(t.amount, amount, body);
}
function notCounted(body: string, merchant: string, amount: number) {
  const t = read(body);
  assert.equal(t.isTransfer, true, body);
  assert.equal(t.category, 'Transfers', body);
  assert.equal(t.merchant, merchant, body);
  assert.equal(t.amount, amount, body);
}

test('loan installments are expenses in Loans & EMI', () => {
  spending('Dear Customer, your Car Loan installment of PKR 45,500 has been debited from A/C xx1234 on 05-Dec-2026.', 'Loans & EMI', 'Loan installment', 45500);
  spending('Rs. 12,000 deducted from your account xx5678 towards Personal Finance EMI. Thank you.', 'Loans & EMI', 'Loan installment', 12000);
  spending('PKR 8,250.00 has been recovered against your BNPL instalment no. 3.', 'Loans & EMI', 'Loan installment', 8250);
});

test('card fees, interest and bank charges are expenses in Bank Charges', () => {
  spending('Annual Fee of PKR 3,500 has been charged to your Credit Card ending 4321.', 'Bank Charges', 'Annual fee', 3500);
  spending('PKR 1,500 has been levied as Late Payment Charges on your Credit Card ending 4321.', 'Bank Charges', 'Late payment charge', 1500);
  spending('Interest of Rs. 2,140.75 has been charged on your Credit Card ending 4321 for Nov-2026.', 'Bank Charges', 'Interest charge', 2140.75);
  spending('Finance charges of PKR 980 debited from your card xx4321.', 'Bank Charges', 'Interest charge', 980);
  spending('Rs. 300 debited from A/C xx1234 for SMS Alert Service Charges.', 'Bank Charges', 'Bank service charge', 300);
  spending('PKR 250 has been deducted as account maintenance fee from A/C xx1234.', 'Bank Charges', 'Bank service charge', 250);
  spending('Rs. 23.44 debited from A/C xx1234 as IBFT charges.', 'Bank Charges', 'Bank service charge', 23.44);
  spending('Rs. 600 withholding tax deducted on cash withdrawal from A/C xx1234.', 'Bank Charges', 'Tax on transaction', 600);
});

test('credit card bill payments are transfers, not spending or income', () => {
  // From the card's side ("received") — would otherwise be income.
  notCounted('Thank you! Payment of PKR 20,000 received against your Credit Card ending 4321.', 'Credit card payment', 20000);
  // From the bank account's side ("debited") — would otherwise be spending counted twice.
  notCounted('PKR 20,000 debited from A/C xx1234 for Credit Card bill payment.', 'Credit card payment', 20000);
  // A late payment charge on a card is a fee, not a payment.
  assert.equal(read('PKR 1,500 has been levied as Late Payment Charges on your Credit Card ending 4321.').isTransfer, false);
});

test('loan disbursements are not income', () => {
  notCounted('Your Personal Loan of PKR 500,000 has been disbursed and credited to A/C xx1234.', 'Loan disbursement', 500000);
});

test('statements and due-date reminders are ignored', () => {
  for (const body of [
    'Your Credit Card statement has been generated. Total due PKR 45,300. Minimum due PKR 2,265. Due date 05-Jan-2027.',
    'Reminder: your loan installment of Rs. 15,000 is due on 05-Jan-2027. Please maintain sufficient balance.',
    'Kindly pay PKR 2,265 by 05-Jan-2027 to avoid late payment charges on your Credit Card.',
  ]) {
    const r = parseMessage(sms(body));
    assert.deepEqual(r, { kind: 'ignored', reason: 'not-financial' }, body);
  }
});

test('a paid confirmation that mentions the outstanding amount is still recorded', () => {
  notCounted('Payment of PKR 5,000 received on your Credit Card ending 4321. Outstanding balance PKR 40,000.', 'Credit card payment', 5000);
});

test('ordinary purchases and refunds are unchanged, even with fee marketing in the footer', () => {
  const p = read('PKR 4,500.00 spent at KHAADI DOLMEN MALL on card ending 1234. Avl Bal PKR 52,300.50. No annual fee for life! Apply now.');
  assert.equal(p.merchant, 'KHAADI DOLMEN MALL');
  assert.equal(p.category, 'Clothing');
  // A fee reversal is money back, not a new charge.
  const r = read('Annual Fee of PKR 3,500 has been reversed and credited to your Credit Card ending 4321.');
  assert.equal(r.direction, 'credit');
  assert.equal(r.category, 'Income');
  // Savings profit stays income.
  const s = read('Profit of PKR 1,250 has been credited to your Savings A/C xx1234.');
  assert.equal(s.category, 'Income');
});

test('adverts that mention paying or receiving money are still ignored', () => {
  for (const body of [
    'You have received an exclusive offer! Get PKR 1,000 discount on your next purchase. Apply now.',
    'Win PKR 50,000 in our lucky draw when you pay with your card. Click here.',
  ]) assert.equal(parseMessage(sms(body)).kind, 'ignored', body);
});

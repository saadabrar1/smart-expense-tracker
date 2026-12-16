import type { ParsedTransaction } from './types.ts';
import { amountSentence } from './text.ts';

/**
 * Loans, credit cards and bank charges.
 *
 * Bank SMS for these use the same verbs as purchases ("debited", "charged", "received"), so the
 * generic parser reads the amount fine but gets the meaning wrong: a card bill payment looks like
 * spending (or income, from the card's side), a loan disbursement looks like salary, and a "minimum
 * due" reminder looks like a payment. This module fixes the meaning of an already-parsed alert:
 *
 *  - loan installment (debit)          → expense, Loans & EMI
 *  - annual fee, late payment charge,
 *    interest/markup, service charges,
 *    excise duty / withholding tax      → expense, Bank Charges
 *  - credit card bill payment          → transfer, not counted (the card purchases already were)
 *  - loan disbursement (credit)        → transfer, not counted as income
 *
 * Only the sentence that carries the amount is read, so marketing footers ("No annual fee for
 * life! Apply now") don't relabel an ordinary purchase.
 */

export type BankingKind =
  | 'loan-installment' | 'loan-disbursement' | 'card-payment'
  | 'annual-fee' | 'late-fee' | 'interest' | 'service-charge' | 'tax';

interface Rule { kind: BankingKind; re: RegExp; direction: 'debit' | 'credit' | 'any' }

// Order matters: specific fees before card payments ("late payment charge on your credit card"
// is a fee, not a payment), payments before generic loan wording.
const RULES: Rule[] = [
  { kind: 'late-fee', direction: 'debit', re: /\blate\s+(?:payment\s+)?(?:fee|charges?|penalty)\b|\blate\s+fee\b|\b(?:overdue|delay(?:ed)?)\s+(?:payment\s+)?(?:fee|charges?|penalty)\b|\bpenalty\b/i },
  { kind: 'annual-fee', direction: 'debit', re: /\b(?:annual|yearly)\s+(?:membership\s+|card\s+|maintenance\s+)?fee\b|\b(?:card\s+)?renewal\s+fee\b|\bmembership\s+fee\b/i },
  { kind: 'interest', direction: 'debit', re: /\b(?:interest|mark-?up)\b[^!?\n]{0,80}?\b(?:charged|debited|applied|posted|levied|deducted)\b|\b(?:interest|mark-?up|finance)\s+charges?\b|\bprofit\s+charged\b/i },
  { kind: 'tax', direction: 'debit', re: /\b(?:federal\s+)?excise\s+duty\b|\bF\.?E\.?D\b|\bwithholding\s+tax\b|\bW\.?H\.?T\b|\badvance\s+tax\b/ },
  { kind: 'service-charge', direction: 'debit', re: /\bservice\s+(?:fee|charges?)\b|\bbank\s+charges?\b|\b(?:sms|alert)\s+(?:alert\s+)?(?:service\s+)?(?:fee|charges?)\b|\b(?:account\s+)?maintenance\s+(?:fee|charges?)\b|\bledger\s+fee\b|\bcheque\s?book\s+(?:fee|charges?)\b|\b(?:atm|cash\s+withdrawal|withdrawal|transaction|ibft|raast|transfer|processing|handling|debit\s+card|card\s+issuance|replacement)\s+(?:fee|charges?)\b/i },
  { kind: 'card-payment', direction: 'any', re: /\b(?:payment|repayment)\s+(?:of\s+\S+\s+[0-9][0-9,.]*\s+)?(?:has been\s+|was\s+|is\s+)?(?:received|made|credited|posted)?\s*(?:against|for|to|towards|on|in)\s+(?:your\s+)?(?:[A-Za-z]+\s+){0,3}credit\s+card\b|\bcredit\s+card\s+(?:bill\s+|dues\s+)?payment\b|\bpaid\s+(?:to|towards|for)\s+(?:your\s+)?(?:[A-Za-z]+\s+){0,3}credit\s+card\b/i },
  { kind: 'loan-disbursement', direction: 'credit', re: /\b(?:loan|financing|finance|advance\s+salary|running\s+finance)\b[^!?\n]{0,80}?\b(?:disbursed|disbursement|credited|sanctioned|released)\b|\b(?:disbursed|disbursement)\b[^!?\n]{0,80}?\b(?:loan|financing|finance)\b/i },
  { kind: 'loan-installment', direction: 'debit', re: /\b(?:loan|financing|finance|auto\s+loan|car\s+loan|home\s+loan|personal\s+loan|mortgage|ijarah|murabaha|diminishing\s+musharakah|bnpl|buy\s+now\s+pay\s+later)\b[^!?\n]{0,80}?\b(?:installment|instalment|emi|repayment|repaid|deducted|debited|paid|recovered|collected)\b|\b(?:installment|instalment|EMI)\b[^!?\n]{0,80}?\b(?:deducted|debited|paid|recovered|collected|received)\b|\b(?:deducted|debited|paid|recovered)\b[^!?\n]{0,80}?\b(?:installment|instalment|EMI)\b/i },
];

const LABEL: Record<BankingKind, string> = {
  'loan-installment': 'Loan installment',
  'loan-disbursement': 'Loan disbursement',
  'card-payment': 'Credit card payment',
  'annual-fee': 'Annual fee',
  'late-fee': 'Late payment charge',
  'interest': 'Interest charge',
  'service-charge': 'Bank service charge',
  'tax': 'Tax on transaction',
};

/** Marker read by the categorizer (categoryFromBank). */
export const BANKING_CATEGORY: Record<BankingKind, string> = {
  'loan-installment': 'Loan installment',
  'loan-disbursement': 'Loan disbursement',
  'card-payment': 'Credit card payment',
  'annual-fee': 'Bank charges',
  'late-fee': 'Bank charges',
  'interest': 'Bank charges',
  'service-charge': 'Bank charges',
  'tax': 'Bank charges',
};

export function bankingKindOf(text: string, direction: 'debit' | 'credit'): BankingKind | null {
  for (const r of RULES) {
    if (r.direction !== 'any' && r.direction !== direction) continue;
    if (r.re.test(text)) return r.kind;
  }
  return null;
}

/**
 * Gives a loan / card / fee alert its real meaning; returns the transaction unchanged otherwise.
 * Pass `body` null for table-style receipts: their "Service Fee Rs. 0" breakdown rows are not
 * the transaction, so only the merchant / transaction-type field is read.
 */
export function applyBankingKind<T extends ParsedTransaction>(tx: T, body: string | null): T {
  const text = `${body == null ? '' : amountSentence(body)} ${tx.merchant ?? ''}`;
  const kind = bankingKindOf(text, tx.direction);
  if (!kind) return tx;
  const notSpending = kind === 'card-payment' || kind === 'loan-disbursement';
  return { ...tx, merchant: LABEL[kind], bankCategory: BANKING_CATEGORY[kind], isTransfer: notSpending || tx.isTransfer };
}

/**
 * Statements and reminders ("Minimum due PKR 2,250, due date 05-Jan", "Your installment of Rs 15,000
 * is due") carry amounts but no money moved yet. A confirmation verb means it did move.
 */
const REMINDER_RE = /\b(?:min(?:imum)?\.?\s+(?:amount\s+)?due|total\s+(?:amount\s+)?due|amount\s+due|due\s+date|payment\s+due|(?:is|are|will\s+be)\s+due|due\s+on|please\s+(?:pay|make)|kindly\s+(?:pay|make|deposit|maintain)|pay\s+(?:by|before)|to\s+avoid\s+(?:late|penalty)|statement\s+(?:has\s+been\s+)?(?:generated|issued|for)|e-?statement|reminder|overdue\s+amount|outstanding\s+(?:amount|dues?))\b/i;
const MOVED_RE = /\b(?:debited|deducted|credited|charged|levied|imposed|recovered|collected|received|has\s+been\s+paid|was\s+paid|successfully\s+paid|paid\s+successfully|transferred)\b/i;

export function isPaymentReminder(body: string): boolean {
  return REMINDER_RE.test(body) && !MOVED_RE.test(body);
}

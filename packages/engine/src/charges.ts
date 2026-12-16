import type { Breakdown, Charge, ParsedTransaction } from './types.ts';

/**
 * Taxes and fees charged alongside a payment ("Rs 1,000 paid to K-Electric. Tax Rs 39.").
 *
 * The transaction's amount is the TOTAL that left the account (Rs 1,039), and `breakdown` keeps
 * the parts (payment Rs 1,000 + tax Rs 39), so spending totals match the bank balance while the
 * user can still see what the payment itself cost.
 *
 * An alert that is only a fee ("Annual fee of PKR 3,500 charged") has no other amount, so it gets
 * no breakdown: it is the charge itself (see banking.ts).
 */

const NUM = String.raw`(?:PKR|Rs\.?)\s?([0-9][0-9,]*(?:\.[0-9]{1,4})?)`;
const LABEL = String.raw`(federal\s+excise\s+duty|excise\s+duty|F\.?E\.?D\.?|withholding\s+tax|W\.?H\.?T\.?|advance\s+tax|sales\s+tax|G\.?S\.?T\.?|taxes|tax|convenience\s+fee|transaction\s+fee|service\s+fee|processing\s+fee|service\s+charges?|bank\s+charges?|charges|fee)`;

/** "Tax Rs 39", "FED: PKR 15", "Fee of Rs. 10" */
const LABEL_THEN_AMOUNT = new RegExp(String.raw`\b${LABEL}\s*(?:\([^)]{0,20}\))?\s*(?:of|amount|:|-|=|@)?\s*` + NUM, 'gi');
/** "Rs 39 tax", "PKR 15 as FED", "Rs. 10 fee" */
const AMOUNT_THEN_LABEL = new RegExp(NUM + String.raw`\s*(?:as\s+|for\s+|in\s+)?${LABEL}\b`, 'gi');
const TOTAL = new RegExp(String.raw`\btotal(?:\s+(?:amount|deduction|debit(?:ed)?|charged|paid|payable))?\s*(?:of|:|-|=|is)?\s*` + NUM, 'gi');
const ANY_AMOUNT = new RegExp(NUM, 'gi');
/** The charge is already inside the main amount: "Rs 1,039 (incl. tax Rs 39)". */
const INCLUSIVE = /\b(?:incl(?:\.|uding|usive)?(?:\s+of)?|inclusive\s+of)\s*$/i;
const BALANCE_BEFORE = /\b(?:bal(?:ance)?|limit)\b[^0-9]{0,12}$/i;

const TAX_LABEL: [RegExp, string][] = [
  [/excise/i, 'Excise duty'],
  [/^F\.?E\.?D\.?$/i, 'FED'],
  [/withholding|^W\.?H\.?T\.?$/i, 'Withholding tax'],
  [/advance/i, 'Advance tax'],
  [/sales|^G\.?S\.?T\.?$/i, 'Sales tax'],
  [/^tax(?:es)?$/i, 'Tax'],
];

function toCharge(word: string, amount: number): Charge {
  const w = word.replace(/\s+/g, ' ').trim();
  for (const [re, label] of TAX_LABEL) if (re.test(w)) return { kind: 'tax', label, amount };
  if (/^fee$/i.test(w)) return { kind: 'fee', label: 'Fee', amount };
  if (/^charges$/i.test(w)) return { kind: 'fee', label: 'Charges', amount };
  return { kind: 'fee', label: w[0].toUpperCase() + w.slice(1).toLowerCase(), amount };
}

const toNumber = (s: string) => Number(s.replace(/,/g, ''));
const round2 = (n: number) => Math.round(n * 100) / 100;

interface Span { start: number; end: number }

export interface ChargesFound {
  /** Total deducted. */
  amount: number;
  breakdown: Breakdown;
  /** The alert text with the charge phrases removed (so "IBFT charges Rs 23" doesn't relabel the transfer itself). */
  rest: string;
}

/** Finds the payment, its taxes/fees and the total in free-text alert wording; null when nothing is itemised. */
export function findCharges(body: string): ChargesFound | null {
  const spans: Span[] = [];
  const charges: Charge[] = [];
  let inclusive = false;
  const inSpan = (i: number) => spans.some(s => i >= s.start && i < s.end);

  for (const re of [LABEL_THEN_AMOUNT, AMOUNT_THEN_LABEL]) {
    for (const m of body.matchAll(re)) {
      if (inSpan(m.index)) continue;
      const [word, num] = re === LABEL_THEN_AMOUNT ? [m[1], m[2]] : [m[2], m[1]];
      const amount = toNumber(num);
      spans.push({ start: m.index, end: m.index + m[0].length });
      if (!(amount > 0)) continue;
      if (INCLUSIVE.test(body.slice(Math.max(0, m.index - 20), m.index))) inclusive = true;
      const c = toCharge(word, amount);
      if (!charges.some(x => x.label === c.label && x.amount === c.amount)) charges.push(c);
    }
  }
  if (!charges.length) return null;

  let total: number | null = null;
  for (const m of body.matchAll(TOTAL)) {
    if (inSpan(m.index)) continue;
    total = toNumber(m[1]);
    spans.push({ start: m.index, end: m.index + m[0].length });
    break;
  }

  // The payment itself: the first amount that isn't a charge, the total or a balance.
  const main = [...body.matchAll(ANY_AMOUNT)].find(m =>
    !inSpan(m.index) && !BALANCE_BEFORE.test(body.slice(Math.max(0, m.index - 30), m.index)));
  if (!main && total == null) return null; // the alert is only a fee: no separate payment

  const sum = round2(charges.reduce((a, c) => a + c.amount, 0));
  let amount: number;
  let base: number;
  if (total != null) {
    amount = total;
    base = round2(total - sum);
  } else if (inclusive) {
    amount = toNumber(main![1]);
    base = round2(amount - sum);
  } else {
    base = toNumber(main![1]);
    amount = round2(base + sum);
  }
  if (!(base > 0) || !(amount > base)) return null;

  let rest = '';
  let at = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    if (s.start < at) continue;
    rest += body.slice(at, s.start) + ' ';
    at = s.end;
  }
  rest += body.slice(at);
  return { amount, breakdown: { base, charges }, rest };
}

/** Table-style alerts ("Transfer amount Rs. 440 / Fee Rs. 1.00 / Total Rs. 441"): the rows as read by readLabelledFields. */
export function breakdownFromFields(f: { total?: string; amount?: string; fee?: string; tax?: string }): { amount: number; breakdown: Breakdown } | null {
  // A charge row must start with its amount, so stray "tax" words elsewhere never add money.
  const leading = (v: string | undefined) => {
    const m = v?.match(/^\s*(?:PKR|Rs\.?)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i);
    return m ? toNumber(m[1]) : null;
  };
  const charges: Charge[] = [];
  const fee = leading(f.fee);
  const tax = leading(f.tax);
  if (fee && fee > 0) charges.push({ kind: 'fee', label: 'Fee', amount: round2(fee) });
  if (tax && tax > 0) charges.push({ kind: 'tax', label: 'Tax', amount: round2(tax) });
  if (!charges.length) return null;

  const sum = round2(charges.reduce((a, c) => a + c.amount, 0));
  const given = leading(f.amount);
  const total = leading(f.total) ?? (given != null ? round2(given + sum) : null);
  if (total == null) return null;
  const base = given ?? round2(total - sum);
  // Only when the rows add up: never invent a split.
  if (!(base > 0) || Math.abs(round2(base + sum) - total) > 0.01) return null;
  return { amount: total, breakdown: { base, charges } };
}

/** Attaches a breakdown found in the text; returns the transaction and the text other rules should read. */
export function withCharges<T extends ParsedTransaction>(tx: T, body: string): { tx: T; text: string } {
  const found = findCharges(body);
  if (!found) return { tx, text: body };
  return { tx: { ...tx, amount: found.amount, breakdown: found.breakdown }, text: found.rest };
}

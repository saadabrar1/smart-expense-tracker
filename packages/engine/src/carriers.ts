import type { ParseResult, RawMessage } from './types.ts';

/**
 * Mobile carrier SMS (Jazz, Zong, Ufone, Telenor).
 *
 * Carriers send far more marketing than money alerts, and much of it mentions rupees ("Rs 50 for
 * 5GB", "You received Rs 20 free balance"). Treated like a bank alert, those become fake income or
 * spending. So a carrier message is recorded only when it confirms real money spent:
 *
 *  - a recharge (airtime the user paid for)            → expense, Mobile & Internet
 *  - a package paid with money (wallet, card, bank)     → expense, Mobile & Internet
 *
 * Everything else is ignored, never sent to the parsers that follow:
 *  - offers, free/bonus/gift balance, free MBs, cashback, prize messages
 *  - advance/emergency balance (a loan, repaid from the next recharge)
 *  - balance shared by someone else, or a recharge made by another number
 *  - packages bought from the airtime balance: the recharge that funded them was already counted
 *  - balance inquiries, usage and expiry notices
 *
 * Wording is matched on phrases, not fixed templates, because each carrier rephrases often.
 * Replace with real-sample templates as they are collected (see templates.ts).
 */

export type Carrier = 'Jazz' | 'Zong' | 'Ufone' | 'Telenor';

const CARRIER_SENDERS: [RegExp, Carrier][] = [
  [/^(?:jazz|mobilink)\b(?!\s?cash)/i, 'Jazz'],
  [/^zong\b/i, 'Zong'],
  [/^u-?fone\b/i, 'Ufone'],
  // Not Telenor Microfinance Bank / Easypaisa, which are a bank and a wallet.
  [/^telenor\b(?!\s?(?:bank|microfinance|easypaisa))/i, 'Telenor'],
];
const CARRIER_IN_TEXT: [RegExp, Carrier][] = [
  [/\b(?:jazz|mobilink)\b(?!\s?cash)/i, 'Jazz'],
  [/\bzong\b/i, 'Zong'],
  [/\bu-?fone\b/i, 'Ufone'],
  [/\btelenor\b(?!\s?(?:bank|microfinance))/i, 'Telenor'],
];
/** Short codes ("4444"): only with the carrier named and no bank/wallet wording, so bank alerts mentioning a load stay with the bank parsers. */
const SHORT_CODE = /^\d{3,6}$/;
const BANK_WORDING = /\b(?:a\/c|iban|debited|credited to|card ending|jazz\s?cash|easy\s?paisa|bank)\b/i;

/** Which carrier sent this SMS, or null when it isn't from a carrier. */
export function carrierOf(msg: Pick<RawMessage, 'sender' | 'body'>): Carrier | null {
  const sender = msg.sender.trim();
  for (const [re, c] of CARRIER_SENDERS) if (re.test(sender)) return c;
  if (SHORT_CODE.test(sender) && !BANK_WORDING.test(msg.body)) {
    for (const [re, c] of CARRIER_IN_TEXT) if (re.test(msg.body)) return c;
  }
  return null;
}

const AMT = String.raw`(?:PKR|Rs\.?)\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)`;
const AMOUNT_RE = new RegExp(AMT, 'i');

/** Not the user's own money, or not money at all. */
const NOT_PAID_RE = /\b(?:free|bonus|gift(?:ed)?|reward|prize|cash\s?back|discount|lucky|won|win|advance|loan|emergency|udh?aar|borrow\w*|shared?|balance share|transferr?ed|credit limit)\b/i;
/** Recharge by / balance from another number: a gift, not the user's spending. */
const FROM_OTHER_NUMBER_RE = /\b(?:by|from)\s+(?:\+?92|0)?3\d{2}[\s-]?\d{7}\b/i;
/** Selling, not confirming: "Dial *123#", "Reply Y", "Recharge now", "Get 5GB". */
const SALES_RE = /(?:\*\d{2,}|\bdial\b|\breply\b|\bsend\s+\w+\s+to\b|\bto subscribe\b|\bsubscribe now\b|\brecharge now\b|\bhurry\b|\blimited\b|\bavail\b|\bget\s+\d|\boffer valid\b|\bvisit\b|\bdownload\b|\bclick\b|https?:\/\/)/i;

const NUM = String.raw`(?:PKR|Rs\.?)\s?[0-9][0-9,]*(?:\.[0-9]{1,2})?`;
const RECHARGE_DONE_RE = new RegExp(
  [
    String.raw`\b(?:has been|have been|was|is|successfully)\s+(?:re-?charged|topped[-\s]?up|loaded)\b`,
    String.raw`\bre-?charged\s+(?:with|by|for)\b`,
    String.raw`\b(?:re-?charge|top[-\s]?up|easy\s?load|load)\s+(?:of\s+)?${NUM}\s+(?:is\s+|was\s+|has\s+been\s+)?(?:successful(?:ly)?|received|done|credited|added)\b`,
    String.raw`\b(?:re-?charge|top[-\s]?up|easy\s?load|load)\s+(?:is\s+|was\s+|has\s+been\s+)?successful\b`,
    String.raw`\breceived\s+(?:a\s+)?(?:re-?charge|top[-\s]?up|easy\s?load|load)\s+of\b`,
    String.raw`\breceived\s+${NUM}\s+(?:re-?charge|top[-\s]?up|easy\s?load|load)\b`,
  ].join('|'),
  'i',
);
/** Recharge-like wording we couldn't confirm: sent to review rather than dropped or guessed. */
const RECHARGE_WORD_RE = /\b(?:re-?charged?|top[-\s]?up|easy\s?load)\b/i;

const SUBSCRIBED_RE = /\b(?:subscribed|subscription\s+(?:is\s+|was\s+|has\s+been\s+)?(?:successful|activated|renewed|confirmed)|(?:has been|have been|is|was|successfully)\s+(?:activated|renewed|subscribed)|renewed|activated)\b/i;
const CHARGE_RE = new RegExp(String.raw`\b(?:charged|deducted|charges?|price|fee|cost|paid)\b|\b(?:for|at|of)\s+${NUM}`, 'i');
const BALANCE_PAID_RE = /\b(?:from|of|using)\s+(?:your\s+)?(?:main\s+|account\s+|current\s+|mobile\s+|airtime\s+)?balance\b|\bbalance\s+(?:deducted|used)\b|\bdeducted\s+from\s+(?:your\s+)?(?:main\s+)?(?:account|balance)\b/i;
const MONEY_CHANNEL_RE = /\b(?:jazz\s?cash|easy\s?paisa|debit card|credit card|bank (?:account|card)|paid\s+(?:via|through|using|with|by))\b/i;

/** Split into sentences without breaking "Rs. 100" or "Rs.100". */
function sentences(body: string): string[] {
  return body.split(/(?<=[.!?])\s+(?=[A-Z*])|\n+/).map(s => s.trim()).filter(Boolean);
}

function toNumber(s: string): number {
  return Number(s.replace(/,/g, ''));
}

/**
 * Handles carrier SMS. Returns null for messages that are not from a carrier, so the bank and
 * wallet parsers see them as before.
 */
export function parseCarrier(msg: RawMessage): ParseResult | null {
  const carrier = carrierOf(msg);
  if (!carrier) return null;

  for (const s of sentences(msg.body)) {
    const amount = AMOUNT_RE.exec(s);
    if (!amount) continue;
    const value = toNumber(amount[1]);
    const recharge = RECHARGE_DONE_RE.test(s);
    // "Package activated. Rs 600 charged to your card." confirms in one sentence and charges in the next.
    const subscribed = SUBSCRIBED_RE.test(msg.body) && CHARGE_RE.test(s);
    if (!recharge && !subscribed) continue;

    if (value <= 0 || NOT_PAID_RE.test(s) || FROM_OTHER_NUMBER_RE.test(s) || SALES_RE.test(s)) {
      return { kind: 'ignored', reason: 'promo' };
    }
    if (subscribed && !recharge) {
      // Packages count only when paid with money; one bought from airtime was already counted as a recharge.
      if (BALANCE_PAID_RE.test(msg.body) || !MONEY_CHANNEL_RE.test(msg.body)) return { kind: 'ignored', reason: 'not-financial' };
    }
    const kind = recharge ? 'recharge' : 'package';
    return {
      kind: 'transaction',
      tx: {
        amount: value,
        currency: 'PKR',
        direction: 'debit',
        merchant: `${carrier} ${kind}`,
        balance: null,
        accountHint: null,
        isTransfer: false,
        reference: null,
        counterpartyHint: null,
        bankCategory: 'Telecom',
        occurredAt: msg.receivedAt,
        sender: msg.sender,
        source: msg.source,
        parsedBy: `pk.carrier.${carrier.toLowerCase()}.${kind}`,
        confidence: 0.9,
      },
    };
  }

  // Unconfirmed recharge wording with an amount and no sales/freebie words: let the user decide.
  if (RECHARGE_WORD_RE.test(msg.body) && !NOT_PAID_RE.test(msg.body) && !SALES_RE.test(msg.body) && !FROM_OTHER_NUMBER_RE.test(msg.body)) {
    return { kind: 'ignored', reason: 'failed' };
  }
  // Offers, free balance, loans, balance inquiries, usage and expiry notices.
  return { kind: 'ignored', reason: NOT_PAID_RE.test(msg.body) || SALES_RE.test(msg.body) ? 'promo' : 'not-financial' };
}

import type { ParseResult, ParsedTransaction, RawMessage, Template, Direction } from './types.ts';
import { parsePkDate } from './dates.ts';
import { isSameName } from './names.ts';
import { parseLabelled, readLabelledFields } from './labelled.ts';
import { breakdownFromFields, withCharges } from './charges.ts';
import { BUILT_IN_TEMPLATES } from './templates.ts';
import { parseCarrier } from './carriers.ts';
import { applyBankingKind, isPaymentReminder } from './banking.ts';
import { amountSentence } from './text.ts';

/**
 * Layer 1 — extraction.
 *
 * Order: OTP/promo filter → sender-specific templates (exact, high confidence)
 * → generic heuristic (medium/low confidence). Anything that fails or scores low
 * is meant to go to an LLM fallback, whose output is turned into a new template.
 *
 * NOTE: real per-bank templates must be built from collected alert samples
 * (Phase 0, gate G2). Do not guess bank formats.
 */

const AMOUNT = String.raw`(?:PKR|Rs\.?|RS\.?)\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)`;
const amountRe = new RegExp(AMOUNT, 'i');
// Global regex is only used via matchAll (which clones it), so shared lastIndex state is not an issue.
const amountReGlobal = new RegExp(AMOUNT, 'gi');

const OTP_RE = /\b(otp|one[-\s]?time\s+pass(word|code)?|verification code|do not share|tpin)\b/i;
/** Money actually moved (past tense), as opposed to an offer to spend. */
const CONFIRMED_RE = /\b(debited|credited|spent|paid|deducted|charged|withdrawn|received|transferred|sent)\b/i;
const PROMO_RE = /\b(offer|discount|cashback offer|win|lucky draw|apply now|click here|sale)\b/i;

// "transferred from A/C xx1234" names the user's own account as the source: money left it.
const OWN_SOURCE = String.raw`transferred from (?:your )?(?:a\/c|acct?|account)`;
const DEBIT_RE = new RegExp(String.raw`\b(debited|spent|paid|purchase|withdrawn|withdrawal|sent|transferred to|${OWN_SOURCE}|deducted|charged|levied|imposed|recovered|payment of|money transfer of|transaction type:?\s+debit)\b`, 'i');
const CREDIT_RE = new RegExp(String.raw`\b(credited|received|deposited|refund(ed)?|salary|transferred from(?! (?:your )?(?:a\/c|acct?|account))|cash ?in)\b`, 'i');
/** A template's transaction-type field that means money came in. */
const CREDIT_TYPE_RE = /\b(receiv\w*|cash\s?in|credit\w*|deposit\w*|refund\w*|incoming)\b/i;
const TRANSFER_RE =/\b(own account|self transfer|to your (wallet|account)|wallet top[-\s]?up|top[-\s]?up)\b/i;

const BALANCE_RE = new RegExp(String.raw`(?:avl\.?|available|avail\.?|current|new|remaining)?\s*bal(?:ance)?\.?\s*(?:is|:)?\s*` + AMOUNT, 'i');
const ACCOUNT_RE = /(?:a\/c|acct?|account|card)\s*(?:no\.?|#)?\s*(?:ending\s*(?:with|in)?\s*)?[x*]*\s*([0-9]{3,4})\b/i;
const MERCHANT_RE = /\b(?:at|to|from|@)\s+([A-Za-z0-9&'.\- ]{2,40}?)(?=\s+(?:on|via|for|ref|dated|from|using|with|at|in\s+your)\b|[.,;]|\s+\d|$)/i;

function toNumber(s: string): number {
  return Number(s.replace(/,/g, ''));
}

function cleanMerchant(m: string | undefined): string | null {
  if (!m) return null;
  const t = m.trim().replace(/\s{2,}/g, ' ');
  if (!t || /^(your|a\/c|account|card|you)\b/i.test(t)) return null;
  return t;
}

export function parseWithTemplate(msg: RawMessage, t: Template): ParsedTransaction | null {
  if (!t.sender && !t.signature) return null;
  if (t.sender && !t.sender.test(msg.sender)) return null;
  if (t.signature && !t.signature.test(msg.body)) return null;
  const m = t.pattern.exec(msg.body);
  if (!m?.groups?.amount) return null;
  const g = m.groups;
  // Counterparty name, else the transaction type ("Mobile Package") names it.
  const merchant = cleanMerchant(g.merchant) ?? cleanMerchant(g.type);
  const toSelf = !!(g.self && g.merchant && isSameName(g.self, g.merchant));
  const direction: Direction = g.dir
    ? (/credit/i.test(g.dir) ? 'credit' : 'debit')
    : g.type && CREDIT_TYPE_RE.test(g.type) ? 'credit' : t.direction;
  return {
    amount: toNumber(g.amount),
    currency: 'PKR',
    direction,
    merchant,
    balance: g.balance ? toNumber(g.balance) : null,
    accountHint: g.account ?? null,
    isTransfer: t.isTransfer ?? (toSelf || TRANSFER_RE.test(msg.body)),
    reference: g.ref ?? null,
    counterpartyHint: g.to ?? null,
    occurredAt: (g.date && parsePkDate(g.date)) || msg.receivedAt,
    sender: msg.sender,
    source: msg.source,
    parsedBy: t.id,
    confidence: 0.98,
  };
}

export function parseHeuristic(msg: RawMessage): ParsedTransaction | null {
  const body = msg.body;
  const isDebit = DEBIT_RE.test(body);
  const isCredit = CREDIT_RE.test(body);
  if (!isDebit && !isCredit) return null;

  // The first amount that is not the balance amount is the transaction amount.
  const balMatch = BALANCE_RE.exec(body);
  const inBalance = (i: number) => balMatch != null && i >= balMatch.index && i < balMatch.index + balMatch[0].length;
  const first = [...body.matchAll(amountReGlobal)].find(a => !inBalance(a.index));
  if (!first) return null;

  let direction: Direction;
  let confidence = 0.75;
  if (isDebit && isCredit) {
    // e.g. "debited from your a/c and credited to X" — whichever verb comes first wins, but flag it.
    direction = body.search(DEBIT_RE) < body.search(CREDIT_RE) ? 'debit' : 'credit';
    confidence = 0.5;
  } else {
    direction = isDebit ? 'debit' : 'credit';
  }

  const merchant = cleanMerchant(MERCHANT_RE.exec(body)?.[1]);
  if (!merchant) confidence -= 0.15;

  return {
    amount: toNumber(first[1]),
    currency: 'PKR',
    direction,
    merchant,
    balance: balMatch ? toNumber(balMatch[1]) : null,
    accountHint: ACCOUNT_RE.exec(body)?.[1] ?? null,
    isTransfer: TRANSFER_RE.test(body),
    occurredAt: msg.receivedAt,
    sender: msg.sender,
    source: msg.source,
    parsedBy: 'heuristic',
    confidence,
  };
}

/** `templates` defaults to the built-in real-sample templates; pass extra ones first to override. */
export function parseMessage(msg: RawMessage, templates: Template[] = BUILT_IN_TEMPLATES): ParseResult {
  if (OTP_RE.test(msg.body)) return { kind: 'ignored', reason: 'otp' };
  if (!amountRe.test(msg.body)) return { kind: 'ignored', reason: 'not-financial' };

  // Mobile carriers: only real recharges and money-paid packages; their offers and free balance never reach the guessers below.
  const carrier = parseCarrier(msg);
  if (carrier) return carrier;

  // Known formats first: real alerts often carry marketing footers ("exciting offers…").
  for (const t of templates) {
    const tx = parseWithTemplate(msg, t);
    if (tx) {
      // Itemised rows in the same alert ("Transfer amount / Fee / Total"), kept only when they add up to what the template read.
      const split = breakdownFromFields(readLabelledFields(msg.body));
      return { kind: 'transaction', tx: split && Math.abs(split.amount - tx.amount) < 0.01 ? { ...tx, breakdown: split.breakdown } : tx };
    }
  }

  // Any bank's table-style alert ("Total Amount … Merchant Details …"), no template needed.
  const labelled = parseLabelled(msg);
  if (labelled) return { kind: 'transaction', tx: applyBankingKind(labelled, null) };

  // "Minimum due PKR 2,250 by 05-Jan": an amount, but no money has moved.
  if (isPaymentReminder(msg.body)) return { kind: 'ignored', reason: 'not-financial' };

  // Judge the sentence with the amount: "…spent at X. Apply now!" is a purchase with a marketing footer.
  const main = amountSentence(msg.body);
  if (PROMO_RE.test(main) ? !/\b(debited|credited)\b/i.test(main) : PROMO_RE.test(msg.body) && !CONFIRMED_RE.test(main)) {
    return { kind: 'ignored', reason: 'promo' };
  }

  const parsed = parseHeuristic(msg);
  if (!parsed) return { kind: 'ignored', reason: 'failed' };
  // Tax and fees on top of the payment: amount becomes the total deducted, with the parts kept.
  const { tx, text } = withCharges(parsed, msg.body);
  // Loan installments, card payments and bank charges get their real meaning (charge phrases removed first).
  return { kind: 'transaction', tx: applyBankingKind(tx, text) };
}

/** Stable key so the same alert arriving via SMS notification AND email is counted once. */
export function dedupeKey(tx: ParsedTransaction, windowMinutes = 10): string {
  const bucket = Math.floor(tx.occurredAt.getTime() / (windowMinutes * 60_000));
  return `${tx.direction}|${tx.amount.toFixed(2)}|${tx.accountHint ?? ''}|${bucket}`;
}

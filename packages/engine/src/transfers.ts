import type { Breakdown, Direction } from './types.ts';
import { isSameName } from './names.ts';

/**
 * Transfers between the user's own accounts (HBL → JazzCash, bank → own Easypaisa wallet).
 *
 * Both alerts of such a move look like money flow: "Rs 10,000 sent to JazzCash" (spending?) and
 * "You received Rs 10,000 from HBL" (income?). It is neither. Only the fee/tax the bank charged
 * for the move is real spending, and it stays counted (see countedSpend).
 *
 * The two sides are paired when the amounts and times fit AND something shows both accounts are
 * the user's. Amount and time alone would also pair rent going out with a client paying in.
 */

export interface Transferable {
  direction: Direction;
  amount: number;
  occurredAt: Date | string;
  accountHint: string | null;
  counterpartyHint?: string | null;
  merchant: string | null;
  sender: string;
  isTransfer: boolean;
  breakdown?: Breakdown | null;
  /** 'user-rule' = the user chose the category; never overridden. */
  categorizedBy?: string;
}

/** How long a transfer can take to show up on the receiving side. */
export const TRANSFER_WINDOW_MS = 60 * 60_000;
/** The credit alert can arrive a little before the debit alert. */
const EARLY_MS = 10 * 60_000;

/** Banks and wallets, by the names their alerts and senders use. Earlier entries win ("Bank Al Habib" before "Habib Bank"). */
const INSTITUTIONS: [string, RegExp][] = [
  ['bahl', /\b(?:bank al habib|bankalhabib|bahl)\b/],
  ['jazzcash', /\b(?:jazz ?cash|mobilink(?:customer)?|techlogix)\b/],
  ['easypaisa', /\b(?:easy ?paisa|telenor ?bank|telenor microfinance|tmb)\b/],
  ['hbl', /\b(?:hbl|habib bank|konnect)\b/],
  ['ubl', /\b(?:ubl|united bank)\b/],
  ['mcb', /\bmcb\b/],
  ['alfalah', /\b(?:bank ?alfalah|alfalah)\b/],
  ['meezan', /\bmeezan\b/],
  ['abl', /\b(?:abl|allied bank)\b/],
  ['nbp', /\b(?:nbp|national bank)\b/],
  ['faysal', /\bfaysal\b/],
  ['askari', /\baskari\b/],
  ['js', /\b(?:js ?bank|jsbl|zindigi)\b/],
  ['bop', /\b(?:bop|bank of punjab)\b/],
  ['scb', /\b(?:scb|standard chartered)\b/],
  ['sadapay', /\bsada ?pay\b/],
  ['nayapay', /\bnaya ?pay\b/],
];

/** Which bank/wallet a sender id, email address, app package or merchant text refers to. */
export function institutionOf(text: string | null | undefined): string | null {
  if (!text) return null;
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  for (const [id, re] of INSTITUTIONS) if (re.test(t)) return id;
  return null;
}

const time = (t: Transferable) => (typeof t.occurredAt === 'string' ? Date.parse(t.occurredAt) : t.occurredAt.getTime());
const near = (a: number, b: number) => Math.abs(a - b) <= 0.005;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** A difference this small between sent and received is the transfer fee. */
const maxImplicitFee = (received: number) => Math.max(50, received * 0.01);

/**
 * Marks transfers between the user's own accounts, on both sides. `ownNames` = the user's name(s)
 * as banks print them. Returns the same array when nothing changed.
 */
export function pairOwnTransfers<T extends Transferable>(txs: T[], ownNames: string[] = []): T[] {
  const names = ownNames.map(n => n.trim()).filter(n => n.length >= 3);
  const isOwnName = (n: string | null) => !!n && names.some(o => isSameName(o, n));
  const chosen = (t: T) => t.categorizedBy === 'user-rule';
  const out = txs.slice();
  let changed = false;
  const set = (i: number, patch: Partial<Transferable>) => {
    out[i] = { ...out[i], ...patch } as T;
    changed = true;
  };

  // Money sent to, or received from, the user themself.
  out.forEach((t, i) => {
    if (!t.isTransfer && !chosen(t) && isOwnName(t.merchant)) set(i, { isTransfer: true });
  });

  const paired = new Set<number>();
  const order = out.map((_, i) => i).sort((a, b) => time(out[a]) - time(out[b]));
  for (const i of order) {
    const d = out[i];
    if (d.direction !== 'debit' || chosen(d)) continue;
    const sent = d.breakdown?.base ?? d.amount;
    let best = -1;
    let bestGap = Infinity;
    let bestFee = 0;
    for (const j of order) {
      const c = out[j];
      if (c.direction !== 'credit' || paired.has(j) || chosen(c)) continue;
      const gap = time(c) - time(d);
      if (gap < -EARLY_MS || gap > TRANSFER_WINDOW_MS) continue;
      // Two sides of a move between accounts: never the same account, never the same alert stream without account numbers.
      if (d.accountHint && c.accountHint ? d.accountHint === c.accountHint : d.sender === c.sender) continue;

      const exact = near(c.amount, sent) || near(c.amount, d.amount);
      const fee = !d.breakdown && d.amount > c.amount ? round2(d.amount - c.amount) : 0;
      if (!exact && !(fee > 0 && fee <= maxImplicitFee(c.amount))) continue;

      const instD = institutionOf(d.sender);
      const instC = institutionOf(c.sender);
      const evidence =
        (!!d.counterpartyHint && d.counterpartyHint === c.accountHint) ||
        isOwnName(d.merchant) || isOwnName(c.merchant) ||
        (!!instC && institutionOf(d.merchant) === instC) ||
        (!!instD && institutionOf(c.merchant) === instD) ||
        d.isTransfer; // already worded as a move to the user's own account/wallet
      if (!evidence) continue;

      if (Math.abs(gap) < bestGap) {
        best = j;
        bestGap = Math.abs(gap);
        bestFee = exact ? 0 : fee;
      }
    }
    if (best === -1) continue;
    paired.add(best);
    if (!out[best].isTransfer) set(best, { isTransfer: true });
    const patch: Partial<Transferable> = {};
    if (!d.isTransfer) patch.isTransfer = true;
    // Sent Rs 10,023, Rs 10,000 arrived: the Rs 23 is the bank's fee, still real spending.
    if (bestFee > 0) patch.breakdown = { base: round2(d.amount - bestFee), charges: [{ kind: 'fee', label: 'Transfer fee', amount: bestFee }] };
    if (Object.keys(patch).length) set(i, patch);
  }
  return changed ? out : txs;
}

type Countable = Pick<Transferable, 'direction' | 'amount' | 'isTransfer' | 'breakdown'>;

/**
 * What a transaction adds to spending: the full amount for an expense; for a transfer between
 * own accounts only the fees and taxes charged on it; nothing for money coming in.
 */
export function countedSpend(t: Countable): number {
  if (t.direction !== 'debit') return 0;
  if (!t.isTransfer) return t.amount;
  return round2((t.breakdown?.charges ?? []).reduce((a, c) => a + c.amount, 0));
}

/** The category spending is reported under: a transfer's fees and taxes are Bank Charges. */
export function spendCategory(t: Countable & { category: string }): string {
  return t.isTransfer ? 'Bank Charges' : t.category;
}

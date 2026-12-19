import type { CategorizedTransaction } from './types.ts';
import type { UdhaarEntry } from './udhaar.ts';
import { countedSpend } from './transfers.ts';

/**
 * The balance right now: a starting point, then every money movement after it.
 *
 * - Starting point: the balance the user typed (and when), or, if they never did, the latest
 *   balance a bank alert reported. A typed balance wins over alerts, because it is the user's whole
 *   money while an alert speaks for one account.
 * - After it: money in adds, money out (spending, udhaar sent, fees) takes away. Moving money
 *   between the user's own accounts changes nothing except its fee.
 * - Udhaar in cash (an entry with no bank transaction) moves money too: lending or repaying takes
 *   away, borrowing or being repaid adds.
 */

export interface BalanceStart {
  amount: number;
  /** When the user set it (ISO or Date). */
  at: string | Date;
}

export interface RunningBalance {
  balance: number;
  /** Where the starting point came from. */
  from: 'manual' | 'alert';
  /** The starting point itself. */
  start: number;
  startAt: Date;
  /** Movements since the starting point. */
  moneyIn: number;
  moneyOut: number;
}

const time = (d: string | Date) => (typeof d === 'string' ? Date.parse(d) : d.getTime());
const round2 = (n: number) => Math.round(n * 100) / 100;

/** How a transaction changes the balance: + in, − out; own-account moves only cost their fee. */
export function balanceEffect(t: Pick<CategorizedTransaction, 'direction' | 'amount' | 'isTransfer' | 'category' | 'breakdown'>): number {
  if (t.isTransfer && t.category === 'Transfers') { const fee = countedSpend(t); return fee ? -fee : 0; }
  return t.direction === 'credit' ? t.amount : -t.amount;
}

export function runningBalance(
  txs: CategorizedTransaction[],
  manual: BalanceStart | null,
  udhaar: UdhaarEntry[] = [],
): RunningBalance | null {
  let start: number;
  let startAt: number;
  let from: RunningBalance['from'];
  let anchorTx: CategorizedTransaction | undefined;
  if (manual) {
    start = manual.amount;
    startAt = time(manual.at);
    from = 'manual';
  } else {
    anchorTx = [...txs].filter(t => t.balance != null).sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())[0];
    if (!anchorTx) return null;
    start = anchorTx.balance!;
    startAt = anchorTx.occurredAt.getTime();
    from = 'alert';
  }
  let moneyIn = 0;
  let moneyOut = 0;
  const add = (n: number) => { if (n >= 0) moneyIn += n; else moneyOut -= n; };
  for (const t of txs) {
    // The alert that gave the starting balance already has its own amount taken into account.
    if (t === anchorTx || t.occurredAt.getTime() <= startAt) continue;
    add(balanceEffect(t));
  }
  for (const e of udhaar) {
    if (e.txKey || time(e.date) <= startAt) continue;
    add(e.kind === 'lent' || e.kind === 'repaid-by-me' ? -e.amount : e.amount);
  }
  return {
    balance: round2(start + moneyIn - moneyOut),
    from, start, startAt: new Date(startAt),
    moneyIn: round2(moneyIn), moneyOut: round2(moneyOut),
  };
}

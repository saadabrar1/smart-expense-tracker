import { categorize, matchRepayments, type Category, type UdhaarEntry, type UdhaarKind, type UserRules } from '@smart-expense/engine';
import { fromStored, type StoredTransaction } from './transactions.ts';

/**
 * Udhaar on the phone: keeping bank transactions that stand for udhaar (a loan sent by Raast, a
 * repayment received) in step with the ledger. Pure (no React Native imports): tested in Node.
 */

/** Lending and being repaid show as "Lent"; borrowing and paying back show as "Borrowed". */
export function udhaarCategory(kind: UdhaarKind): Category {
  return kind === 'lent' || kind === 'repaid-to-me' ? 'Lent' : 'Borrowed';
}

/** Transactions linked to an entry get its category and are left out of spending and income. */
export function applyLinks(txs: StoredTransaction[], entries: UdhaarEntry[]): StoredTransaction[] {
  const byTx = new Map(entries.filter(e => e.txKey).map(e => [e.txKey!, e]));
  if (!byTx.size) return txs;
  let changed = false;
  const out = txs.map(t => {
    const e = byTx.get(t.key);
    if (!e) return t;
    const category = udhaarCategory(e.kind);
    if (t.category === category && t.isTransfer && t.categorizedBy === 'user-rule') return t;
    changed = true;
    return { ...t, category, categorizedBy: 'user-rule' as const, isTransfer: true };
  });
  return changed ? out : txs;
}

/** A transaction whose udhaar entry was deleted goes back to an ordinary category. */
export function unlink(t: StoredTransaction, rules: UserRules): StoredTransaction {
  const back = categorize({ ...fromStored(t), isTransfer: false }, rules);
  return { ...t, category: back.category, categorizedBy: back.categorizedBy, isTransfer: false };
}

/** New repayment entries found in the transactions, and the transactions with links applied. */
export function withMatchedRepayments(txs: StoredTransaction[], entries: UdhaarEntry[], now: Date) {
  const found = matchRepayments(txs, entries, now);
  if (!found.length) return { found, entries, txs };
  const all = [...entries, ...found.filter(f => !entries.some(e => e.id === f.id))];
  return { found, entries: all, txs: applyLinks(txs, all) };
}

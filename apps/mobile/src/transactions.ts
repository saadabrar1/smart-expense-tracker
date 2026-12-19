import { combineCopies, dedupeKey, isNotCounted, isSameTransaction, markOwnTransfers, pairOwnTransfers, type CategorizedTransaction } from '@smart-expense/engine';

/** Pure helpers for persisting transactions (Dates ↔ JSON) and merging new ones without duplicates. */

export { isSameTransaction };

export type StoredTransaction = Omit<CategorizedTransaction, 'occurredAt'> & { occurredAt: string; key: string };

export function toStored(t: CategorizedTransaction): StoredTransaction {
  return { ...t, occurredAt: t.occurredAt.toISOString(), key: `${dedupeKey(t)}|${t.occurredAt.getTime()}` };
}

export function fromStored(s: StoredTransaction): CategorizedTransaction {
  const { key: _key, ...rest } = s;
  return { ...rest, occurredAt: new Date(s.occurredAt) };
}

/**
 * A category the user chose decides whether it is a transfer; otherwise a transfer between
 * own accounts is categorised "Transfers".
 */
function withTransferCategory(t: StoredTransaction): StoredTransaction {
  if (t.categorizedBy === 'user-rule') {
    const isTransfer = isNotCounted(t.category);
    return t.isTransfer === isTransfer ? t : { ...t, isTransfer };
  }
  return t.isTransfer && !isNotCounted(t.category) ? { ...t, category: 'Transfers', categorizedBy: 'keyword' } : t;
}

/** Two copies of one payment → one record; a category the user chose is kept over the richer copy's. */
function combine(existing: StoredTransaction, incoming: StoredTransaction): StoredTransaction {
  const merged = { ...combineCopies(existing, incoming), key: existing.key };
  const chosen = [existing, incoming].find(t => t.categorizedBy === 'user-rule');
  return chosen ? { ...merged, category: chosen.category, categorizedBy: 'user-rule' } : merged;
}

/**
 * Merge incoming into existing without duplicates (see isSameTransaction): copies of the same
 * transaction are combined (best fields from each), then moves between the user's own accounts
 * are marked as transfers on both sides (`ownNames`: the user's name, as banks print it). Newest first.
 */
export function mergeTransactions(existing: StoredTransaction[], incoming: CategorizedTransaction[], ownNames: string[] = []): StoredTransaction[] {
  const out = [...existing];
  for (const t of incoming) {
    const s = toStored(t);
    const i = out.findIndex(x => isSameTransaction(x, s));
    if (i === -1) out.push(s);
    else out[i] = combine(out[i], s);
  }
  return pairOwnTransfers(markOwnTransfers(out), ownNames).map(withTransferCategory).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

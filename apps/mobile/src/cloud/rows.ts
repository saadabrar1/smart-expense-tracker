import type { Breakdown, Category } from '@smart-expense/engine';
import type { StoredTransaction } from '../transactions.ts';

/** Mapping between the phone's transactions and rows in the `transactions` table. No app imports: unit-tested in Node. */

export type TxRow = {
  client_key: string; amount: number; currency: string; direction: 'debit' | 'credit'; merchant: string | null;
  category: string; categorized_by: string | null; is_transfer: boolean; balance: number | null;
  account_hint: string | null; counterparty_hint: string | null; reference: string | null; bank_category: string | null;
  sender: string | null; source: 'notification' | 'email' | 'manual'; parsed_by: string | null; confidence: number | null;
  occurred_at: string;
  breakdown: Breakdown | null;
};

/** Fixed key order and plain numbers, so a breakdown read back from the database fingerprints the same. */
function canonicalBreakdown(b: Breakdown | null | undefined): Breakdown | null {
  if (!b || !Array.isArray(b.charges) || !b.charges.length) return null;
  return {
    base: Number(b.base),
    charges: b.charges.map(c => ({ kind: c.kind === 'tax' ? 'tax' : 'fee', label: String(c.label), amount: Number(c.amount) })),
  };
}

export const PAGE = 500;

/** Only these leave the phone. */
export const syncable = (t: Pick<StoredTransaction, 'source'>) => t.source !== 'email';

export function toRow(t: StoredTransaction): TxRow {
  return {
    client_key: t.key,
    amount: t.amount,
    currency: t.currency || 'PKR',
    direction: t.direction,
    merchant: t.merchant,
    category: t.category,
    categorized_by: t.categorizedBy ?? null,
    is_transfer: t.isTransfer,
    balance: t.balance,
    account_hint: t.accountHint,
    counterparty_hint: t.counterpartyHint ?? null,
    reference: t.reference ?? null,
    bank_category: t.bankCategory ?? null,
    sender: t.sender,
    source: t.source,
    parsed_by: t.parsedBy,
    confidence: t.confidence,
    occurred_at: new Date(t.occurredAt).toISOString(),
    breakdown: canonicalBreakdown(t.breakdown),
  };
}

export function fromRow(r: TxRow): StoredTransaction {
  return {
    key: r.client_key,
    amount: Number(r.amount),
    currency: r.currency,
    direction: r.direction,
    merchant: r.merchant,
    category: r.category as Category,
    categorizedBy: (r.categorized_by ?? 'fallback') as StoredTransaction['categorizedBy'],
    isTransfer: r.is_transfer,
    balance: r.balance == null ? null : Number(r.balance),
    accountHint: r.account_hint,
    counterpartyHint: r.counterparty_hint,
    reference: r.reference,
    bankCategory: r.bank_category,
    sender: r.sender ?? '',
    source: r.source,
    parsedBy: r.parsed_by ?? 'cloud',
    confidence: r.confidence ?? 1,
    occurredAt: new Date(r.occurred_at).toISOString(),
    breakdown: canonicalBreakdown(r.breakdown),
  };
}

/** Stable fingerprint of the synced fields (numbers normalised so 500 and "500.00" match). */
export function fingerprint(r: TxRow): string {
  const norm = { ...r, amount: Number(r.amount), balance: r.balance == null ? null : Number(r.balance), occurred_at: new Date(r.occurred_at).toISOString() };
  const text = JSON.stringify(Object.keys(norm).sort().map(k => [k, norm[k as keyof TxRow]]));
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}:${(h >>> 0).toString(36)}`;
}

/** Category rules to upload: new or changed ones, except those learned from Gmail transactions. */
export function rulesToPush(local: Map<string, string>, remote: Map<string, string>, phoneOnly: Set<string>): [string, string][] {
  return [...local.entries()].filter(([k, c]) => !phoneOnly.has(k) && remote.get(k) !== c);
}

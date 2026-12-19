import type { UdhaarEntry } from '@smart-expense/engine';

/** Mapping between the phone's udhaar entries and rows in `udhaar_entries`. No app imports: unit-tested in Node. */

export interface UdhaarRow {
  client_key: string;
  person: string;
  kind: UdhaarEntry['kind'];
  amount: number;
  occurred_at: string;
  due_on: string | null;
  note: string | null;
  source: UdhaarEntry['source'];
  tx_key: string | null;
}

/** Entries made from a Gmail transaction stay on the phone, like the transaction itself. */
export const udhaarSyncable = (e: Pick<UdhaarEntry, 'phoneOnly'>) => !e.phoneOnly;

export function toUdhaarRow(e: UdhaarEntry): UdhaarRow {
  return {
    client_key: e.id,
    person: e.person.trim().slice(0, 120),
    kind: e.kind,
    amount: e.amount,
    occurred_at: new Date(e.date).toISOString(),
    due_on: e.kind === 'lent' || e.kind === 'borrowed' ? e.dueOn : null,
    note: e.note ? e.note.slice(0, 300) : null,
    source: e.source,
    tx_key: e.txKey,
  };
}

export function fromUdhaarRow(r: UdhaarRow): UdhaarEntry {
  return {
    id: r.client_key,
    person: r.person,
    kind: r.kind,
    amount: Number(r.amount),
    date: new Date(r.occurred_at).toISOString(),
    // Postgres returns a date column as "YYYY-MM-DD".
    dueOn: r.due_on ? String(r.due_on).slice(0, 10) : null,
    note: r.note,
    source: r.source,
    txKey: r.tx_key,
  };
}

/** Compact fingerprint of a row as last synced, to find what changed (or was deleted) here. */
export function udhaarFingerprint(r: UdhaarRow): string {
  const norm = { ...r, amount: Number(r.amount), occurred_at: new Date(r.occurred_at).toISOString(), due_on: r.due_on ? String(r.due_on).slice(0, 10) : null };
  const text = JSON.stringify(Object.keys(norm).sort().map(k => [k, norm[k as keyof UdhaarRow]]));
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}:${(h >>> 0).toString(36)}`;
}

/** The table doesn't exist yet (migration not applied): udhaar stays on the phone until it does. */
export const missingTable = (e: { code?: string } | null) => e?.code === '42P01' || e?.code === 'PGRST205';

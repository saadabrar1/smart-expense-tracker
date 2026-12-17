import { parseMessage, parsePkDate, categorize, type UserRules } from '@smart-expense/engine';

/**
 * A bank SMS or wallet alert the user pasted in (the iPhone route, since iOS gives apps no SMS
 * access; handy on Android too). Read with the same on-device parser as captured alerts; the
 * result only fills in the Add screen, where the user checks it and saves. Pure, for node --test.
 */

export type PasteResult =
  | { ok: true; amount: number; direction: 'debit' | 'credit'; merchant: string; category: string; occurredAt: Date }
  | { ok: false; reason: 'empty' | 'otp' | 'no-amount' | 'not-a-payment' };

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A calendar date at midday (local), or null when invalid. */
function day(y: number, m: number, d: number): Date | null {
  const date = new Date(y, m, d, 12);
  return m >= 0 && date.getMonth() === m && date.getDate() === d ? date : null;
}

/**
 * The date written in an alert. Bank formats with a time go through the engine's reader; pasted
 * texts often have only a date ("16-Dec-2026", "16 Dec 2026", "16/12/2026"), read here.
 */
export function dateInMessage(text: string): Date | null {
  const withTime = parsePkDate(text);
  if (withTime) return withTime;
  let m = /\b(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s,]+(\d{4})\b/.exec(text);
  if (m) return day(+m[3], MONTHS.indexOf(m[2].toLowerCase()), +m[1]);
  m = /\b([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})\b/.exec(text);
  if (m && MONTHS.includes(m[1].toLowerCase())) return day(+m[3], MONTHS.indexOf(m[1].toLowerCase()), +m[2]);
  m = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(text); // day first, as in Pakistan
  if (m) return day(+m[3], +m[2] - 1, +m[1]);
  return null;
}

export function readPastedMessage(text: string, now: Date, rules?: UserRules): PasteResult {
  const body = text.trim();
  if (!body) return { ok: false, reason: 'empty' };
  const r = parseMessage({ sender: 'pasted', body, receivedAt: now, source: 'manual' });
  if (r.kind !== 'transaction') {
    if (r.reason === 'otp') return { ok: false, reason: 'otp' };
    return { ok: false, reason: /\d/.test(body) && /(rs\.?|pkr)/i.test(body) ? 'not-a-payment' : 'no-amount' };
  }
  const tx = categorize(r.tx, rules);
  // The date written in the message, unless none is found or it is in the future (a misread).
  const written = tx.occurredAt.getTime() !== now.getTime() ? tx.occurredAt : dateInMessage(body);
  const occurredAt = written && written.getTime() <= now.getTime() ? written : now;
  return { ok: true, amount: tx.amount, direction: tx.direction, merchant: tx.merchant ?? '', category: tx.category, occurredAt };
}

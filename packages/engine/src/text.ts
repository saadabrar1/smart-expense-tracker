/** Split alert text into sentences without breaking "Rs. 100" or "Rs.100". */
export function sentences(body: string): string[] {
  return body.split(/(?<=[.!?])\s+(?=[A-Z*])|\n+/).map(s => s.trim()).filter(Boolean);
}

const AMOUNT = /(?:PKR|Rs\.?)\s?[0-9][0-9,]*(?:\.[0-9]{1,2})?/i;
const BALANCE_ONLY = /^\W*(?:avl\.?|available|avail\.?|current|new|remaining|outstanding|total)?\s*(?:bal(?:ance)?|limit)\b/i;

/** The sentence that carries the transaction amount (not a balance/limit line); the whole text if none. */
export function amountSentence(body: string): string {
  return sentences(body).find(s => AMOUNT.test(s) && !BALANCE_ONLY.test(s)) ?? body;
}

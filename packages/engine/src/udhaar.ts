import type { Direction } from './types.ts';
import { isSameName } from './names.ts';
import { findAmounts, tokenize } from './voice.ts';

/**
 * Udhaar: personal IOUs. Money lent to someone, borrowed from someone, and their repayments, kept
 * per person with optional due dates. Never spending or income: only balances between people.
 * Pure functions (no app imports) so the phone and the server compute the same balances.
 */

export type UdhaarKind = 'lent' | 'borrowed' | 'repaid-to-me' | 'repaid-by-me';

export interface UdhaarEntry {
  /** Stable id (also the sync key). */
  id: string;
  /** The person, as the user named them (or as the bank alert did). */
  person: string;
  kind: UdhaarKind;
  amount: number;
  /** When it happened (ISO). */
  date: string;
  /** When it should be repaid ("YYYY-MM-DD", local day). Only for lent / borrowed. */
  dueOn: string | null;
  note: string | null;
  source: 'voice' | 'manual' | 'bank';
  /** The bank / wallet transaction this entry stands for, if any. */
  txKey: string | null;
  /** Made from a Gmail-sourced transaction: stays on the phone, like the transaction itself. */
  phoneOnly?: boolean;
}

/** Positive = they owe me more (or I owe less). */
export function signedAmount(e: Pick<UdhaarEntry, 'kind' | 'amount'>): number {
  return e.kind === 'lent' || e.kind === 'repaid-by-me' ? e.amount : -e.amount;
}

/** Which way the money itself moved: lending and paying back go out, borrowing and being repaid come in. */
export function moneyDirection(kind: UdhaarKind): Direction {
  return kind === 'lent' || kind === 'repaid-by-me' ? 'debit' : 'credit';
}

export function newUdhaarId(now = Date.now()): string {
  return `u:${now.toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
}

// ── Dates ─────────────────────────────────────────────────────────────────────────────────────

const DAY = 86_400_000;

export function dayId(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fromDayId(id: string): Date {
  const [y, m, d] = id.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Whole days from today to `dueOn`: 0 today, 1 tomorrow, negative when overdue. */
export function daysUntil(dueOn: string, now: Date): number {
  return Math.round((fromDayId(dueOn).getTime() - startOfDay(now).getTime()) / DAY);
}

function addMonths(d: Date, n: number): Date {
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last));
}

// ── People and balances ───────────────────────────────────────────────────────────────────────

const nameParts = (s: string) => s.toUpperCase().replace(/[^A-Z؀-ۿ ]/g, ' ').split(/\s+/).filter(Boolean);

export function personKey(name: string): string {
  return nameParts(name).join(' ').toLowerCase();
}

/**
 * Same person? Spellings one letter apart match ("AHMED"/"AHMAD"), and a shorter name matches a
 * longer one that contains it ("Bilal" said by the user, "BILAL AHMED" written by the bank).
 */
export function namesMatch(a: string, b: string): boolean {
  if (isSameName(a, b)) return true;
  const [short, long] = nameParts(a).length <= nameParts(b).length ? [nameParts(a), nameParts(b)] : [nameParts(b), nameParts(a)];
  if (!short.length) return false;
  return short.every(s => long.some(l => l === s || (s.length >= 4 && l.length >= 4 && isSameName(s, l))));
}

export interface Due {
  dueOn: string;
  /** What is still unpaid of the loan(s) due that day. */
  amount: number;
  /** 0 today, 1 tomorrow, negative when overdue. */
  daysUntil: number;
}

export interface PersonLedger {
  key: string;
  /** The name to show: the one the user typed most recently. */
  name: string;
  /** Every spelling seen (user entries and bank alerts). */
  aliases: string[];
  /** Net, positive when they owe me. */
  net: number;
  owesMe: number;
  iOwe: number;
  /** Unpaid loans to them with a due date, earliest first (never more than owesMe in total). */
  duesIn: Due[];
  /** Unpaid loans from them with a due date, earliest first (never more than iOwe in total). */
  duesOut: Due[];
  /** Newest first. */
  entries: UdhaarEntry[];
  firstDate: string;
  lastDate: string;
  settled: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Groups entries by person (spellings that match are one person). */
export function groupByPerson(entries: UdhaarEntry[]): UdhaarEntry[][] {
  const groups: { names: string[]; entries: UdhaarEntry[] }[] = [];
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    const g = groups.find(x => x.names.some(n => namesMatch(n, e.person)));
    if (g) {
      g.entries.push(e);
      if (!g.names.some(n => personKey(n) === personKey(e.person))) g.names.push(e.person);
    } else {
      groups.push({ names: [e.person], entries: [e] });
    }
  }
  return groups.map(g => g.entries);
}

/**
 * Outstanding parts of loans that have a due date. Repayments go to the loan due first
 * (loans without a date come last), then the total is capped at what is owed overall.
 */
function outstandingDues(loans: UdhaarEntry[], repaid: number, cap: number, now: Date): Due[] {
  const ordered = [...loans].sort((a, b) =>
    (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31') || a.date.localeCompare(b.date));
  let left = repaid;
  const byDay = new Map<string, number>();
  for (const l of ordered) {
    const paid = Math.min(left, l.amount);
    left -= paid;
    const open = round2(l.amount - paid);
    if (open > 0 && l.dueOn) byDay.set(l.dueOn, round2((byDay.get(l.dueOn) ?? 0) + open));
  }
  const dues: Due[] = [];
  let room = cap;
  for (const [dueOn, amount] of [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (room <= 0) break;
    const a = round2(Math.min(amount, room));
    room = round2(room - a);
    dues.push({ dueOn, amount: a, daysUntil: daysUntil(dueOn, now) });
  }
  return dues;
}

function ledgerFor(group: UdhaarEntry[], now: Date): PersonLedger {
  const sum = (k: UdhaarKind) => round2(group.filter(e => e.kind === k).reduce((s, e) => s + e.amount, 0));
  const net = round2(group.reduce((s, e) => s + signedAmount(e), 0));
  const owesMe = net > 0 ? net : 0;
  const iOwe = net < 0 ? -net : 0;
  const typed = [...group].reverse().find(e => e.source !== 'bank') ?? group[group.length - 1];
  const aliases: string[] = [];
  for (const e of group) if (!aliases.some(a => personKey(a) === personKey(e.person))) aliases.push(e.person);
  return {
    key: personKey(typed.person),
    name: typed.person,
    aliases,
    net,
    owesMe,
    iOwe,
    duesIn: outstandingDues(group.filter(e => e.kind === 'lent'), sum('repaid-to-me'), owesMe, now),
    duesOut: outstandingDues(group.filter(e => e.kind === 'borrowed'), sum('repaid-by-me'), iOwe, now),
    entries: [...group].reverse(),
    firstDate: group[0].date,
    lastDate: group[group.length - 1].date,
    settled: Math.abs(net) < 0.005,
  };
}

/** Everyone, most urgent first: overdue, then due soonest, then the biggest balance; settled last. */
export function udhaarLedger(entries: UdhaarEntry[], now: Date): PersonLedger[] {
  const people = groupByPerson(entries).map(g => ledgerFor(g, now));
  const urgency = (p: PersonLedger) => {
    const d = [...p.duesIn, ...p.duesOut].map(x => x.daysUntil);
    return d.length ? Math.min(...d) : Number.POSITIVE_INFINITY;
  };
  return people.sort((a, b) =>
    Number(a.settled) - Number(b.settled) || urgency(a) - urgency(b) || Math.abs(b.net) - Math.abs(a.net) || b.lastDate.localeCompare(a.lastDate));
}

export function findPerson(ledger: PersonLedger[], keyOrName: string): PersonLedger | undefined {
  return ledger.find(p => p.key === keyOrName) ?? ledger.find(p => p.aliases.some(a => namesMatch(a, keyOrName)));
}

export interface UdhaarTotals {
  owedToMe: number;
  iOwe: number;
  /** People with an open balance. */
  open: number;
  overdueIn: number;
  overdueOut: number;
}

export function udhaarTotals(ledger: PersonLedger[]): UdhaarTotals {
  const t: UdhaarTotals = { owedToMe: 0, iOwe: 0, open: 0, overdueIn: 0, overdueOut: 0 };
  for (const p of ledger) {
    t.owedToMe = round2(t.owedToMe + p.owesMe);
    t.iOwe = round2(t.iOwe + p.iOwe);
    if (!p.settled) t.open++;
    for (const d of p.duesIn) if (d.daysUntil < 0) t.overdueIn = round2(t.overdueIn + d.amount);
    for (const d of p.duesOut) if (d.daysUntil < 0) t.overdueOut = round2(t.overdueOut + d.amount);
  }
  return t;
}

/** Money due by `until` (overdue included): what I must repay, and what I should get back. */
export function dueBy(ledger: PersonLedger[], until: Date): { out: number; in: number } {
  const last = dayId(until);
  let out = 0;
  let inn = 0;
  for (const p of ledger) {
    for (const d of p.duesOut) if (d.dueOn <= last) out += d.amount;
    for (const d of p.duesIn) if (d.dueOn <= last) inn += d.amount;
  }
  return { out: round2(out), in: round2(inn) };
}

/** Entries that bring a person's balance to zero ("settle up"). */
export function settleUpEntry(p: PersonLedger, now: Date, id = newUdhaarId(now.getTime())): UdhaarEntry | null {
  if (p.settled) return null;
  return {
    id, person: p.name, kind: p.net > 0 ? 'repaid-to-me' : 'repaid-by-me', amount: Math.abs(p.net),
    date: now.toISOString(), dueOn: null, note: 'Settled up', source: 'manual', txKey: null,
  };
}

// ── Repayments from bank alerts ───────────────────────────────────────────────────────────────

export interface MatchableTx {
  key: string;
  amount: number;
  direction: Direction;
  merchant: string | null;
  isTransfer: boolean;
  occurredAt: string | Date;
  source: string;
}

const iso = (d: string | Date) => (typeof d === 'string' ? d : d.toISOString());

/**
 * Bank / wallet transactions that repay an open udhaar, as new entries: money in from someone
 * who owes you, or money out to someone you owe. Only a person already in the ledger, only after
 * the udhaar began, and never more than is owed. New loans are never guessed.
 */
export function matchRepayments(txs: MatchableTx[], entries: UdhaarEntry[], now: Date): UdhaarEntry[] {
  const linked = new Set(entries.map(e => e.txKey).filter(Boolean));
  const ledger = udhaarLedger(entries, now);
  const open = new Map(ledger.map(p => [p.key, { owesMe: p.owesMe, iOwe: p.iOwe }]));
  const out: UdhaarEntry[] = [];
  const candidates = txs
    .filter(t => !linked.has(t.key) && !t.isTransfer && !!t.merchant && t.amount > 0)
    .sort((a, b) => iso(a.occurredAt).localeCompare(iso(b.occurredAt)));
  for (const t of candidates) {
    const when = iso(t.occurredAt);
    const person = ledger.find(p => {
      const o = open.get(p.key)!;
      const owed = t.direction === 'credit' ? o.owesMe : o.iOwe;
      return owed > 0 && t.amount <= owed + 1
        && when >= new Date(Date.parse(p.firstDate) - DAY).toISOString()
        && p.aliases.some(a => namesMatch(a, t.merchant!));
    });
    if (!person) continue;
    const o = open.get(person.key)!;
    if (t.direction === 'credit') o.owesMe = round2(o.owesMe - t.amount);
    else o.iOwe = round2(o.iOwe - t.amount);
    out.push({
      id: `u:tx:${t.key}`, person: t.merchant!, kind: t.direction === 'credit' ? 'repaid-to-me' : 'repaid-by-me',
      amount: t.amount, date: when, dueOn: null, note: null, source: 'bank', txKey: t.key,
      ...(t.source === 'email' ? { phoneOnly: true } : {}),
    });
  }
  return out;
}

// ── Reminders ─────────────────────────────────────────────────────────────────────────────────

export interface UdhaarReminder {
  /** Stays the same while the situation does, so a notification is sent once. */
  id: string;
  personKey: string;
  person: string;
  direction: 'in' | 'out';
  amount: number;
  dueOn: string;
  daysUntil: number;
}

/**
 * Dues worth a reminder now: money to get back due today or overdue (a reminder to ask), money to
 * repay due within `daysBefore` days or overdue. One reminder per due date and stage.
 */
export function udhaarReminders(ledger: PersonLedger[], now: Date, daysBefore = 1): UdhaarReminder[] {
  const out: UdhaarReminder[] = [];
  const stage = (d: number) => (d < 0 ? 'overdue' : d === 0 ? 'today' : 'soon');
  for (const p of ledger) {
    for (const d of p.duesIn) {
      if (d.daysUntil <= 0) out.push({ id: `udhaar:in:${p.key}:${d.dueOn}:${stage(d.daysUntil)}`, personKey: p.key, person: p.name, direction: 'in', amount: d.amount, dueOn: d.dueOn, daysUntil: d.daysUntil });
    }
    for (const d of p.duesOut) {
      if (d.daysUntil <= daysBefore) out.push({ id: `udhaar:out:${p.key}:${d.dueOn}:${stage(d.daysUntil)}`, personKey: p.key, person: p.name, direction: 'out', amount: d.amount, dueOn: d.dueOn, daysUntil: d.daysUntil });
    }
  }
  return out.sort((a, b) => a.daysUntil - b.daysUntil);
}

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;

export function describeReminder(r: UdhaarReminder): { title: string; body: string } {
  const when = r.daysUntil < 0
    ? `${-r.daysUntil} day${r.daysUntil === -1 ? '' : 's'} overdue`
    : r.daysUntil === 0 ? 'due today' : r.daysUntil === 1 ? 'due tomorrow' : `due in ${r.daysUntil} days`;
  return r.direction === 'in'
    ? { title: `${r.person} owes you ${rs(r.amount)}`, body: `Repayment ${when}. Tap to record it or send a reminder.` }
    : { title: `Repay ${r.person} ${rs(r.amount)}`, body: `Your repayment is ${when}.` };
}

// ── Voice: "Ali se 5000 udhaar liye", "I owe Sara 3000 by Friday" ──────────────────────────────

export interface UdhaarDraft {
  kind: UdhaarKind;
  /** null = no name heard. */
  person: string | null;
  /** null = no amount heard. */
  amount: number | null;
  /** "YYYY-MM-DD" or null. */
  dueOn: string | null;
  /** 0 today, 1 yesterday. */
  daysAgo: number;
}

const w = (list: string) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${list})(?![\\p{L}\\p{M}\\p{N}])`, 'iu');

const LOAN_NOUN = 'udh?aa?r|udhaar|adhaar|adhar|qarz|qarza|qarzah|karz|karza|loan|ادھار|قرض|قرضہ';
const TOOK = 'li|liye|liya|lia|lie|liay|leye|لیے|لئے|لیا|لی';
const GAVE = 'di|diye|diya|dia|die|diay|dye|دیے|دیئے|دیا|دی';

const REPAY = w(
  'paid back|pay back|paying back|paid me back|gave back|gave me back|returned|return|repaid|repay|repays|' +
  'wapas|wapis|vapas|vapis|lauta|lautaye|lautaya|lotaye|lota|واپس|لوٹا|لوٹائے|لوٹایا',
);
const REPAY_TO_ME = w('me back|back to me|to me|mujhe|mujhay|mjhe|مجھے');
const I_SUBJECT = w('i|maine|mene|meine|humne|hum ne|میں نے|ہم نے|میں');
const OWES_ME = w('owes me|owe me|lene hain|lene hai|lena hai|lene he|lainay hain|lenay hain|لینے ہیں|لینا ہے|لینے ہے');
const I_OWE = w('i owe|i have to pay|i need to pay|dene hain|dene hai|dena hai|dene he|dainay hain|denay hain|دینے ہیں|دینا ہے|دینے ہے');
const BORROWED_EN = w('borrowed|borrow|took a loan|took loan|got a loan|loan from');
const LENT_EN = w('lent|lend|loaned|loan to|gave a loan|gave loan|as a loan|as loan');
const BORROWED_UR = new RegExp(`(?:${LOAN_NOUN})(?:\\s+(?:pe|par|per|پر))?\\s+(?:${TOOK})(?![\\p{L}\\p{M}])`, 'iu');
const LENT_UR = new RegExp(`(?:${LOAN_NOUN})(?:\\s+(?:pe|par|per|پر))?\\s+(?:${GAVE})(?![\\p{L}\\p{M}])`, 'iu');

/** Words that are never part of a person's name. */
const NOT_A_NAME = new Set((
  'i me my mine we us our you he she they him her them it the a an to from for of on in at by with and or ' +
  'is was were am are be been have has had owe owes owed lent lend loaned loan borrowed borrow paid pay back gave give ' +
  'returned return repaid repay took take got get money cash rs pkr rupees rupee as till until before due today ' +
  'tomorrow yesterday next week month days day this that will should must need ' +
  'maine mene meine main mai mein humne hum mujhe mujhay mjhe mera meri mere ne se sy say ko ka ki ke kay ne tak ' +
  'udhaar udhar adhaar adhar qarz qarza karz karza li liye liya lia di diye diya dia wapas wapis vapas vapis lauta ' +
  'lautaye lotaye kiye kiya hain hai he tha the thi dene dena lene lena paise paisay pese rupay rupaye kal parson ' +
  'aaj agle hafte mahine din pe par per bhai ' +
  'میں نے سے کو کا کی کے تک ادھار قرض قرضہ لیے لیا لی دیے دیا دی واپس کیے کیا ہیں ہے دینے دینا لینے لینا پیسے روپے کل پرسوں آج اگلے ہفتے مہینے دن مجھے'
).split(' '));

const WEEKDAYS: [RegExp, number][] = [
  [w('sunday|sun|itwar|itvaar|itwaar|اتوار'), 0],
  [w('monday|mon|peer|pir|somvar|پیر'), 1],
  [w('tuesday|tue|tues|mangal|منگل'), 2],
  [w('wednesday|wed|budh|bodh|بدھ'), 3],
  [w('thursday|thu|thurs|jumerat|jumeraat|jumeraat|جمعرات'), 4],
  [w('friday|fri|juma|jumma|jumah|jummah|جمعہ'), 5],
  [w('saturday|sat|hafta ko|ہفتے کو'), 6],
];

const isNumberToken = (t: string) => /^\d+(?:\.\d+)?$/.test(t);

/** Due date said in the sentence, and the token positions it used (kept out of the amount and the name). */
function findDue(tokens: string[], now: Date): { dueOn: string | null; used: Set<number> } {
  const used = new Set<number>();
  const joined = tokens.join(' ');
  const today = startOfDay(now);
  const mark = (...idx: number[]) => idx.forEach(i => i >= 0 && used.add(i));
  const at = (re: RegExp) => tokens.findIndex(t => re.test(t));

  // "in 5 days", "5 din mein", "5 دن"
  for (let i = 0; i < tokens.length; i++) {
    const n = isNumberToken(tokens[i]) ? Number(tokens[i]) : null;
    if (n == null || n > 366) continue;
    const unit = tokens[i + 1] ?? '';
    if (/^(days?|din|دن)$/.test(unit)) { mark(i, i + 1, tokens[i - 1] === 'in' ? i - 1 : -1); return { dueOn: dayId(new Date(today.getTime() + n * DAY)), used }; }
    if (/^(weeks?|hafte|haftay|ہفتے)$/.test(unit)) { mark(i, i + 1, tokens[i - 1] === 'in' ? i - 1 : -1); return { dueOn: dayId(new Date(today.getTime() + n * 7 * DAY)), used }; }
    if (/^(months?|mahine|maheene|مہینے)$/.test(unit)) { mark(i, i + 1, tokens[i - 1] === 'in' ? i - 1 : -1); return { dueOn: dayId(addMonths(today, n)), used }; }
    // "25th", "on the 25", "25 tareekh"
    const ordinal = /^(st|nd|rd|th|tareekh|tarikh|tareek|تاریخ)$/.test(unit);
    if ((ordinal || tokens[i - 1] === 'the') && n >= 1 && n <= 31) {
      mark(i, ordinal ? i + 1 : -1, tokens[i - 1] === 'the' ? i - 1 : -1);
      let d = new Date(today.getFullYear(), today.getMonth(), n);
      if (d <= today) d = new Date(today.getFullYear(), today.getMonth() + 1, n);
      return { dueOn: dayId(d), used };
    }
  }
  const ordinalWord = tokens.findIndex(t => /^(\d{1,2})(st|nd|rd|th)$/.test(t));
  if (ordinalWord >= 0) {
    const n = Number(tokens[ordinalWord].replace(/\D/g, ''));
    mark(ordinalWord);
    let d = new Date(today.getFullYear(), today.getMonth(), n);
    if (d <= today) d = new Date(today.getFullYear(), today.getMonth() + 1, n);
    return { dueOn: dayId(d), used };
  }
  if (w('next week|agle hafte|agle haftay|agley hafte|اگلے ہفتے').test(joined)) {
    mark(at(/^(next|agle|agley|اگلے)$/), at(/^(week|hafte|haftay|ہفتے)$/));
    return { dueOn: dayId(new Date(today.getTime() + 7 * DAY)), used };
  }
  if (w('next month|agle mahine|agle maheene|agley mahine|اگلے مہینے').test(joined)) {
    mark(at(/^(next|agle|agley|اگلے)$/), at(/^(month|mahine|maheene|مہینے)$/));
    return { dueOn: dayId(addMonths(today, 1)), used };
  }
  if (w('day after tomorrow|parson tak|parso tak|پرسوں تک').test(joined)) {
    mark(at(/^(parson|parso|پرسوں)$/), at(/^(after)$/), at(/^(tomorrow)$/));
    return { dueOn: dayId(new Date(today.getTime() + 2 * DAY)), used };
  }
  // "kal" alone means yesterday or tomorrow; only "kal tak" / "tomorrow" is a due date.
  if (w('tomorrow|kal tak|kul tak|کل تک').test(joined)) {
    mark(at(/^(tomorrow|kal|kul|کل)$/));
    return { dueOn: dayId(new Date(today.getTime() + DAY)), used };
  }
  for (const [re, day] of WEEKDAYS) {
    const i = tokens.findIndex((t, k) => re.test(t) || re.test(`${t} ${tokens[k + 1] ?? ''}`));
    if (i < 0) continue;
    mark(i);
    const ahead = ((day - today.getDay() + 7) % 7) || 7;
    return { dueOn: dayId(new Date(today.getTime() + ahead * DAY)), used };
  }
  return { dueOn: null, used };
}

function kindOf(text: string): UdhaarKind | null {
  if (REPAY.test(text)) {
    if (REPAY_TO_ME.test(text)) return 'repaid-to-me';
    if (I_SUBJECT.test(text)) return 'repaid-by-me';
    // "Ali ko 1000 wapas kiye" (I paid Ali back) vs "Ali ne 1000 wapas kiye" (Ali paid me back).
    if (w('ko|کو').test(text) && !w('ne|نے').test(text)) return 'repaid-by-me';
    return 'repaid-to-me';
  }
  if (OWES_ME.test(text)) return 'lent';
  if (I_OWE.test(text) || w('owe').test(text)) return 'borrowed';
  if (BORROWED_UR.test(text) || BORROWED_EN.test(text)) return 'borrowed';
  if (LENT_UR.test(text) || LENT_EN.test(text)) return 'lent';
  return null;
}

const titleCase = (s: string) => s.replace(/(^|\s)(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());

/** Up to two name words right before a particle ("Ali Raza se", "احمد کو") or after a preposition ("from Ali"). */
function personFromWords(tokens: string[], kind: UdhaarKind, skip: Set<number>): string | null {
  const nameAt = (i: number) => i >= 0 && i < tokens.length && !skip.has(i) && !NOT_A_NAME.has(tokens[i])
    && !isNumberToken(tokens[i]) && !findAmounts([tokens[i]]).length && /\p{L}/u.test(tokens[i]);
  const before = (i: number) => {
    const out: string[] = [];
    for (let k = i - 1; k >= 0 && out.length < 2 && nameAt(k); k--) out.unshift(tokens[k]);
    return out.length ? out.join(' ') : null;
  };
  const after = (i: number) => {
    const out: string[] = [];
    for (let k = i + 1; k < tokens.length && out.length < 2 && nameAt(k); k++) out.push(tokens[k]);
    return out.length ? out.join(' ') : null;
  };
  const particles: Record<UdhaarKind, string[]> = {
    borrowed: ['se', 'sy', 'say', 'سے', 'ka', 'ki', 'ke', 'کا', 'کی', 'کے', 'ko', 'کو'],
    lent: ['ko', 'کو', 'se', 'سے', 'ne', 'نے'],
    'repaid-to-me': ['ne', 'نے', 'se', 'سے'],
    'repaid-by-me': ['ko', 'کو', 'ka', 'کا'],
  };
  for (const p of particles[kind]) {
    const i = tokens.indexOf(p);
    if (i > 0) { const n = before(i); if (n) return n; }
  }
  // English
  const prep = kind === 'borrowed' || kind === 'repaid-to-me' ? ['from'] : ['to'];
  for (const p of [...prep, 'from', 'to']) {
    const i = tokens.indexOf(p);
    if (i >= 0) { const n = after(i); if (n) return n; }
  }
  for (const v of ['owe', 'lent', 'lend', 'loaned', 'repaid', 'repay', 'paid', 'pay', 'gave', 'returned']) {
    const i = tokens.indexOf(v);
    if (i >= 0) { const n = after(i); if (n) return n; }
  }
  for (const v of ['owes', 'paid', 'returned', 'gave', 'repaid']) {
    const i = tokens.indexOf(v);
    if (i > 0) { const n = before(i); if (n) return n; }
  }
  return null;
}

/**
 * Udhaar said in words, or null when the sentence isn't about lending or borrowing (then it is an
 * ordinary expense or income for the voice parser). Explicit words only: "gave Ali 2000" alone is
 * a payment, "gave Ali 2000 udhaar" / "Ali ko 2000 udhaar diye" is a loan.
 */
export function parseUdhaar(text: string, now: Date = new Date()): UdhaarDraft | null {
  const tokens = tokenize(text);
  const joined = tokens.join(' ');
  const kind = kindOf(joined);
  if (!kind) return null;
  const { dueOn, used } = findDue(tokens, now);
  const amountTokens = tokens.map((t, i) => (used.has(i) ? '' : t));
  const amounts = findAmounts(amountTokens.filter(Boolean).length === amountTokens.length ? amountTokens : amountTokens.map(t => t || 'x'));
  const chosen = amounts.find(a => a.currency) ?? amounts.slice().sort((a, b) => b.value - a.value)[0];
  const skip = new Set(used);
  if (chosen) for (let i = chosen.start; i < chosen.end; i++) skip.add(i);
  const person = personFromWords(tokens, kind, skip);
  const daysAgo = !dueOn && w('yesterday|kal|kul|کل').test(joined) ? 1 : 0;
  return {
    kind,
    person: person ? titleCase(person) : null,
    amount: chosen?.value ?? null,
    dueOn: kind === 'lent' || kind === 'borrowed' ? dueOn : null,
    daysAgo,
  };
}

export const UDHAAR_LABEL: Record<UdhaarKind, string> = {
  lent: 'You lent',
  borrowed: 'You borrowed',
  'repaid-to-me': 'Paid you back',
  'repaid-by-me': 'You paid back',
};

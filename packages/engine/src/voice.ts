import type { Direction } from './types.ts';
import { categorize, type Category, type UserRules } from './categorizer.ts';

/**
 * Voice entry: turns what the user said ("500 rupay khane pe kharch kiye", "spent two thousand on
 * petrol", "کل بجلی کے بل کے 4500 روپے دیے") into a draft transaction the user confirms.
 *
 * Speech recognisers write numbers as digits most of the time, but number words are understood too:
 * English ("two thousand five hundred"), Roman Urdu ("dhai hazaar", "pachees sau") and Urdu
 * ("ڈیڑھ سو", "پانچ ہزار").
 */

export interface VoiceEntry {
  /** null = no amount heard: the user has to type it. */
  amount: number | null;
  direction: Direction;
  category: Category;
  /** What it was for, from the words that are left; '' when nothing is left. */
  description: string;
  /** 0 = today, 1 = yesterday ("kal", "کل"), 2 = the day before ("parson", "پرسوں"). */
  daysAgo: number;
}

// ── Numbers ───────────────────────────────────────────────────────────────────────────────────

/** Roman Urdu spellings vary ("pachaas", "pachas"; "hazaar", "hazar"): compare a normalised form. */
const roman = (w: string) => w.toLowerCase().replace(/(.)\1+/g, '$1').replace(/w/g, 'v');

const ROMAN_NUMBERS: [string, number][] = (
  'ek|aik:1 do:2 teen|tin:3 char|chaar:4 panch|paanch:5 chhe|che|chah:6 saat|sat:7 aath|aat:8 nau:9 das|dus:10 ' +
  'gyarah|gyara|giyara:11 barah|bara:12 terah|tera:13 chaudah|chauda|choda:14 pandrah|pandra:15 solah|sola:16 ' +
  'satrah|satra:17 atharah|athara:18 unnis|unees:19 bees|bis:20 ikkis|ikees:21 bais|baees:22 teis|teyees:23 ' +
  'chaubees|chobis:24 pachees|pachis:25 chhabbees|chabis:26 sattaees|satais:27 athaees|athais:28 untees|untis:29 ' +
  'tees|tis:30 iktees:31 battees:32 taintees|tetis:33 chauntees:34 paintees|pentis:35 chhattees:36 saintees:37 ' +
  'artees|adtis:38 untalees:39 chalees|chalis:40 iktalees:41 bayalees:42 taintalees:43 chavalees:44 ' +
  'paintalees|pentalis:45 chhiyalees:46 saintalees:47 artalees:48 unchas:49 pachaas|pachas:50 ikyavan:51 ' +
  'bavan:52 tirpan:53 chauvan:54 pachpan:55 chhappan:56 sattavan:57 athavan:58 unsath:59 sath:60 iksath:61 ' +
  'basath:62 tirsath:63 chausath:64 painsath:65 chhiyasath:66 sarsath:67 athsath:68 unhattar:69 sattar|satar:70 ' +
  'ikhattar:71 bahattar:72 tihattar:73 chauhattar:74 pachhattar|pachatar:75 chhihattar:76 sathattar:77 ' +
  'athattar:78 unasi:79 assi|asi:80 ikasi:81 bayasi:82 tirasi:83 chaurasi:84 pachasi:85 chhiyasi:86 sattasi:87 ' +
  'athasi:88 navasi:89 nabbe|nave:90 ikyanve:91 banve:92 tiranve:93 chauranve:94 pachanve:95 chhiyanve:96 ' +
  'sattanve:97 athanve:98 ninyanve|nineanve:99'
).split(' ').flatMap(e => {
  const [words, n] = e.split(':');
  return words.split('|').map(w => [roman(w), Number(n)] as [string, number]);
});

const ENGLISH_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const URDU_NUMBERS: Record<string, number> = {
  'ایک': 1, 'دو': 2, 'تین': 3, 'چار': 4, 'پانچ': 5, 'چھ': 6, 'چھے': 6, 'سات': 7, 'آٹھ': 8, 'نو': 9, 'دس': 10,
  'گیارہ': 11, 'بارہ': 12, 'تیرہ': 13, 'چودہ': 14, 'پندرہ': 15, 'سولہ': 16, 'سترہ': 17, 'اٹھارہ': 18, 'انیس': 19,
  'بیس': 20, 'پچیس': 25, 'تیس': 30, 'پینتیس': 35, 'چالیس': 40, 'پینتالیس': 45, 'پچاس': 50, 'ساٹھ': 60,
  'پینسٹھ': 65, 'ستر': 70, 'پچھتر': 75, 'اسی': 80, 'نوے': 90,
};

/** Whole amounts with a half in them: "dedh sau" = 150, "dhai hazaar" = 2,500. */
const HALVES: Record<string, number> = { dedh: 1.5, dhai: 2.5, ڈیڑھ: 1.5, ڈھائی: 2.5 };
/** Added to the next number: "sawa do sau" = 225, "sarhe teen hazar" = 3,500, "paune do sau" = 175. */
const ADJUST: Record<string, number> = { sava: 0.25, sarhe: 0.5, sade: 0.5, paune: -0.25, پونے: -0.25, سوا: 0.25, ساڑھے: 0.5 };

const HUNDRED = new Set(['hundred', 'sau', 'سو']);
const BIG: Record<string, number> = {
  thousand: 1e3, hazar: 1e3, ہزار: 1e3,
  lakh: 1e5, lac: 1e5, lakhs: 1e5, lacs: 1e5, لاکھ: 1e5,
  million: 1e6, crore: 1e7, karor: 1e7, کروڑ: 1e7,
};

const CURRENCY = new Set(['rs', 'pkr', 'rupees', 'rupee', 'rupay', 'rupaye', 'rupaiye', 'rupye', 'rupe', 'rupia', 'روپے', 'روپیہ', 'روپئے', 'روپیے']);

/** Words that are numbers only next to another number or a currency word ("do" is also "give"). */
const AMBIGUOUS = new Set(['do', 'sath', 'دو', 'نو', 'سو', 'one']);

type NumTok = { kind: 'n'; v: number } | { kind: 'adj'; v: number } | { kind: 'hundred' } | { kind: 'big'; v: number };

const isDigits = (t: string | undefined) => !!t && /^\d+(?:\.\d+)?$/.test(t);

/** `prev`: the word before, so "5 k" is 5,000 but "khane k 500" (k = ke) is not. */
function numberToken(tok: string, prev?: string): NumTok | null {
  if (isDigits(tok)) return { kind: 'n', v: Number(tok) };
  if (tok === 'k') return isDigits(prev) ? { kind: 'big', v: 1e3 } : null;
  const r = roman(tok);
  if (HUNDRED.has(r) || HUNDRED.has(tok)) return { kind: 'hundred' };
  const big = BIG[r] ?? BIG[tok];
  if (big) return { kind: 'big', v: big };
  const adj = ADJUST[r] ?? ADJUST[tok];
  if (adj) return { kind: 'adj', v: adj };
  const half = HALVES[r] ?? HALVES[tok];
  if (half) return { kind: 'n', v: half };
  const n = ENGLISH_NUMBERS[tok] ?? URDU_NUMBERS[tok] ?? ROMAN_NUMBERS.find(([w]) => w === r)?.[1];
  return n != null ? { kind: 'n', v: n } : null;
}

function phraseValue(toks: NumTok[]): number {
  let total = 0;
  let cur = 0;
  let adj = 0;
  for (const t of toks) {
    if (t.kind === 'adj') adj = t.v;
    else if (t.kind === 'n') { cur += t.v + adj; adj = 0; }
    else if (t.kind === 'hundred') { cur = (cur || 1 + adj) * 100; adj = 0; }
    else { total += (cur || 1 + adj) * t.v; cur = 0; adj = 0; }
  }
  return Math.round((total + cur) * 100) / 100;
}

export interface Phrase { start: number; end: number; value: number; currency: boolean }

export function findAmounts(tokens: string[]): Phrase[] {
  const out: Phrase[] = [];
  for (let i = 0; i < tokens.length; ) {
    if (!numberToken(tokens[i], tokens[i - 1])) { i++; continue; }
    const parts: NumTok[] = [];
    let j = i;
    for (let t: NumTok | null; j < tokens.length; j++) {
      // "two thousand and five hundred": "and" inside a number joins its parts.
      if (tokens[j] === 'and' && parts.length && numberToken(tokens[j + 1] ?? '', tokens[j - 1])) continue;
      // "600 2 dozen eggs": two numbers written in digits are two numbers.
      if (j > i && /^\d/.test(tokens[j]) && /^\d/.test(tokens[j - 1])) break;
      if (!(t = numberToken(tokens[j], tokens[j - 1]))) break;
      parts.push(t);
    }
    const isCurrency = (t: string | undefined) => !!t && (CURRENCY.has(t) || CURRENCY.has(roman(t)));
    const currency = isCurrency(tokens[j]) || isCurrency(tokens[i - 1]);
    const lone = j - i === 1 && (AMBIGUOUS.has(tokens[i]) || AMBIGUOUS.has(roman(tokens[i])));
    const value = phraseValue(parts);
    if (value > 0 && (!lone || currency)) out.push({ start: i, end: j, value, currency });
    i = j;
  }
  return out;
}

// ── Words ─────────────────────────────────────────────────────────────────────────────────────

/** Whole-word match that also works for Urdu script (\b only knows Latin letters). */
const words = (list: string) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${list})(?![\\p{L}\\p{M}\\p{N}])`, 'iu');

const INCOME_VERB = words(
  'received|receive|earned|earn|got paid|get paid|was paid|credited|refunded|got back|' +
  'mila|mile|mili|milay|mil gaye|mil gae|aaye|aye|aya|aaya|ayi|aayi|kamaye|kamaya|vasool|wasool|' +
  'ملے|ملا|ملی|آئے|آیا|آئی|کمائے|کمایا|وصول',
);
const EXPENSE_VERB = words(
  'spent|spend|paid|pay|bought|buy|purchased|purchase|gave|cost|sent|send|transferred|' +
  'kharch|kharcha|kharche|diye|diya|diyay|khareeda|khareedi|kharida|kharidi|lagaye|lage|laga|ada|bhare|bhara|' +
  'bheje|bheja|bhejay|bheji|bhejey|liya|li|dala|dalwaya|dalwaye|pi|piya|khaya|khayi|khaye|' +
  'خرچ|خرچہ|دیے|دیئے|دیا|دی|خریدا|خریدی|خریدے|لگے|لگائے|لگا|ادا|بھرے|بھرا|بھیجے|بھیجا|بھیجی|لیا|لی|ڈالا|ڈلوایا|پی|پیا|کھایا|کھائی|کھائے',
);
const INCOME_NOUN = words('salary|income|bonus|profit|tankhwah|tankhwa|tankha|amdani|munafa|تنخواہ|آمدنی|بونس|منافع');
/** "got 5,000 from Ali" */
const GOT_FROM = words('got');
const FROM = words('from');

function lastIndex(re: RegExp, s: string): number {
  const g = new RegExp(re.source, re.flags + 'g');
  let last = -1;
  for (let m; (m = g.exec(s)); ) last = m.index;
  return last;
}

/** The type said with a verb ("kharch kiye", "mili", "received"), or null when no verb says it. */
function verbDirection(text: string): Direction | null {
  const inc = lastIndex(INCOME_VERB, text);
  const exp = lastIndex(EXPENSE_VERB, text);
  // Both: the later verb decides (Urdu puts the verb last: "salary se 500 kharch kiye").
  if (inc >= 0 || exp >= 0) return inc > exp ? 'credit' : 'debit';
  if (GOT_FROM.test(text) && FROM.test(text)) return 'credit';
  return null;
}

function directionOf(text: string): Direction {
  return verbDirection(text) ?? (INCOME_NOUN.test(text) ? 'credit' : 'debit');
}

const DAYS: [RegExp, number][] = [
  [words('day before yesterday|parson|parso|parsun|پرسوں'), 2],
  [words('yesterday|kal|kul|کل'), 1],
];

/** Everyday words, mostly Roman Urdu and Urdu, that the merchant dictionary doesn't know. */
const VOICE_CATEGORIES: [RegExp, Category][] = [
  [words('rent|ghar ka kiraya|makan ka kiraya|kiraya makan|گھر کا کرایہ|مکان کا کرایہ|کرایہ مکان'), 'Rent'],
  [words('qist|qisat|installment|instalment|emi|loan|قسط|قرض'), 'Loans & EMI'],
  [words('mobile|load|easyload|balance|recharge|package|internet|wifi|wi-fi|ptcl|لوڈ|بیلنس|پیکج|انٹرنیٹ|موبائل'), 'Mobile & Internet'],
  [words('petrol|diesel|fuel|cng|پٹرول|پیٹرول|ڈیزل'), 'Fuel'],
  [words('bijli|bijlee|electricity|gas|sui gas|pani ka bill|water bill|bill|bil|بجلی|گیس|پانی کا بل|بل'), 'Bills & Utilities'],
  [words('dawai|dawa|davai|medicine|medicines|doctor|hospital|clinic|pharmacy|lab test|دوائی|دوا|ڈاکٹر|ہسپتال|کلینک'), 'Health'],
  [words('fees|fee|school|college|university|tuition|books|kitaben|kitab|فیس|سکول|اسکول|کالج|ٹیوشن|کتاب|کتابیں'), 'Education'],
  [words('kapre|kapray|kapde|kapra|clothes|shirt|shirts|jeans|suit|joote|jootay|jute|shoes|کپڑے|جوتے|سوٹ|قمیض'), 'Clothing'],
  [words(
    'grocery|groceries|sabzi|sabziyan|fruit|fruits|phal|doodh|milk|atta|aata|cheeni|sugar|chawal|rice|daal|dal|' +
    'anday|ande|eggs|gosht|meat|chicken|murghi|murgi|karyana|kiryana|ration|مرغی|سبزی|سبزیاں|پھل|دودھ|آٹا|چینی|چاول|دال|انڈے|گوشت|کریانہ|راشن',
  ), 'Groceries'],
  [words(
    'khana|khane|khanay|lunch|dinner|breakfast|nashta|chai|tea|coffee|restaurant|dhaba|burgers?|pizzas?|biryani|' +
    'karahi|food|samosa|samosay|paratha|parathay|roti|rotiyan|naan|nihari|haleem|shawarma|roll|کھانا|روٹی|روٹیاں|نان|پراٹھا|نہاری|حلیم|کھانے|ناشتہ|ناشتے|چائے|بریانی|برگر|پیزا|ریسٹورنٹ|سموسے',
  ), 'Food & Dining'],
  [words('rickshaw|riksha|rikshaw|bus|taxi|fare|kiraya|metro|train|uber|careem|indrive|bykea|رکشہ|رکشے|بس|ٹیکسی|کرایہ|کرائے'), 'Transport'],
  [words('movie|cinema|film|netflix|game|games|فلم|سینما'), 'Entertainment'],
  [words('shopping|daraz|خریداری'), 'Shopping'],
];

/** Words that carry no meaning on their own once amount, type and day are taken out. */
const FILLER = new Set((
  'i me my we our have has had just the a an for on at in to of from and was were is it some worth got get ' +
  'today yesterday day before spent spend paid pay bought buy purchased purchase gave cost received receive earned ' +
  'earn credited refunded back expense expenses income money cash sent send transferred also then ' +
  'maine mene meine humne mein main mai ne ke ka ki ko pe par per liye lie leye kiye kiya kie ki kar kr karo hain hai ' +
  'he hy the tha thi se aaj aj kal kul parson parso abhi sirf total wale wala wali mujhe mujhy mere mera meri aur or ' +
  'kharch kharcha kharche diye diya diyay khareeda khareedi kharida kharidi lagaye lage laga ada bhare bhara ' +
  'mila mile mili milay mil gaye gae aaye aye aya aaya ayi aayi kamaye kamaya vasool wasool hue huay hua ' +
  'bheje bheja bhejay bheji bhejey bhi phir liya li dala dalwaya dalwaye pi piya khaya khayi khaye ' +
  'میں نے کے کا کی کو پر لیے لئے کیے کئے کیا کر ہیں ہے تھے تھا تھی سے آج کل پرسوں ابھی صرف والے والا والی ' +
  'مجھے میرے میرا میری اور خرچ خرچہ دیے دیئے دیا دی خریدا خریدی خریدے لگے لگائے لگا ادا بھرے بھرا ' +
  'ملے ملا ملی آئے آیا آئی کمائے کمایا وصول ہوئے ہوا گئے بھیجے بھیجا بھیجی بھی پھر لیا لی ڈالا ڈلوایا پی پیا کھایا کھائی کھائے'
).split(' '));

/**
 * Speech services set to Indian English write "500 rupees" as "₹500": in this app every amount is
 * Pakistani rupees, so show and read the sign as PKR.
 */
export function toPkr(text: string): string {
  return text.replace(/[₹₨]\s*/g, 'PKR ');
}

export function tokenize(text: string): string[] {
  return toPkr(text)
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/(\d)[,٬](?=\d{3}\b)/g, '$1')
    .replace(/٫/g, '.')
    .toLowerCase()
    // "rs500", "500rs", "5k", "2.5lakh" → separate words
    .replace(/(\d)(?=[a-z؀-ۿ])/g, '$1 ')
    .replace(/([a-z؀-ۿ])(?=\d)/g, '$1 ')
    .split(/[\s!?؟،۔;:"“”'()/]+|,\s*/)
    .map(t => t.replace(/^[.\-]+|[.\-]+$/g, ''))
    .filter(Boolean);
}

const titleCase = (s: string) => s.replace(/(^|\s)([a-z])/g, (_, a, b) => a + b.toUpperCase());

/** What the user said → a draft to confirm. `userRules`: the user's own merchant → category choices. */
export function parseVoiceEntry(text: string, userRules: UserRules = new Map()): VoiceEntry {
  const tokens = tokenize(text);
  const joined = tokens.join(' ');
  const amounts = findAmounts(tokens);
  // Said with "rupees" wins; otherwise the biggest number ("2 burgers 900" → 900).
  const chosen = amounts.find(a => a.currency) ?? amounts.slice().sort((a, b) => b.value - a.value)[0];

  const direction = directionOf(joined);
  const daysAgo = DAYS.find(([re]) => re.test(joined))?.[1] ?? 0;

  const descTokens = tokens.filter((t, i) =>
    !(chosen && i >= chosen.start && i < chosen.end) &&
    !CURRENCY.has(roman(t)) && !CURRENCY.has(t) && !FILLER.has(t) && !FILLER.has(roman(t)),
  );
  // Short, Latin words title-cased ("lunch kfc" → "Lunch Kfc"); Urdu as said.
  const description = titleCase(descTokens.join(' ')).slice(0, 60);

  return { amount: chosen?.value ?? null, direction, category: categoryOf(description, joined, direction, userRules), description, daysAgo };
}

function categoryOf(description: string, text: string, direction: Direction, userRules: UserRules): Category {
  if (direction === 'credit') return 'Income';
  if (description) {
    const known = categorize({
      amount: 0, currency: 'PKR', direction, merchant: description, balance: null, accountHint: null,
      isTransfer: false, occurredAt: new Date(0), sender: 'voice', source: 'manual', parsedBy: 'voice', confidence: 1,
    }, userRules);
    // The user's own rule or a known merchant ("Foodpanda", "Shell") is exact.
    if (known.categorizedBy === 'user-rule' || known.categorizedBy === 'dictionary') return known.category as Category;
    const said = VOICE_CATEGORIES.find(([re]) => re.test(text))?.[1];
    if (said) return said;
    if (known.category !== 'Other') return known.category as Category;
  }
  return VOICE_CATEGORIES.find(([re]) => re.test(text))?.[1] ?? 'Other';
}

// ── Several entries in one go ─────────────────────────────────────────────────────────────────

/** Where one thing ends and the next begins: "… and …", "… aur …", "… اور …", or a pause (". " ", "). */
const JOINER = new RegExp(
  String.raw`(?<![\p{L}\p{M}\p{N}])(?:and also|and then|and|also|then|plus|aur phir|aur sath hi|aur saath hi|aur|or|phir|sath hi|saath hi|اور پھر|اور|پھر|نیز)(?![\p{L}\p{M}\p{N}])` +
  String.raw`|(?<!\brs)(?<!\bno)[.!?;؛۔،]\s+|,\s+`,
  'giu',
);

/**
 * Everything said in one go, as separate entries: "sent 1000 to my wife and bought chicken for 100"
 * → Rs 1,000 + Rs 100. A part without an amount of its own belongs to the one before it
 * ("500 ki chai, Ali ke sath"); a day said once ("kal …") goes for all.
 */
export function parseVoiceEntries(text: string, userRules: UserRules = new Map()): VoiceEntry[] {
  const parts = text.split(JOINER).map(p => p.trim()).filter(Boolean);
  const joined: string[] = [];
  for (const part of parts) {
    const tokens = tokenize(part);
    const prev = joined.length ? tokenize(joined[joined.length - 1]) : null;
    const hasAmount = findAmounts(tokens).length > 0;
    // "two thousand and five hundred": one number split by "and".
    const numberGoesOn = !!prev?.length && !!tokens.length &&
      !!numberToken(prev[prev.length - 1], prev[prev.length - 2]) && !!numberToken(tokens[0]);
    if (joined.length && (!hasAmount || numberGoesOn)) joined[joined.length - 1] += ' ' + part;
    else if (!joined.length || hasAmount) joined.push(part);
  }
  // Speech services rarely write "and" or commas: "chicken for 100 eggs for 200" is two things too.
  const groups = joined.flatMap(g => splitAtAmounts(tokenize(g)).map(t => t.join(' ')));
  // Nothing before the first amount: the words lead into it ("aaj, 500 ki chai").
  if (groups.length > 1 && !findAmounts(tokenize(groups[0])).length) groups.splice(0, 2, groups[0] + ' ' + groups[1]);
  if (groups.length <= 1) return [parseVoiceEntry(text, userRules)];

  const whole = tokenize(text).join(' ');
  const daysAll = DAYS.find(([re]) => re.test(whole))?.[1] ?? 0;
  let lastVerb: Direction | null = null;
  return groups.map(g => {
    const e = parseVoiceEntry(g, userRules);
    const joined = tokenize(g).join(' ');
    const own = verbDirection(joined);
    // "Ali se 2000 mile aur 500 Sara se": no verb in the second part, so the first one carries on,
    // unless the words say it was spent ("… aur 500 ki chai").
    if (own) lastVerb = own;
    else if (lastVerb === 'credit' && !INCOME_NOUN.test(joined) && e.category === 'Other') {
      e.direction = 'credit';
      e.category = 'Income';
    }
    if (!DAYS.some(([re]) => re.test(joined))) e.daysAgo = daysAll;
    return e;
  });
}

/** English verbs open what is said ("… I bought eggs for 200"); Urdu verbs close it ("… 1000 bheje"). */
const EN_VERB = new Set('spent spend paid pay bought buy purchased purchase gave sent send transferred got received earned'.split(' '));
/** Said before the verb in English: "and I have also bought". */
const SUBJECT = new Set('i we me also then and have has had maine mene humne hum'.split(' '));
/** Said after an Urdu verb: "kharch kiye hain". */
const AUX = new Set('kiye kiya kia kie kiyay hai hain he tha the thi gaye gae gaya diye کیے کیا ہے ہیں تھا تھے تھی گئے گیا'.split(' '));
/** Words that join an amount to what follows it: "100 ka chicken", "500 on lunch". */
const AFTER_AMOUNT = new Set('ka ki ke kay ko on for to of in at کا کی کے پر'.split(' '));
/** Words that lead into an amount: "eggs for 200", "wife ko 1000". */
const BEFORE_AMOUNT = new Set('for of at worth cost costs costing ko کو'.split(' '));

const isCurrencyWord = (t: string) => CURRENCY.has(t) || CURRENCY.has(roman(t));
const isUrduVerb = (t: string) => !EN_VERB.has(t) && (EXPENSE_VERB.test(t) || INCOME_VERB.test(t));

/**
 * One part with several amounts, split into one part per amount. Where the words between two
 * amounts go depends on how it was said: a verb closes (Urdu) or opens (English) a thing,
 * "ka"/"on" ties words to the amount before, "for"/"ko" to the amount after; otherwise the
 * order of the thing before decides ("chicken 100 eggs 200" vs "100 chicken 200 eggs").
 * A number with nothing of its own ("2 burgers for 900") is a count, not another thing.
 */
function splitAtAmounts(tokens: string[]): string[][] {
  const amounts = findAmounts(tokens);
  if (amounts.length < 2) return [tokens];
  const wordsOnly = (from: number, to: number) => tokens.slice(from, to).filter(t => !FILLER.has(t) && !FILLER.has(roman(t)) && !isCurrencyWord(t));
  const cuts: number[] = [];
  for (let n = 0; n + 1 < amounts.length; n++) {
    // How this thing was said: "eggs 200" (words, then amount) or "200 eggs" (amount, then words).
    const amountFirst = wordsOnly(cuts.length ? cuts[cuts.length - 1] : 0, amounts[n].start).length === 0;
    let from = amounts[n].end;
    let to = amounts[n + 1].start;
    while (from < to && isCurrencyWord(tokens[from])) from++; // "100 rupay …": the rupees go with 100
    while (to > from && isCurrencyWord(tokens[to - 1])) to--; //  "… rs 200": and these with 200
    const gap = tokens.slice(from, to);
    let cut: number;
    const urdu = gap.map(isUrduVerb).lastIndexOf(true);
    const english = gap.findIndex(t => EN_VERB.has(t));
    if (urdu >= 0) {
      cut = urdu + 1;
      while (cut < gap.length && AUX.has(gap[cut])) cut++;
    } else if (english >= 0) {
      cut = english;
      while (cut > 0 && SUBJECT.has(gap[cut - 1])) cut--;
    } else if (gap.length && AFTER_AMOUNT.has(gap[0])) {
      // "500 on lunch 300 …" all before; "100 on lunch petrol for 200": up to the first real word.
      cut = gap.length;
      if (BEFORE_AMOUNT.has(gap[gap.length - 1])) {
        const word = gap.findIndex((t, i) => i > 0 && !FILLER.has(t) && !AFTER_AMOUNT.has(t));
        if (word >= 0) cut = word + 1;
      }
    } else if (gap.length && BEFORE_AMOUNT.has(gap[gap.length - 1])) cut = 0;
    else cut = amountFirst ? gap.length : 0;
    cuts.push(from + cut);
  }

  const parts: string[][] = [];
  let start = 0;
  for (const c of [...cuts, tokens.length]) { parts.push(tokens.slice(start, c)); start = c; }
  // A bare count joins the words next to it: "2" + "burgers for 900".
  const merged: string[][] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const a = findAmounts(p);
    const own = p.filter((t, k) => !a.some(x => k >= x.start && k < x.end) && !FILLER.has(t) && !FILLER.has(roman(t)) && !isCurrencyWord(t));
    if (own.length) merged.push(p);
    else if (merged.length) merged[merged.length - 1] = [...merged[merged.length - 1], ...p];
    else if (i + 1 < parts.length) parts[i + 1] = [...p, ...parts[i + 1]];
    else merged.push(p);
  }
  return merged;
}

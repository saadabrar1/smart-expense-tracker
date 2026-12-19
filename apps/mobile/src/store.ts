import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_ALERT_PREFS, learnRule, type AlertPrefs, type Budgets, type Category, type Goal, type UdhaarEntry, type UserRules } from '@smart-expense/engine';
import { EMPTY_STATE, type SyncState, type UnparsedAlert } from './gmail/sync.ts';
import type { StoredTransaction } from './transactions.ts';

/**
 * On-device persistence. Holds parsed transactions, sync bookkeeping, the user's
 * merchant→category rules, and — only for alerts we couldn't parse — their text, so the
 * user can review them. That text is deleted once the alert is resolved.
 */

const K = {
  tx: 'set:transactions:v1',
  sync: 'set:gmail-sync:v1',
  unparsed: 'set:unparsed:v2',
  rules: 'set:user-rules:v1',
  settings: 'set:settings:v1',
  /** Supabase user id the local data belongs to (null before anyone signed in). */
  owner: 'set:owner:v1',
  /** client key → fingerprint of the version last synced, to know what changed or was deleted. */
  cloudSynced: 'set:cloud-synced:v1',
  /** Newest server updated_at pulled so far. */
  cloudPulledAt: 'set:cloud-pulled-at:v1',
  /** Merchant rule keys learned from Gmail transactions: never uploaded. */
  phoneOnlyRules: 'set:phone-only-rules:v1',
  /** The signed-in user's name(s), to recognise money sent to / received from themself. */
  ownNames: 'set:own-names:v1',
  /** The language last used for voice entry. */
  voiceLang: 'set:voice-lang:v1',
  /** Ids of alerts already sent as phone notifications, so each is sent once. */
  notified: 'set:notified:v1',
  /** The app has asked for notification permission once already. */
  notifAsked: 'set:notif-asked:v1',
  /** Udhaar ledger: money lent to / borrowed from people and repayments. */
  udhaar: 'set:udhaar:v1',
  /** Udhaar entry id → fingerprint last synced (like cloudSynced, for udhaar_entries). */
  udhaarSynced: 'set:udhaar-synced:v1',
  /** Newest udhaar_entries updated_at pulled so far. */
  udhaarPulledAt: 'set:udhaar-pulled-at:v1',
};

/** Cards the user can show or hide on Today. */
export interface HomeCards { budget: boolean; upcoming: boolean; goals: boolean; summary: boolean; recent: boolean }

export interface Settings {
  /** Balance the user typed; null = start from the latest balance seen in an alert */
  balance: number | null;
  /**
   * When the user typed `balance` (ISO). The balance shown is that amount plus every money
   * movement after it, so it goes down as they spend and up as money comes in.
   */
  balanceSetAt: string | null;
  /** Day of month salary arrives (1–31); null = unknown */
  paydayDay: number | null;
  warnings: { runout: boolean; pace: boolean; jump: boolean; daily: boolean };
  onboarded: boolean;
  /** The user closed the "set balance & payday" hint on Today. */
  budgetHintHidden: boolean;
  /** Monthly spending limits, overall and per category. */
  budgets: Budgets;
  goals: Goal[];
  /** Which personal alerts to raise, and when. */
  alerts: AlertPrefs;
  /** Payees whose payment reminders were turned off. Kept on this phone (names can come from Gmail). */
  mutedPayees: string[];
  home: HomeCards;
  /** Categories left out of the pickers when adding an expense. */
  hiddenCategories: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  balance: null,
  balanceSetAt: null,
  paydayDay: null,
  warnings: { runout: true, pace: true, jump: true, daily: false },
  onboarded: false,
  budgetHintHidden: false,
  budgets: { total: null, byCategory: {} },
  goals: [],
  alerts: DEFAULT_ALERT_PREFS,
  mutedPayees: [],
  home: { budget: true, upcoming: true, goals: true, summary: true, recent: true },
  hiddenCategories: [],
};

const MAX_UNPARSED = 200;

/** Stored settings over the defaults; nested option objects too, so options added later get their default. */
export function withDefaults(stored: Partial<Settings>): Settings {
  const d = DEFAULT_SETTINGS;
  return {
    ...d, ...stored,
    warnings: { ...d.warnings, ...stored.warnings },
    alerts: { ...d.alerts, ...stored.alerts },
    home: { ...d.home, ...stored.home },
    budgets: { total: stored.budgets?.total ?? null, byCategory: { ...stored.budgets?.byCategory } },
  };
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const v = await AsyncStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Gmail sync, notification draining and the UI can write at the same time (e.g. the
 * background task); serialise read-modify-write per key so no update is lost.
 */
const chains = new Map<string, Promise<unknown>>();
function update<T, R>(key: string, fallback: T, fn: (prev: T) => { next: T; result: R }): Promise<R> {
  const run = (chains.get(key) ?? Promise.resolve()).then(async () => {
    const prev = await readJson<T>(key, fallback);
    const { next, result } = fn(prev);
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return result;
  });
  chains.set(key, run.catch(() => undefined));
  return run;
}

/** Rule key the engine uses for a merchant. */
export const ruleKey = (merchant: string) => [...learnRule(new Map(), merchant, 'Other').keys()][0];

/**
 * The phone-only rule list, built on first use: rules saved before it existed are treated as
 * phone-only when their merchant appears in a Gmail transaction (fail closed).
 */
async function ensurePhoneOnlyRules(): Promise<string[]> {
  const existing = await readJson<string[] | null>(K.phoneOnlyRules, null);
  if (existing) return existing;
  const keys = new Set<string>();
  for (const t of await readJson<StoredTransaction[]>(K.tx, [])) {
    if (t.source === 'email' && t.merchant?.trim()) keys.add(ruleKey(t.merchant));
  }
  return update<string[] | null, string[]>(K.phoneOnlyRules, null, prev => {
    const next = prev ?? [...keys];
    return { next, result: next };
  });
}

export const store = {
  loadTransactions: () => readJson<StoredTransaction[]>(K.tx, []),
  /** Returns how many transactions were added. */
  updateTransactions: (fn: (prev: StoredTransaction[]) => StoredTransaction[]) =>
    update<StoredTransaction[], number>(K.tx, [], prev => {
      const next = fn(prev);
      return { next, result: next.length - prev.length };
    }),

  loadSyncState: () => readJson<SyncState>(K.sync, EMPTY_STATE),
  saveSyncState: (s: SyncState) => AsyncStorage.setItem(K.sync, JSON.stringify(s)),

  loadUnparsed: () => readJson<UnparsedAlert[]>(K.unparsed, []),
  addUnparsed: (items: UnparsedAlert[]) =>
    update<UnparsedAlert[], void>(K.unparsed, [], prev => {
      const ids = new Set(prev.map(p => p.id));
      return { next: [...prev, ...items.filter(i => !ids.has(i.id))].slice(-MAX_UNPARSED), result: undefined };
    }),
  removeUnparsed: (id: string) =>
    update<UnparsedAlert[], void>(K.unparsed, [], prev => ({ next: prev.filter(p => p.id !== id), result: undefined })),

  loadSettings: async (): Promise<Settings> => {
    // `account` was a local-only placeholder before real sign-in; drop it if still stored.
    const { account: _old, ...stored } = await readJson<Partial<Settings> & { account?: unknown }>(K.settings, {});
    return withDefaults(stored);
  },
  updateSettings: (patch: Partial<Settings>) =>
    update<Partial<Settings>, Settings>(K.settings, {}, prev => {
      const next = withDefaults({ ...prev, ...patch });
      return { next, result: next };
    }),

  /** Wipes everything this app stored on the phone. */
  clearAll: () => AsyncStorage.multiRemove(Object.values(K)),

  loadVoiceLang: () => AsyncStorage.getItem(K.voiceLang),
  saveVoiceLang: (lang: string) => AsyncStorage.setItem(K.voiceLang, lang),

  loadNotifAsked: async () => (await AsyncStorage.getItem(K.notifAsked)) === '1',
  saveNotifAsked: () => AsyncStorage.setItem(K.notifAsked, '1'),
  loadNotified: () => readJson<string[]>(K.notified, []),
  /** Adds sent alert ids, keeping the newest 300. */
  addNotified: (ids: string[]) =>
    update<string[], void>(K.notified, [], prev => ({ next: [...prev.filter(i => !ids.includes(i)), ...ids].slice(-300), result: undefined })),

  loadOwnNames: () => readJson<string[]>(K.ownNames, []),
  saveOwnNames: (names: string[]) => AsyncStorage.setItem(K.ownNames, JSON.stringify(names)),

  loadOwner: () => AsyncStorage.getItem(K.owner),
  saveOwner: (userId: string) => AsyncStorage.setItem(K.owner, userId),

  loadCloudSynced: () => readJson<Record<string, string>>(K.cloudSynced, {}),
  updateCloudSynced: (fn: (prev: Record<string, string>) => Record<string, string>) =>
    update<Record<string, string>, void>(K.cloudSynced, {}, prev => ({ next: fn(prev), result: undefined })),
  loadPhoneOnlyRules: async () => new Set(await ensurePhoneOnlyRules()),
  /** Marks a rule key phone-only (learned from Gmail) or syncable (learned from SMS or a manual entry). */
  setRulePhoneOnly: async (key: string, phoneOnly: boolean) => {
    await ensurePhoneOnlyRules();
    await update<string[], void>(K.phoneOnlyRules, [], prev => {
      const rest = prev.filter(k => k !== key);
      return { next: phoneOnly ? [...rest, key] : rest, result: undefined };
    });
  },
  loadCloudPulledAt: () => AsyncStorage.getItem(K.cloudPulledAt),
  saveCloudPulledAt: (iso: string) => AsyncStorage.setItem(K.cloudPulledAt, iso),

  loadUdhaar: () => readJson<UdhaarEntry[]>(K.udhaar, []),
  /** Read-modify-write of the udhaar ledger, one at a time. */
  updateUdhaar: (fn: (prev: UdhaarEntry[]) => UdhaarEntry[]) =>
    update<UdhaarEntry[], UdhaarEntry[]>(K.udhaar, [], prev => {
      const next = fn(prev);
      return { next, result: next };
    }),
  loadUdhaarSynced: () => readJson<Record<string, string>>(K.udhaarSynced, {}),
  updateUdhaarSynced: (fn: (prev: Record<string, string>) => Record<string, string>) =>
    update<Record<string, string>, void>(K.udhaarSynced, {}, prev => ({ next: fn(prev), result: undefined })),
  loadUdhaarPulledAt: () => AsyncStorage.getItem(K.udhaarPulledAt),
  saveUdhaarPulledAt: (iso: string) => AsyncStorage.setItem(K.udhaarPulledAt, iso),

  /** Merchant (normalised) → category, learned from the user's corrections. */
  loadUserRules: async (): Promise<UserRules> => new Map(await readJson<[string, Category][]>(K.rules, [])),
  saveUserRules: (rules: UserRules) => AsyncStorage.setItem(K.rules, JSON.stringify([...rules.entries()])),

  /** Used on disconnect: forget Gmail bookkeeping and Gmail-sourced review items; keep transactions. */
  clearGmail: async () => {
    await AsyncStorage.removeItem(K.sync);
    await update<UnparsedAlert[], void>(K.unparsed, [], prev => ({ next: prev.filter(p => p.source !== 'email'), result: undefined }));
  },
};

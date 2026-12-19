import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import * as Linking from 'expo-linking';
import type { Session } from '@supabase/supabase-js';
import {
  computeInsight, learnRule, isNotCounted, dueBy, runningBalance, newUdhaarId, settleUpEntry, udhaarLedger, udhaarTotals,
  type Category, type CategorizedTransaction, type Direction, type PersonalAlert, type SpendingInsight,
  type PersonLedger, type RunningBalance, type UdhaarEntry, type UdhaarKind, type UdhaarTotals,
} from '@smart-expense/engine';
import { applyLinks, unlink, withMatchedRepayments } from '../udhaar';

const isUdhaarCategory = (c: string) => c === 'Lent' || c === 'Borrowed';
import { alertsFor } from '../personal';
import { askIfNeverAsked, sendNewAlerts, syncDailySummary } from '../alerts/notify';
import { store, ruleKey, DEFAULT_SETTINGS, type Settings } from '../store';
import { fromStored, mergeTransactions, type StoredTransaction } from '../transactions';
import type { UnparsedAlert } from '../gmail/sync';
import { connectGmail as gmailConnect, disconnectGmail as gmailDisconnect, restoreGmail, type ConnectResult } from '../gmail/auth';
import { runGmailSync } from '../syncRunner';
import { drainNotifications } from '../notifications/runner';
import { NotificationCapture } from '../../modules/notification-capture';
import { enableBackgroundSync, disableBackgroundSync } from '../background';
import { transactionFromFix } from '../review/review';
import { nextPayday } from '../insights';
import { authMessage, supabase } from '../cloud/supabase';
import { claimLocalData, loadProfile, saveProfileSettings, syncAll } from '../cloud/sync';

/** Saves a merchant → category rule; one learned from a Gmail transaction is kept on the phone only. */
async function rememberRule(merchant: string, category: Category, fromGmail: boolean) {
  await store.saveUserRules(learnRule(await store.loadUserRules(), merchant, category));
  await store.setRulePhoneOnly(ruleKey(merchant), fromGmail);
}

export type AuthResult = { ok: true } | { ok: false; message: string };
export type SignUpResult = AuthResult | { ok: true; needsConfirmation: true };

export interface NewTransaction {
  amount: number;
  direction: Direction;
  merchant: string;
  category: Category;
  /** Set when the user is adding an alert we couldn't read */
  fromAlertId?: string;
  /** When it happened; defaults to now. */
  occurredAt?: Date;
}

export type TransactionEdit = Pick<NewTransaction, 'amount' | 'direction' | 'merchant' | 'category' | 'occurredAt'>;

interface AppDataValue {
  ready: boolean;
  /** Signed-in Supabase session, or null. */
  session: Session | null;
  /** Name from the user's profile (falls back to the email). */
  accountName: string | null;
  signIn(email: string, password: string): Promise<AuthResult>;
  signUp(name: string, email: string, password: string): Promise<SignUpResult>;
  signOut(): Promise<void>;
  sendPasswordReset(email: string): Promise<AuthResult>;
  /** Exchanges the one-time code from an email link (sign-up confirmation or password reset) for a session. */
  completeEmailLink(code: string): Promise<AuthResult>;
  setNewPassword(password: string): Promise<AuthResult>;
  txs: StoredTransaction[];
  unparsed: UnparsedAlert[];
  settings: Settings;
  insight: SpendingInsight | null;
  /** Budget, payment, unusual-expense and goal alerts that apply now, most urgent first. */
  alerts: PersonalAlert[];
  payday: Date | null;
  gmailEmail: string | null;
  notifAvailable: boolean;
  notifAccess: boolean;
  syncing: boolean;
  toast: string | null;
  showToast(msg: string): void;
  reload(): Promise<void>;
  syncGmail(): Promise<void>;
  connectGmail(): Promise<ConnectResult>;
  disconnectGmail(): Promise<void>;
  openNotificationSettings(): void;
  addTransaction(input: NewTransaction): Promise<void>;
  setCategory(key: string, category: Category, always: boolean): Promise<void>;
  /** Correct a transaction (e.g. an alert that was read wrongly). Its key stays, so later syncs still dedupe against it. */
  updateTransaction(key: string, edit: TransactionEdit): Promise<void>;
  deleteTransaction(key: string): Promise<void>;
  resolveAlert(id: string): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  clearAll(): Promise<void>;
  /** Permanently deletes the account and everything synced to it, then clears this phone. */
  deleteAccount(): Promise<AuthResult>;
  /** The balance now: typed (or latest alert) plus every money movement since; null if unknown. */
  balance: RunningBalance | null;
  /** Udhaar: every entry, and per person (most urgent first). */
  udhaar: UdhaarEntry[];
  people: PersonLedger[];
  udhaarTotals: UdhaarTotals;
  /** Repayments I owe that are due by payday (taken off safe-to-spend). */
  udhaarDueBeforePayday: number;
  addUdhaar(input: NewUdhaar): Promise<UdhaarEntry>;
  deleteUdhaarEntry(id: string): Promise<void>;
  setUdhaarDue(id: string, dueOn: string | null): Promise<void>;
  settleUp(personKey: string): Promise<void>;
}

export interface NewUdhaar {
  person: string;
  kind: UdhaarKind;
  amount: number;
  dueOn: string | null;
  note?: string | null;
  date?: Date;
  source: UdhaarEntry['source'];
  /** The transaction this entry stands for (a loan sent or a repayment received by bank). */
  txKey?: string | null;
}

const Ctx = createContext<AppDataValue | null>(null);

export function useAppData(): AppDataValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppData must be used inside <AppDataProvider>');
  return v;
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [accountName, setAccountName] = useState<string | null>(null);
  const userId = session?.user.id ?? null;
  const userIdRef = useRef<string | null>(null);
  userIdRef.current = userId;
  const [txs, setTxs] = useState<StoredTransaction[]>([]);
  const [unparsed, setUnparsed] = useState<UnparsedAlert[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [gmailEmail, setGmailEmail] = useState<string | null>(null);
  const [notifAccess, setNotifAccess] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [udhaar, setUdhaar] = useState<UdhaarEntry[]>([]);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2000);
  }, []);

  const loadLocal = useCallback(async () => {
    const [t0, u, s, ud0] = await Promise.all([store.loadTransactions(), store.loadUnparsed(), store.loadSettings(), store.loadUdhaar()]);
    // Repayments that came in by bank (money from someone who owes you, money to someone you owe):
    // recorded against their udhaar, and their transactions taken out of spending and income.
    const m = withMatchedRepayments(t0, ud0, new Date());
    let t = t0;
    let ud = ud0;
    if (m.found.length) {
      ud = await store.updateUdhaar(prev => [...prev, ...m.found.filter(f => !prev.some(p => p.id === f.id))]);
      await store.updateTransactions(prev => applyLinks(prev, ud));
      t = applyLinks(t0, ud);
      const f = m.found[0];
      showToast(m.found.length === 1
        ? `${f.kind === 'repaid-to-me' ? `${f.person} paid you back` : `Repaid ${f.person}`} Rs ${Math.round(f.amount).toLocaleString('en-US')}`
        : `${m.found.length} udhaar repayments recorded`);
    }
    setTxs(t);
    setUnparsed(u);
    setSettings(s);
    setUdhaar(ud);
  }, [showToast]);

  // Cloud sync: one at a time; a request while one runs queues exactly one more.
  const syncRunning = useRef(false);
  const syncQueued = useRef(false);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runCloudSync = useCallback(async () => {
    const uid = userIdRef.current;
    if (!uid) return;
    if (syncRunning.current) { syncQueued.current = true; return; }
    syncRunning.current = true;
    try {
      if (await syncAll(uid)) await loadLocal();
    } catch (e) {
      // Offline or a server hiccup: everything stays on the phone and the next sync catches up.
      console.warn('[cloud] sync failed:', authMessage(e));
    } finally {
      syncRunning.current = false;
      if (syncQueued.current) { syncQueued.current = false; runCloudSync(); }
    }
  }, [loadLocal]);
  const scheduleSync = useCallback(() => {
    if (!userIdRef.current) return;
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(runCloudSync, 1500);
  }, [runCloudSync]);

  /** Re-read local data, then sync any change to the cloud shortly after. */
  const reload = useCallback(async () => {
    await loadLocal();
    scheduleSync();
  }, [loadLocal, scheduleSync]);

  // Session: restore at start, then follow sign-in / sign-out / token refresh.
  useEffect(() => {
    supabase.auth.getSession()
      .then(({ data }) => setSession(data.session))
      .catch(() => setSession(null))
      .finally(() => setAuthReady(true));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // A user signed in on this phone: make local data theirs, bring in their profile, then sync.
  useEffect(() => {
    if (!userId) { setAccountName(null); return; }
    let cancelled = false;
    (async () => {
      if (await claimLocalData(userId)) await loadLocal();
      try {
        const profile = await loadProfile();
        if (cancelled) return;
        if (profile) {
          setAccountName(profile.fullName || session?.user.email || null);
          // Remember the name for recognising transfers to/from the user, and re-check what's stored.
          const names = profile.fullName ? [profile.fullName] : [];
          if (JSON.stringify(names) !== JSON.stringify(await store.loadOwnNames())) {
            await store.saveOwnNames(names);
            await store.updateTransactions(prev => mergeTransactions(prev, [], names));
            await loadLocal();
          }
          // An account that has been set up keeps its settings across phones; a new one takes this phone's.
          // Preferences the account doesn't hold yet (budgets, goals…) keep this phone's and are uploaded.
          if (profile.settings.onboarded) {
            const merged = await store.updateSettings(profile.settings);
            setSettings(merged);
            if (!profile.hasPreferences) await saveProfileSettings(userId, merged);
          } else await saveProfileSettings(userId, await store.loadSettings());
        }
      } catch (e) {
        console.warn('[cloud] profile:', authMessage(e));
      }
      if (!cancelled) runCloudSync();
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const syncGmail = useCallback(async () => {
    setSyncing(true);
    try {
      const r = await runGmailSync();
      await reload();
      if (r.added) showToast(`${r.added} new from Gmail`);
    } catch {
      showToast('Gmail sync failed. Try again later.');
    } finally {
      setSyncing(false);
    }
  }, [reload, showToast]);

  // Notification capture: re-check access when returning from Settings, drain what
  // was captured while closed, and process new alerts live.
  const refreshNotifications = useCallback(async () => {
    if (!NotificationCapture.isAvailable) return;
    const granted = NotificationCapture.isPermissionGranted();
    setNotifAccess(granted);
    if (!granted) return;
    await enableBackgroundSync();
    const r = await drainNotifications();
    if (r.added || r.unparsed || r.gmailSynced) await reload();
  }, [reload]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await reload();
      setReady(true);
      const email = await restoreGmail().catch(() => null);
      if (cancelled) return;
      setGmailEmail(email);
      await refreshNotifications();
      if (email) {
        await enableBackgroundSync();
        await syncGmail();
      }
    })();
    const appState = AppState.addEventListener('change', s => {
      if (s === 'active') { refreshNotifications(); scheduleSync(); }
    });
    const captured = NotificationCapture.addCapturedListener(() => {
      refreshNotifications();
    });
    return () => {
      cancelled = true;
      appState.remove();
      captured.remove();
    };
  }, [reload, refreshNotifications, syncGmail, scheduleSync]);

  const payday = useMemo(() => nextPayday(settings.paydayDay, new Date()), [settings.paydayDay]);
  const people = useMemo(() => udhaarLedger(udhaar, new Date()), [udhaar]);
  const totals = useMemo(() => udhaarTotals(people), [people]);
  // Udhaar is never spending, but repayments promised before payday aren't free to spend.
  const udhaarDueBeforePayday = useMemo(() => (payday ? dueBy(people, payday).out : 0), [people, payday]);
  // The balance now: the typed one (or the latest alert's) plus everything that moved since.
  const balance = useMemo(() => runningBalance(
    txs.map(fromStored),
    settings.balance != null ? { amount: settings.balance, at: settings.balanceSetAt ?? new Date() } : null,
    udhaar,
  ), [txs, settings.balance, settings.balanceSetAt, udhaar]);
  // A balance typed before this was tracked: start counting from now.
  useEffect(() => {
    if (ready && settings.balance != null && !settings.balanceSetAt) {
      store.updateSettings({ balanceSetAt: new Date().toISOString() }).then(setSettings);
    }
  }, [ready, settings.balance, settings.balanceSetAt]);
  const insight = useMemo(
    () => {
      if (!txs.length) return null;
      const now = new Date();
      return computeInsight(txs.map(fromStored), {
        now, balance: balance?.balance ?? null, balanceAsOf: balance ? now : null, nextIncomeOn: payday, committed: udhaarDueBeforePayday,
      });
    },
    [txs, balance, payday, udhaarDueBeforePayday],
  );
  const alerts = useMemo(() => alertsFor(txs, settings, new Date(), udhaar), [txs, settings, udhaar]);

  // Bumped whenever the app returns to the foreground, so a notification permission
  // granted in the system dialog or in phone settings takes effect straight away.
  const [foregrounds, setForegrounds] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => { if (s === 'active') setForegrounds(n => n + 1); });
    return () => sub.remove();
  }, []);

  // New alerts go out as phone notifications, a moment after the data settles.
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(async () => {
      try {
        if (alerts.length) await askIfNeverAsked();
        await sendNewAlerts(txs, settings);
        await syncDailySummary(settings.warnings.daily);
      } catch (e) {
        console.warn('[alerts]', e);
      }
    }, 1500);
    return () => clearTimeout(id);
  }, [ready, txs, settings, alerts.length, foregrounds]);

  const value: AppDataValue = {
    ready: ready && authReady, session, accountName, txs, unparsed, settings, insight, alerts, payday, gmailEmail, syncing, toast,
    notifAvailable: NotificationCapture.isAvailable, notifAccess,
    showToast, reload, syncGmail,
    udhaar, people, udhaarTotals: totals, udhaarDueBeforePayday, balance,

    async signIn(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      return error ? { ok: false, message: authMessage(error) } : { ok: true };
    },

    async signUp(name, email, password) {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(), password,
        options: { data: { full_name: name.trim() }, emailRedirectTo: Linking.createURL('/auth-callback') },
      });
      if (error) return { ok: false, message: authMessage(error) };
      // With email confirmation on, an address that's already registered comes back with no identities.
      if (data.user && !data.user.identities?.length) return { ok: false, message: authMessage('already registered') };
      return data.session ? { ok: true } : { ok: true, needsConfirmation: true };
    },

    async signOut() {
      if (syncTimer.current) clearTimeout(syncTimer.current);
      await runCloudSync();
      await supabase.auth.signOut().catch(() => undefined);
    },

    async sendPasswordReset(email) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: Linking.createURL('/reset-password'),
      });
      return error ? { ok: false, message: authMessage(error) } : { ok: true };
    },

    async completeEmailLink(code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      return error ? { ok: false, message: authMessage(error) } : { ok: true };
    },

    async setNewPassword(password) {
      const { error } = await supabase.auth.updateUser({ password });
      return error ? { ok: false, message: authMessage(error) } : { ok: true };
    },

    async connectGmail() {
      const r = await gmailConnect();
      if (r.status === 'connected') {
        setGmailEmail(r.email);
        await enableBackgroundSync();
        syncGmail();
      }
      return r;
    },

    async disconnectGmail() {
      if (!NotificationCapture.isPermissionGranted()) await disableBackgroundSync();
      await gmailDisconnect().catch(() => undefined);
      await store.clearGmail();
      setGmailEmail(null);
      await reload();
      showToast('Gmail disconnected');
    },

    openNotificationSettings() {
      NotificationCapture.openPermissionSettings();
    },

    async addTransaction(input) {
      const alert = input.fromAlertId ? unparsed.find(u => u.id === input.fromAlertId) : undefined;
      const tx: CategorizedTransaction = alert
        ? transactionFromFix(alert, input)
        : {
          amount: input.amount, currency: 'PKR', direction: input.direction, merchant: input.merchant.trim() || null,
          balance: null, accountHint: null, isTransfer: isNotCounted(input.category), occurredAt: input.occurredAt ?? new Date(),
          sender: 'manual', source: 'manual', parsedBy: 'manual', confidence: 1,
          category: input.direction === 'credit' ? 'Income' : input.category, categorizedBy: 'user-rule',
        };
      const ownNames = await store.loadOwnNames();
      await store.updateTransactions(prev => mergeTransactions(prev, [tx], ownNames));
      if (input.merchant.trim() && input.direction === 'debit') {
        await rememberRule(input.merchant, input.category, tx.source === 'email');
      }
      if (alert) await store.removeUnparsed(alert.id);
      await reload();
    },

    async setCategory(key, category, always) {
      const target = txs.find(t => t.key === key);
      const merchant = target?.merchant?.trim().toLowerCase();
      await store.updateTransactions(prev => prev.map(t => {
        const sameMerchant = always && merchant && t.merchant?.trim().toLowerCase() === merchant && t.direction === 'debit';
        return t.key === key || sameMerchant ? { ...t, category, categorizedBy: 'user-rule', isTransfer: isNotCounted(category) } : t;
      }));
      if (always && target?.merchant) {
        await rememberRule(target.merchant, category, target.source === 'email');
      }
      await reload();
    },

    async updateTransaction(key, e) {
      await store.updateTransactions(prev => prev.map(t => t.key !== key ? t : {
        ...t, amount: e.amount, direction: e.direction, merchant: e.merchant.trim() || null,
        // A new amount no longer matches the itemised tax/fees.
        breakdown: e.amount === t.amount ? t.breakdown : null,
        // Udhaar (Lent / Borrowed) keeps its category either way; other money in is income.
        category: e.direction === 'credit' && !isUdhaarCategory(e.category) ? 'Income' : e.category, categorizedBy: 'user-rule',
        isTransfer: isUdhaarCategory(e.category) || (e.direction === 'debit' && e.category === 'Transfers'),
        occurredAt: (e.occurredAt ?? new Date(t.occurredAt)).toISOString(),
      }));
      await reload();
    },

    async deleteTransaction(key) {
      await store.updateTransactions(prev => prev.filter(t => t.key !== key));
      await reload();
    },

    async resolveAlert(id) {
      await store.removeUnparsed(id);
      await reload();
    },

    async updateSettings(patch) {
      const next = await store.updateSettings(patch);
      setSettings(next);
      if (userId) saveProfileSettings(userId, next).catch(e => console.warn('[cloud] settings:', authMessage(e)));
    },

    async deleteAccount() {
      // No sync may run in between: it would upload this phone's data again.
      if (syncTimer.current) clearTimeout(syncTimer.current);
      const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
      if (error) return { ok: false, message: "Couldn't delete your account. Check your connection and try again." };
      // The account is gone on the server, so only the session on this phone is removed.
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      await value.clearAll();
      return { ok: true };
    },

    async clearAll() {
      // Removes this phone's copy and signs out; the account's cloud data stays.
      await supabase.auth.signOut().catch(() => undefined);
      await disableBackgroundSync();
      await gmailDisconnect().catch(() => undefined);
      NotificationCapture.clear();
      await store.clearAll();
      setGmailEmail(null);
      await reload();
    },

    async addUdhaar(input) {
      const linkedTx = input.txKey ? txs.find(t => t.key === input.txKey) : undefined;
      const entry: UdhaarEntry = {
        id: newUdhaarId(),
        person: input.person.trim(),
        kind: input.kind,
        amount: input.amount,
        date: (input.date ?? (linkedTx ? new Date(linkedTx.occurredAt) : new Date())).toISOString(),
        dueOn: input.kind === 'lent' || input.kind === 'borrowed' ? input.dueOn : null,
        note: input.note?.trim() || null,
        source: input.source,
        txKey: input.txKey ?? null,
        // From a Gmail transaction: stays on the phone like the transaction.
        ...(linkedTx?.source === 'email' ? { phoneOnly: true } : {}),
      };
      const all = await store.updateUdhaar(prev => [...prev, entry]);
      if (entry.txKey) await store.updateTransactions(prev => applyLinks(prev, all));
      await reload();
      return entry;
    },

    async deleteUdhaarEntry(id) {
      const gone = udhaar.find(e => e.id === id);
      await store.updateUdhaar(prev => prev.filter(e => e.id !== id));
      if (gone?.txKey) {
        const rules = await store.loadUserRules();
        await store.updateTransactions(prev => prev.map(t => (t.key === gone.txKey ? unlink(t, rules) : t)));
      }
      await reload();
    },

    async setUdhaarDue(id, dueOn) {
      await store.updateUdhaar(prev => prev.map(e => (e.id === id && (e.kind === 'lent' || e.kind === 'borrowed') ? { ...e, dueOn } : e)));
      await reload();
    },

    async settleUp(personKey) {
      const p = people.find(x => x.key === personKey);
      const entry = p && settleUpEntry(p, new Date());
      if (!entry) return;
      await store.updateUdhaar(prev => [...prev, entry]);
      await reload();
      showToast(`Settled up with ${p!.name}`);
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

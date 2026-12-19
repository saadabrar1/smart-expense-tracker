import type { Category, UdhaarEntry } from '@smart-expense/engine';
import { supabase } from './supabase';
import { store, type Settings } from '../store';
import type { StoredTransaction } from '../transactions';
import { PAGE, fingerprint, fromRow, rulesToPush, syncable, toRow, type TxRow } from './rows';
import { fromUdhaarRow, missingTable, toUdhaarRow, udhaarFingerprint, udhaarSyncable, type UdhaarRow } from './udhaarRows';

/**
 * Two-way sync between this phone and the user's rows in Supabase.
 *
 * - The phone stays the working copy (works offline). Each sync pulls what changed on the server
 *   since the last pull, then pushes what changed here.
 * - Gmail-sourced transactions are never uploaded: Gmail data stays on the phone (Google's
 *   Limited Use rules and our on-device promise).
 * - "Changed here" is decided by a fingerprint of each row as last synced, so deletes are found
 *   too (synced before, gone now) and sent as soft deletes other devices pick up.
 * - Row Level Security on the server limits every query to the signed-in user's own rows.
 */

async function pullTransactions(): Promise<number> {
  // Rows saved in one request share an updated_at, so page by offset over a fixed lower bound
  // (>=, re-reading the boundary rows is harmless) instead of moving the bound mid-group.
  const from = (await store.loadCloudPulledAt()) ?? '1970-01-01T00:00:00Z';
  let newest = from;
  let changed = 0;
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from('transactions')
      .select('client_key, amount, currency, direction, merchant, category, categorized_by, is_transfer, balance, account_hint, counterparty_hint, reference, bank_category, sender, source, parsed_by, confidence, occurred_at, breakdown, updated_at, deleted_at')
      .gte('updated_at', from)
      .order('updated_at', { ascending: true })
      .order('client_key', { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (error) throw error;
    if (!data.length) break;

    const synced = await store.loadCloudSynced();
    const local = new Map((await store.loadTransactions()).map(t => [t.key, t]));
    const upserts = new Map<string, StoredTransaction>();
    const deletes = new Set<string>();
    const marks: Record<string, string | null> = {};
    for (const raw of data as (TxRow & { updated_at: string; deleted_at: string | null })[]) {
      if (raw.updated_at > newest) newest = raw.updated_at;
      const here = local.get(raw.client_key);
      // A local edit or delete not yet pushed wins; the push below sends it. Synced before but
      // gone from the phone = deleted here, so it must not be downloaded again.
      const pendingHere = here ? fingerprint(toRow(here)) !== synced[raw.client_key] : raw.client_key in synced;
      if (raw.deleted_at) {
        if (here && !pendingHere) deletes.add(raw.client_key);
        if (!pendingHere) marks[raw.client_key] = null;
      } else if (!pendingHere) {
        const tx = fromRow(raw);
        if (here && fingerprint(toRow(here)) === fingerprint(toRow(tx))) { marks[raw.client_key] = fingerprint(toRow(tx)); continue; }
        upserts.set(tx.key, tx);
        marks[raw.client_key] = fingerprint(toRow(tx));
      }
    }
    if (upserts.size || deletes.size) {
      changed += upserts.size + deletes.size;
      await store.updateTransactions(prev => {
        const kept = prev.filter(t => !deletes.has(t.key) && !upserts.has(t.key));
        return [...kept, ...upserts.values()].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
      });
    }
    await store.updateCloudSynced(prev => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(marks)) { if (v == null) delete next[k]; else next[k] = v; }
      return next;
    });
    if (data.length < PAGE) break;
  }
  if (newest !== from) await store.saveCloudPulledAt(newest);
  return changed;
}

async function pushTransactions(userId: string): Promise<void> {
  const synced = await store.loadCloudSynced();
  const local = (await store.loadTransactions()).filter(syncable);
  const localKeys = new Set(local.map(t => t.key));

  const changed = local.map(t => toRow(t)).filter(r => synced[r.client_key] !== fingerprint(r));
  for (let i = 0; i < changed.length; i += PAGE) {
    const batch = changed.slice(i, i + PAGE);
    const { error } = await supabase
      .from('transactions')
      .upsert(batch.map(r => ({ ...r, user_id: userId, deleted_at: null })), { onConflict: 'user_id,client_key' });
    if (error) throw error;
    await store.updateCloudSynced(prev => {
      const next = { ...prev };
      for (const r of batch) next[r.client_key] = fingerprint(r);
      return next;
    });
  }

  // Synced before, gone from the phone now: the user deleted it here.
  const removed = Object.keys(synced).filter(k => !localKeys.has(k));
  for (let i = 0; i < removed.length; i += PAGE) {
    const batch = removed.slice(i, i + PAGE);
    const { error } = await supabase.from('transactions').update({ deleted_at: new Date().toISOString() }).in('client_key', batch);
    if (error) throw error;
    await store.updateCloudSynced(prev => {
      const next = { ...prev };
      for (const k of batch) delete next[k];
      return next;
    });
  }
}

// ── Udhaar entries (same rules as transactions: pull, then push; phone edits not yet pushed win) ──

const UDHAAR_COLUMNS = 'client_key, person, kind, amount, occurred_at, due_on, note, source, tx_key, updated_at, deleted_at';

/** Returns how many entries changed here, or null when the table isn't there yet. */
async function pullUdhaar(): Promise<number | null> {
  const from = (await store.loadUdhaarPulledAt()) ?? '1970-01-01T00:00:00Z';
  let newest = from;
  let changed = 0;
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from('udhaar_entries')
      .select(UDHAAR_COLUMNS)
      .gte('updated_at', from)
      .order('updated_at', { ascending: true })
      .order('client_key', { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (missingTable(error)) return null;
    if (error) throw error;
    if (!data.length) break;

    const synced = await store.loadUdhaarSynced();
    const local = new Map((await store.loadUdhaar()).map(e => [e.id, e]));
    const upserts = new Map<string, UdhaarEntry>();
    const deletes = new Set<string>();
    const marks: Record<string, string | null> = {};
    for (const raw of data as (UdhaarRow & { updated_at: string; deleted_at: string | null })[]) {
      if (raw.updated_at > newest) newest = raw.updated_at;
      const here = local.get(raw.client_key);
      const pendingHere = here ? udhaarFingerprint(toUdhaarRow(here)) !== synced[raw.client_key] : raw.client_key in synced;
      if (raw.deleted_at) {
        if (here && !pendingHere) deletes.add(raw.client_key);
        if (!pendingHere) marks[raw.client_key] = null;
      } else if (!pendingHere) {
        const e = fromUdhaarRow(raw);
        const fp = udhaarFingerprint(toUdhaarRow(e));
        marks[raw.client_key] = fp;
        if (here && udhaarFingerprint(toUdhaarRow(here)) === fp) continue;
        upserts.set(e.id, e);
      }
    }
    if (upserts.size || deletes.size) {
      changed += upserts.size + deletes.size;
      await store.updateUdhaar(prev => [...prev.filter(e => !deletes.has(e.id) && !upserts.has(e.id)), ...upserts.values()]);
    }
    await store.updateUdhaarSynced(prev => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(marks)) { if (v == null) delete next[k]; else next[k] = v; }
      return next;
    });
    if (data.length < PAGE) break;
  }
  if (newest !== from) await store.saveUdhaarPulledAt(newest);
  return changed;
}

async function pushUdhaar(userId: string): Promise<void> {
  const synced = await store.loadUdhaarSynced();
  const local = (await store.loadUdhaar()).filter(udhaarSyncable);
  const localIds = new Set(local.map(e => e.id));
  const changed = local.map(toUdhaarRow).filter(r => synced[r.client_key] !== udhaarFingerprint(r));
  for (let i = 0; i < changed.length; i += PAGE) {
    const batch = changed.slice(i, i + PAGE);
    const { error } = await supabase
      .from('udhaar_entries')
      .upsert(batch.map(r => ({ ...r, user_id: userId, deleted_at: null })), { onConflict: 'user_id,client_key' });
    if (error) throw error;
    await store.updateUdhaarSynced(prev => {
      const next = { ...prev };
      for (const r of batch) next[r.client_key] = udhaarFingerprint(r);
      return next;
    });
  }
  const removed = Object.keys(synced).filter(k => !localIds.has(k));
  for (let i = 0; i < removed.length; i += PAGE) {
    const batch = removed.slice(i, i + PAGE);
    const { error } = await supabase.from('udhaar_entries').update({ deleted_at: new Date().toISOString() }).in('client_key', batch);
    if (error) throw error;
    await store.updateUdhaarSynced(prev => {
      const next = { ...prev };
      for (const k of batch) delete next[k];
      return next;
    });
  }
}

/** Category rules: both sides' rules end up on both; the phone wins for the same merchant. */
async function syncRules(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('merchant_rules').select('merchant_key, category');
  if (error) throw error;
  const local = await store.loadUserRules();
  const phoneOnly = await store.loadPhoneOnlyRules();
  let added = false;
  for (const r of data) {
    if (!local.has(r.merchant_key)) { local.set(r.merchant_key, r.category as Category); added = true; }
  }
  if (added) await store.saveUserRules(local);
  const remote = new Map(data.map(r => [r.merchant_key, r.category]));
  const toPush = rulesToPush(local, remote, phoneOnly).map(([merchant_key, category]) => ({ user_id: userId, merchant_key, category }));
  if (toPush.length) {
    const { error: e } = await supabase.from('merchant_rules').upsert(toPush, { onConflict: 'user_id,merchant_key' });
    if (e) throw e;
  }
  return added;
}

/** Only what the server holds: preferences are missing until the preferences migration is applied. */
export interface Profile {
  fullName: string;
  settings: Partial<Settings> & Pick<Settings, 'onboarded'>;
  /** The account holds preferences (false before the migration, or before any were saved). */
  hasPreferences: boolean;
}

const SETTINGS_COLUMNS = 'full_name, balance, payday_day, warnings, onboarded, budget_hint_hidden';

/** Settings kept in profiles.preferences. Muted payees stay on the phone: their names can come from Gmail. */
type Preferences = Pick<Settings, 'budgets' | 'goals' | 'alerts' | 'home' | 'hiddenCategories' | 'balanceSetAt'>;
const preferencesOf = (s: Settings): Preferences =>
  ({ budgets: s.budgets, goals: s.goals, alerts: s.alerts, home: s.home, hiddenCategories: s.hiddenCategories, balanceSetAt: s.balanceSetAt });

/** Until the preferences migration is applied, the column doesn't exist: sync the rest without it. */
const missingColumn = (e: { code?: string } | null) => e?.code === '42703' || e?.code === 'PGRST204';

export async function loadProfile(): Promise<Profile | null> {
  let res = await supabase.from('profiles').select(`${SETTINGS_COLUMNS}, preferences`).maybeSingle();
  if (missingColumn(res.error)) res = await supabase.from('profiles').select(SETTINGS_COLUMNS).maybeSingle();
  const { data, error } = res;
  if (error) throw error;
  if (!data) return null;
  const prefs = (('preferences' in data ? data.preferences : null) ?? {}) as Partial<Preferences>;
  return {
    fullName: data.full_name,
    hasPreferences: Object.keys(prefs ?? {}).length > 0,
    settings: {
      ...prefs,
      balance: data.balance == null ? null : Number(data.balance),
      paydayDay: data.payday_day,
      warnings: data.warnings as Settings['warnings'],
      onboarded: data.onboarded,
      budgetHintHidden: data.budget_hint_hidden,
    },
  };
}

export async function saveProfileSettings(userId: string, s: Settings): Promise<void> {
  const base = { balance: s.balance, payday_day: s.paydayDay, warnings: s.warnings, onboarded: s.onboarded, budget_hint_hidden: s.budgetHintHidden };
  let { error } = await supabase.from('profiles').update({ ...base, preferences: preferencesOf(s) }).eq('id', userId);
  if (missingColumn(error)) ({ error } = await supabase.from('profiles').update(base).eq('id', userId));
  if (error) throw error;
}

/**
 * Makes the phone's data belong to `userId` before anything syncs. Data left by a *different*
 * account is wiped first, so it can never be uploaded into the wrong account. Data from before
 * accounts existed (no owner) is adopted by the first account that signs in.
 * Returns true when local data was wiped.
 */
export async function claimLocalData(userId: string): Promise<boolean> {
  const owner = await store.loadOwner();
  if (owner === userId) return false;
  if (owner) await store.clearAll();
  await store.saveOwner(userId);
  return !!owner;
}

/** Full sync. Returns true when local data changed and the UI should reload. */
export async function syncAll(userId: string): Promise<boolean> {
  // Only sync data that belongs to this account (claimLocalData sets the owner on sign-in).
  const ownedBy = async () => (await store.loadOwner()) === userId;
  if (!(await ownedBy())) return false;
  const pulled = await pullTransactions();
  if (!(await ownedBy())) return pulled > 0;
  await pushTransactions(userId);
  const rulesAdded = await syncRules(userId);
  if (!(await ownedBy())) return pulled > 0 || rulesAdded;
  // Udhaar: skipped (kept on the phone) until the udhaar migration is applied.
  const udhaarPulled = await pullUdhaar();
  if (udhaarPulled != null) await pushUdhaar(userId);
  return pulled > 0 || rulesAdded || (udhaarPulled ?? 0) > 0;
}

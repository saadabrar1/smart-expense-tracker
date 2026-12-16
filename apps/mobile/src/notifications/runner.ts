import { NotificationCapture } from '../../modules/notification-capture';
import { processBatch } from './process';
import { mergeTransactions } from '../transactions';
import { store } from '../store';
import { isGmailConnected, restoreGmail } from '../gmail/auth';
import { runGmailSync } from '../syncRunner';

type DrainResult = { added: number; unparsed: number; gmailSynced: boolean };
let running: Promise<DrainResult> | null = null;

/**
 * Drain the native queue → parse → merge into local transactions → ack.
 *
 * Gmail-app notifications: if Gmail is connected they trigger an immediate Gmail API sync
 * (full email, better parse) instead of parsing the short preview. If that sync fails
 * (token expired, offline, access revoked) we fall back to parsing the preview.
 *
 * Ack happens only after saving, so a crash mid-way re-processes (merge dedupes) instead of losing alerts.
 */
export function drainNotifications(): Promise<DrainResult> {
  running ??= (async () => {
    // Alerts that arrive while a pass runs (a bank SMS and the wallet's, seconds apart) are taken
    // by the next pass instead of waiting for the next notification or app open.
    const total: DrainResult = { added: 0, unparsed: 0, gmailSynced: false };
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      const r = await drainOnce();
      if (!r) break;
      total.added += r.added;
      total.unparsed += r.unparsed;
      total.gmailSynced ||= r.gmailSynced;
    }
    return total;
  })().finally(() => {
    running = null;
  });
  return running;
}

const MAX_PASSES = 5;

/** One pass over what is queued now; null when the queue is empty. */
async function drainOnce(): Promise<DrainResult | null> {
  const pending = NotificationCapture.getPending();
  if (!pending.length) return null;

  const userRules = await store.loadUserRules();
  const batch = processBatch(pending, { gmailConnected: isGmailConnected(), userRules });
  const transactions = [...batch.transactions];
  const unparsed = [...batch.unparsed];

  let gmailSynced = false;
  if (batch.gmailTriggers.length) {
    try {
      if (!(await restoreGmail())) throw new Error('Gmail not connected');
      await runGmailSync(1);
      gmailSynced = true;
    } catch {
      const fallback = processBatch(batch.gmailTriggers, { gmailConnected: false, userRules });
      transactions.push(...fallback.transactions);
      unparsed.push(...fallback.unparsed);
    }
  }

  const ownNames = await store.loadOwnNames();
  const added = await store.updateTransactions(prev => mergeTransactions(prev, transactions, ownNames));
  if (unparsed.length) {
    await store.addUnparsed(unparsed.map(u => ({
      id: u.id, source: 'notification' as const, from: u.sender, subject: u.title,
      text: u.text, receivedAt: u.receivedAt, reason: 'failed',
    })));
  }
  NotificationCapture.ack(batch.ackIds);
  return { added, unparsed: unparsed.length, gmailSynced };
}

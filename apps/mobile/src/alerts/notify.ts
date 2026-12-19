import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { describeAlert } from '@smart-expense/engine';
import { store, type Settings } from '../store';
import { alertRoute, alertsFor, unsent } from '../personal';
import type { StoredTransaction } from '../transactions';

/**
 * Phone notifications for budget limits, upcoming payments, unusual expenses, goals and udhaar dues.
 * Each alert is sent once (its id is remembered); worked out on the phone from local data.
 */

const CHANNEL = 'money-alerts';
const DAILY_ID = 'daily-summary';
/** At most this many at once, so a first run with several alerts doesn't flood the phone. */
const MAX_PER_RUN = 3;

let handlerSet = false;
export function setupNotifications(): void {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

async function ensureChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Money alerts', importance: Notifications.AndroidImportance.DEFAULT });
  }
}

export async function notificationsAllowed(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

/**
 * Asks once, the first time there is an alert to send. Android reports "denied, can ask again"
 * before the first prompt (not "undetermined"), so the app remembers that it asked.
 */
export async function askIfNeverAsked(): Promise<void> {
  if (await store.loadNotifAsked()) return;
  await store.saveNotifAsked();
  await askForNotifications();
}

/** Asks once; afterwards the answer comes from the phone's settings. */
export async function askForNotifications(): Promise<boolean> {
  await ensureChannel();
  const now = await Notifications.getPermissionsAsync();
  if (now.granted) return true;
  if (!now.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

let running: Promise<number> = Promise.resolve(0);

/** Sends alerts not sent before. Returns how many were sent. Runs one at a time (app and background task). */
export function sendNewAlerts(txs: StoredTransaction[], settings: Settings, now = new Date()): Promise<number> {
  running = running.catch(() => 0).then(async () => {
    if (!(await notificationsAllowed())) return 0;
    const fresh = unsent(alertsFor(txs, settings, now, await store.loadUdhaar()), await store.loadNotified());
    if (!fresh.length) return 0;
    await ensureChannel();
    // Remember first: a crash halfway must not resend the same alert on every start.
    await store.addNotified(fresh.map(a => a.id));
    for (const a of fresh.slice(0, MAX_PER_RUN)) {
      const { title, body } = describeAlert(a);
      await Notifications.scheduleNotificationAsync({
        content: { title, body, data: { url: alertRoute(a) } },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
      });
    }
    return Math.min(fresh.length, MAX_PER_RUN);
  });
  return running;
}

/** The "Daily summary" switch: a reminder every evening at 9 pm to look at the day's spending. */
export async function syncDailySummary(on: boolean): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const has = scheduled.some(n => n.identifier === DAILY_ID);
  if (!on) {
    if (has) await Notifications.cancelScheduledNotificationAsync(DAILY_ID);
    return;
  }
  if (has || !(await notificationsAllowed())) return;
  await ensureChannel();
  await Notifications.scheduleNotificationAsync({
    identifier: DAILY_ID,
    content: { title: 'Your spending today', body: 'See what you spent today and what is left this month.', data: { url: '/' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: 21, minute: 0, channelId: CHANNEL },
  });
}

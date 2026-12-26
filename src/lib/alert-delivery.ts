import type { PriceAlertEmail } from '../../shared/journaling';
import { feedSymbol } from '../../shared/feeds';
import { quoteOf } from './alert-commands';
import { automation } from './automation';
import { journaling, journalingStore } from './journaling';
import { isWeb } from './platform';
import { alertText, onAlertsFired } from './price-alerts';
import { conditionOf, type PriceAlert } from './price-alerts-model';
import { log, terminal } from './session';
import { Store } from './store';

// How this computer reports an alert that fired, besides the notice in the app and the journal.
export interface AlertOptions {
  readonly isSoundOn: boolean;
  readonly isEmailOn: boolean;
  readonly isNotificationOn: boolean;
}

const key = 'openterm.alert-options.v1';

export function restoreAlertOptions(value: unknown): AlertOptions {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<AlertOptions>;
  return { isSoundOn: raw.isSoundOn !== false, isEmailOn: raw.isEmailOn === true, isNotificationOn: raw.isNotificationOn !== false };
}

function load(): AlertOptions {
  try { return restoreAlertOptions(JSON.parse(localStorage.getItem(key) ?? 'null')); }
  catch { return restoreAlertOptions(null); }
}

export const alertOptions = new Store<AlertOptions>(load());

alertOptions.subscribe(() => {
  try { localStorage.setItem(key, JSON.stringify(alertOptions.get())); }
  catch { log('Alert settings could not be saved.', 'Alerts'); }
});

const NOTE_SECONDS = 0.18;
const notes = [880, 1174.66, 880];

let audio: AudioContext | null = null;

function playChime(): void {
  audio ??= new AudioContext();
  void audio.resume();
  notes.forEach((frequency, index) => {
    const start = audio!.currentTime + index * NOTE_SECONDS;
    const tone = audio!.createOscillator();
    const level = audio!.createGain();
    tone.frequency.value = frequency;
    level.gain.setValueAtTime(0.0001, start);
    level.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
    level.gain.exponentialRampToValueAtTime(0.0001, start + NOTE_SECONDS * 1.6);
    tone.connect(level).connect(audio!.destination);
    tone.start(start);
    tone.stop(start + NOTE_SECONDS * 1.7);
  });
}

function emailOf(alert: PriceAlert): PriceAlertEmail {
  const { field, label } = conditionOf(alert.condition);
  return { id: alert.id, price: alert.price, quote: quoteOf(alert.symbol)?.[field] ?? null, symbol: feedSymbol(alert.symbol), condition: label, triggeredAt: alert.triggeredAt ?? Date.now() };
}

const report = (what: string) => (error: Error) => log(`${what}: ${error.message}`, 'Alerts');

export function deliverAlerts(alerts: readonly PriceAlert[]): void {
  const { isSoundOn, isEmailOn, isNotificationOn } = alertOptions.get();
  if (isSoundOn) {
    try { playChime(); }
    catch (error) { report('The alert sound could not play')(error as Error); }
  }
  if (isNotificationOn) for (const alert of alerts) terminal.notify('Price alert', alertText(alert)).catch(report('The desktop notification could not be shown'));
  if (!isWeb) automation.request('notifications.alerts', { messages: alerts.map(alertText) }).catch(report('The alert could not be sent to your channels'));
  if (isEmailOn && journalingStore.get().view?.canEmailAlerts) {
    for (const alert of alerts) journaling.request('journaling.emailAlert', emailOf(alert)).catch(report('The alert email could not be sent'));
  }
}

export function deliverTest(): void {
  const now = Date.now();
  deliverAlerts([{ id: `test-${now}`, price: 1, symbol: 'TEST', condition: 'bidAbove', createdAt: now, profileId: '', triggeredAt: now, isEnabled: true }]);
}

export const startAlertDelivery = (): (() => void) => onAlertsFired(deliverAlerts);

import { onOneLine } from '../../shared/alert-message';
import type { PriceAlertEmail } from '../../shared/journaling';
import { feedSymbol } from '../../shared/feeds';
import { quoteOf } from './alert-commands';
import { firedMessage } from './alert-messages';
import { alertOptions } from './alert-options';
import { alertPush, sendTestPush } from './alert-push';
import { automation } from './automation';
import { journaling, journalingStore } from './journaling';
import { isWeb } from './platform';
import { onAlertsFired } from './price-alerts';
import { conditionOf, type PriceAlert } from './price-alerts-model';
import { log, terminal } from './session';

const NOTE_SECONDS = 0.18;
const notes = [880, 1174.66, 880];

const testMessage = { body: 'Price alerts will arrive like this.', title: 'Notifications work' };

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

export function deliverAlerts(alerts: readonly PriceAlert[], isNotified = alertOptions.get().isNotificationOn, messageOf = firedMessage): void {
  const { isSoundOn, isEmailOn } = alertOptions.get();
  if (isSoundOn) {
    try { playChime(); }
    catch (error) { report('The alert sound could not play')(error as Error); }
  }
  if (isNotified) {
    for (const alert of alerts) {
      const { title, body } = messageOf(alert);
      terminal.notify(title, body, alert.id).catch(report('The desktop notification could not be shown'));
    }
  }
  if (!isWeb) automation.request('notifications.alerts', { messages: alerts.map((alert) => onOneLine(messageOf(alert))) }).catch(report('The alert could not be sent to your channels'));
  if (isEmailOn && journalingStore.get().view?.canEmailAlerts) {
    for (const alert of alerts) journaling.request('journaling.emailAlert', emailOf(alert)).catch(report('The alert email could not be sent'));
  }
}

// With push on, the test takes the whole way: feed server, push service, browser.
export function deliverTest(): void {
  const now = Date.now();
  const isPushed = isWeb && alertPush.get().status === 'on';
  if (isPushed) sendTestPush().catch(report('The test notification could not be sent'));
  deliverAlerts([{ id: `test-${now}`, price: 1, symbol: 'TEST', condition: 'bidAbove', createdAt: now, profileId: '', triggeredAt: now, isEnabled: true }], alertOptions.get().isNotificationOn && !isPushed, () => testMessage);
}

export const startAlertDelivery = (): (() => void) => onAlertsFired((alerts) => deliverAlerts(alerts));

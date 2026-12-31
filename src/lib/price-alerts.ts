import type { AlertFiring } from '../../shared/alert-message';
import { feedSymbol } from '../../shared/feeds';
import type { Tick } from '../../shared/protocol';
import { log } from './session';
import { Store } from './store';
import { conditionOf, evaluateAlert, isArmed, isWatchedOn, restoreAlerts, type AlertQuote, type PriceAlert } from './price-alerts-model';
import { leftZone } from './zone-alerts-model';

export const priceAlertsStorageKey = 'openterm.price-alerts.v1';
let saved: PriceAlert[] = [];
try { saved = restoreAlerts(JSON.parse(localStorage.getItem(priceAlertsStorageKey) ?? '[]')); } catch { saved = []; }
export const priceAlerts = new Store<{ alerts: PriceAlert[] }>({ alerts: saved });

export function updateAlerts(alerts: PriceAlert[]): void {
  savePriceAlerts(alerts);
  priceAlerts.set({ alerts });
}

export function savePriceAlerts(alerts: readonly PriceAlert[] = priceAlerts.get().alerts): void {
  localStorage.setItem(priceAlertsStorageKey, JSON.stringify(alerts));
}

// What the alerts that fired here fired on. One the feed server reports has none.
const firings = new Map<string, AlertFiring>();
const lastQuotes = new Map<string, AlertQuote>();

export const firingOf = (id: string): AlertFiring | undefined => firings.get(id);

type FiredListener = (alerts: readonly PriceAlert[]) => void;

const firedListeners = new Set<FiredListener>();

export function onAlertsFired(listener: FiredListener): () => void {
  firedListeners.add(listener);
  return () => { firedListeners.delete(listener); };
}

// What an alert waits for, without its symbol: "bid at or above 1.1", "1H POI 1.084 - 1.0865".
export function alertTarget({ zone, price, condition }: Pick<PriceAlert, 'zone' | 'price' | 'condition'>): string {
  if (!zone) return `${conditionOf(condition).label.toLowerCase()} ${price}`;
  const isLine = zone.low === zone.high;
  return `${zone.label || (isLine ? 'line' : 'zone')} ${isLine ? zone.low : `${zone.low} - ${zone.high}`}`;
}

export const alertText = (alert: Pick<PriceAlert, 'zone' | 'price' | 'symbol' | 'condition'>): string => `${feedSymbol(alert.symbol)}: ${alertTarget(alert)}`;

export function checkPriceAlerts(tick: Tick, profileId: string | null): void {
  const before = priceAlerts.get().alerts;
  const previous = lastQuotes.get(tick.symbol);
  lastQuotes.set(tick.symbol, tick);
  const current = before.map((alert) => alert.symbol === tick.symbol && isArmed(alert) && isWatchedOn(alert, profileId) ? leftZone(alert, tick) : alert);
  const triggered = current.filter((alert) => evaluateAlert(alert, tick, profileId));
  if (!triggered.length && current.every((alert, index) => alert === before[index])) return;
  const ids = new Set(triggered.map((alert) => alert.id));
  for (const { id, condition } of triggered) {
    const { field } = conditionOf(condition);
    firings.set(id, { price: tick[field], previous: previous?.[field] });
  }
  const alerts = current.map((alert) => ids.has(alert.id) ? { ...alert, triggeredAt: Date.now(), isEnabled: false } : alert);
  try { updateAlerts(alerts); }
  catch { priceAlerts.set({ alerts }); log('Alert state could not be saved; keep the app open to avoid repeated alerts after restarting.', 'Alerts'); }
  if (!triggered.length) return;
  for (const alert of triggered) log(`${alertText(alert)} reached.`, 'Alerts');
  firedListeners.forEach((listener) => listener(triggered));
}

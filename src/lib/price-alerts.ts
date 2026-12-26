import { feedSymbol } from '../../shared/feeds';
import type { Tick } from '../../shared/protocol';
import { log } from './session';
import { Store } from './store';
import { conditionOf, evaluateAlert, isArmed, isWatchedOn, restoreAlerts, type PriceAlert } from './price-alerts-model';
import { leftZone } from './zone-alerts-model';

const key = 'openterm.price-alerts.v1';
let saved: PriceAlert[] = [];
try { saved = restoreAlerts(JSON.parse(localStorage.getItem(key) ?? '[]')); } catch { saved = []; }
export const priceAlerts = new Store<{ alerts: PriceAlert[] }>({ alerts: saved });

export function updateAlerts(alerts: PriceAlert[]): void {
  localStorage.setItem(key, JSON.stringify(alerts));
  priceAlerts.set({ alerts });
}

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
  const current = before.map((alert) => alert.symbol === tick.symbol && isArmed(alert) && isWatchedOn(alert, profileId) ? leftZone(alert, tick) : alert);
  const triggered = current.filter((alert) => evaluateAlert(alert, tick, profileId));
  if (!triggered.length && current.every((alert, index) => alert === before[index])) return;
  const ids = new Set(triggered.map((alert) => alert.id));
  const alerts = current.map((alert) => ids.has(alert.id) ? { ...alert, triggeredAt: Date.now(), isEnabled: false } : alert);
  try { updateAlerts(alerts); }
  catch { priceAlerts.set({ alerts }); log('Alert state could not be saved; keep the app open to avoid repeated alerts after restarting.', 'Alerts'); }
  if (!triggered.length) return;
  for (const alert of triggered) log(`${alertText(alert)} reached.`, 'Alerts');
  firedListeners.forEach((listener) => listener(triggered));
}

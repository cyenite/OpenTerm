import { feedSymbols } from './feed-symbols';
import { pricedSymbol } from './web-markets';
import { isWeb } from './platform';
import { priceAlerts, updateAlerts } from './price-alerts';
import { alertOwner, conditionFor, movedAlert, type AlertCondition, type AlertQuote, type PriceAlert } from './price-alerts-model';
import { flushTicks, log, session } from './session';

// Never called while rendering: it stores the waiting ticks, so a fired alert quotes its own price.
export function quoteOf(symbol: string): AlertQuote | undefined {
  flushTicks();
  return session.get().ticks[symbol] ?? feedSymbols.get().quotes[pricedSymbol(symbol, feedSymbols.get().symbols)];
}

// Throws when the alert cannot be saved. The condition is worked out from the current price unless
// the caller names one.
export function addAlert(symbol: string, price: number, condition: AlertCondition = conditionFor('bid', price, quoteOf(symbol))): PriceAlert {
  const profileId = alertOwner(symbol, session.get().profileId);
  if (profileId === null) throw new Error('Connect to a saved trading account first.');
  // A browser lets a page ask only while the person is doing something in it.
  if (isWeb && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
  const alert: PriceAlert = { id: crypto.randomUUID(), profileId, symbol, condition, price, createdAt: Date.now(), triggeredAt: null, isEnabled: true };
  updateAlerts([...priceAlerts.get().alerts, alert]);
  return alert;
}

function change(edit: (alerts: PriceAlert[]) => PriceAlert[]): void {
  try { updateAlerts(edit(priceAlerts.get().alerts)); }
  catch { log('The alert could not be saved.', 'Alerts'); }
}

export function moveAlert(id: string, price: number): void {
  change((alerts) => alerts.map((alert) => alert.id === id ? movedAlert(alert, price, quoteOf(alert.symbol)) : alert));
}

export const removeAlert = (id: string): void => change((alerts) => alerts.filter((alert) => alert.id !== id));

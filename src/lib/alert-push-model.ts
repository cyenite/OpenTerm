import { MAX_PRICE_ALERTS, type PriceAlert as FeedAlert } from '../../shared/feed-alerts';
import { feedOf, feedSymbol } from '../../shared/feeds';
import { conditionOf, isArmed, type PriceAlert } from './price-alerts-model';
import { spanOf } from './zone-alerts-model';

// The feed server checks only its own markets, and cannot tell when price has left a zone it was
// in, so such an alert joins once the page has seen it leave.
export const canPush = (alert: PriceAlert): boolean => isArmed(alert) && feedOf(alert.symbol) === 'openterm' && !alert.zone?.isInside;

function feedAlertOf({ id, zone, price, symbol, createdAt, condition }: PriceAlert): FeedAlert {
  const { field, isAbove } = conditionOf(condition);
  const span = spanOf(zone);
  return {
    id, price, createdAt, symbol: feedSymbol(symbol), condition: isAbove ? 'above' : 'below', note: zone?.label ?? '',
    isOnce: true, isEnabled: true, triggeredAt: null, ...(field === 'ask' ? { side: 'ask' } : {}), ...(span ? { zone: span } : {}),
  };
}

// The newest ones when there are more than the server keeps.
export const pushedAlerts = (alerts: readonly PriceAlert[]): FeedAlert[] => alerts.filter(canPush).slice(-MAX_PRICE_ALERTS).map(feedAlertOf);

// Alerts the server reports as fired, marked so here too. One moved since then waits at its new
// price. The same array when nothing fired.
export function withFired(alerts: readonly PriceAlert[], remote: readonly FeedAlert[]): readonly PriceAlert[] {
  const fired = new Map(remote.filter((alert) => alert.triggeredAt !== null).map((alert) => [alert.id, alert]));
  const isFired = (alert: PriceAlert) => {
    const match = fired.get(alert.id);
    if (!match || !canPush(alert)) return false;
    const { side, price, condition } = feedAlertOf(alert);
    return match.price === price && match.side === side && match.condition === condition;
  };
  if (!alerts.some(isFired)) return alerts;
  return alerts.map((alert) => isFired(alert) ? { ...alert, triggeredAt: fired.get(alert.id)!.triggeredAt, isEnabled: false } : alert);
}

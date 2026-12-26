import { isBrokerSymbol, isSyntheticSymbol } from '../../shared/feeds';
import type { Tick } from '../../shared/protocol';

export const alertConditions = [
  { key: 'bidAbove', label: 'Bid at or above', field: 'bid', isAbove: true },
  { key: 'bidBelow', label: 'Bid at or below', field: 'bid', isAbove: false },
  { key: 'askAbove', label: 'Ask at or above', field: 'ask', isAbove: true },
  { key: 'askBelow', label: 'Ask at or below', field: 'ask', isAbove: false },
] as const;

export type AlertCondition = typeof alertConditions[number]['key'];

// The drawing an alert watches and the prices it spans; both edges are the same on a line. The
// alert's own price and condition hold the edge price would reach first, so a version of the app
// that knows nothing of zones still fires it there.
export interface AlertZone {
  readonly low: number;
  readonly high: number;
  // The drawing's own text, such as "1H POI"; empty without one.
  readonly label: string;
  readonly drawingId: string;
  // Price is between the edges, so the alert waits for it to leave first.
  readonly isInside: boolean;
}

export interface PriceAlert {
  readonly id: string;
  readonly symbol: string;
  // Empty for a data feed's market, which is the same on every account and needs none.
  readonly profileId: string;
  readonly condition: AlertCondition;
  readonly price: number;
  readonly createdAt: number;
  readonly triggeredAt: number | null;
  readonly isEnabled: boolean;
  readonly zone?: AlertZone;
}

export type AlertQuote = Pick<Tick, 'bid' | 'ask'>;

export const conditionOf = (key: AlertCondition) => alertConditions.find((item) => item.key === key)!;

export const needsAccount = (symbol: string): boolean => isBrokerSymbol(symbol) || isSyntheticSymbol(symbol);

export const alertOwner = (symbol: string, profileId: string | null): string | null => needsAccount(symbol) ? profileId : '';

export const isArmed = (alert: PriceAlert): boolean => alert.isEnabled && alert.triggeredAt === null;

export const isWatchedOn = (alert: PriceAlert, profileId: string | null): boolean => alert.profileId === '' || alert.profileId === profileId;

// The side of the price the alert waits on: a level under the current one is reached from above.
export function conditionFor(field: 'bid' | 'ask', price: number, quote: AlertQuote | undefined): AlertCondition {
  const isAbove = !quote || price >= quote[field];
  return alertConditions.find((item) => item.field === field && item.isAbove === isAbove)!.key;
}

// Moved past the current price an alert waits for the price from the other side, or it would fire
// the moment it is dropped. Its side (bid or ask) stays.
export function movedAlert(alert: PriceAlert, price: number, quote: AlertQuote | undefined): PriceAlert {
  return { ...alert, price, condition: conditionFor(conditionOf(alert.condition).field, price, quote) };
}

export function evaluateAlert(alert: PriceAlert, tick: Tick, profileId: string | null): boolean {
  if (alert.zone?.isInside || !isArmed(alert) || !isWatchedOn(alert, profileId) || alert.symbol !== tick.symbol) return false;
  const condition = conditionOf(alert.condition);
  const value = tick[condition.field];
  return Number.isFinite(value) && value > 0 && (condition.isAbove ? value >= alert.price : value <= alert.price);
}

function isAlertZone(value: unknown): value is AlertZone {
  if (!value || typeof value !== 'object') return false;
  const { low, high, label, isInside, drawingId } = value as AlertZone;
  return typeof drawingId === 'string' && typeof label === 'string' && typeof isInside === 'boolean' && Number.isFinite(low) && low > 0 && Number.isFinite(high) && high >= low;
}

export function restoreAlerts(value: unknown): PriceAlert[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is PriceAlert => item && typeof item === 'object' &&
    typeof item.id === 'string' && typeof item.symbol === 'string' && typeof item.profileId === 'string' &&
    alertConditions.some((condition) => condition.key === item.condition) && Number.isFinite(item.price) && item.price > 0 &&
    Number.isFinite(item.createdAt) && (item.triggeredAt === null || Number.isFinite(item.triggeredAt)) && typeof item.isEnabled === 'boolean' &&
    (item.zone === undefined || isAlertZone(item.zone)));
}

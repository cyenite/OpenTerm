import { isBrokerSymbol, isSyntheticSymbol } from '../../shared/feeds';
import type { Tick } from '../../shared/protocol';

export const alertConditions = [
  { key: 'bidAbove', label: 'Bid at or above', field: 'bid', isAbove: true },
  { key: 'bidBelow', label: 'Bid at or below', field: 'bid', isAbove: false },
  { key: 'askAbove', label: 'Ask at or above', field: 'ask', isAbove: true },
  { key: 'askBelow', label: 'Ask at or below', field: 'ask', isAbove: false },
] as const;

export type AlertCondition = typeof alertConditions[number]['key'];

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
  if (!isArmed(alert) || !isWatchedOn(alert, profileId) || alert.symbol !== tick.symbol) return false;
  const condition = conditionOf(alert.condition);
  const value = tick[condition.field];
  return Number.isFinite(value) && value > 0 && (condition.isAbove ? value >= alert.price : value <= alert.price);
}

export function restoreAlerts(value: unknown): PriceAlert[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is PriceAlert => item && typeof item === 'object' &&
    typeof item.id === 'string' && typeof item.symbol === 'string' && typeof item.profileId === 'string' &&
    alertConditions.some((condition) => condition.key === item.condition) && Number.isFinite(item.price) && item.price > 0 &&
    Number.isFinite(item.createdAt) && (item.triggeredAt === null || Number.isFinite(item.triggeredAt)) && typeof item.isEnabled === 'boolean');
}

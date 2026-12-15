import { isNewsImpact, type NewsEvent, type NewsImpact } from './news';

// Alerts kept by the OpenTerm Feed for one device, checked against its live prices and sent to the
// phone by push. Shared by the feed server and the phone app.

export const alertConditions = [
  { key: 'crosses', label: 'Crosses' },
  { key: 'above', label: 'Above' },
  { key: 'below', label: 'Below' },
] as const;

export type AlertCondition = (typeof alertConditions)[number]['key'];

export const devicePlatforms = ['android', 'ios', 'web'] as const;

export type DevicePlatform = (typeof devicePlatforms)[number];

export interface PriceAlert {
  readonly id: string;
  readonly symbol: string;
  readonly condition: AlertCondition;
  readonly price: number;
  readonly note: string;
  readonly isOnce: boolean;
  readonly isEnabled: boolean;
  readonly createdAt: number;
  readonly triggeredAt: number | null;
}

export interface CalendarAlertRule {
  readonly isEnabled: boolean;
  readonly minutesBefore: number;
  readonly impacts: readonly NewsImpact[];
  readonly currencies: readonly string[];
}

export interface DeviceAlerts {
  readonly prices: readonly PriceAlert[];
  readonly calendar: CalendarAlertRule;
}

export interface DeviceRegistration {
  readonly platform: DevicePlatform;
  readonly pushToken?: string;
}

export interface DeviceGrant {
  readonly deviceId: string;
  readonly secret: string;
}

export interface CalendarFeed {
  readonly fetchedAt: number;
  readonly events: readonly NewsEvent[];
}

export const MAX_PRICE_ALERTS = 200;
export const MAX_NOTE_LENGTH = 140;
export const MAX_SYMBOL_LENGTH = 32;
export const MAX_CALENDAR_CURRENCIES = 32;

export const defaultCalendarRule: CalendarAlertRule = { isEnabled: false, minutesBefore: 15, impacts: ['high'], currencies: [] };

export const emptyDeviceAlerts: DeviceAlerts = { prices: [], calendar: defaultCalendarRule };

// The routes, relative to the feed server's address. Every alerts route takes
// `Authorization: Bearer <deviceId>.<secret>` from the grant `POST devices` returned.
export const feedRoutes = {
  calendar: 'calendar',
  devices: 'devices',
  alerts: 'alerts',
} as const;

export const authorization = (grant: DeviceGrant): string => `Bearer ${grant.deviceId}.${grant.secret}`;

// A crossing needs the price on both sides of the level: the previous bid and this one.
export function isAlertMet(alert: PriceAlert, previousBid: number | undefined, bid: number): boolean {
  if (!alert.isEnabled || alert.triggeredAt !== null || !Number.isFinite(bid) || bid <= 0) return false;
  if (alert.condition === 'above') return bid >= alert.price;
  if (alert.condition === 'below') return bid <= alert.price;
  if (previousBid === undefined) return false;
  return (previousBid < alert.price && bid >= alert.price) || (previousBid > alert.price && bid <= alert.price);
}

const isCondition = (value: unknown): value is AlertCondition => alertConditions.some((condition) => condition.key === value);

// Broker names such as GER40.cash, eurusd.r, #AAPL or BTC/USD, but never markup or control characters.
const symbolPattern = new RegExp(`^[A-Za-z0-9#][A-Za-z0-9._#/&+ -]{0,${MAX_SYMBOL_LENGTH - 1}}$`);

const isSymbol = (value: unknown): value is string => typeof value === 'string' && symbolPattern.test(value);

const isCurrency = (value: unknown): value is string => typeof value === 'string' && /^[A-Z]{3}$/.test(value);

const distinct = <T,>(values: readonly T[]): T[] => [...new Set(values)];

// Whatever arrives over the network or from disk, cut to a valid set. Unknown or broken entries
// are dropped rather than refused, so one bad alert never loses the others. Every list is capped
// before it is read, so the work stays bounded whatever the caller's own size limit is.
export function readDeviceAlerts(value: unknown): DeviceAlerts {
  const raw = (value ?? {}) as { prices?: unknown; calendar?: unknown };
  const prices = (Array.isArray(raw.prices) ? raw.prices.slice(0, MAX_PRICE_ALERTS) : []).flatMap((item): PriceAlert[] => {
    const alert = (item ?? {}) as Partial<PriceAlert>;
    if (typeof alert.id !== 'string' || !alert.id || alert.id.length > 64) return [];
    if (!isSymbol(alert.symbol) || !isCondition(alert.condition)) return [];
    if (typeof alert.price !== 'number' || !Number.isFinite(alert.price) || alert.price <= 0) return [];
    return [{
      id: alert.id,
      symbol: alert.symbol,
      condition: alert.condition,
      price: alert.price,
      note: typeof alert.note === 'string' ? alert.note.slice(0, MAX_NOTE_LENGTH) : '',
      isOnce: alert.isOnce !== false,
      isEnabled: alert.isEnabled !== false,
      createdAt: Number.isFinite(alert.createdAt) ? alert.createdAt! : 0,
      triggeredAt: Number.isFinite(alert.triggeredAt) ? alert.triggeredAt! : null,
    }];
  });
  const rule = (raw.calendar ?? {}) as Partial<CalendarAlertRule>;
  const minutes = Number(rule.minutesBefore);
  const calendar: CalendarAlertRule = {
    isEnabled: rule.isEnabled === true,
    minutesBefore: Number.isFinite(minutes) ? Math.min(24 * 60, Math.max(0, Math.round(minutes))) : defaultCalendarRule.minutesBefore,
    impacts: Array.isArray(rule.impacts) ? distinct(rule.impacts.filter(isNewsImpact)) : defaultCalendarRule.impacts,
    currencies: Array.isArray(rule.currencies) ? distinct(rule.currencies.filter(isCurrency)).slice(0, MAX_CALENDAR_CURRENCIES) : [],
  };
  return { prices, calendar };
}

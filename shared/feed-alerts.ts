import { isNewsImpact, type NewsEvent, type NewsImpact } from './news';

// Alerts kept by the OpenTerm Feed for one device, checked against its live prices and sent to the
// phone or browser by push. Shared by the feed server, the phone app and the web app.

export const alertConditions = [
  { key: 'crosses', label: 'Crossing' },
  { key: 'above', label: 'Above' },
  { key: 'below', label: 'Below' },
] as const;

export type AlertCondition = (typeof alertConditions)[number]['key'];

export const conditionLabel = (condition: AlertCondition): string => alertConditions.find(({ key }) => key === condition)!.label;

export interface AlertSpan {
  readonly low: number;
  readonly high: number;
}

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
  // Watches the ask in place of the bid; left out for the bid, which older servers always use.
  readonly side?: 'ask';
  // The zone whose nearer edge `price` is, for the message; left out for a single level.
  readonly zone?: AlertSpan;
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
  // The FCM or APNs token, or a browser's push subscription as JSON (`webPushToken`).
  readonly pushToken?: string;
}

// What a browser hands out for a push subscription: where to post, and the keys to encrypt with.
export interface WebPushSubscription {
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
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
  pushKey: 'push-key',
} as const;

// Sends the device a notification now, so its owner can see that they arrive.
export const testRoute = (deviceId: string): string => `${feedRoutes.devices}/${encodeURIComponent(deviceId)}/test`;

export const webPushToken = ({ endpoint, keys }: WebPushSubscription): string => JSON.stringify({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });

const isKeyText = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value);

export function readWebPushToken(token: string): WebPushSubscription | undefined {
  try {
    const { endpoint, keys } = (JSON.parse(token) ?? {}) as Partial<WebPushSubscription>;
    if (typeof endpoint !== 'string' || !isKeyText(keys?.p256dh) || !isKeyText(keys?.auth)) return undefined;
    return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
  } catch {
    return undefined;
  }
}

// What a notification carries back when it is opened.
export interface PushTarget {
  readonly kind: 'price' | 'calendar' | 'test';
  readonly symbol?: string;
}

const pushKinds: readonly PushTarget['kind'][] = ['price', 'calendar', 'test'];

export function readPushTarget(value: unknown): PushTarget | undefined {
  const { kind: name, symbol } = (value ?? {}) as { kind?: unknown; symbol?: unknown };
  const kind = pushKinds.find((each) => each === name);
  if (!kind) return undefined;
  return { kind, ...(isSymbol(symbol) ? { symbol } : {}) };
}

export const authorization = (grant: DeviceGrant): string => `Bearer ${grant.deviceId}.${grant.secret}`;

// Prices are of the side the alert watches. A crossing needs the price on both sides of the level:
// the previous one and this one.
export function isAlertMet(alert: PriceAlert, previous: number | undefined, price: number): boolean {
  if (!alert.isEnabled || alert.triggeredAt !== null || !Number.isFinite(price) || price <= 0) return false;
  if (alert.condition === 'above') return price >= alert.price;
  if (alert.condition === 'below') return price <= alert.price;
  if (previous === undefined) return false;
  return (previous < alert.price && price >= alert.price) || (previous > alert.price && price <= alert.price);
}

const isCondition = (value: unknown): value is AlertCondition => alertConditions.some((condition) => condition.key === value);

// Broker names such as GER40.cash, eurusd.r, #AAPL or BTC/USD, but never markup or control characters.
const symbolPattern = new RegExp(`^[A-Za-z0-9#][A-Za-z0-9._#/&+ -]{0,${MAX_SYMBOL_LENGTH - 1}}$`);

const isSymbol = (value: unknown): value is string => typeof value === 'string' && symbolPattern.test(value);

const isCurrency = (value: unknown): value is string => typeof value === 'string' && /^[A-Z]{3}$/.test(value);

const isSpan = (value: unknown): value is AlertSpan => {
  const { low, high } = (value ?? {}) as Partial<AlertSpan>;
  return Number.isFinite(low) && Number.isFinite(high) && low! > 0 && high! > low!;
};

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
      ...(alert.side === 'ask' ? { side: 'ask' } : {}),
      ...(isSpan(alert.zone) ? { zone: { low: alert.zone.low, high: alert.zone.high } } : {}),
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

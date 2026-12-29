import { Store } from '../../src/lib/store';
import { authorization, emptyDeviceAlerts, feedRoutes, isAlertMet, readDeviceAlerts, type AlertCondition, type CalendarAlertRule, type DeviceAlerts, type DeviceGrant, type PriceAlert } from '../../shared/feed-alerts';
import { feedUrl } from './config';
import { feed, type Quote } from './feed';
import { devicePlatform, pushToken } from './push';
import { formatPrice } from './use-market';

export type AlertSync = 'local' | 'syncing' | 'synced' | 'offline' | 'unsupported';

export interface AlertsState {
  readonly sync: AlertSync;
  readonly alerts: DeviceAlerts;
  readonly hasPush: boolean;
  readonly fired: readonly FiredAlert[];
}

export interface FiredAlert {
  readonly id: string;
  readonly title: string;
  readonly time: number;
}

const GRANT_KEY = 'openterm-charts.device';
const ALERTS_KEY = 'openterm-charts.alerts';
const SAVE_DELAY_MS = 600;
const POLL_MS = 60_000;

function readAlerts(): DeviceAlerts {
  try {
    return readDeviceAlerts(JSON.parse(localStorage.getItem(ALERTS_KEY) ?? 'null'));
  } catch {
    return emptyDeviceAlerts;
  }
}

function readGrant(): DeviceGrant | null {
  try {
    const raw = JSON.parse(localStorage.getItem(GRANT_KEY) ?? 'null') as Partial<DeviceGrant> | null;
    return raw && typeof raw.deviceId === 'string' && typeof raw.secret === 'string' ? { deviceId: raw.deviceId, secret: raw.secret } : null;
  } catch {
    return null;
  }
}

export const alertsState = new Store<AlertsState>({ sync: 'local', alerts: readAlerts(), hasPush: false, fired: [] });

alertsState.subscribe(() => localStorage.setItem(ALERTS_KEY, JSON.stringify(alertsState.get().alerts)));

const route = (path: string) => new URL(path, feedUrl.endsWith('/') ? feedUrl : `${feedUrl}/`);

let grant = readGrant();
let saveTimer = 0;
let pollTimer = 0;
const lastBids = new Map<string, number>();

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (grant) headers.set('Authorization', authorization(grant));
  if (init.body) headers.set('Content-Type', 'application/json');
  return fetch(route(path), { ...init, headers });
}

const hasAnyAlert = ({ prices, calendar }: DeviceAlerts) => calendar.isEnabled || prices.some((alert) => alert.isEnabled && alert.triggeredAt === null);

async function register(canAsk: boolean): Promise<boolean> {
  const token = await pushToken(canAsk);
  alertsState.set({ hasPush: !!token });
  const registration = JSON.stringify({ platform: devicePlatform(), ...(token ? { pushToken: token } : {}) });
  if (grant) {
    const response = await request(`${feedRoutes.devices}/${encodeURIComponent(grant.deviceId)}`, { method: 'PUT', body: registration });
    if (response.ok) return true;
    if (response.status !== 401 && response.status !== 404) throw new Error(`Device update failed (${response.status})`);
    grant = null;
  }
  const response = await request(feedRoutes.devices, { method: 'POST', body: registration });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`Device registration failed (${response.status})`);
  grant = await response.json() as DeviceGrant;
  localStorage.setItem(GRANT_KEY, JSON.stringify(grant));
  return true;
}

// The server is the record for what fired while the app was closed; everything else here was
// edited on this phone, so it is sent up and the server's copy comes back.
async function pull(): Promise<void> {
  const response = await request(feedRoutes.alerts);
  if (!response.ok) throw new Error(`Alerts could not load (${response.status})`);
  const remote = readDeviceAlerts(await response.json());
  const local = alertsState.get().alerts;
  const firedRemotely = new Map(remote.prices.filter((alert) => alert.triggeredAt !== null).map((alert) => [alert.id, alert.triggeredAt]));
  const merged: DeviceAlerts = {
    ...local,
    prices: local.prices.map((alert) => alert.triggeredAt === null && firedRemotely.has(alert.id) && alert.isOnce ? { ...alert, triggeredAt: firedRemotely.get(alert.id)! } : alert),
  };
  alertsState.set({ alerts: merged });
  await push();
}

async function push(): Promise<void> {
  if (!grant) return;
  alertsState.set({ sync: 'syncing' });
  const response = await request(feedRoutes.alerts, { method: 'PUT', body: JSON.stringify(alertsState.get().alerts) });
  if (!response.ok) throw new Error(`Alerts could not be saved (${response.status})`);
  alertsState.set({ sync: 'synced' });
}

function fail(error: unknown): void {
  console.warn((error as Error).message);
  alertsState.set({ sync: 'offline' });
}

export async function startAlerts(): Promise<void> {
  feed.quotes.subscribe(() => check(feed.quotes.get().quotes));
  if (!feedUrl) return;
  try {
    if (!await register(hasAnyAlert(alertsState.get().alerts))) {
      alertsState.set({ sync: 'unsupported' });
      return;
    }
    await pull();
    window.clearInterval(pollTimer);
    pollTimer = window.setInterval(() => void pull().catch(fail), POLL_MS);
  } catch (error) {
    fail(error);
  }
}

// The first alert is when the app asks for notifications, not its first launch.
let isAsking = false;

function askForPush(): void {
  const { sync, hasPush } = alertsState.get();
  if (hasPush || isAsking || !grant || sync === 'unsupported') return;
  isAsking = true;
  void register(true).catch(fail).finally(() => { isAsking = false; });
}

function update(alerts: DeviceAlerts): void {
  alertsState.set({ alerts });
  if (hasAnyAlert(alerts)) askForPush();
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void push().catch(fail), SAVE_DELAY_MS);
}

export function addPriceAlert(symbol: string, condition: AlertCondition, price: number, note: string, isOnce: boolean): string {
  const alert: PriceAlert = { id: crypto.randomUUID(), symbol, condition, price, note, isOnce, isEnabled: true, createdAt: Date.now(), triggeredAt: null };
  const { alerts } = alertsState.get();
  update({ ...alerts, prices: [...alerts.prices, alert] });
  return alert.id;
}

export function replacePriceAlerts(prices: readonly PriceAlert[]): void {
  update({ ...alertsState.get().alerts, prices });
}

export function changePriceAlert(id: string, patch: Partial<Pick<PriceAlert, 'price' | 'condition' | 'note' | 'isOnce' | 'isEnabled'>>): void {
  const { alerts } = alertsState.get();
  update({ ...alerts, prices: alerts.prices.map((alert) => {
    if (alert.id !== id) return alert;
    // The server keeps a fired alert fired unless it looks newer than its trigger, so re-arming
    // renews createdAt.
    const isRearmed = alert.triggeredAt !== null && (patch.isEnabled || patch.price !== undefined);
    return { ...alert, ...patch, ...(isRearmed ? { triggeredAt: null, createdAt: Date.now() } : {}) };
  }) });
}

export function removePriceAlert(id: string): void {
  const { alerts } = alertsState.get();
  update({ ...alerts, prices: alerts.prices.filter((alert) => alert.id !== id) });
}

export function setCalendarRule(patch: Partial<CalendarAlertRule>): void {
  const { alerts } = alertsState.get();
  update({ ...alerts, calendar: { ...alerts.calendar, ...patch } });
}

export const alertSymbols = (alerts: DeviceAlerts): string[] => [...new Set(alerts.prices.filter((alert) => alert.isEnabled && alert.triggeredAt === null).map((alert) => alert.symbol))];

export const alertTitle = (alert: Pick<PriceAlert, 'symbol' | 'condition' | 'price'>, price: string): string =>
  `${alert.symbol} ${alert.condition === 'crosses' ? 'crosses' : alert.condition} ${price}`;

// While the app is open it checks its own quotes too, so an alert fires on screen at once even
// without push; the server checks the same alerts when the app is closed.
function check(quotes: Readonly<Record<string, Quote>>): void {
  const { alerts, fired } = alertsState.get();
  const met: PriceAlert[] = [];
  for (const alert of alerts.prices) {
    const quote = quotes[alert.symbol];
    if (!quote) continue;
    if (isAlertMet(alert, lastBids.get(alert.symbol), quote.bid)) met.push(alert);
  }
  for (const [symbol, quote] of Object.entries(quotes)) lastBids.set(symbol, quote.bid);
  if (!met.length) return;
  const now = Date.now();
  const ids = new Set(met.map((alert) => alert.id));
  const digitsOf = (symbol: string) => feed.market(symbol)?.digits ?? 5;
  update({ ...alerts, prices: alerts.prices.map((alert) => ids.has(alert.id) && alert.isOnce ? { ...alert, triggeredAt: now } : alert) });
  alertsState.set({ fired: [...fired, ...met.map((alert) => ({ id: alert.id, title: alertTitle(alert, formatPrice(alert.price, digitsOf(alert.symbol))), time: now }))] });
}

export function dismissFired(id: string): void {
  alertsState.set((state) => ({ fired: state.fired.filter((alert) => alert.id !== id) }));
}

export function clearFired(): void {
  if (alertsState.get().fired.length) alertsState.set({ fired: [] });
}

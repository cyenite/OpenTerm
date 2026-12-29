import { FeedDevice } from '../../src/lib/feed-device';
import { registerPush } from '../../src/lib/push-registration';
import type { PushRequest } from '../../src/lib/web-push';
import type { PushAnswer, PushStatus } from '../../src/lib/push-status';
import { Store } from '../../src/lib/store';
import { alertMessage, type AlertMessage } from '../../shared/alert-message';
import { emptyDeviceAlerts, isAlertMet, readDeviceAlerts, type AlertCondition, type CalendarAlertRule, type DeviceAlerts, type PriceAlert } from '../../shared/feed-alerts';
import { feedUrl } from './config';
import { feed, type Quote } from './feed';
import { isNativeApp } from './native';
import { devicePlatform, renewPush, requestPush, stopPush } from './push';

export type AlertSync = 'local' | 'syncing' | 'synced' | 'offline' | 'unsupported';

export interface AlertsState {
  readonly sync: AlertSync;
  readonly alerts: DeviceAlerts;
  readonly push: PushStatus;
  readonly fired: readonly FiredAlert[];
}

export interface FiredAlert extends AlertMessage {
  readonly id: string;
  readonly time: number;
}

const GRANT_KEY = 'openterm-charts.device';
const PUSH_KEY = 'openterm-charts.push';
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

export const alertsState = new Store<AlertsState>({ sync: 'local', alerts: readAlerts(), push: 'off', fired: [] });

alertsState.subscribe(() => localStorage.setItem(ALERTS_KEY, JSON.stringify(alertsState.get().alerts)));

const device = new FeedDevice(feedUrl, GRANT_KEY);
let saveTimer = 0;
let pollTimer = 0;
const lastBids = new Map<string, number>();

const hasAnyAlert = ({ prices, calendar }: DeviceAlerts) => calendar.isEnabled || prices.some((alert) => alert.isEnabled && alert.triggeredAt === null);

const isPushWanted = (): boolean => localStorage.getItem(PUSH_KEY) !== 'off';

let registering: Promise<unknown> = Promise.resolve();
// A first subscription can take a minute. Whatever was asked for since then counts, not its answer.
let turns = 0;

// The permission question comes at once, as a browser answers it only while a press is handled. The
// server is told in turn: two registrations side by side would make two devices.
const requestFor = (turn: number): PushRequest => ({ publicKey: device.pushKey, onAllowed: () => { if (turn === turns) alertsState.set({ push: 'starting' }); } });

async function register(canAsk: boolean): Promise<'kept' | 'unsupported' | 'overtaken'> {
  const turn = ++turns;
  const request = requestFor(turn);
  const asked: PushAnswer = isPushWanted() ? await requestPush(canAsk, request) : { status: 'off' };
  const registered = registering.then(async () => {
    if (turn !== turns) return 'overtaken';
    // A push service that cannot be reached now says nothing about the token the server has.
    if (asked.status === 'failed' && device.isKnown) {
      alertsState.set({ push: asked.status });
      return 'kept';
    }
    try {
      const { status, isKept } = await registerPush(device, devicePlatform(), asked, () => renewPush(request));
      alertsState.set({ push: isKept || status !== 'on' ? status : 'page' });
      return isKept ? 'kept' : 'unsupported';
    } catch (error) {
      alertsState.set({ push: asked.token ? 'failed' : asked.status });
      throw error;
    }
  });
  registering = registered.catch(() => undefined);
  return registered;
}

// The server is the record for what fired while the app was closed; everything else here was
// edited on this phone, so it is sent up and the server's copy comes back.
async function pull(): Promise<void> {
  const remote = await device.load();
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
  if (!device.isKnown) return;
  alertsState.set({ sync: 'syncing' });
  await device.save(alertsState.get().alerts);
  alertsState.set({ sync: 'synced' });
}

function fail(error: unknown): void {
  console.warn((error as Error).message);
  alertsState.set({ sync: 'offline' });
}

async function connect(canAsk: boolean): Promise<void> {
  try {
    const outcome = await register(canAsk);
    if (outcome === 'overtaken') return;
    if (outcome === 'unsupported') {
      alertsState.set({ sync: 'unsupported' });
      return;
    }
    await pull();
    window.clearInterval(pollTimer);
    pollTimer = window.setInterval(poll, POLL_MS);
  } catch (error) {
    fail(error);
  }
}

function poll(): void {
  if (alertsState.get().push === 'failed') void connect(false);
  else pull().catch(fail);
}

export async function startAlerts(): Promise<void> {
  feed.quotes.subscribe(() => check(feed.quotes.get().quotes));
  // A browser shows the question only after a press, so there it waits for the next alert.
  if (feedUrl) await connect(isNativeApp && hasAnyAlert(alertsState.get().alerts));
}

// Once refused or turned off here, only this switch asks again.
export async function setPush(isOn: boolean): Promise<void> {
  if (!feedUrl) throw new Error('This build has no feed server.');
  localStorage.setItem(PUSH_KEY, isOn ? 'on' : 'off');
  await connect(isOn);
  if (!isOn) await stopPush();
}

export async function sendTestPush(): Promise<void> {
  if (await device.sendTest()) return;
  await connect(false);
  if (!await device.sendTest()) throw new Error('Notifications could not be renewed. Turn them off and on.');
}

// The first alert is when the app asks for notifications, not its first launch.
let isAsking = false;

function askForPush(): void {
  const { push: status, sync } = alertsState.get();
  if (status !== 'off' || isAsking || !isPushWanted() || !device.isKnown || sync === 'unsupported') return;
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

// While the app is open it checks its own quotes too, so an alert fires on screen at once even
// without push; the server checks the same alerts when the app is closed.
function check(quotes: Readonly<Record<string, Quote>>): void {
  const { alerts, fired } = alertsState.get();
  const now = Date.now();
  const met: FiredAlert[] = [];
  for (const alert of alerts.prices) {
    const quote = quotes[alert.symbol];
    if (!quote) continue;
    const previous = lastBids.get(alert.symbol);
    if (!isAlertMet(alert, previous, quote.bid)) continue;
    const { id, note, price: level, symbol, condition } = alert;
    met.push({ id, time: now, ...alertMessage({ note, level, symbol, condition, previous, price: quote.bid, digits: feed.market(symbol)?.digits ?? 5, isAsk: false }) });
  }
  for (const [symbol, quote] of Object.entries(quotes)) lastBids.set(symbol, quote.bid);
  if (!met.length) return;
  const ids = new Set(met.map((alert) => alert.id));
  update({ ...alerts, prices: alerts.prices.map((alert) => ids.has(alert.id) && alert.isOnce ? { ...alert, triggeredAt: now } : alert) });
  alertsState.set({ fired: [...fired, ...met] });
}

export function dismissFired(id: string): void {
  alertsState.set((state) => ({ fired: state.fired.filter((alert) => alert.id !== id) }));
}

export function clearFired(): void {
  if (alertsState.get().fired.length) alertsState.set({ fired: [] });
}

import { emptyDeviceAlerts, type PriceAlert as FeedAlert } from '../../shared/feed-alerts';
import { alertOptions } from './alert-options';
import { pushedAlerts, withFired } from './alert-push-model';
import { FeedDevice } from './feed-device';
import { alertText, priceAlerts, updateAlerts } from './price-alerts';
import { registerPush, type PushRegistration } from './push-registration';
import type { PushAnswer, PushStatus } from './push-status';
import { log } from './session';
import { Store } from './store';
import { renewWebPush, requestWebPush, stopWebPush, type PushRequest } from './web-push';

// Alerts of the full web layout with its page closed: the feed server gets a copy, checks it and
// sends the push. The page stays the record and checks its own quotes too. The desktop app never
// starts this.

const GRANT_KEY = 'openterm.push-device.v1';
const SAVE_DELAY_MS = 600;
const POLL_MS = 60_000;

export const alertPush = new Store<{ readonly status: PushStatus }>({ status: 'off' });

let sent: string | null = null;
let device: FeedDevice | null = null;
let saveTimer = 0;
// Until the server's copy has been read, saving over it could lose what fired while the page was closed.
let isInStep = false;
let connecting: Promise<void> = Promise.resolve();
// A first subscription can take a minute. Whatever was asked for since then counts, not its answer.
let turns = 0;

function markFired(remote: readonly FeedAlert[]): void {
  const { alerts } = priceAlerts.get();
  const next = withFired(alerts, remote);
  if (next === alerts) return;
  next.forEach((alert, index) => { if (alert !== alerts[index]) log(`${alertText(alert)} reached.`, 'Alerts'); });
  updateAlerts([...next]);
}

const wanted = (): readonly FeedAlert[] => alertPush.get().status === 'on' ? pushedAlerts(priceAlerts.get().alerts) : [];
const payloadOf = (): string => JSON.stringify(wanted());

async function save(): Promise<void> {
  if (!device?.isKnown || !isInStep || alertPush.get().status === 'starting') return;
  const prices = wanted();
  const payload = JSON.stringify(prices);
  if (payload === sent) return;
  const kept = await device.save({ ...emptyDeviceAlerts, prices });
  sent = payload;
  markFired(kept.prices);
}

// Read before saving: the server's copy says what fired while the page was closed.
async function exchange(device: FeedDevice): Promise<void> {
  markFired((await device.load()).prices);
  isInStep = true;
  await save();
}

// Marks push as failed only when the server is missing an alert; a missed look at it changes nothing.
function fail(error: unknown): void {
  console.warn((error as Error).message);
  if (alertPush.get().status === 'on' && sent !== payloadOf()) alertPush.set({ status: 'failed' });
}

const requestFor = (device: FeedDevice, turn: number): PushRequest => ({ publicKey: device.pushKey, onAllowed: () => { if (turn === turns) alertPush.set({ status: 'starting' }); } });

async function connect(device: FeedDevice, answer: PushAnswer, turn: number): Promise<void> {
  if (turn !== turns) return;
  isInStep = false;
  // A push service that cannot be reached now says nothing about the token the server has.
  if (answer.status === 'failed' || (!answer.token && !device.isKnown)) {
    alertPush.set({ status: answer.status });
    return;
  }
  let registered: PushRegistration;
  try {
    registered = await registerPush(device, 'web', answer, () => renewWebPush(requestFor(device, turn)));
  } catch (error) {
    console.warn((error as Error).message);
    alertPush.set({ status: answer.token ? 'failed' : answer.status });
    return;
  }
  alertPush.set({ status: registered.isKept || registered.status !== 'on' ? registered.status : 'page' });
  if (!registered.isKept) return;
  sent = null;
  try {
    if (registered.token) await exchange(device);
    else {
      isInStep = true;
      await save();
    }
  } catch (error) {
    fail(error);
  }
}

// The browser is asked at once, as it answers only while a press is handled. The server is told in
// turn: two registrations side by side would make two devices.
async function reconnect(canAsk: boolean): Promise<void> {
  const target = device;
  if (!target) return;
  const turn = ++turns;
  const answer: PushAnswer = alertOptions.get().isNotificationOn ? await requestWebPush(canAsk, requestFor(target, turn)) : { status: 'off' };
  connecting = connecting.then(() => connect(target, answer, turn));
  await connecting;
}

function poll(): void {
  const { status } = alertPush.get();
  if (status === 'failed') void reconnect(false);
  else if (device && status === 'on' && payloadOf() !== '[]') exchange(device).catch(fail);
}

export function startAlertPush(feedUrl: string | undefined): void {
  if (!feedUrl) {
    alertPush.set({ status: 'Notification' in window && Notification.permission === 'granted' ? 'page' : 'off' });
    return;
  }
  device = new FeedDevice(feedUrl, GRANT_KEY);
  priceAlerts.subscribe(() => {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => void save().catch(fail), SAVE_DELAY_MS);
  });
  void reconnect(false);
  window.setInterval(poll, POLL_MS);
}

export async function setAlertPush(isOn: boolean): Promise<void> {
  alertOptions.set({ isNotificationOn: isOn });
  await reconnect(isOn);
  if (!isOn) await stopWebPush();
}

// The first alert is when the browser asks, not the first visit.
export function askForAlertPush(): void {
  if (alertOptions.get().isNotificationOn && alertPush.get().status === 'off') void reconnect(true);
}

export async function sendTestPush(): Promise<void> {
  if (!device) throw new Error('This build has no feed server');
  if (await device.sendTest()) return;
  await reconnect(false);
  if (!await device.sendTest()) throw new Error('Notifications could not be renewed. Turn them off and on.');
}

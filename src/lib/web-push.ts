import { readPushTarget, webPushToken, type PushTarget } from '../../shared/feed-alerts';
import type { PushAnswer } from './push-status';

// Push in a browser, for both web layouts. Each has its own service worker, and so its own
// subscription. What the worker does with a push is in src/web/push-worker.js.

export interface PushRequest {
  // Permission is there, and the rest takes a moment.
  readonly onAllowed: () => void;
  readonly publicKey: () => Promise<string | null>;
}

type Registering = Promise<ServiceWorkerRegistration | undefined>;

const OPENED_HASH = '#push=';
const SUBSCRIBE_TIMEOUT_MS = 120_000;

let worker: Registering | null = null;

export function setPushWorker(registering: Registering | null): void {
  worker = registering;
}

const bytesOf = (key: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));

function isSameKey(left: ArrayBuffer | null, right: Uint8Array): boolean {
  if (left?.byteLength !== right.length) return false;
  return new Uint8Array(left).every((byte, index) => byte === right[index]);
}

// Chrome refuses to subscribe before the worker is active, which on a first visit takes a moment.
async function activeWorker(): Promise<ServiceWorkerRegistration> {
  const registration = await worker;
  if (!registration) throw new Error('The service worker is not running');
  if (registration.active) return registration;
  const starting = registration.installing ?? registration.waiting;
  await new Promise<void>((resolve, reject) => {
    const follow = () => {
      if (starting?.state === 'activated') resolve();
      if (!starting || starting.state === 'redundant') reject(new Error('The service worker could not start'));
    };
    starting?.addEventListener('statechange', follow);
    follow();
  });
  return registration;
}

// Chrome waits for Google's push service without a limit: seconds as a rule, but around half a minute
// the first time in a new browser. Given up here, it is tried again with the next poll.
function inTime<T>(work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('The push service did not answer')), SUBSCRIBE_TIMEOUT_MS);
    work.then(resolve, reject).finally(() => window.clearTimeout(timer));
  });
}

function tokenOf(subscription: PushSubscription): string {
  const { endpoint, keys } = subscription.toJSON();
  return webPushToken({ endpoint: endpoint!, keys: { auth: keys!.auth, p256dh: keys!.p256dh } });
}

// A subscription made for another key (the server's was replaced) can never be sent to again.
async function subscribe(publicKey: string): Promise<string> {
  const { pushManager } = await activeWorker();
  const key = bytesOf(publicKey);
  const current = await pushManager.getSubscription();
  if (current && isSameKey(current.options.applicationServerKey, key)) return tokenOf(current);
  await current?.unsubscribe();
  return tokenOf(await inTime(pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })));
}

// iOS and iPadOS give notifications to sites on the Home Screen only. An iPad calls itself a Mac.
const isAppleTouch = () => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches;

// `publicKey` asks the server for its key; null when it has none. Browsers show the permission
// question only while the person is pressing something, so nothing may be awaited before it.
export async function requestWebPush(canAsk: boolean, { publicKey, onAllowed }: PushRequest): Promise<PushAnswer> {
  if (!('Notification' in window)) return { status: isAppleTouch() && !isInstalled() ? 'install' : 'unsupported' };
  const permission = canAsk ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') return { status: permission === 'denied' ? 'blocked' : 'off' };
  if (!worker || !('PushManager' in window)) return { status: 'page' };
  onAllowed();
  try {
    const key = await publicKey();
    return key ? { status: 'on', token: await subscribe(key) } : { status: 'page' };
  } catch (error) {
    console.warn(`Push could not be set up: ${(error as Error).message}`);
    return { status: 'failed' };
  }
}

// For a subscription the push service has ended: the browser would keep handing out the old one.
export async function renewWebPush(request: PushRequest): Promise<PushAnswer> {
  await stopWebPush();
  return requestWebPush(false, request);
}

export async function stopWebPush(): Promise<void> {
  const subscription = await (await worker)?.pushManager?.getSubscription();
  await subscription?.unsubscribe();
}

// Shown by the worker where there is one: Chrome on Android refuses a page's own notifications. The
// server's push for the same alert has the same tag, so it replaces this one.
export async function showNotice(title: string, body: string, tag?: string): Promise<void> {
  if (!('Notification' in window)) throw new Error('This browser has no notifications.');
  if (Notification.permission !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in the browser.');
  const registration = await worker;
  const options = { body, tag, requireInteraction: true };
  if (registration?.active) return registration.showNotification(title, { ...options, icon: 'icons/icon-192.png', data: { kind: 'price' } });
  const notice = new Notification(title, options);
  notice.onclick = () => { window.focus(); notice.close(); };
}

function takeOpenedHash(): PushTarget | undefined {
  const { hash, pathname, search } = window.location;
  if (!hash.startsWith(OPENED_HASH)) return undefined;
  history.replaceState(history.state, '', `${pathname}${search}`);
  try { return readPushTarget(JSON.parse(decodeURIComponent(hash.slice(OPENED_HASH.length)))); }
  catch { return undefined; }
}

// A tap on a notification: the worker tells an open page, and opens a closed one with it in the
// address.
export function onWebPushOpened(listener: (target: PushTarget) => void): () => void {
  if (!('serviceWorker' in navigator)) return () => undefined;
  const receive = (event: MessageEvent) => {
    const message = event.data as { type?: unknown; data?: unknown } | null;
    const target = message?.type === 'push-opened' ? readPushTarget(message.data) : undefined;
    if (target) listener(target);
  };
  navigator.serviceWorker.addEventListener('message', receive);
  const opened = takeOpenedHash();
  if (opened) listener(opened);
  return () => navigator.serviceWorker.removeEventListener('message', receive);
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./push-worker.js', import.meta.url), 'utf8');

interface Shown {
  readonly title: string;
  readonly options: { tag: string; body: string; data: unknown; renotify: boolean; requireInteraction: boolean };
}

function worker(scope: string, windows: readonly string[] = [], shownAt: number | null = null) {
  const handlers = new Map<string, (event: unknown) => void>();
  const shown: Shown[] = [];
  const opened: string[] = [];
  const told: { url: string; message: unknown }[] = [];
  const self = {
    addEventListener: (type: string, handler: (event: unknown) => void) => handlers.set(type, handler),
    registration: {
      scope,
      getNotifications: async () => shownAt === null ? [] : [{ timestamp: shownAt }],
      showNotification: async (title: string, options: Shown['options']) => { shown.push({ title, options }); },
    },
    clients: {
      matchAll: async () => windows.map((url) => ({ url, focus: async () => undefined, postMessage: (message: unknown) => told.push({ url, message }) })),
      openWindow: async (url: string) => { opened.push(url); },
    },
  };
  runInNewContext(source, { self, Date, JSON, encodeURIComponent });
  const send = async (type: string, event: object) => {
    let work: Promise<unknown> = Promise.resolve();
    handlers.get(type)!({ ...event, waitUntil: (promise: Promise<unknown>) => { work = promise; } });
    await work;
  };
  const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  return {
    shown, opened,
    told: () => plain(told),
    push: (json: () => unknown) => send('push', { data: { json } }),
    click: (data: unknown) => send('notificationclick', { notification: { data, close: () => undefined } }),
  };
}

const alert = { title: 'EURUSD above 1.08500', body: 'Bid 1.08510', data: { kind: 'price', symbol: 'EURUSD', alertId: 'one' } };

test('a push is shown under its alert\'s tag, and only sounds again when the alert fires again later', async () => {
  const first = worker('https://charts.example/');
  await first.push(() => alert);
  const { title, options } = first.shown[0];
  assert.deepEqual([title, options.tag, options.body, options.renotify, options.requireInteraction], [alert.title, 'one', alert.body, true, true]);
  const justShown = worker('https://charts.example/', [], Date.now() - 1_000);
  await justShown.push(() => alert);
  assert.equal(justShown.shown[0].options.renotify, false);
  const shownBefore = worker('https://charts.example/', [], Date.now() - 120_000);
  await shownBefore.push(() => alert);
  assert.equal(shownBefore.shown[0].options.renotify, true);
});

test('an unreadable push still shows something, or the browser would take push away', async () => {
  const each = worker('https://charts.example/');
  await each.push(() => { throw new SyntaxError('not JSON'); });
  await each.push(() => ({}));
  assert.deepEqual(each.shown.map(({ title }) => title), ['OpenTerm Charts', 'OpenTerm Charts']);
});

test('a tap goes to a window of its own layout, or opens one that knows what was tapped', async () => {
  const site = 'https://charts.example/';
  const windows = [`${site}m/`, site];
  const full = worker(site, windows);
  await full.click(alert.data);
  const phone = worker(`${site}m/`, windows);
  await phone.click(alert.data);
  assert.deepEqual([full.told()[0].url, phone.told()[0].url], [site, `${site}m/`]);
  assert.deepEqual(full.told()[0].message, { type: 'push-opened', data: alert.data });
  const closed = worker(site, [`${site}m/`]);
  await closed.click(alert.data);
  assert.deepEqual(JSON.parse(decodeURIComponent(new URL(closed.opened[0]).hash.slice('#push='.length))), alert.data);
});

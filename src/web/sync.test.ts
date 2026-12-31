import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { SyncService } from '../../electron/sync-service';
import type { SyncView } from '../../shared/sync';
import { WebSync, type WebSyncOptions } from './sync';

const google = { states: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }, backUrl: () => '', open: () => undefined, listen: () => undefined };
const options = { accountUrl: undefined, appVersion: '1', google } as WebSyncOptions;

type Grant = (lock: object | null) => unknown;

// One browser's lock, as the Web Locks API gives it out: to one tab at a time, in the order asked.
function browserLock() {
  const queue: Grant[] = [];
  let isHeld = false;
  const next = () => {
    const grant = isHeld ? undefined : queue.shift();
    if (!grant) return;
    isHeld = true;
    void Promise.resolve(grant({})).finally(() => { isHeld = false; next(); });
  };
  return {
    request: async (_name: string, given: Grant | { readonly ifAvailable: boolean }, grant?: Grant) => {
      if (grant && isHeld) return grant(null);
      queue.push(grant ?? given as Grant);
      return next();
    },
  };
}

function openBrowser(t: TestContext, handOver: () => Promise<boolean>, group = () => '') {
  const saved = new Map(['navigator', 'window', 'document', 'localStorage'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const tabs: WebSync[] = [];
  let current = 0;
  let focused = 0;
  const put = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true });
  const init = t.mock.method(SyncService.prototype, 'init', () => new Promise<void>((resolve) => setTimeout(resolve, 60)));
  const stored = new Map<string, string>();
  const reloaded: number[] = [];
  const watchers: ((event: { readonly key: string }) => void)[] = [];
  const oldGroup = Object.getOwnPropertyDescriptor(SyncService.prototype, 'group')!;
  Object.defineProperty(SyncService.prototype, 'group', { get: group, configurable: true });
  put('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); setTimeout(() => watchers.forEach((watch) => watch({ key }))); } });
  t.mock.method(SyncService.prototype, 'handOver', handOver);
  t.mock.method(SyncService.prototype, 'view', () => ({ phase: 'on' }) as SyncView);
  put('navigator', { locks: browserLock(), userAgent: 'test' });
  put('window', { addEventListener: (type: string, listener: (event: { readonly key: string }) => void) => { if (type === 'storage') watchers.push(listener); } });
  put('document', { visibilityState: 'visible', addEventListener: () => undefined, hasFocus: () => current === focused });
  // Each tab asks whether it has the focus, and one process has only one document to answer.
  const as = <R>(tab: number, run: () => R): R => { current = tab; return run(); };
  t.after(() => {
    Object.defineProperty(SyncService.prototype, 'group', oldGroup);
    for (const tab of tabs) (tab as unknown as { channel: BroadcastChannel }).channel.close();
    for (const [name, descriptor] of saved) if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name);
  });
  return {
    open: () => as(tabs.length, () => { const tab = tabs.length; tabs.push(new WebSync({ ...options, reload: () => reloaded.push(tab) })); return tab; }),
    init,
    reloaded,
    focus: (tab: number) => { focused = tab; },
    ask: (tab: number) => as(tab, () => (tabs[tab] as unknown as { askForTurn: () => void }).askForTurn()),
    answer: (tab: number) => { current = tab; },
    isSyncing: async (tab: number) => (await tabs[tab].request('sync.view', {})).phase === 'on',
  };
}

const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

test('a tab that asked while the other was still starting gets its turn by asking again', async (t) => {
  t.mock.method(globalThis, 'setInterval', () => 0);
  const browser = openBrowser(t, async () => true);
  const [first, second] = [browser.open(), browser.open()];
  browser.focus(second);
  browser.ask(second);
  browser.answer(first);
  await settle();
  assert.deepEqual([await browser.isSyncing(first), await browser.isSyncing(second)], [true, false]);
  browser.ask(second);
  browser.answer(first);
  await settle();
  assert.deepEqual([await browser.isSyncing(first), await browser.isSyncing(second)], [false, true]);
});

test('a tab that cannot record its edits keeps syncing, and hands over once it can', async (t) => {
  t.mock.method(globalThis, 'setInterval', () => 0);
  let canRecord = false;
  const browser = openBrowser(t, async () => canRecord);
  const [first, second] = [browser.open(), browser.open()];
  await settle();
  browser.focus(second);
  for (const isSecondSyncing of [false, true]) {
    browser.ask(second);
    browser.answer(first);
    await settle();
    assert.deepEqual([await browser.isSyncing(first), await browser.isSyncing(second)], [!isSecondSyncing, isSecondSyncing]);
    canRecord = true;
  }
});

test('a tab whose stores came from another account loads again instead of syncing them to this one', async (t) => {
  t.mock.method(globalThis, 'setInterval', () => 0);
  let group = 'ada';
  const browser = openBrowser(t, async () => true, () => group);
  const first = browser.open();
  await settle();
  const second = browser.open();
  await settle();
  browser.focus(second);
  browser.ask(second);
  browser.answer(first);
  await settle();
  assert.deepEqual([await browser.isSyncing(second), browser.reloaded], [true, []]);
  group = 'grace';
  browser.focus(first);
  browser.ask(first);
  browser.answer(second);
  await settle();
  assert.deepEqual([await browser.isSyncing(first), await browser.isSyncing(second)], [false, false]);
  assert.deepEqual(new Set(browser.reloaded), new Set([first]));
});

test('a tab that cannot start syncing waits and tries again', async (t) => {
  t.mock.method(globalThis, 'setInterval', () => 0);
  t.mock.method(console, 'warn', () => undefined);
  const browser = openBrowser(t, async () => true);
  const [first, second] = [browser.open(), browser.open()];
  await settle();
  browser.init.mock.mockImplementationOnce(async () => { throw new Error('storage is locked'); });
  browser.focus(second);
  browser.ask(second);
  browser.answer(first);
  await settle();
  browser.answer(second);
  assert.equal(await browser.isSyncing(second), false);
  // The first tab took the lock again meanwhile, and gives it up when asked.
  await settle(2100);
  browser.ask(second);
  browser.answer(first);
  await settle();
  assert.equal(await browser.isSyncing(second), true);
});

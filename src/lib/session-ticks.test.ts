import assert from 'node:assert/strict';
import test from 'node:test';
import type { TerminalApi, Tick } from '../../shared/protocol';
import type { PriceAlert } from './price-alerts-model';

type Listener = (data: unknown) => void;

let frame: (() => void) | null = null;
let replyToSubscribe: (() => void) | null = null;
const stored = new Map<string, string>();
const listeners = new Map<string, Listener[]>();
const fake = {
  platform: 'linux',
  link: async () => ({ url: '', state: 'open' }),
  on: (event: string, listener: Listener) => {
    listeners.set(event, [...listeners.get(event) ?? [], listener]);
    return () => undefined;
  },
  request: async (method: string) => method === 'ticks.subscribe'
    ? new Promise((resolve) => { replyToSubscribe = () => resolve([tickOf('EURUSD', 9, 9)]); })
    : method === 'terminal.status' ? { mode: 'mt5-web', isConnected: true } : method === 'trade.snapshot' ? { account: null, orders: [], positions: [] } : [],
} as unknown as TerminalApi;

function tickOf(symbol: string, bid: number, time: number): Tick {
  return { symbol, bid, time, ask: bid + 1, last: 0, volume: 0 };
}

function define(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, { configurable: true, value });
}

define('window', { terminal: fake });
define('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
define('requestAnimationFrame', (run: () => void) => { frame = run; return 1; });
define('cancelAnimationFrame', () => { frame = null; });

// The module reads window.terminal when it loads, so it is imported after the fake is in place.
const loaded = Promise.all([import('./session'), import('./price-alerts'), import('./alert-commands')]).then(([session, alerts, commands]) => {
  session.startSession();
  return { ...session, ...alerts, ...commands };
});

function emit(event: string, data: unknown): void {
  for (const listener of listeners.get(event) ?? []) listener(data);
}

const paint = () => frame?.();
const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function started() {
  const module = await loaded;
  await wait(0);
  emit('accountChanged', { id: null });
  return module;
}

test('the ticks of one frame reach the store together, with the newest of each symbol', async () => {
  const { session } = await started();
  let updates = 0;
  const off = session.subscribe(() => { updates++; });
  emit('tick', tickOf('EURUSD', 1, 1));
  emit('tick', tickOf('GBPUSD', 5, 1));
  emit('tick', tickOf('EURUSD', 2, 2));
  assert.equal(updates, 0);
  paint();
  off();
  assert.equal(updates, 1);
  assert.equal(session.get().ticks.EURUSD.bid, 2);
  assert.equal(session.get().ticks.GBPUSD.bid, 5);
});

test('a direction is the last move inside the frame, as if every tick had been stored', async () => {
  const { session } = await started();
  emit('tick', tickOf('EURUSD', 2, 1));
  paint();
  assert.equal(session.get().directions.EURUSD, 'flat');
  for (const [index, bid] of [3, 2].entries()) emit('tick', tickOf('EURUSD', bid, index + 2));
  paint();
  assert.equal(session.get().directions.EURUSD, 'down');
  emit('tick', tickOf('EURUSD', 2, 4));
  paint();
  assert.equal(session.get().directions.EURUSD, 'down');
});

test('an alert sees a price that lasted less than a frame, and quotes the price it fired on', async () => {
  const { session, priceAlerts, onAlertsFired, quoteOf } = await started();
  emit('accountChanged', { id: 'demo' });
  const alert: PriceAlert = { id: 'spike', profileId: 'demo', symbol: 'EURUSD', condition: 'bidAbove', price: 10, createdAt: 0, triggeredAt: null, isEnabled: true };
  priceAlerts.set({ alerts: [alert] });
  let quote: number | undefined;
  const off = onAlertsFired(() => { quote = quoteOf('EURUSD')?.bid; });
  for (const [index, bid] of [4, 11, 4].entries()) emit('tick', tickOf('EURUSD', bid, index));
  paint();
  off();
  assert.equal(quote, 11);
  const { firedMessage } = await import('./alert-messages');
  const { title, body } = firedMessage(priceAlerts.get().alerts[0]);
  assert.match(title, /^EURUSD Crossing Up 10/);
  assert.match(body, /^Price is now 11/);
  assert.notEqual(priceAlerts.get().alerts[0].triggeredAt, null);
  assert.equal(session.get().ticks.EURUSD.bid, 4);
});

test('ticks are stored without a frame while the window paints nothing', async () => {
  const { session } = await started();
  emit('tick', tickOf('EURUSD', 1, 1));
  frame = null;
  await wait(150);
  assert.equal(session.get().ticks.EURUSD.bid, 1);
});

test('a throttled timer does not hold ticks back while more keep coming', async (context) => {
  const { session } = await started();
  context.mock.timers.enable({ apis: ['setTimeout'] });
  emit('tick', tickOf('EURUSD', 1, 1));
  const start = performance.now();
  while (performance.now() - start < 120);
  emit('tick', tickOf('EURUSD', 2, 2));
  assert.equal(session.get().ticks.EURUSD.bid, 2);
});

test('a read that cannot wait for the frame gets the newest price', async () => {
  const { session, flushTicks } = await started();
  emit('tick', tickOf('EURUSD', 1, 1));
  flushTicks();
  assert.equal(session.get().ticks.EURUSD.bid, 1);
  assert.equal(frame, null);
});

test('ticks still waiting when the account changes are dropped', async () => {
  const { session } = await started();
  emit('tick', tickOf('EURUSD', 1, 1));
  emit('accountChanged', { id: null });
  paint();
  await wait(150);
  assert.deepEqual(session.get().ticks, {});
  assert.deepEqual(session.get().directions, {});
});

test('a waiting tick does not replace the newer quote of a subscription answered after it', async () => {
  const { session, requireSymbols } = await started();
  session.set({ link: { url: '', state: 'open' } });
  const work = requireSymbols(['EURUSD']);
  emit('tick', tickOf('EURUSD', 1, 1));
  replyToSubscribe!();
  await work;
  paint();
  assert.equal(session.get().ticks.EURUSD.bid, 9);
});

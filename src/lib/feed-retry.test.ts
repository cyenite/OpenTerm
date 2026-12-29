import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FeedListing, FeedSymbol } from '../../shared/feeds';
import type { TerminalApi } from '../../shared/protocol';

const market = (name: string): FeedSymbol => ({ name, path: name, digits: 5, description: name });
const euro = market('OPENTERM:EURUSD');
const bitcoin = market('HYPERLIQUID:BTC');

const requests: string[] = [];
const answers: Record<string, () => Promise<unknown>> = {};
const terminal = {
  on: () => () => undefined,
  link: async () => ({ url: '', state: 'idle' }),
  platform: 'linux',
  request: (method: string) => {
    requests.push(method);
    return answers[method]?.() ?? Promise.resolve(null);
  },
} as unknown as TerminalApi;
const storage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
Object.defineProperty(globalThis, 'window', { configurable: true, value: { terminal, automation: terminal, journaling: terminal, localStorage: storage } });

const listing = (symbols: FeedSymbol[], problems: string[] = []) => async (): Promise<FeedListing> => ({ symbols, problems });
const count = (method: string) => requests.filter((request) => request === method).length;
const settled = () => new Promise((resolve) => setImmediate(resolve));

test('a feed that could not be reached is asked again until every market is listed', async (t) => {
  const { feedSymbols, loadFeedSymbols } = await import('./feed-symbols');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  answers['feeds.symbols'] = async () => { throw new Error('fetch failed'); };
  await loadFeedSymbols();
  assert.equal(feedSymbols.get().isLoaded, false);
  assert.equal(feedSymbols.get().loadError, 'fetch failed');

  answers['feeds.symbols'] = listing([bitcoin], ['OpenTerm Feed: fetch failed']);
  t.mock.timers.tick(2_000);
  await settled();
  const partial = feedSymbols.get();
  assert.equal(partial.isLoaded, false);
  assert.ok(partial.symbols[bitcoin.name]);

  answers['feeds.symbols'] = listing([], ['fetch failed']);
  t.mock.timers.tick(4_000);
  await settled();
  assert.equal(feedSymbols.get().symbols, partial.symbols);

  answers['feeds.symbols'] = listing([euro, bitcoin]);
  t.mock.timers.tick(8_000);
  await settled();
  assert.equal(feedSymbols.get().isLoaded, true);
  assert.equal(feedSymbols.get().loadError, null);
  assert.ok(feedSymbols.get().symbols[euro.name]);

  const asked = count('feeds.symbols');
  t.mock.timers.tick(600_000);
  await loadFeedSymbols();
  assert.equal(count('feeds.symbols'), asked);
});

test('a chart tries again for a listed market, not for one the feed does not have', async () => {
  const { chartProvider } = await import('./feed-provider');
  const { feedSymbols } = await import('./feed-symbols');
  feedSymbols.set({ isLoaded: true, symbols: { [euro.name]: euro } });
  assert.equal(chartProvider.canRetry!(euro.name, '60'), true);
  assert.equal(chartProvider.canRetry!(euro.name, '1W'), false);
  assert.equal(chartProvider.canRetry!('OPENTERM:NOPE', '60'), false);
  assert.equal(chartProvider.canRetry!('EURUSD', '60'), false);
  feedSymbols.set({ isLoaded: false });
  assert.equal(chartProvider.canRetry!('OPENTERM:NOPE', '60'), true);
});

test('a chart that keeps failing says why once', async () => {
  const { chartProvider } = await import('./feed-provider');
  const { session } = await import('./session');
  const logged = () => session.get().journal.filter((entry) => entry.message.includes('history request failed')).length;
  const before = logged();
  const load = () => chartProvider.getBars(euro.name, '60', { limit: 10 });
  answers['feeds.bars'] = async () => { throw new Error('fetch failed'); };
  await assert.rejects(load);
  await assert.rejects(load);
  assert.equal(logged(), before + 1);
  answers['feeds.bars'] = async () => [];
  await load();
  answers['feeds.bars'] = async () => { throw new Error('fetch failed'); };
  await assert.rejects(load);
  assert.equal(logged(), before + 2);
});

test('live bars end only once they have started', async () => {
  const { chartProvider } = await import('./feed-provider');
  let start: () => void = () => undefined;
  answers['feeds.subscribe'] = () => new Promise((resolve) => { start = () => resolve(true); });
  const stop = chartProvider.subscribe!(euro.name, '60', () => undefined);
  stop();
  await settled();
  assert.equal(count('feeds.unsubscribe'), 0);
  start();
  await settled();
  assert.equal(count('feeds.unsubscribe'), 1);

  answers['feeds.subscribe'] = async () => { throw new Error('fetch failed'); };
  chartProvider.subscribe!(euro.name, '60', () => undefined)();
  await settled();
  assert.equal(count('feeds.unsubscribe'), 1);
});

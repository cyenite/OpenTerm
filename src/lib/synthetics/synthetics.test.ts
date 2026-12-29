import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FeedListing } from '../../../shared/feeds';
import type { Bar, SymbolSpec, TerminalApi } from '../../../shared/protocol';

type Listener = (data: unknown) => void;

const prices: Record<string, number> = { EURUSD: 1.0934, USDJPY: 159.556, GBPUSD: 1.3093, USDCAD: 1.42433, USDSEK: 10.25966, USDCHF: 0.83607 };
const requests: { method: string; params: { symbol?: string; symbols?: string[] } }[] = [];
const listeners = new Map<string, Set<Listener>>();
const stored = new Map<string, string>();
const now = Math.floor(Date.now() / 3_600_000) * 3_600;

const bars = (symbol: string, count: number, to?: number): Bar[] => Array.from({ length: count }, (_, index) => now - (count - 1 - index) * 3_600)
  .filter((time) => to === undefined || time < to)
  .map((time) => ({ time, open: prices[symbol], high: prices[symbol], low: prices[symbol], close: prices[symbol], volume: 1 }));

const answers: Record<string, (params: never) => unknown> = {
  'feeds.symbols': (): FeedListing => ({ problems: [], symbols: Object.keys(prices).map((name) => ({ digits: 5, name: `OPENTERM:${name}`, path: `OpenTerm Feed\\Forex\\${name}`, description: name })) }),
  'feeds.bars': ({ symbol, count, to }: { symbol: string; count: number; to?: number }) => bars(symbol.replace('OPENTERM:', ''), Math.min(count, 100), to),
  'feeds.watchQuotes': () => true,
  'accounts.list': () => [],
};

const terminal = {
  platform: 'linux',
  link: async () => ({ url: '', state: 'idle' }),
  on: (event: string, listener: Listener) => {
    listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    return () => listeners.get(event)?.delete(listener);
  },
  request: async (method: string, params: never) => {
    requests.push({ method, params });
    return answers[method]?.(params) ?? null;
  },
} as unknown as TerminalApi;
const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); }, removeItem: (key: string) => { stored.delete(key); } };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
Object.defineProperty(globalThis, 'window', { configurable: true, value: { terminal, automation: terminal, journaling: terminal, localStorage: storage } });

const emit = (event: string, data: unknown) => listeners.get(event)?.forEach((listener) => listener(data));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const loaded = (async () => {
  const [feedSymbols, provider, definitions, plans, quotes, session, alerts, watchlists, problems, match, feeds, watchlistModel] = await Promise.all([
    import('../feed-symbols'), import('../feed-provider'), import('./definitions'), import('./plans'), import('./quotes'), import('../session'),
    import('../price-alerts'), import('../watchlists'), import('./provider'), import('../../../shared/symbol-match'), import('../../../shared/feeds'), import('../watchlist-model'),
  ]);
  feedSymbols.startFeedQuotes();
  definitions.startSyntheticDefinitions();
  plans.startSyntheticPlans();
  quotes.startSyntheticQuotes();
  session.session.set({ hasListedAccounts: true });
  return { ...feedSymbols, ...provider, ...definitions, ...plans, ...session, ...alerts, ...watchlists, ...problems, ...match, ...feeds, ...watchlistModel };
})();

const sendQuotes = (time: number, changed: Record<string, number> = {}) => {
  for (const [name, price] of Object.entries({ ...prices, ...changed })) emit('feedQuote', { symbol: `OPENTERM:${name}`, bid: price, ask: price + 0.0001, time });
};

test('DXY charts from the feed\'s pairs with no account, and its name never reaches a server', async () => {
  const { chartProvider } = await loaded;
  const history = await chartProvider.getBars('SYNTHETIC:DXY', '60', { limit: 50 });
  assert.equal(history.length, 50);
  assert.ok(Math.abs(history.at(-1)!.close - 104.04) < 0.01, `closed at ${history.at(-1)!.close}`);
  assert.equal(history.at(-1)!.time, now * 1000);
  assert.ok(requests.every(({ params }) => !JSON.stringify(params ?? {}).includes('SYNTHETIC')));
});

test('a component tick moves the quote, the chart and an alert', async () => {
  const { chartProvider, feedSymbols, updateAlerts, priceAlerts, session } = await loaded;
  const seen: number[] = [];
  const stop = chartProvider.subscribeQuotes!('SYNTHETIC:DXY', (price) => seen.push(price));
  const watched = requests.filter(({ method }) => method === 'feeds.watchQuotes').at(-1)!.params.symbols!;
  assert.deepEqual([...watched].sort(), Object.keys(prices).map((name) => `OPENTERM:${name}`).sort());
  session.set({ profileId: 'demo' });
  updateAlerts([{ id: 'a', symbol: 'SYNTHETIC:DXY', profileId: 'demo', condition: 'bidAbove', price: 105, createdAt: Date.now() - 1, triggeredAt: null, isEnabled: true }]);
  sendQuotes(Date.now());
  await wait(200);
  assert.ok(Math.abs(feedSymbols.get().quotes['SYNTHETIC:DXY'].bid - 104.04) < 0.01);
  assert.equal(priceAlerts.get().alerts[0].triggeredAt, null);
  sendQuotes(Date.now(), { EURUSD: 1.07 });
  await wait(200);
  assert.equal(seen.length, 2);
  assert.ok(seen[1] > 105);
  assert.ok(priceAlerts.get().alerts[0].triggeredAt);
  stop();
});

test('an alert on a data feed market is quoted off screen, fires without an account and is delivered once', async () => {
  const { updateAlerts, priceAlerts, session } = await loaded;
  const { onAlertsFired } = await import('../price-alerts');
  const fired: string[] = [];
  const stop = onAlertsFired((alerts) => fired.push(...alerts.map((alert) => alert.id)));
  session.set({ profileId: null });
  updateAlerts([{ id: 'feed', symbol: 'OPENTERM:AUDUSD', profileId: '', condition: 'bidBelow', price: 0.65, createdAt: Date.now(), triggeredAt: null, isEnabled: true }]);
  await wait(200);
  assert.ok(requests.filter(({ method }) => method === 'feeds.watchQuotes').at(-1)!.params.symbols!.includes('OPENTERM:AUDUSD'));
  emit('feedQuote', { symbol: 'OPENTERM:AUDUSD', bid: 0.66, ask: 0.6601, time: 0 });
  assert.deepEqual(fired, []);
  emit('feedQuote', { symbol: 'OPENTERM:AUDUSD', bid: 0.6499, ask: 0.65, time: 0 });
  emit('feedQuote', { symbol: 'OPENTERM:AUDUSD', bid: 0.6498, ask: 0.6499, time: 0 });
  assert.deepEqual(fired, ['feed']);
  assert.ok(priceAlerts.get().alerts[0].triggeredAt);
  updateAlerts([]);
  session.set({ profileId: 'demo' });
  stop();
});

test('a zone alert set with price inside fires only on the way back, once', async () => {
  const { updateAlerts, priceAlerts, session } = await loaded;
  const { alertText, onAlertsFired } = await import('../price-alerts');
  const fired: string[] = [];
  const stop = onAlertsFired((alerts) => fired.push(...alerts.map(alertText)));
  session.set({ profileId: null });
  updateAlerts([{ id: 'zone', symbol: 'OPENTERM:AUDUSD', profileId: '', condition: 'bidAbove', price: 0.66, createdAt: Date.now(), triggeredAt: null, isEnabled: true, zone: { low: 0.65, high: 0.66, label: '1H POI', drawingId: 'box', isInside: true } }]);
  const send = (bid: number) => emit('feedQuote', { symbol: 'OPENTERM:AUDUSD', bid, ask: bid + 0.0001, time: 0 });
  send(0.655);
  send(0.67);
  assert.deepEqual(fired, []);
  assert.equal(priceAlerts.get().alerts[0].zone?.isInside, false);
  send(0.659);
  send(0.658);
  assert.deepEqual(fired, ['AUDUSD: 1H POI 0.65 - 0.66']);
  updateAlerts([]);
  session.set({ profileId: 'demo' });
  stop();
});

test('prices from different sessions are not combined', async () => {
  const { chartProvider, feedSymbols } = await loaded;
  const stop = chartProvider.subscribeQuotes!('SYNTHETIC:DXY', () => undefined);
  await wait(150);
  const before = feedSymbols.get().quotes['SYNTHETIC:DXY'];
  emit('feedQuote', { symbol: 'OPENTERM:EURUSD', bid: 2, ask: 2, time: Date.now() + 2 * 3_600_000 });
  await wait(200);
  assert.deepEqual(feedSymbols.get().quotes['SYNTHETIC:DXY'], before);
  stop();
});

test('DXY in a watchlist is the computed index, unless the broker lists its own', async () => {
  const { resolverFor, instrumentKey, canTradeSymbol, syntheticFor } = await loaded;
  const listing = (...names: string[]) => Object.fromEntries(names.map((name) => [name, { name } as SymbolSpec]));
  assert.equal(resolverFor(listing('EURUSD'))('DXY'), 'SYNTHETIC:DXY');
  assert.equal(resolverFor(listing('EURUSD', 'USDX.c'))('DXY'), 'USDX.c');
  assert.equal(resolverFor({})('EURUSD'), null);
  assert.equal(instrumentKey('SYNTHETIC:DXY'), 'USDX');
  assert.equal(instrumentKey('DXY'), 'USDX');
  assert.equal(instrumentKey('SYNTHETIC:MINE'), 'SYNTHETIC:MINE');
  assert.equal(syntheticFor('SYNTHETIC:DXY'), null);
  assert.equal(canTradeSymbol('SYNTHETIC:DXY'), false);
});

test('a custom symbol is listed, charted, saved and removed', async () => {
  const { chartProvider, chartSymbols, dependentsOf, feedSymbols, removeSynthetics, saveSynthetic, syntheticProblem, syntheticProblems } = await loaded;
  saveSynthetic({ name: 'EURGBPX', formula: 'EURUSD / GBPUSD', digits: 5, description: 'Euro in pounds' });
  saveSynthetic({ name: 'TWICE', formula: 'EURGBPX * 2', digits: 5, description: '' });
  assert.equal(chartSymbols({}, feedSymbols.get().symbols)['SYNTHETIC:EURGBPX'].description, 'Euro in pounds');
  assert.equal((await chartProvider.getBars('SYNTHETIC:TWICE', '60', { limit: 5 })).at(-1)!.close, prices.EURUSD / prices.GBPUSD * 2);
  assert.deepEqual(dependentsOf('EURGBPX'), ['TWICE']);
  assert.equal(JSON.parse(stored.get('openterm.synthetics.v1')!).length, 2);
  removeSynthetics(['EURGBPX']);
  assert.equal(feedSymbols.get().symbols['SYNTHETIC:EURGBPX'], undefined);
  await assert.rejects(chartProvider.getBars('SYNTHETIC:TWICE', '60', { limit: 5 }), /EURGBPX is not offered by the OpenTerm Feed/);
  assert.match(syntheticProblem(syntheticProblems.get(), 'SYNTHETIC:TWICE', 'H1')!, /EURGBPX is not offered/);
});

test('seconds charts are refused by name', async () => {
  const { chartProvider } = await loaded;
  await assert.rejects(chartProvider.getBars('SYNTHETIC:DXY', '5s', { limit: 5 }), /DXY has no 5s timeframe/);
});

test('custom symbols sync as one record each', async () => {
  const [{ syncSources }, { customSynthetics }] = await Promise.all([import('../sync-sources'), import('./definitions')]);
  const { synthetic } = syncSources;
  const body = { digits: 3, formula: 'EURUSD * USDJPY', description: 'Euro in yen' };
  synthetic.validate(body, 'EURYEN');
  await synthetic.apply({ deletes: ['TWICE'], upserts: { EURYEN: body } });
  assert.deepEqual(customSynthetics.get().definitions, [{ name: 'EURYEN', ...body }]);
  assert.deepEqual(await synthetic.snapshot(), { EURYEN: body });
  for (const [value, name] of [[body, 'DXY'], [{ ...body, formula: 'EURUSD *' }, 'BAD'], ['text', 'BAD']] as const) assert.throws(() => synthetic.validate(value, name), /not readable/);
});

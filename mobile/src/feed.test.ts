import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FeedTick } from '../../shared/feed-chunks';
import type { Bar } from '../../shared/protocol';
import type { Market } from './markets';

const stored = new Map<string, string>();
const globals = { __FEED_URL__: '', __FEED_FILES_URL__: '', __HAS_PUSH__: false, __ACCOUNT_URL__: '', __APP_VERSION__: 'test' };
Object.assign(globalThis, globals, { requestAnimationFrame: (run: () => void) => setTimeout(run, 0) });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); } } });

const prices: Record<string, number> = { EURUSD: 1.0934, USDJPY: 159.556, GBPUSD: 1.3093, USDCAD: 1.42433, USDSEK: 10.25966, USDCHF: 0.83607, XAUUSD: 4000 };
const seconds: Record<string, number> = { M1: 60, M5: 300, M15: 900, H1: 3_600, D1: 86_400 };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Subscription { readonly symbols: readonly string[]; readonly listener: (tick: FeedTick) => void }

// A feed whose markets stand still at `prices` until a tick says otherwise.
function fakeClient(names = Object.keys(prices)) {
  const subscriptions = new Set<Subscription>();
  const asked: string[] = [];
  const held = new Map<string, Promise<void>>();
  const barsOf = (symbol: string, period: string, from: number, to: number): Bar[] => {
    const step = seconds[period];
    const price = prices[symbol];
    const first = Math.ceil(from / step) * step;
    return Array.from({ length: Math.max(0, Math.ceil((to - first) / step)) }, (_, index) => ({ time: first + index * step, open: price, high: price, low: price, close: price, volume: 1 }));
  };
  return {
    asked,
    held,
    symbols: async () => names.map((name) => ({ name, digits: 5, category: '', description: `${name} market` })),
    bars: async (symbol: string, period: string, from: number, to: number) => barsOf(symbol, period, from, to),
    latest: async (symbol: string, period: string, count: number, before?: number) => {
      asked.push(symbol);
      await held.get(period);
      const end = Math.floor((before ?? Date.now() / 1000) / seconds[period]) * seconds[period];
      return barsOf(symbol, period, end - count * seconds[period], end);
    },
    subscribe: (symbols: readonly string[], listener: Subscription['listener']) => {
      const subscription = { symbols, listener };
      subscriptions.add(subscription);
      return () => { subscriptions.delete(subscription); };
    },
    subscribed: () => [...subscriptions].flatMap(({ symbols }) => symbols),
    tick: (symbol: string, bid = prices[symbol], time = Date.now()) => {
      const minute = Math.floor(time / 60_000) * 60;
      for (const { symbols, listener } of subscriptions) if (symbols.includes(symbol)) listener({ symbol, bid, ask: bid, time, bar: { time: minute, open: bid, high: bid, low: bid, close: bid, volume: 1 } } as FeedTick);
    },
  };
}

async function opened(names?: string[]) {
  const [{ MobileFeed, syntheticProblemOf, syntheticStamp }, { synthetics, syntheticSource, forgetSynthetics }] = await Promise.all([import('./feed'), import('./synthetics')]);
  forgetSynthetics();
  const client = fakeClient(names);
  const feed = new MobileFeed(client);
  return { feed, client, synthetics, syntheticSource, syntheticProblemOf, syntheticStamp };
}

const dxy = 104.04;
const near = (value: number | undefined, wanted: number, margin = 0.01) => assert.ok(Math.abs((value ?? Number.NaN) - wanted) < margin, `${value} is not near ${wanted}`);
const spread = { digits: 3, formula: 'XAUUSD / EURUSD', description: 'Gold in euros' };

test('synthetics are listed after the feed\'s markets, with their own section', async () => {
  const { feed, syntheticSource } = await opened();
  await syntheticSource.apply({ upserts: { XAUEURO: spread }, deletes: [] });
  assert.deepEqual(feed.state.get().markets, [], 'nothing is listed before the feed answers');
  await feed.load();
  const { group, digits, description } = feed.market('SYNTHETIC:DXY') as Market;
  assert.deepEqual({ group, digits, description }, { group: 'synthetics', digits: 3, description: 'US Dollar Index' });
  assert.equal(feed.market('SYNTHETIC:XAUEURO')?.description, 'Gold in euros');
  assert.equal(feed.state.get().markets.findIndex((market) => market.synthetic), Object.keys(prices).length);
});

test('a chart opened before the markets are known waits, then has DXY\'s candles from the feed\'s pairs', async () => {
  const { feed, client } = await opened();
  const history = feed.provider.getBars('SYNTHETIC:DXY', '60', { limit: 50 });
  await feed.load();
  const bars = await history;
  assert.equal(bars.length, 50);
  near(bars.at(-1)?.close, dxy);
  assert.ok(client.asked.every((name) => name in prices), 'the feed is only asked for its own markets');
  assert.deepEqual(await feed.provider.getSymbolInfo!('SYNTHETIC:DXY'), { description: 'US Dollar Index', tickSize: 10 ** -3 });
  near((await feed.dayHistory('SYNTHETIC:DXY')).previousClose, dxy);
});

test('a chart has its candles before the finer bars, and their exact wicks after', async () => {
  const { feed, client } = await opened();
  await feed.load();
  let release = () => {};
  client.held.set('M15', new Promise((resolve) => { release = resolve; }));
  const range = { limit: 50, isDraft: true };
  const draft = await feed.provider.getBars('SYNTHETIC:DXY', '60', range);
  assert.equal(draft.length, 50);
  let isExact = false;
  const wide = draft.map((bar) => ({ ...bar, high: bar.high + 1, low: bar.low - 1 }));
  const refining = feed.provider.refineBars!('SYNTHETIC:DXY', '60', wide, range)!.then((bars) => { isExact = true; return bars; });
  const whole = feed.provider.getBars('SYNTHETIC:DXY', '60', { limit: 40 }).then((bars) => { assert.ok(isExact, 'without isDraft the finer bars are waited for'); return bars; });
  await wait(20);
  assert.equal(isExact, false);
  release();
  const exact = await refining;
  near(exact.at(-1)?.high, dxy);
  near(exact[0].low, dxy);
  assert.equal((await whole).length, 40);
  assert.equal(feed.provider.refineBars!('EURUSD', '60', draft, range), null);
});

test('a watched synthetic is priced from its symbols and moves with each of them', async () => {
  const { feed, client } = await opened();
  await feed.load();
  const stop = feed.watch(['XAUUSD', 'SYNTHETIC:DXY']);
  assert.deepEqual(client.subscribed().sort(), Object.keys(prices).sort());
  const bid = () => feed.quotes.get().quotes['SYNTHETIC:DXY']?.bid;
  client.tick('EURUSD');
  await wait(20);
  assert.equal(bid(), undefined, 'one of six pairs makes no price');
  Object.keys(prices).forEach((name) => client.tick(name));
  await wait(20);
  near(bid(), dxy);
  client.tick('EURUSD', 1.07);
  await wait(20);
  assert.ok(bid()! > 105);
  client.tick('USDJPY', 150, Date.now() + 2 * 3_600_000);
  await wait(20);
  assert.ok(bid()! > 105, 'a price from another session is left out');
  stop();
  assert.deepEqual(client.subscribed(), []);
});

test('the bar in progress follows the symbols\' ticks', async () => {
  const { feed, client } = await opened();
  await feed.load();
  await feed.provider.getBars('SYNTHETIC:DXY', '60', { limit: 5 });
  const closes: number[] = [];
  const stop = feed.provider.subscribe!('SYNTHETIC:DXY', '60', (bar) => closes.push(bar.close));
  await wait(50);
  Object.keys(prices).forEach((name) => client.tick(name));
  near(closes.at(-1), dxy);
  client.tick('EURUSD', 1.07);
  assert.ok(closes.at(-1)! > 105);
  stop();
  assert.deepEqual(client.subscribed(), []);
});

test('a synthetic the feed cannot price is listed and says what is missing', async () => {
  const { feed, syntheticProblemOf } = await opened(Object.keys(prices).filter((name) => name !== 'USDSEK'));
  await feed.load();
  assert.match(syntheticProblemOf('SYNTHETIC:DXY', feed.state.get())!, /USDSEK is not offered by the OpenTerm Feed/);
  await assert.rejects(feed.provider.getBars('SYNTHETIC:DXY', '60', { limit: 5 }), /USDSEK is not offered/);
  assert.equal(syntheticProblemOf('EURUSD', feed.state.get()), null);
});

test('a formula changed on the desktop is worked out again, and a deleted one says so', async () => {
  const { feed, client, syntheticSource, syntheticProblemOf, syntheticStamp } = await opened();
  await feed.load();
  const stampOf = () => syntheticStamp('SYNTHETIC:XAUEURO', feed.state.get());
  const before = stampOf();
  await syntheticSource.apply({ upserts: { XAUEURO: spread }, deletes: [] });
  const first = stampOf();
  assert.notEqual(first, before, 'a chart that was waiting for it loads');
  const stop = feed.watch(['SYNTHETIC:XAUEURO']);
  ['XAUUSD', 'EURUSD'].forEach((name) => client.tick(name));
  await wait(20);
  near(feed.quotes.get().quotes['SYNTHETIC:XAUEURO'].bid, prices.XAUUSD / prices.EURUSD);
  stop();
  await syntheticSource.apply({ upserts: { XAUEURO: { ...spread, formula: 'XAUUSD / GBPUSD' } }, deletes: [] });
  assert.notEqual(stampOf(), first);
  assert.equal(feed.quotes.get().quotes['SYNTHETIC:XAUEURO'], undefined, 'the old formula\'s price is not shown as the new one\'s');
  near((await feed.dayHistory('SYNTHETIC:XAUEURO')).previousClose, prices.XAUUSD / prices.GBPUSD);
  await syntheticSource.apply({ upserts: {}, deletes: ['XAUEURO'] });
  assert.match(syntheticProblemOf('SYNTHETIC:XAUEURO', feed.state.get())!, /no longer one of your synthetic symbols/);
});

test('the user\'s synthetics are kept on the phone and read back as the records that came', async () => {
  const { synthetics, syntheticSource } = await opened();
  const records = { XAUEURO: spread, TWICE: { digits: 2, formula: 'XAUEURO * 2', description: '' } };
  await syntheticSource.apply({ upserts: records, deletes: [] });
  assert.deepEqual(await syntheticSource.snapshot(), records);
  assert.equal(await syntheticSource.snapshot(), await syntheticSource.snapshot());
  assert.deepEqual(JSON.parse(stored.get('openterm-charts.synthetics')!), synthetics.get().definitions);
  assert.throws(() => syntheticSource.validate({ ...spread, formula: 'XAUUSD /' }, 'BAD'), /not readable/);
});

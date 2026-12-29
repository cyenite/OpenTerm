import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFormula } from '../../../shared/formula';
import type { Bar, Timeframe } from '../../../shared/protocol';
import { builtInSynthetics, type SyntheticDefinition } from '../../../shared/synthetics';
import { syntheticHistory, type BarRequest } from './history';
import { LiveSynthetic } from './live';
import { planDraft, planSynthetic, type SyntheticSources } from './plan';

const majors = ['EURUSD', 'USDJPY', 'GBPUSD', 'USDCAD', 'USDCHF'];
const dxy = builtInSynthetics.find((item) => item.name === 'DXY')!;
const custom = (name: string, formula: string): SyntheticDefinition => ({ name, formula, digits: 5, description: '' });

function sources(patch: Partial<Omit<SyntheticSources, 'feedNames'>> = {}): SyntheticSources {
  const openTermNames = patch.openTermNames ?? [];
  return {
    profileId: 'demo', isBrokerPending: false, isFeedLoaded: true, feedError: null, brokerOffsetSeconds: 7_200, brokerNames: [], definitions: [],
    ...patch, openTermNames, feedNames: new Set(['HYPERLIQUID:BTC', ...openTermNames.map((name) => `OPENTERM:${name}`)]),
  };
}

function ready(definition: SyntheticDefinition, given: SyntheticSources) {
  const plan = planSynthetic(definition, given);
  return plan.state === 'ready' ? plan : assert.fail(`${plan.state}: ${'message' in plan ? plan.message : ''}`);
}

function failure(definition: SyntheticDefinition, given: SyntheticSources): string {
  const plan = planSynthetic(definition, given);
  return plan.state === 'failed' ? plan.message : assert.fail(`the plan is ${plan.state}`);
}

test('the broker prices a synthetic when it lists every symbol, under its own names', () => {
  const plan = ready(dxy, sources({ brokerNames: [...majors, 'USDSEK'].map((name) => `${name}.m`), openTermNames: [...majors, 'USDSEK'] }));
  assert.ok(plan.symbols.every((name) => name.endsWith('.m')));
  assert.equal(plan.isBrokerClock, true);
});

test('one missing symbol moves the whole synthetic to the OpenTerm Feed, never half of it', () => {
  const plan = ready(dxy, sources({ brokerNames: majors, openTermNames: [...majors, 'USDSEK'] }));
  assert.ok(plan.symbols.every((name) => name.startsWith('OPENTERM:')));
  assert.equal(plan.isBrokerClock, false);
});

test('a symbol nobody offers is named instead of priced without it', () => {
  assert.equal(failure(dxy, sources({ brokerNames: majors })), 'USDSEK is not offered by your broker.');
  assert.equal(failure(dxy, sources({ brokerNames: majors, openTermNames: majors })), 'USDSEK is not offered by your broker or the OpenTerm Feed.');
  assert.match(failure(dxy, sources({ brokerNames: majors, isFeedLoaded: false, feedError: 'offline' })), /USDSEK is not offered by your broker\. The data feeds could not be reached\./);
  assert.match(failure(custom('MIX', 'EURUSD / XAUUSD'), sources({ brokerNames: ['EURUSD'], openTermNames: ['XAUUSD'] })), /No single source .* your broker has no XAUUSD, and the OpenTerm Feed has no EURUSD/);
});

test('a plan waits for an account that is signing in and for the feeds to list', () => {
  assert.equal(planSynthetic(dxy, sources({ isBrokerPending: true, openTermNames: [...majors, 'USDSEK'] })).state, 'pending');
  assert.equal(planSynthetic(dxy, sources({ brokerNames: majors, isFeedLoaded: false })).state, 'pending');
});

test('broker and feed symbols mix only when both use UTC', () => {
  const mix = custom('MIX', 'BTCUSD - HYPERLIQUID:BTC');
  assert.match(failure(mix, sources({ brokerNames: ['BTCUSD'] })), /cannot be mixed/);
  assert.deepEqual(ready(mix, sources({ brokerNames: ['BTCUSD'], brokerOffsetSeconds: 0 })).symbols, ['BTCUSD', 'HYPERLIQUID:BTC']);
});

test('a name means the user\'s own synthetic first, but shipped formulas always mean the market', () => {
  const definitions = [custom('EURUSD', 'GBPUSD * 2')];
  const given = sources({ definitions, brokerNames: [...majors, 'USDSEK'] });
  assert.deepEqual(ready(custom('TEST', 'EURUSD + 1'), given).symbols, ['GBPUSD']);
  assert.ok(ready(dxy, given).symbols.includes('EURUSD'));
  assert.ok(ready(custom('GOLDDXY', 'DXY * 2'), given).symbols.includes('USDSEK'));
  assert.equal(ready(custom('OWN', 'SYNTHETIC:DXY'), sources({ brokerNames: [...majors, 'USDSEK', 'DXY'] })).symbols.length, 6);
  assert.deepEqual(ready(custom('OWN', 'DXY'), sources({ brokerNames: [...majors, 'USDSEK', 'DXY'] })).symbols, ['DXY']);
});

test('a formula of numbers alone, or in a circle, is refused', () => {
  assert.match(failure(custom('ONE', '1 + 1'), sources()), /at least one symbol/);
  assert.match(failure(custom('SELF', 'SELF + EURUSD'), sources({ definitions: [custom('SELF', 'SELF + EURUSD')], brokerNames: majors })), /SELF uses itself/);
});

const flat = (time: number, price: number): Bar => ({ time, open: price, high: price, low: price, close: price, volume: 1 });

function reader(bars: Record<string, readonly Bar[]>) {
  const requests: string[] = [];
  const read = async (symbol: string, timeframe: Timeframe, { to, count }: BarRequest) => {
    requests.push(`${symbol} ${timeframe}`);
    if (timeframe !== 'H1') throw new Error('no finer bars');
    return bars[symbol].filter((bar) => to === undefined || bar.time < to).slice(-count);
  };
  return { read, requests };
}

test('history pages back until it has enough bars, and no gap is left where pages meet', async () => {
  const hours = Array.from({ length: 200 }, (_, index) => (index + 1) * 3_600);
  // B trades every fifth hour, and is held for one more.
  const { read } = reader({ A: hours.map((time) => flat(time, 2)), B: hours.filter((_, index) => index % 5 === 0).map((time) => flat(time, 3)) });
  const bars = await syntheticHistory(parseFormula('A * B'), ['A', 'B'], 'H1', 30, undefined, read);
  const wanted = hours.filter((_, index) => index % 5 < 2).slice(-30);
  assert.deepEqual(bars.map((bar) => bar.time), wanted);
  assert.ok(bars.every((bar) => bar.close === 6));
});

test('history ends where a symbol\'s own history does', async () => {
  const { read } = reader({ A: [1, 2, 3, 4].map((hour) => flat(hour * 3_600, 1)), B: [3, 4].map((hour) => flat(hour * 3_600, 1)) });
  assert.equal((await syntheticHistory(parseFormula('A + B'), ['A', 'B'], 'H1', 100, undefined, read)).length, 2);
});

test('the bar in progress follows its symbols and keeps the high and low it really reached', () => {
  const live = new LiveSynthetic(parseFormula('A / B'), 'M5', null);
  assert.equal(live.add('A', flat(300, 10)), null);
  assert.equal(live.seed({ A: [flat(0, 8)], B: [flat(0, 2), flat(300, 2)] })?.close, 5);
  assert.equal(live.add('A', { ...flat(300, 10), high: 14, close: 14 })?.high, 7);
  const back = live.add('A', { ...flat(300, 10), high: 14, close: 12 })!;
  assert.deepEqual([back.open, back.high, back.low, back.close], [5, 7, 5, 6]);
  // A new period opens with B held at its last close.
  assert.deepEqual(live.add('A', flat(600, 20)), { time: 600, open: 10, high: 10, low: 10, close: 10, volume: 0 });
  // B's closing price arrives late: the new bar opened from it, and older bars change nothing.
  assert.equal(live.add('B', flat(300, 4))?.open, 5);
  assert.equal(live.add('B', flat(0, 1)), null);
});

test('a symbol being written is checked as if it were saved, so it cannot use itself through any route', () => {
  const messageOf = (definition: SyntheticDefinition, definitions: readonly SyntheticDefinition[]) => {
    const plan = planDraft(definition, sources({ openTermNames: majors, definitions }));
    return plan.state === 'failed' && plan.at !== null ? plan.message : assert.fail(`${definition.name} could be saved`);
  };
  assert.match(messageOf(custom('LOOP', 'LOOP + 1'), []), /uses itself/);
  assert.match(messageOf(custom('FIRST', 'SECOND + 1'), [custom('SECOND', 'FIRST + 1')]), /never be worked out/);
  assert.match(messageOf(custom('EDITED', 'EDITED * 2'), [custom('EDITED', 'EURUSD * 2')]), /uses itself/);
});

test('exact wicks for the bar in progress keep what was watched since the estimate', () => {
  const estimate: Bar = { time: 300, open: 5, high: 9, low: 1, close: 5, volume: 0 };
  const live = new LiveSynthetic(parseFormula('A / B'), 'M5', estimate);
  live.seed({ A: [flat(300, 10)], B: [flat(300, 2)] });
  live.add('A', { ...flat(300, 10), high: 14, close: 14 });
  const back = live.add('A', { ...flat(300, 10), high: 14, close: 12 })!;
  assert.deepEqual([back.high, back.low], [9, 1]);
  const exact = live.refine({ ...estimate, high: 6, low: 4 })!;
  assert.deepEqual([exact.open, exact.high, exact.low, exact.close], [5, 7, 4, 6]);
  const next = live.add('A', { ...flat(300, 10), high: 14, close: 11 })!;
  assert.deepEqual([next.high, next.low], [7, 4]);
  live.add('A', flat(600, 20));
  assert.equal(live.refine({ ...estimate, high: 6, low: 4 }), null, 'a newer bar is left alone');
});

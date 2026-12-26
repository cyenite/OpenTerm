import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateFormula, formulaSymbols, parseFormula } from './formula';
import type { Bar } from './protocol';
import { combineBars, detailTimeframe, HOLD_SECONDS, newestBar, refineWicks } from './synthetic-bars';
import { builtInSynthetics, expandSynthetic, restoreSynthetics, syntheticNameProblem, type FormulaReference, type SyntheticDefinition } from './synthetics';

const bar = (time: number, open: number, high: number, low: number, close: number): Bar => ({ time, open, high, low, close, volume: 7 });
const flat = (time: number, price: number) => bar(time, price, price, price, price);
const builtIn = (name: string) => builtInSynthetics.find((item) => item.name === name)!;
const custom = (name: string, formula: string): SyntheticDefinition => ({ name, formula, digits: 5, description: '' });
const near = (value: number, wanted: number, tolerance: number) => assert.ok(Math.abs(value - wanted) <= tolerance, `${value} is not within ${tolerance} of ${wanted}`);

// Closes of 2 January 2025.
const closes: Record<string, number> = {
  EURUSD: 1.02584, GBPUSD: 1.23722, USDJPY: 157.479, USDCHF: 0.91223, USDCAD: 1.4392, AUDUSD: 0.62033, NZDUSD: 0.55943, USDSEK: 11.14896,
};

test('the dollar index uses the ICE constant and weights', () => {
  const symbols = formulaSymbols(parseFormula(builtIn('DXY').formula));
  assert.deepEqual([...symbols].sort(), ['EURUSD', 'GBPUSD', 'USDCAD', 'USDCHF', 'USDJPY', 'USDSEK']);
  const wanted = 50.14348112 * 1.02584 ** -0.576 * 157.479 ** 0.136 * 1.23722 ** -0.119 * 1.4392 ** 0.091 * 11.14896 ** 0.042 * 0.91223 ** 0.036;
  const value = evaluateFormula(parseFormula(builtIn('DXY').formula), (name) => closes[name]);
  near(value, wanted, 1e-9);
});

test('the dollar index matches the published one', () => {
  // The OpenTerm Feed's daily bars for 27 November 2026, when ICE's index closed at 104.01.
  const [day] = combineBars(parseFormula(builtIn('DXY').formula), {
    EURUSD: [bar(0, 1.09677, 1.09866, 1.09309, 1.0934)],
    USDJPY: [bar(0, 159.221, 159.596, 159.141, 159.556)],
    GBPUSD: [bar(0, 1.31049, 1.31348, 1.30915, 1.3093)],
    USDCAD: [bar(0, 1.42365, 1.42617, 1.42228, 1.42433)],
    USDSEK: [bar(0, 10.19423, 10.27218, 10.17166, 10.25966)],
    USDCHF: [bar(0, 0.83363, 0.8374, 0.83325, 0.83607)],
  });
  near(day.close, 104.01, 0.05);
  near(day.high, 104.06, 0.05);
  near(day.low, 103.64, 0.1);
});

test('the euro index over dollar pairs equals its published form over euro pairs', () => {
  const value = evaluateFormula(parseFormula(builtIn('EURX').formula), (name) => closes[name]);
  const { EURUSD, GBPUSD, USDJPY, USDCHF, USDSEK } = closes;
  near(value, 34.38805726 * EURUSD ** 0.3155 * (EURUSD / GBPUSD) ** 0.3056 * (EURUSD * USDJPY) ** 0.1891 * (EURUSD * USDCHF) ** 0.1113 * (EURUSD * USDSEK) ** 0.0785, 1e-6);
});

test('equal weight indexes start at 100 and rise with their own currency', () => {
  for (const name of ['GBPX', 'JPYX', 'CHFX', 'CADX', 'AUDX', 'NZDX']) near(evaluateFormula(parseFormula(builtIn(name).formula), (symbol) => closes[symbol]), 100, 1e-6);
  const jpyx = parseFormula(builtIn('JPYX').formula);
  // A dollar that buys 1% fewer yen lifts the yen 1% against the dollar and every other currency.
  near(evaluateFormula(jpyx, (symbol) => symbol === 'USDJPY' ? closes.USDJPY / 1.01 : closes[symbol]), 101, 1e-6);
});

test('every built-in has a readable formula and its own name', () => {
  assert.equal(new Set(builtInSynthetics.map((item) => item.name)).size, builtInSynthetics.length);
  for (const item of builtInSynthetics) assert.ok(formulaSymbols(parseFormula(item.formula)).length >= 2, item.name);
});

test('bars are matched by open time, with opens and closes exact', () => {
  const bars = combineBars(parseFormula('A / B'), { A: [bar(60, 10, 12, 8, 11), flat(120, 20)], B: [bar(60, 2, 2, 2, 2), flat(120, 4)] });
  assert.deepEqual(bars, [{ time: 60, open: 5, high: 5.75, low: 4.5, close: 5.5, volume: 0 }, { time: 120, open: 5, high: 5, low: 5, close: 5, volume: 0 }]);
});

test('a missing bar is held at the last close for an hour, then the market counts as closed', () => {
  const later = 60 + HOLD_SECONDS;
  const bars = combineBars(parseFormula('A + B'), { A: [flat(60, 1), flat(120, 2), flat(later, 3), flat(later + 60, 4)], B: [bar(60, 10, 10, 10, 20)] });
  assert.deepEqual(bars.map((item) => [item.time, item.open]), [[60, 11], [120, 22], [later, 23]]);
});

test('no bar is made before every symbol has one, or from bars longer than the hold', () => {
  assert.deepEqual(combineBars(parseFormula('A + B'), { A: [flat(60, 1), flat(120, 1)], B: [flat(120, 1)] }).map((item) => item.time), [120]);
  const day = 86_400;
  assert.deepEqual(combineBars(parseFormula('A / B'), { A: [flat(day, 1), flat(2 * day, 1), flat(3 * day, 1)], B: [flat(day, 1), flat(3 * day, 1)] }).map((item) => item.time), [day, 3 * day]);
});

test('a bar that divides by zero is left out', () => {
  assert.deepEqual(combineBars(parseFormula('A / B'), { A: [flat(60, 1), flat(120, 1)], B: [flat(60, 0), flat(120, 2)] }).map((item) => item.open), [0.5]);
});

test('a formula over one symbol has exact highs and lows, turned over where it inverts', () => {
  const [inverse] = combineBars(parseFormula('1 / A'), { A: [bar(60, 4, 5, 2, 4)] });
  assert.deepEqual([inverse.high, inverse.low], [0.5, 0.2]);
});

test('wicks come from finer bars where they reach', () => {
  const coarse = [bar(0, 10, 30, 1, 11), bar(300, 11, 30, 1, 12)];
  const fine = [bar(300, 11, 14, 11, 13), bar(360, 13, 13, 9, 12), bar(600, 12, 99, 12, 12)];
  const refined = refineWicks(coarse, fine, 'M5');
  assert.deepEqual([refined[0].high, refined[0].low], [30, 1]);
  assert.deepEqual([refined[1].high, refined[1].low], [14, 9]);
  assert.deepEqual(refineWicks(coarse, [], 'M5'), coarse);
});

test('detail is at most a third of the timeframe', () => {
  assert.deepEqual((['M1', 'M2', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1', 'MN1'] as const).map(detailTimeframe), [null, null, 'M1', 'M5', 'M5', 'M15', 'H1', 'H4', 'D1', 'D1']);
});

test('synthetics inside a formula are written out, and unknown names are reported', () => {
  const known: Record<string, FormulaReference> = { EURUSD: { market: 'EURUSD.m' }, GBPUSD: { market: 'GBPUSD.m' }, CROSS: { synthetic: custom('CROSS', 'EURUSD / GBPUSD') } };
  const expanded = expandSynthetic(custom('TWICE', 'CROSS * 2 + NOPE'), (name) => known[name] ?? null);
  assert.deepEqual(formulaSymbols(expanded.node), ['EURUSD.m', 'GBPUSD.m', 'NOPE']);
  assert.deepEqual(expanded.missing, ['NOPE']);
});

test('a formula that uses itself, directly or through others, is refused', () => {
  const all = [custom('SELF', 'SELF * 2'), custom('ONE', 'TWO + 1'), custom('TWO', 'THREE + 1'), custom('THREE', 'ONE + 1')];
  const resolve = (name: string): FormulaReference => ({ synthetic: all.find((item) => item.name === name)! });
  assert.throws(() => expandSynthetic(all[0], resolve), /SELF uses itself/);
  assert.throws(() => expandSynthetic(all[1], resolve), /ONE uses TWO, which uses THREE, which uses ONE/);
});

test('formulas that grow without bound are refused', () => {
  const all = new Map(Array.from({ length: 12 }, (_, index) => [`S${index + 1}`, custom(`S${index + 1}`, index ? `S${index} + S${index} + S${index}` : 'A + B')]));
  assert.throws(() => expandSynthetic(all.get('S12')!, (name) => all.has(name) ? { synthetic: all.get(name)! } : { market: name }), /too large/);
});

test('saved definitions are checked, and unreadable ones left out', () => {
  const good = custom('CROSS', 'EURUSD / GBPUSD');
  assert.deepEqual(restoreSynthetics([good, { ...good, name: 'DXY' }, { ...good, name: 'lower' }, { ...good, name: 'BAD', formula: 'A *' }, { ...good, name: 'DIGITS', digits: 40 }, null]), [good]);
  assert.match(syntheticNameProblem('DXY')!, /built-in/);
  assert.equal(syntheticNameProblem('MY_PAIR.2'), null);
});

test('the newest bar alone is the last of all the bars, whatever is missing, held or closed', () => {
  // A small generator with a fixed seed, so a failure can be run again.
  let seed = 7;
  const random = () => (seed = seed * 16_807 % 2_147_483_647) / 2_147_483_647;
  for (const formula of ['A', 'A / B', 'A * B - C', 'ln(A - 1) * B']) {
    const node = parseFormula(formula);
    for (let round = 0; round < 300; round++) {
      const components = Object.fromEntries(formulaSymbols(node).map((name) => {
        const isClosed = random() < 0.2;
        const times = Array.from({ length: 90 }, (_, index) => index * 60).filter((time) => random() < 0.6 && !(isClosed && time > 1_200));
        return [name, times.map((time) => bar(time, 0.9 + random(), 2, 0.5, 0.9 + random()))];
      }));
      const wanted = combineBars(node, components).at(-1) ?? null;
      assert.deepEqual(newestBar(node, components), wanted);
      if (wanted) {
        assert.deepEqual(newestBar(node, components, wanted.time), wanted);
        assert.equal(newestBar(node, components, wanted.time + 1), null);
      }
    }
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shownSplitCharts, swappedWithMain, withSplitChart, type SplitChart } from './split-charts';

const main = { symbol: 'XAUUSD', timeframe: 'M15' } as const;
const listed = ['EURUSD', 'XAUUSD', 'GBPUSD', 'US500'];
const picked: SplitChart = { source: 'picked', symbol: 'GBPUSD', timeframe: 'H4' };

test('untouched charts show the next markets of the list on the main timeframe', () => {
  assert.deepEqual(shownSplitCharts([], 3, listed, main).map((chart) => chart?.symbol), ['EURUSD', 'GBPUSD', 'US500']);
  assert.deepEqual(shownSplitCharts([], 1, listed, main)[0]?.timeframe, 'M15');
});

test('a picked market keeps its place and is not shown again from the list', () => {
  assert.deepEqual(shownSplitCharts([picked], 3, listed, main), [{ symbol: 'GBPUSD', timeframe: 'H4' }, { symbol: 'EURUSD', timeframe: 'M15' }, { symbol: 'US500', timeframe: 'M15' }]);
});

test('the main market can be shown again on another timeframe', () => {
  assert.deepEqual(shownSplitCharts([{ source: 'main', symbol: null, timeframe: 'D1' }], 1, listed, main), [{ symbol: 'XAUUSD', timeframe: 'D1' }]);
});

test('a short list leaves places empty', () => {
  assert.deepEqual(shownSplitCharts([], 2, ['XAUUSD', 'EURUSD'], main), [{ symbol: 'EURUSD', timeframe: 'M15' }, null]);
});

test('changing a later chart leaves the ones before it as they were', () => {
  assert.deepEqual(withSplitChart([], 1, { timeframe: 'H1' }), [{ source: 'list', symbol: null, timeframe: null }, { source: 'list', symbol: null, timeframe: 'H1' }]);
});

test('a picked chart made the main one trades places with it', () => {
  const next = swappedWithMain([picked], 0, { symbol: 'GBPUSD', timeframe: 'H4' }, main);
  assert.deepEqual(next, { main: { symbol: 'GBPUSD', timeframe: 'H4' }, splitCharts: [{ source: 'picked', symbol: 'XAUUSD', timeframe: 'M15' }] });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WatchEntry, Watchlist } from '../../src/lib/watchlist-model';
import type { Market, MarketGroup } from './markets';
import { moveRow, stepRow, watchGroups } from './watchlist-view';

const market = (name: string, group: MarketGroup): Market => ({ name, group, digits: 2, description: '' });
const markets = [market('EURUSD', 'forex'), market('GBPUSD', 'forex'), market('XAUUSD', 'metals'), market('US500', 'indices')];
// A name in capitals is a market; anything else is a section.
const listOf = (...names: string[]): Watchlist => ({
  id: 'list',
  name: 'Mine',
  entries: names.map((name): WatchEntry => name === name.toUpperCase() ? { kind: 'symbol', name: `OPENTERM:${name}` } : { kind: 'section', id: name, name, isCollapsed: name === 'folded' }),
});
const namesOf = (list: Watchlist) => list.entries.map((entry) => entry.name.replace('OPENTERM:', ''));
const shown = (list: Watchlist, sort: Parameters<typeof watchGroups>[2], percents: [string, number][] = []) =>
  watchGroups(list, markets, sort, new Map(percents)).map((group) => [group.label, ...group.markets.map((item) => item.name)]);

test('a list without sections is shown by kind of market', () => {
  assert.deepEqual(shown(listOf('XAUUSD', 'GBPUSD', 'EURUSD'), 'sections'), [['Forex', 'GBPUSD', 'EURUSD'], ['Metals', 'XAUUSD']]);
});

test('a list keeps its own sections, the markets above the first one included', () => {
  const list = listOf('US500', 'majors', 'EURUSD', 'folded', 'XAUUSD', 'empty');
  assert.deepEqual(shown(list, 'sections'), [[null, 'US500'], ['majors', 'EURUSD'], ['folded', 'XAUUSD']]);
  assert.deepEqual(watchGroups(list, markets, 'sections', new Map()).map((group) => group.isCollapsed), [false, false, true]);
});

test('a market listed twice, or one the feed has not, is not shown twice or at all', () => {
  assert.deepEqual(shown(listOf('EURUSD', 'EURUSD', 'NOTHERE'), 'list'), [[null, 'EURUSD']]);
});

test('sorting by the day puts a market without a move last, both ways', () => {
  const list = listOf('EURUSD', 'GBPUSD', 'XAUUSD', 'US500');
  const percents: [string, number][] = [['EURUSD', -1], ['XAUUSD', 2], ['US500', 0]];
  assert.deepEqual(shown(list, 'gainers', percents), [[null, 'XAUUSD', 'US500', 'EURUSD', 'GBPUSD']]);
  assert.deepEqual(shown(list, 'losers', percents), [[null, 'EURUSD', 'US500', 'XAUUSD', 'GBPUSD']]);
});

test('a market moves to where it is dropped, into another section too', () => {
  assert.deepEqual(namesOf(moveRow(listOf('EURUSD', 'a', 'GBPUSD', 'XAUUSD'), 0, 3)), ['a', 'GBPUSD', 'EURUSD', 'XAUUSD']);
});

test('a section dropped inside another lands beside it with its own markets', () => {
  const list = listOf('a', 'EURUSD', 'GBPUSD', 'b', 'XAUUSD');
  assert.deepEqual(namesOf(moveRow(list, 3, 1)), ['b', 'XAUUSD', 'a', 'EURUSD', 'GBPUSD']);
  assert.deepEqual(namesOf(moveRow(list, 0, 4)), ['b', 'XAUUSD', 'a', 'EURUSD', 'GBPUSD']);
});

test('a section dropped above the markets that lead the list leaves them leading', () => {
  assert.deepEqual(namesOf(moveRow(listOf('US500', 'a', 'EURUSD', 'b', 'XAUUSD'), 3, 0)), ['US500', 'b', 'XAUUSD', 'a', 'EURUSD']);
});

test('a row steps one place, a section over its neighbour, and neither past the end', () => {
  const list = listOf('a', 'EURUSD', 'b', 'XAUUSD', 'GBPUSD');
  assert.deepEqual(namesOf(stepRow(list, 3, 1)), ['a', 'EURUSD', 'b', 'GBPUSD', 'XAUUSD']);
  assert.deepEqual(namesOf(stepRow(list, 0, 1)), ['b', 'XAUUSD', 'GBPUSD', 'a', 'EURUSD']);
  assert.deepEqual(namesOf(stepRow(list, 2, -1)), ['b', 'XAUUSD', 'GBPUSD', 'a', 'EURUSD']);
  assert.equal(stepRow(list, 2, 1), list);
  assert.deepEqual(namesOf(stepRow(list, 4, 1)), namesOf(list));
});

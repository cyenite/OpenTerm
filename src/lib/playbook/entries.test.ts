import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Bar } from '@meridian/charts';
import { isOpenUntil, MAX_ENTRIES, newEntries, parseEntries, type JournalEntry } from './entries';
import { PlaybookError, type PlaybookCase } from './model';

const MINUTE = 60_000;
const T0 = Date.UTC(2025, 3, 17, 15, 25);
const file = (entries: unknown[], symbol: unknown = 'XAUUSD') => JSON.stringify({ symbol, entries });
const row = (change: Record<string, unknown> = {}) => ({ time: '2025-04-17 15:25', side: 'long', entry: 3301.5, stop: 3284, target: 3342, ...change });

test('a file of entries is read in time order, with levels and the trader\'s line where given', () => {
  const parsed = parseEntries(file([row({ time: '2025-04-18 16:00', side: 'short', stop: null, target: 0, said: '  Late entry.  ' }), row()]));
  assert.equal(parsed.symbol, 'XAUUSD');
  assert.deepEqual(parsed.entries, [
    { time: T0, side: 'long', said: null, levels: { entry: 3301.5, stop: 3284, target: 3342 } },
    { time: Date.UTC(2025, 3, 18, 16), side: 'short', said: 'Late entry.', levels: { entry: 3301.5, stop: null, target: null } },
  ]);
});

test('a file that cannot be used says what to fix', () => {
  assert.throws(() => parseEntries('not json'), /not JSON/);
  assert.throws(() => parseEntries(file([row()], '')), /needs "symbol" and "entries"/);
  assert.throws(() => parseEntries(file([])), /no entries/);
  assert.throws(() => parseEntries(file(Array.from({ length: MAX_ENTRIES + 1 }, () => row()))), /at most 500/);
  assert.throws(() => parseEntries(file([row(), row({ time: 'last Thursday' })])), /Entry 2: time must be on the chart's clock/);
  assert.throws(() => parseEntries(file([row({ side: 'buy' })])), /Entry 1: side must be "long" or "short"/);
  assert.throws(() => parseEntries(file([row({ entry: '3301.5' })])), PlaybookError);
});

test('entries the playbook already holds as takes are not new', () => {
  const parsed = parseEntries(file([row(), row({ time: '2025-04-18 16:00' })]));
  const held = [{ decision: 'take', symbol: 'XAUUSD', time: T0, side: 'long' }, { decision: 'skip', symbol: 'XAUUSD', time: Date.UTC(2025, 3, 18, 16), side: 'long' }] as unknown as PlaybookCase[];
  assert.deepEqual(newEntries(held, parsed).map((entry) => entry.time), [Date.UTC(2025, 3, 18, 16)]);
  assert.equal(newEntries([], parsed).length, 2);
});

test('a trade is still on until its stop or target is reached by a bar closed in time', () => {
  const entry: JournalEntry = { time: T0, side: 'long', said: null, levels: { entry: 3301.5, stop: 3284, target: 3342 } };
  const bar = (minutes: number, low: number, high: number): Bar => ({ time: T0 + minutes * MINUTE, open: 3300, high, low, close: 3300, volume: 1 });
  const quiet = [bar(-5, 3280, 3300), bar(0, 3295, 3310), bar(5, 3296, 3312)];
  assert.equal(isOpenUntil(quiet, 5 * MINUTE, entry, T0 + 30 * MINUTE), true);
  assert.equal(isOpenUntil([...quiet, bar(10, 3283, 3305)], 5 * MINUTE, entry, T0 + 30 * MINUTE), false);
  assert.equal(isOpenUntil([...quiet, bar(10, 3299, 3343)], 5 * MINUTE, entry, T0 + 30 * MINUTE), false);
  assert.equal(isOpenUntil([...quiet, bar(30, 3283, 3305)], 5 * MINUTE, entry, T0 + 30 * MINUTE), true);
  const short: JournalEntry = { ...entry, side: 'short', levels: { entry: 3301.5, stop: 3320, target: null } };
  assert.equal(isOpenUntil([bar(5, 3290, 3321)], 5 * MINUTE, short, T0 + 30 * MINUTE), false);
});

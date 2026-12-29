import assert from 'node:assert/strict';
import test from 'node:test';
import type { Bar } from '../types';
import { alignCloses, firstValue } from './comparison';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const barsAt = (times: readonly number[]): Bar[] => times.map((time, index) => ({ time, open: index, high: index, low: index, close: index + 1 }));

test('a compared market takes the close of the bar at the same time', () => {
  assert.deepEqual(alignCloses(barsAt([0, HOUR, 2 * HOUR]), [0, HOUR, 2 * HOUR], HOUR), [1, 2, 3]);
});

test('a market that is closed holds its last price, and has none before its first bar', () => {
  assert.deepEqual(alignCloses(barsAt([HOUR, 4 * HOUR]), [0, HOUR, 2 * HOUR, 3 * HOUR, 4 * HOUR], HOUR), [null, 1, 1, 1, 2]);
});

test('hours traded while this chart is shut do not reach back into the bar before the gap', () => {
  const always = barsAt(Array.from({ length: 50 }, (_, hour) => hour * HOUR));
  assert.deepEqual(alignCloses(always, [HOUR, 49 * HOUR], HOUR), [2, 50]);
});

test('February ends where March starts, not after a nominal month', () => {
  const months = [Date.UTC(2026, 0, 1), Date.UTC(2026, 1, 1), Date.UTC(2026, 2, 1)];
  assert.deepEqual(alignCloses(barsAt(months), months, 30 * DAY), [1, 2, 3]);
});

test('a replay sees no close from after its time', () => {
  assert.deepEqual(alignCloses(barsAt([0, HOUR, 2 * HOUR]), [0, HOUR, 2 * HOUR], HOUR, 2 * HOUR), [1, 2, 2]);
});

test('lines are counted from the first value on screen', () => {
  assert.equal(firstValue([null, null, 5, 6], 1), 5);
  assert.equal(firstValue([4, 5], -3), 4);
  assert.equal(firstValue([null, null], 0), null);
});

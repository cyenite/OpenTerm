import assert from 'node:assert/strict';
import { test } from 'node:test';
import { topMoves } from './markets';

test('the biggest moves come first, whichever way they went', () => {
  const quotes = { A: { bid: 101 }, B: { bid: 95 }, C: { bid: 103 }, D: { bid: 100 } };
  const previous = { A: 100, B: 100, C: 100, D: 100 };
  assert.deepEqual(topMoves(['A', 'B', 'C', 'D'], quotes, previous, 3).map((move) => [move.name, Math.round(move.percent)]), [['B', -5], ['C', 3], ['A', 1]]);
});

test('a market waits for both its price and its last close', () => {
  assert.deepEqual(topMoves(['A', 'B', 'C'], { A: { bid: 101 }, C: { bid: 1 } }, { B: 100, C: 0 }, 5), []);
});

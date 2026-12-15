import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RulesSpec } from '../agent/rules-check';
import { detectorsOf, isRepeatFiring, settlePassed, type PassedSetup } from './passed';

const MINUTE = 60_000;
const spec: RulesSpec = { long: ' sweptLow and close > asia.low ', short: null, stop: 'low', symbol: 'XAUUSD', target: null, holdDays: 1, costPips: 1, shortStop: null, timeframe: 'M15', shortTarget: null };
const setup = (id: string, time: number): PassedSetup => ({ id, when: 'w', symbol: 'XAUUSD', time, side: 'long', marks: [], readings: [] });

test('the detectors are the tested long and short conditions of the market being taught', () => {
  assert.deepEqual(detectorsOf(spec, 'XAUUSD'), [{ side: 'long', when: 'sweptLow and close > asia.low', on: 'M15' }]);
  assert.deepEqual(detectorsOf({ ...spec, short: 'sweptHigh' }, 'XAUUSD').map((item) => item.side), ['long', 'short']);
  assert.deepEqual(detectorsOf(spec, 'EURUSD'), []);
  assert.deepEqual(detectorsOf(null, 'XAUUSD'), []);
});

test('the same side firing again inside the cooldown is the same setup', () => {
  assert.equal(isRepeatFiring(undefined, 100 * MINUTE, 120 * MINUTE), false);
  assert.equal(isRepeatFiring(100 * MINUTE, 160 * MINUTE, 120 * MINUTE), true);
  assert.equal(isRepeatFiring(100 * MINUTE, 220 * MINUTE, 120 * MINUTE), false);
});

test('a firing waits out its window, is dropped if an order came near it, and is passed on otherwise', () => {
  const window = 60 * MINUTE;
  const waiting = [setup('P1', 100 * MINUTE), setup('P2', 300 * MINUTE), setup('P3', 500 * MINUTE)];
  const early = settlePassed(waiting, 130 * MINUTE, [], window);
  assert.deepEqual([early.passed.length, early.waiting.length], [0, 3]);
  const later = settlePassed(waiting, 520 * MINUTE, [340 * MINUTE], window);
  assert.deepEqual(later.passed.map((item) => item.id), ['P1']);
  assert.deepEqual(later.waiting.map((item) => item.id), ['P3']);
  const before = settlePassed(waiting, 700 * MINUTE, [60 * MINUTE], window);
  assert.deepEqual(before.passed.map((item) => item.id), ['P2', 'P3']);
});

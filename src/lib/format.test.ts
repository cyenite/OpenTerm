import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampVolume, parseVolume, roundToStep, volumeLimits } from './format';

test('a step of 0 leaves the value alone instead of throwing', () => {
  assert.equal(roundToStep(0.1, 0), 0.1);
  assert.equal(roundToStep(0.27, 0.1), 0.3);
});

test('limits of 0 from a symbol whose details have not loaded are marked unknown', () => {
  const limits = volumeLimits({ volumeMin: 0, volumeMax: 0, volumeStep: 0 });
  assert.equal(limits.isKnown, false);
  assert.ok(limits.step > 0 && limits.min > 0 && limits.max >= limits.min);
  assert.equal(volumeLimits({ volumeMin: 0.1, volumeMax: 50, volumeStep: 0.1 }).isKnown, true);
});

test('volumes stay on the symbol step and never go below its minimum', () => {
  const index = volumeLimits({ volumeMin: 0.1, volumeMax: 50, volumeStep: 0.1 });
  assert.equal(clampVolume(0.1 + index.step, index), 0.2);
  assert.equal(clampVolume(0.1 - index.step, index), 0.1);
  assert.equal(clampVolume(-18.8, index), 0.1);
  assert.equal(clampVolume(80, index), 50);
  const gold = volumeLimits({ volumeMin: 0.01, volumeMax: 50, volumeStep: 0.01 });
  assert.equal(clampVolume(0.001, gold), 0.01);
  assert.equal(clampVolume(0.1 - gold.step, gold), 0.09);
});

test('typed volumes accept a comma and reject anything that is not positive', () => {
  assert.equal(parseVolume('0,2'), 0.2);
  assert.equal(parseVolume(' 1.5 '), 1.5);
  assert.equal(parseVolume('0.'), null);
  assert.equal(parseVolume('-1'), null);
  assert.equal(parseVolume(''), null);
});

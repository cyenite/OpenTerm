import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOUPE_SIZE, loupeSpot } from './loupe';

test('the loupe sits above the finger, centred on it', () => {
  assert.deepEqual(loupeSpot(200, 400, 390, 600), { left: 200 - LOUPE_SIZE / 2, top: 400 - 84 - LOUPE_SIZE });
});

test('near the top it moves beside the finger, on the side with more room', () => {
  assert.deepEqual(loupeSpot(300, 60, 390, 600), { left: 300 - 84 - LOUPE_SIZE, top: 6 });
  assert.deepEqual(loupeSpot(60, 150, 390, 600), { left: 60 + 84, top: 150 - LOUPE_SIZE / 2 });
});

test('it stays inside the chart at the edges', () => {
  assert.equal(loupeSpot(5, 400, 390, 600).left, 6);
  assert.equal(loupeSpot(388, 400, 390, 600).left, 390 - LOUPE_SIZE - 6);
});

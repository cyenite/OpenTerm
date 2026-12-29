import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeCard, stepFrom, unionBox } from './tour-layout';

const view = { width: 1440, height: 900 };
const card = { width: 320, height: 180 };

test('steps move one at a time and stop at both ends', () => {
  assert.equal(stepFrom(0, 1, 7), 1);
  assert.equal(stepFrom(6, 1, 7), null);
  assert.equal(stepFrom(3, -1, 7), 2);
  assert.equal(stepFrom(0, -1, 7), null);
});

test('several targets are highlighted as one box, and hidden ones are left out', () => {
  assert.deepEqual(unionBox([{ top: 70, left: 20, width: 260, height: 32 }, { top: 110, left: 20, width: 260, height: 170 }, { top: 0, left: 0, width: 0, height: 0 }]), { top: 70, left: 20, width: 260, height: 210 });
  assert.equal(unionBox([{ top: 5, left: 5, width: 0, height: 20 }]), null);
  assert.equal(unionBox([]), null);
});

test('the card sits beside its target on the side asked for', () => {
  assert.deepEqual(placeCard({ top: 20, left: 20, width: 260, height: 48 }, card, view, 'right'), { side: 'right', top: 20, left: 294 });
  assert.deepEqual(placeCard({ top: 104, left: 300, width: 580, height: 36 }, card, view, 'below'), { side: 'below', top: 154, left: 430 });
});

test('a tall target centres the card along it', () => {
  const placed = placeCard({ top: 10, left: 1082, width: 348, height: 880 }, card, view, 'left');
  assert.deepEqual(placed, { side: 'left', top: 360, left: 748 });
});

test('the card takes another side when the one asked for has no room, and stays in the window', () => {
  const nearRight = placeCard({ top: 16, left: 1200, width: 228, height: 32 }, card, view, 'right');
  assert.equal(nearRight.side, 'left');
  const corner = placeCard({ top: 16, left: 1300, width: 120, height: 32 }, card, { width: 1440, height: 900 }, 'below');
  assert.equal(corner.side, 'below');
  assert.equal(corner.left, 1440 - 320 - 12);
  const nowhere = placeCard({ top: 0, left: 0, width: 400, height: 300 }, card, { width: 400, height: 300 }, 'right');
  assert.ok(nowhere.left >= 12 && nowhere.top >= 12);
});

test('a card over a large target sits in its middle', () => {
  assert.deepEqual(placeCard({ top: 60, left: 0, width: 390, height: 540 }, { width: 340, height: 180 }, { width: 390, height: 844 }, 'over'), { side: 'over', top: 240, left: 25 });
});

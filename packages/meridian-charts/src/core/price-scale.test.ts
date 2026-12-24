import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measuredLabel } from './price-scale';

test('labels of one shape measure the same whatever their digits, so a drag does not resize the axis', () => {
  assert.equal(measuredLabel('3,611.11'), measuredLabel('3,588.08'));
  assert.equal(measuredLabel('1.11%'), '0.00%');
  assert.notEqual(measuredLabel('999.9'), measuredLabel('1000.0'));
});

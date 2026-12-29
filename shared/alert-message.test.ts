import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alertMessage, onOneLine } from './alert-message';

const alert = { note: '', level: 1.085, symbol: 'EURUSD', digits: 5, isAsk: false, condition: 'crosses' } as const;

test('a fired alert says which way price went, the level, the note and the price now', () => {
  assert.deepEqual(alertMessage({ ...alert, note: 'Breakout', previous: 1.084, price: 1.0851 }), { title: 'EURUSD Crossing Up 1.08500', body: 'Breakout\nPrice is now 1.08510' });
  assert.equal(alertMessage({ ...alert, condition: 'below', previous: 1.086, price: 1.085 }).title, 'EURUSD Crossing Down 1.08500');
  assert.equal(onOneLine(alertMessage({ ...alert, note: 'Breakout', previous: 1.084, price: 1.0851 })), 'EURUSD Crossing Up 1.08500, Breakout, Price is now 1.08510');
});

test('an alert already past its level when it was set does not claim a crossing', () => {
  assert.equal(alertMessage({ ...alert, condition: 'above', price: 1.09 }).title, 'EURUSD Above 1.08500');
  assert.equal(alertMessage({ ...alert, condition: 'above', previous: 1.089, price: 1.09 }).title, 'EURUSD Above 1.08500');
});

test('a zone is entered, the ask is named, and an unknown price is left out', () => {
  assert.deepEqual(alertMessage({ ...alert, symbol: 'XAUUSD', digits: 2, level: 3540, note: '1H POI', condition: 'below', zone: { low: 3530, high: 3540 }, previous: 3541, price: 3539.8 }), { title: 'XAUUSD Entering 3,530.00 - 3,540.00', body: '1H POI\nPrice is now 3,539.80' });
  assert.equal(alertMessage({ ...alert, isAsk: true, price: 1.0852 }).body, 'Ask is now 1.08520');
  assert.deepEqual(alertMessage({ ...alert, condition: 'below' }), { title: 'EURUSD Below 1.08500', body: '' });
});

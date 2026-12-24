import test from 'node:test';
import assert from 'node:assert/strict';
import { alertOwner, evaluateAlert, movedAlert, restoreAlerts, type PriceAlert } from './price-alerts-model';

const alert: PriceAlert = { id: 'one', symbol: 'EURUSD', profileId: 'demo', condition: 'bidAbove', price: 1.1, createdAt: 1000, triggeredAt: null, isEnabled: true };
const tick = { symbol: 'EURUSD', bid: 1.1, ask: 1.2, last: 0, volume: 1, time: 1001 };

test('alerts use their chosen side and inclusive threshold', () => {
  assert.equal(evaluateAlert(alert, tick, 'demo'), true);
  assert.equal(evaluateAlert({ ...alert, condition: 'bidBelow', price: 1.09 }, tick, 'demo'), false);
  assert.equal(evaluateAlert({ ...alert, condition: 'askAbove', price: 1.15 }, tick, 'demo'), true);
  assert.equal(evaluateAlert({ ...alert, condition: 'askBelow', price: 1.15 }, tick, 'demo'), false);
});

test('alerts ignore other accounts, symbols and previously fired state', () => {
  assert.equal(evaluateAlert(alert, tick, 'other'), false);
  assert.equal(evaluateAlert(alert, { ...tick, symbol: 'GBPUSD' }, 'demo'), false);
  assert.equal(evaluateAlert({ ...alert, triggeredAt: 1001 }, tick, 'demo'), false);
  assert.equal(evaluateAlert({ ...alert, isEnabled: false }, tick, 'demo'), false);
  assert.equal(evaluateAlert(alert, { ...tick, bid: NaN }, 'demo'), false);
});

test('a broker clock behind this computer does not hold an alert back', () => {
  assert.equal(evaluateAlert(alert, { ...tick, time: alert.createdAt - 3 * 3_600_000 }, 'demo'), true);
});

test('a data feed market needs no account and fires on any', () => {
  assert.equal(alertOwner('OPENTERM:XAUUSD', null), '');
  assert.equal(alertOwner('EURUSD', null), null);
  assert.equal(alertOwner('SYNTHETIC:DXY', 'demo'), 'demo');
  const feed = { ...alert, profileId: '', symbol: 'OPENTERM:EURUSD' };
  assert.equal(evaluateAlert(feed, { ...tick, symbol: 'OPENTERM:EURUSD' }, null), true);
  assert.equal(evaluateAlert(feed, { ...tick, symbol: 'OPENTERM:EURUSD' }, 'demo'), true);
  assert.deepEqual(restoreAlerts([feed]), [feed]);
});

test('an alert moved across the price waits for it from the other side and does not fire at once', () => {
  const above = movedAlert(alert, 1.12, tick);
  const below = movedAlert(alert, 1.05, tick);
  assert.deepEqual([above.condition, below.condition], ['bidAbove', 'bidBelow']);
  assert.equal(evaluateAlert(above, tick, 'demo'), false);
  assert.equal(evaluateAlert(below, tick, 'demo'), false);
  assert.equal(movedAlert({ ...alert, condition: 'askAbove' }, 1.15, tick).condition, 'askBelow');
  assert.equal(movedAlert(alert, 1.05, undefined).condition, 'bidAbove');
});

test('restore filters corrupt or invalid alert records', () => {
  assert.deepEqual(restoreAlerts([alert, { ...alert, condition: 'unknown' }, { ...alert, price: -1 }, { ...alert, triggeredAt: undefined }, null]), [alert]);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_PRICE_ALERTS, readDeviceAlerts, readPushTarget, readWebPushToken, webPushToken } from '../../shared/feed-alerts';
import { canPush, pushedAlerts, withFired } from './alert-push-model';
import type { PriceAlert } from './price-alerts-model';

const alert = (fields: Partial<PriceAlert> = {}): PriceAlert => ({ id: 'one', symbol: 'OPENTERM:EURUSD', profileId: '', condition: 'bidAbove', price: 1.1, createdAt: 1, triggeredAt: null, isEnabled: true, ...fields });
const zone = { low: 1.08, high: 1.1, label: '1H POI', drawingId: 'box', isInside: false };

test('an armed alert on a feed market goes to the server under the feed\'s own name, and reads back the same', () => {
  const pushed = pushedAlerts([alert(), alert({ id: 'two', condition: 'askBelow', zone })]);
  assert.deepEqual(pushed.map(({ id, symbol, condition, side, note }) => [id, symbol, condition, side, note]), [
    ['one', 'EURUSD', 'above', undefined, ''],
    ['two', 'EURUSD', 'below', 'ask', '1H POI'],
  ]);
  assert.deepEqual(pushed.map((item) => item.zone), [undefined, { low: 1.08, high: 1.1 }]);
  assert.deepEqual(readDeviceAlerts({ prices: pushed }).prices, pushed);
});

test('alerts the server cannot check stay with the page', () => {
  assert.ok(canPush(alert()));
  for (const left of [alert({ symbol: 'HYPERLIQUID:BTC' }), alert({ symbol: 'SYNTHETIC:DXY' }), alert({ symbol: 'EURUSD', profileId: 'demo' }), alert({ triggeredAt: 5 }), alert({ isEnabled: false }), alert({ zone: { ...zone, isInside: true } })]) {
    assert.equal(canPush(left), false, JSON.stringify(left));
  }
  const many = Array.from({ length: MAX_PRICE_ALERTS + 1 }, (_, index) => alert({ id: String(index) }));
  assert.deepEqual([pushedAlerts(many).length, pushedAlerts(many)[0].id], [MAX_PRICE_ALERTS, '1'], 'the oldest is left out');
});

test('what fired on the server is marked here, unless the alert has moved since', () => {
  const alerts = [alert(), alert({ id: 'two' })];
  const [first, second] = pushedAlerts(alerts);
  assert.equal(withFired(alerts, [first, second]), alerts, 'the same list when nothing fired');
  const marked = withFired(alerts, [{ ...first, triggeredAt: 9 }, second]);
  assert.deepEqual(marked.map(({ triggeredAt, isEnabled }) => [triggeredAt, isEnabled]), [[9, false], [null, true]]);
  const moved = [alert({ price: 1.2 })];
  assert.equal(withFired(moved, [{ ...first, triggeredAt: 9 }]), moved);
});

test('a push subscription survives its trip as a token, and an opened notification names only a real market', () => {
  const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/a:b', keys: { p256dh: 'BKey_-1', auth: 'auth' } };
  const token = webPushToken(subscription);
  assert.match(token, /^[\x21-\x7e]+$/, 'the server refuses spaces');
  assert.deepEqual(readWebPushToken(token), subscription);
  for (const broken of ['', 'null', '{}', '{"endpoint":"https://x"}', 'token-1']) assert.equal(readWebPushToken(broken), undefined);
  assert.deepEqual(readPushTarget({ kind: 'price', symbol: 'EURUSD', alertId: 'x' }), { kind: 'price', symbol: 'EURUSD' });
  assert.deepEqual(readPushTarget({ kind: 'price', symbol: '<img src=x>' }), { kind: 'price' });
  assert.equal(readPushTarget({ kind: 'other' }), undefined);
});

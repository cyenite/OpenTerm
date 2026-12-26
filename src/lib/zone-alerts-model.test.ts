import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Drawing } from './chart-model';
import { evaluateAlert, restoreAlerts, type PriceAlert } from './price-alerts-model';
import { armedOnZone, canAlertOn, followDrawings, leftZone, rangeOf, type FollowedAlerts, type PlacedDrawing } from './zone-alerts-model';

const quote = (bid: number) => ({ bid, ask: bid + 0.0001 });
const tick = (bid: number) => ({ ...quote(bid), symbol: 'EURUSD', last: 0, volume: 1, time: 1 });
const drawing = (prices: number[], type = 'rectangle', text?: string): Drawing => ({
  type, text, id: 'box', paneId: 'price', anchors: prices.map((price, index) => ({ price, time: index })), style: { lineColor: '#fff', lineWidth: 1, lineStyle: 'solid' }, locked: false, visible: true, zIndex: 0, createdAt: 0,
});
const blank: PriceAlert = { id: 'one', symbol: 'EURUSD', profileId: 'demo', condition: 'bidBelow', price: 1.1, createdAt: 1, triggeredAt: null, isEnabled: true };
const zone = { low: 1.1, high: 1.2, label: '', drawingId: 'box' };
const fires = (alert: PriceAlert, bid: number) => evaluateAlert(alert, tick(bid), 'demo');

test('a zone is reached at its near edge from either side', () => {
  const above = armedOnZone(blank, zone, quote(1.3));
  assert.deepEqual([above.price, above.condition], [1.2, 'bidBelow']);
  assert.deepEqual([fires(above, 1.21), fires(above, 1.2), fires(above, 1.05)], [false, true, true]);
  const below = armedOnZone(blank, zone, quote(1));
  assert.deepEqual([below.price, below.condition], [1.1, 'bidAbove']);
  assert.deepEqual([fires(below, 1.09), fires(below, 1.1)], [false, true]);
});

test('with price inside, the alert waits for it to leave and come back', () => {
  const inside = armedOnZone(blank, zone, quote(1.15));
  assert.equal(fires(inside, 1.15), false);
  assert.equal(leftZone(inside, quote(1.18)), inside);
  const left = leftZone(inside, quote(1.21));
  assert.deepEqual([left.zone?.isInside, left.condition], [false, 'bidBelow']);
  assert.deepEqual([fires(left, 1.21), fires(left, 1.19)], [false, true]);
  assert.equal(armedOnZone(blank, zone, undefined).zone?.isInside, true);
});

test('rectangles and horizontal lines can hold an alert, whichever corner came first', () => {
  assert.deepEqual(rangeOf(drawing([1.234567, 1.1]), 4), { low: 1.1, high: 1.2346 });
  assert.deepEqual(rangeOf(drawing([1.1], 'horizontal-line'), 5), { low: 1.1, high: 1.1 });
  assert.equal(canAlertOn(drawing([1.1, 1.2], 'trend-line')), false);
  assert.equal(canAlertOn(drawing([1.1, 1.2])), true);
});

const follow = (current: FollowedAlerts, shown: Drawing | null, { seen = ['box'], instrument = 'EURUSD', bid = 1.3 } = {}) => followDrawings(current, {
  placed: new Map<string, PlacedDrawing>(shown ? [['box', { instrument, drawing: shown }]] : []),
  seen: new Set(seen),
  quoteOf: () => quote(bid),
  digitsOf: () => 5,
  instrumentOf: (symbol) => symbol,
});
const armed: FollowedAlerts = { alerts: [armedOnZone(blank, zone, quote(1.3))], parked: [] };

test('an alert follows its drawing when it moves, and never fires for being moved', () => {
  assert.equal(follow(armed, drawing([1.1, 1.2])), armed);
  const [moved] = follow(armed, drawing([1.25, 1.35])).alerts;
  assert.deepEqual([moved.zone?.low, moved.zone?.high, moved.zone?.isInside], [1.25, 1.35, true]);
  assert.equal(fires(moved, 1.3), false);
  assert.equal(follow(armed, drawing([1.1, 1.2], 'rectangle', '1H POI')).alerts[0].zone?.label, '1H POI');
});

test('a chart switched to another market does not move the alert', () => {
  assert.equal(follow(armed, drawing([60_000, 61_000]), { instrument: 'BTCUSD' }), armed);
});

test('deleting the drawing takes its alert along, and undo brings it back', () => {
  const gone = follow(armed, null);
  assert.deepEqual([gone.alerts.length, gone.parked.length], [0, 1]);
  const back = follow(gone, drawing([1.1, 1.2]));
  assert.deepEqual([back.alerts.length, back.parked.length, back.alerts[0].id], [1, 0, 'one']);
});

test('an alert synced ahead of its drawing is kept', () => {
  assert.equal(follow(armed, null, { seen: [] }), armed);
});

test('a fired alert stays as it was when its drawing goes', () => {
  const fired: FollowedAlerts = { alerts: [{ ...armed.alerts[0], triggeredAt: 5, isEnabled: false }], parked: [] };
  assert.equal(follow(fired, null), fired);
});

test('saved zones are checked', () => {
  const [alert] = armed.alerts;
  assert.deepEqual(restoreAlerts([alert, { ...alert, zone: { ...alert.zone, low: 9 } }, { ...alert, zone: 'box' }]), [alert]);
});

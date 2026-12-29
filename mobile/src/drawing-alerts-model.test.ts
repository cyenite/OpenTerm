import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SerializedDrawing } from '@meridian/charts';
import type { PriceAlert } from '../../shared/feed-alerts';
import { drawingPrice, followDrawings, type FollowedAlerts } from './drawing-alerts-model';

const drawing = (type: string, ...prices: number[]) => ({ id: 'drawing', type, anchors: prices.map((price, time) => ({ time, price })) }) as unknown as SerializedDrawing;
const alert = (patch: Partial<PriceAlert> = {}): PriceAlert => ({ id: 'alert', symbol: 'XAUUSD', condition: 'crosses', price: 100, note: '', isOnce: true, isEnabled: true, createdAt: 1, triggeredAt: null, ...patch });
const linked = (patch: Partial<FollowedAlerts> = {}): FollowedAlerts => ({ links: [{ edge: 'high', symbol: 'XAUUSD', alertId: 'alert', drawingId: 'drawing' }], prices: [alert()], parked: [], ...patch });
const follow = (current: FollowedAlerts, ...drawings: SerializedDrawing[]) => followDrawings(current, () => drawings, () => 2);

test('an alert starts at the line, or at the edge of a zone nearest the price', () => {
  assert.deepEqual(drawingPrice(drawing('horizontal-line', 100.126), 2, 90), { edge: 'high', price: 100.13 });
  assert.deepEqual(drawingPrice(drawing('rectangle', 110, 100), 2, 95), { edge: 'low', price: 100 });
  assert.deepEqual(drawingPrice(drawing('rectangle', 110, 100), 2, 130), { edge: 'high', price: 110 });
  assert.deepEqual(drawingPrice(drawing('trend-line', 100, 110), 2, 90), null);
});

test('an alert moves with its drawing, on the edge it was set on', () => {
  assert.equal(follow(linked(), drawing('rectangle', 90, 105)).prices[0].price, 105);
});

test('nothing changes while the drawing stays put', () => {
  const current = linked();
  assert.equal(follow(current, drawing('horizontal-line', 100)), current);
});

test('deleting the drawing takes its alert away, and undoing that brings it back', () => {
  const away = follow(linked());
  assert.deepEqual([away.prices.length, away.parked.length, away.links.length], [0, 1, 1]);
  assert.equal(follow(away), away);
  const back = follow(away, drawing('horizontal-line', 101));
  assert.deepEqual([back.prices[0].price, back.parked.length], [101, 0]);
});

test('an alert that fired stays where it fired', () => {
  const current = linked({ prices: [alert({ triggeredAt: 5 })] });
  assert.equal(follow(current), current);
  assert.equal(follow(current, drawing('horizontal-line', 120)), current);
});

test('a link whose alert was deleted is forgotten, and other alerts are left alone', () => {
  const other = alert({ id: 'other' });
  const next = follow(linked({ prices: [other] }), drawing('horizontal-line', 120));
  assert.deepEqual([next.links, next.prices], [[], [other]]);
});

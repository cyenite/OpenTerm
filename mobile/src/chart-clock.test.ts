import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barTimeLabel, fieldOf, timeframeReaching, timeOfField } from './chart-clock';

const DAY = 86_400_000;
const summer = Date.UTC(2026, 6, 1, 12, 30);

test('a date field shows the chart clock and reads back to the same time', () => {
  assert.equal(fieldOf(summer, 'Europe/Bucharest', 'M15'), '2026-07-01T15:30');
  assert.equal(timeOfField('2026-07-01T15:30', 'Europe/Bucharest', 'M15'), summer);
});

test('daily bars are dates in no zone', () => {
  const day = Date.UTC(2026, 6, 1);
  assert.equal(fieldOf(day, 'America/New_York', 'D1'), '2026-07-01');
  assert.equal(timeOfField('2026-07-01', 'America/New_York', 'D1'), day);
  assert.match(barTimeLabel(day, 'America/New_York', 'D1'), /\b1\b/);
});

test('an unfinished date is no time', () => {
  assert.equal(timeOfField('', 'local', 'M15'), null);
});

test('a date too far back for this timeframe moves up to the first that reaches it, daily at most', () => {
  const now = Date.UTC(2026, 11, 29);
  assert.equal(timeframeReaching(now - DAY, now, 'M15'), 'M15');
  assert.notEqual(timeframeReaching(now - 2 * 365 * DAY, now, 'M1'), 'M1');
  assert.equal(timeframeReaching(now - 100 * 365 * DAY, now, 'H4'), 'D1');
});

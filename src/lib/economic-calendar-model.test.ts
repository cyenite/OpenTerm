import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NewsEvent } from '../../shared/news';
import { calendarDays, defaultCalendarFilter, restoreCalendarFilter, shownEvents, untilLabel } from './economic-calendar-model';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const event = (time: number, impact: NewsEvent['impact'], currency = 'USD', title = 'CPI'): NewsEvent => ({ time, impact, currency, title });

const now = at(15, 12);
const events = [
  event(at(14, 9), 'high', 'USD', 'Yesterday'),
  event(at(15, 11, 45), 'high', 'EUR', 'Just out'),
  event(at(15, 11), 'high', 'GBP', 'An hour ago'),
  event(at(15, 14), 'low', 'JPY', 'Low today'),
  event(at(16, 8), 'medium', 'USD', 'Tomorrow'),
  event(at(17, 8), 'high', 'CNY', 'Later'),
  event(at(18, 8), 'high', 'All', 'Everyone'),
];

test('upcoming keeps releases from half an hour ago on, of the chosen impacts', () => {
  assert.deepEqual(shownEvents(events, defaultCalendarFilter, now).map((item) => item.title), ['Just out', 'Tomorrow', 'Later', 'Everyone']);
});

test('today and this week, and a currency filter', () => {
  const today = shownEvents(events, { range: 'today', impacts: ['high', 'medium', 'low'], currencies: [] }, now);
  assert.deepEqual(today.map((item) => item.title), ['An hour ago', 'Just out', 'Low today']);
  const usd = shownEvents(events, { range: 'week', impacts: ['high', 'medium'], currencies: ['USD'] }, now);
  assert.deepEqual(usd.map((item) => item.title), ['Yesterday', 'Tomorrow', 'Everyone']);
});

test('days are grouped in order and named Today and Tomorrow', () => {
  const days = calendarDays(shownEvents(events, { ...defaultCalendarFilter, range: 'week' }, now), now);
  assert.deepEqual(days.map((day) => day.events.length), [1, 2, 1, 1, 1]);
  assert.equal(days[1].label, 'Today');
  assert.equal(days[2].label, 'Tomorrow');
});

test('a countdown for the next day only', () => {
  assert.equal(untilLabel(now + 30_000, now), 'now');
  assert.equal(untilLabel(now + 25 * 60_000, now), 'in 25 min');
  assert.equal(untilLabel(now + 5 * 3_600_000, now), 'in 5 h');
  assert.equal(untilLabel(now - 60_000, now), null);
  assert.equal(untilLabel(now + 25 * 3_600_000, now), null);
});

test('a saved filter keeps only known values, in declaration order', () => {
  assert.deepEqual(restoreCalendarFilter({ range: 'today', impacts: ['low', 'bogus', 'high'], currencies: ['GBP', 'XYZ', 'USD'] }), { range: 'today', impacts: ['high', 'low'], currencies: ['USD', 'GBP'] });
  assert.deepEqual(restoreCalendarFilter('junk'), defaultCalendarFilter);
  assert.deepEqual(restoreCalendarFilter({ range: 'month' }).range, 'upcoming');
});

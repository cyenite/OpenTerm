import assert from 'node:assert/strict';
import { test } from 'node:test';
import { timeTicks } from '@meridian/charts/core/time-ticks';
import { brokerZone, chartTimeOffset, chartTimeOfShown, isChartTimeZone, offsetLabel, searchZones, shownChartTime, zoneChoices } from './chart-time-zone';
import type { ServerClock } from './server-clock';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const iso = (time: number) => new Date(time).toISOString().slice(0, 16);

// A server on UTC+2 in winter and UTC+3 in summer, as most MT5 brokers are.
const easternEurope: ServerClock = { weeks: [], bySeason: { 'false-false': 2 * HOUR, 'true-true': 3 * HOUR, 'true-false': 3 * HOUR, 'false-true': 2 * HOUR }, reportedMs: 2 * HOUR };

test('UTC bars move to the zone, with its daylight saving', () => {
  const offset = chartTimeOffset('Europe/Bucharest', null);
  assert.equal(iso(shownChartTime(Date.UTC(2026, 11, 24, 16), offset, HOUR)), '2026-12-24T18:00');
  assert.equal(iso(shownChartTime(Date.UTC(2026, 6, 1, 16), offset, HOUR)), '2026-07-01T19:00');
});

test('MT5 bars leave the server clock before they move to the zone', () => {
  const london = chartTimeOffset('Europe/London', easternEurope);
  assert.equal(iso(shownChartTime(Date.UTC(2026, 11, 23, 10), london, HOUR)), '2026-12-23T08:00');
  assert.equal(iso(shownChartTime(Date.UTC(2026, 6, 1, 10), london, HOUR)), '2026-07-01T08:00');
  const bucharest = chartTimeOffset('Europe/Bucharest', easternEurope);
  assert.equal(iso(shownChartTime(Date.UTC(2026, 11, 23, 10), bucharest, HOUR)), '2026-12-23T10:00');
});

test('broker time and unreadable zones leave bar times alone', () => {
  assert.equal(chartTimeOffset(brokerZone, null), null);
  assert.equal(chartTimeOffset('Mars/Olympus', null), null);
  assert.equal(isChartTimeZone('Mars/Olympus'), false);
  assert.equal(isChartTimeZone('Europe/Bucharest'), true);
  assert.equal(isChartTimeZone(7), false);
});

test('daily bars keep their date west of the broker', () => {
  const offset = chartTimeOffset('America/New_York', null);
  const day = Date.UTC(2026, 11, 24);
  assert.equal(shownChartTime(day, offset, DAY), day);
  assert.equal(iso(shownChartTime(day, offset, HOUR)), '2026-12-23T19:00');
});

test('a printed time leads back to its bar, across clock changes too', () => {
  const offset = chartTimeOffset('Europe/Bucharest', null);
  // Romania's clocks went forward on 2026-03-29 at 01:00 UTC.
  for (let time = Date.UTC(2026, 2, 28, 20); time < Date.UTC(2026, 2, 29, 6); time += HOUR) {
    assert.equal(iso(chartTimeOfShown(shownChartTime(time, offset, HOUR), offset, HOUR)), iso(time));
  }
});

test('the axis starts a new day at the zone\'s midnight', () => {
  const times = Array.from({ length: 48 }, (_, index) => Date.UTC(2026, 11, 23) + index * HOUR);
  const offset = chartTimeOffset('Europe/Bucharest', null)!;
  const ticks = timeTicks(times, 0, 47, 40, 90, (time) => time + offset(time));
  const midnight = ticks.find((tick) => tick.label === '24' && tick.isMajor);
  assert.equal(iso(times[midnight!.index]), '2026-12-23T22:00');
});

test('offsets read as people write them', () => {
  assert.equal(offsetLabel(0), 'UTC');
  assert.equal(offsetLabel(2 * HOUR), 'UTC+2');
  assert.equal(offsetLabel(-3.5 * HOUR), 'UTC-3:30');
  assert.equal(offsetLabel(5.75 * HOUR), 'UTC+5:45');
});

test('zones are found by city, region and offset', () => {
  const choices = zoneChoices(Date.UTC(2026, 11, 24));
  assert.deepEqual(searchZones(choices, 'buch').map((choice) => [choice.label, choice.offset]), [['Bucharest', 'UTC+2']]);
  assert.ok(searchZones(choices, 'europe').some((choice) => choice.label === 'London'));
  const plusTwo = searchZones(choices, 'utc+2');
  assert.ok(plusTwo.some((choice) => choice.label === 'Bucharest') && plusTwo.every((choice) => choice.offset === 'UTC+2'));
  assert.ok(searchZones(choices, 'new york').length === 1);
});

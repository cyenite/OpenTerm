import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextSessionChange, sessionStatuses, STRIP_AFTER_MS, STRIP_BEFORE_MS, timeLeft } from './session-status';

const iso = (time: number) => new Date(time).toISOString().slice(0, 16);
const byKey = (now: number) => Object.fromEntries(sessionStatuses(now).map((status) => [status.key, status]));

test('a session open now closes at the end of its band', () => {
  // Wednesday 2026-01-14 12:00 UTC: London opened at 08:00 GMT and closes at 17:00.
  const now = Date.UTC(2026, 0, 14, 12);
  const london = byKey(now).london;
  assert.equal(london.isOpen, true);
  assert.equal(iso(london.changeAt), '2026-01-14T17:00');
});

test('a closed session reports its next opening', () => {
  // 12:00 UTC is 21:00 in Tokyo, after its 18:00 close; it reopens at 09:00 JST, 00:00 UTC.
  const now = Date.UTC(2026, 0, 14, 12);
  const tokyo = byKey(now).tokyo;
  assert.equal(tokyo.isOpen, false);
  assert.equal(iso(tokyo.changeAt), '2026-01-15T00:00');
});

test('bands stay inside the strip and skip the weekend', () => {
  // Saturday 2026-01-17 12:00 UTC: nothing is open, and New York next opens on Monday.
  const now = Date.UTC(2026, 0, 17, 12);
  const statuses = sessionStatuses(now);
  assert.ok(statuses.every((status) => !status.isOpen));
  assert.equal(iso(byKey(now).newYork.changeAt), '2026-01-19T13:00');
  for (const status of statuses) {
    for (const band of status.bands) {
      assert.ok(band.start >= now - STRIP_BEFORE_MS && band.end <= now + STRIP_AFTER_MS);
      assert.ok(band.end > band.start);
    }
  }
  assert.equal(sessionStatuses(now).find((status) => status.key === 'london')!.bands.length, 0);
});

test('the next change is the open session that closes first', () => {
  // Wednesday 14:00 UTC: London closes at 17:00 and New York at 22:00.
  assert.equal(nextSessionChange(sessionStatuses(Date.UTC(2026, 0, 14, 14))).key, 'london');
  // Saturday: none is open, and Sydney opens first.
  const weekend = nextSessionChange(sessionStatuses(Date.UTC(2026, 0, 17, 12)));
  assert.deepEqual([weekend.key, weekend.isOpen], ['sydney', false]);
});

test('time left rounds up to the minute', () => {
  assert.equal(timeLeft(20 * 60_000 + 1), '21m');
  assert.equal(timeLeft(125 * 60_000), '2h 5m');
  assert.equal(timeLeft(27 * 3_600_000), '1d 3h');
});

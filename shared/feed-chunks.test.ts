import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Bar } from './protocol';
import { chunkAt, chunkKey, chunkRange, chunkThrough, decodeChunk, encodeChunk, feedPeriodOf, hasClosedSince, previousChunk, symbolSlug } from './feed-chunks';

const M1 = feedPeriodOf('M1')!;
const H1 = feedPeriodOf('H1')!;
const D1 = feedPeriodOf('D1')!;

test('chunks round-trip prices, gaps, falling bars and big quotes exactly', () => {
  const bars: Bar[] = [
    { time: Date.UTC(2026, 10, 2, 0, 0) / 1000, open: 1.10012, high: 1.10051, low: 1.09987, close: 1.09991, volume: 42 },
    { time: Date.UTC(2026, 10, 2, 0, 1) / 1000, open: 1.09991, high: 1.09991, low: 1.0991, close: 1.09915, volume: 0 },
    { time: Date.UTC(2026, 10, 2, 3, 7) / 1000, open: 1.10203, high: 1.10301, low: 1.10203, close: 1.103, volume: 3_000_000_000 },
  ];
  const chunk = { digits: 5, through: Date.UTC(2026, 10, 2, 4) / 1000, bars };
  assert.deepEqual(decodeChunk(encodeChunk(chunk)), chunk);
  const index = { digits: 2, through: 1_800_000_000, bars: [{ time: 1_799_000_040, open: 43_210.12, high: 43_999.99, low: 42_001.5, close: 43_000, volume: 7 }] };
  assert.deepEqual(decodeChunk(encodeChunk(index)), index);
  assert.deepEqual(decodeChunk(encodeChunk({ digits: 3, through: 5, bars: [] })), { digits: 3, through: 5, bars: [] });
  const quiet = Array.from({ length: 1_000 }, (_, index): Bar => {
    const open = 1.1 + (index % 7) * 0.00003;
    return { time: bars[0].time + index * 60, open, high: open + 0.00008, low: open - 0.00005, close: open + 0.00002, volume: 120 + (index % 40) };
  });
  assert.ok(encodeChunk({ digits: 5, through: 0, bars: quiet }).length / quiet.length < 8, 'a quiet M1 bar takes a few bytes');
  assert.throws(() => decodeChunk(new Uint8Array([1, 2, 3, 4, 5])), /Not a bar chunk/);
  assert.throws(() => decodeChunk(encodeChunk(chunk).subarray(0, 12)), /ends early/);
});

test('monthly and yearly chunks cover UTC calendar periods and step back across years', () => {
  assert.equal(chunkAt(M1, Date.UTC(2026, 11, 31, 23, 59) / 1000), '2026-12');
  assert.equal(chunkAt(H1, Date.UTC(2026, 11, 31, 23) / 1000), '2026');
  assert.deepEqual(chunkRange(M1, '2026-12'), { from: Date.UTC(2026, 11, 1) / 1000, to: Date.UTC(2027, 0, 1) / 1000 });
  assert.deepEqual(chunkRange(H1, '2026'), { from: Date.UTC(2026, 0, 1) / 1000, to: Date.UTC(2027, 0, 1) / 1000 });
  assert.equal(chunkRange(M1, '2026'), undefined);
  assert.equal(chunkRange(H1, '2026-01'), undefined);
  assert.equal(chunkRange(M1, '2026-13'), undefined);
  assert.equal(chunkRange(M1, '../x'), undefined);
  assert.equal(previousChunk(M1, '2026-01'), '2025-12');
  assert.equal(previousChunk(H1, '2026'), '2025');
});

test('a chunk is final only once a whole period has passed since its last bar could open', () => {
  const range = chunkRange(M1, '2026-11')!;
  assert.equal(chunkThrough(M1, range, range.to - 1), range.to - 61);
  assert.equal(chunkThrough(M1, range, range.to + 59) < range.to, true);
  assert.equal(chunkThrough(M1, range, range.to + 60), range.to);
});

test('keys spell awkward symbol names so no two names share a file', () => {
  assert.equal(symbolSlug('EURUSD'), 'EURUSD');
  assert.equal(symbolSlug('US30#'), 'US30_23');
  assert.equal(symbolSlug('BTC/USD'), 'BTC_2fUSD');
  assert.equal(symbolSlug('A_23'), 'A_5f23');
  assert.notEqual(symbolSlug('A#'), symbolSlug('A_23'));
  assert.equal(chunkKey('US30#', M1, '2026-11', true), 'bars/US30_23/M1/2026-11.otb.gz');
  assert.equal(chunkKey('US30#', M1, '2026-12', false), 'bars/US30_23/M1/2026-12.open.otb.gz');
});

test('an open copy is stale exactly when a bar can have closed since it was written', () => {
  const at = (hour: number, minute: number, second = 0) => Date.UTC(2026, 11, 14, hour, minute, second) / 1000;
  assert.equal(hasClosedSince(M1, at(8, 24, 37), at(8, 24, 59)), false);
  assert.equal(hasClosedSince(M1, at(8, 24, 37), at(8, 25, 30)), true, 'the 08:25 bar is missing (seen live)');
  assert.equal(hasClosedSince(M1, at(8, 25), at(8, 25, 1)), true);
  assert.equal(hasClosedSince(D1, at(21, 10), at(21, 50)), false);
  assert.equal(hasClosedSince(D1, at(21, 30), at(22, 30)), true, 'a broker D1 opening at 22:00 counts');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LoadRetry } from './load-retry';

test('each retry waits twice as long, up to a minute, until a load succeeds', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const retry = new LoadRetry();
  let runs = 0;
  for (const wait of [2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000]) {
    const before = runs;
    retry.schedule(() => { runs++; });
    t.mock.timers.tick(wait - 1);
    assert.equal(runs, before);
    t.mock.timers.tick(1);
    assert.equal(runs, before + 1);
  }
  retry.reset();
  retry.schedule(() => { runs = 0; });
  t.mock.timers.tick(2_000);
  assert.equal(runs, 0);
});

test('a cancelled retry never runs, and a new one replaces the last', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const retry = new LoadRetry();
  const ran: string[] = [];
  retry.schedule(() => ran.push('first'));
  retry.schedule(() => ran.push('second'));
  t.mock.timers.tick(60_000);
  retry.schedule(() => ran.push('third'));
  retry.cancel();
  t.mock.timers.tick(60_000);
  assert.deepEqual(ran, ['second']);
});

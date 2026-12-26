import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPartsWhenIdle, OnDemandPart } from './on-demand';

test('a part is read once, however often it is asked for, and is there at once afterwards', async () => {
  let reads = 0;
  const part = new OnDemandPart(async () => { reads++; return 'page'; });
  assert.equal(part.loaded, null);
  assert.deepEqual(await Promise.all([part.load(), part.load()]), ['page', 'page']);
  assert.equal(await part.load(), 'page');
  assert.equal(part.loaded, 'page');
  assert.equal(reads, 1);
});

test('a failed read is tried again on the next request', async () => {
  let reads = 0;
  const part = new OnDemandPart(async () => { if (!reads++) throw new Error('offline'); return 'page'; });
  await assert.rejects(part.load(), /offline/);
  assert.equal(await part.load(), 'page');
});

test('an idle window loads every part in turn, past one that fails', async () => {
  const order: string[] = [];
  const parts = ['first', 'broken', 'last'].map((name) => new OnDemandPart(async () => {
    order.push(name);
    if (name === 'broken') throw new Error('gone');
    return name;
  }));
  await loadPartsWhenIdle(0);
  assert.deepEqual(order, ['first', 'broken', 'last']);
  assert.deepEqual(parts.map((part) => part.loaded), ['first', null, 'last']);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from './events';

test('listeners run in order with their arguments, and once runs once', () => {
  const emitter = new EventEmitter();
  const calls: string[] = [];
  emitter.on('data', (value: string) => calls.push(`on ${value}`));
  emitter.once('data', (value: string) => calls.push(`once ${value}`));
  assert.equal(emitter.emit('data', 'a'), true);
  emitter.emit('data', 'b');
  assert.deepEqual(calls, ['on a', 'once a', 'on b']);
  assert.equal(emitter.listenerCount('data'), 1);
});

test('off removes one listener, and a listener removed mid-emit still runs that time', () => {
  const emitter = new EventEmitter();
  const calls: number[] = [];
  const second = () => calls.push(2);
  emitter.on('tick', () => { calls.push(1); emitter.off('tick', second); });
  emitter.on('tick', second);
  emitter.emit('tick');
  emitter.emit('tick');
  assert.deepEqual(calls, [1, 2, 1]);
});

test('an unheard error is thrown, a heard one is not', () => {
  const emitter = new EventEmitter();
  assert.throws(() => emitter.emit('error', new Error('lost')), /lost/);
  emitter.on('error', () => undefined);
  assert.equal(emitter.emit('error', new Error('heard')), true);
  assert.equal(emitter.removeAllListeners().emit('other'), false);
});

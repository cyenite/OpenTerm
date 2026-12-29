import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { DOUBLE_TAP_MS, LONG_PRESS_MS, TouchGestures, type PinchStep } from './touch-gestures';

interface Options {
  readonly canPinch?: boolean;
  readonly hasLongPress?: boolean;
}

function record(t: TestContext, { canPinch = true, hasLongPress = true }: Options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const log: string[] = [];
  const pinches: PinchStep[] = [];
  const touch = new TouchGestures({
    press: () => log.push('press'),
    tap: ({ x, y }) => log.push(`tap ${x},${y}`),
    doubleTap: () => log.push('doubleTap'),
    longPress: () => { log.push('longPress'); return hasLongPress; },
    dragStart: (from, p, _, isAfterPinch) => log.push(`dragStart ${from.x}>${p.x}${isAfterPinch ? ' after pinch' : ''}`),
    drag: ({ x }) => log.push(`drag ${x}`),
    dragEnd: () => log.push('dragEnd'),
    canPinch: () => canPinch,
    pinchStart: () => log.push('pinchStart'),
    pinch: (step) => pinches.push(step),
    cancel: () => log.push('cancel'),
  });
  return { log, touch, pinches };
}

test('a finger that rolls a little is still a tap, where it went down', (t) => {
  const { log, touch } = record(t);
  touch.down(1, { x: 50, y: 60 }, true);
  touch.move(1, { x: 54, y: 63 }, 10);
  touch.up(1, { x: 55, y: 63 }, 20);
  assert.deepEqual(log, ['press', 'tap 50,60']);
});

test('two quick taps in one place are a double tap, slow or distant ones are not', (t) => {
  const { log, touch } = record(t);
  const tap = (x: number, time: number) => { touch.down(1, { x, y: 0 }, true); touch.up(1, { x, y: 0 }, time); };
  tap(10, 100);
  tap(14, 250);
  assert.deepEqual(log.filter((entry) => entry !== 'press'), ['tap 10,0', 'doubleTap']);
  log.length = 0;
  tap(10, 1000);
  tap(80, 1100);
  tap(80, 1100 + DOUBLE_TAP_MS);
  assert.deepEqual(log.filter((entry) => entry !== 'press'), ['tap 10,0', 'tap 80,0', 'tap 80,0']);
});

test('a drag starts past the slop and does not end in a tap', (t) => {
  const { log, touch } = record(t);
  touch.down(1, { x: 0, y: 0 }, true);
  touch.move(1, { x: 8, y: 0 }, 1);
  touch.move(1, { x: 12, y: 0 }, 2);
  touch.move(1, { x: 20, y: 0 }, 3);
  touch.up(1, { x: 20, y: 0 }, 4);
  assert.deepEqual(log, ['press', 'dragStart 0>12', 'drag 20', 'dragEnd']);
});

test('a long press can be dragged on, and lifting it is not a tap', (t) => {
  const { log, touch } = record(t);
  touch.down(1, { x: 0, y: 0 }, true);
  t.mock.timers.tick(LONG_PRESS_MS);
  touch.move(1, { x: 4, y: 0 }, 400);
  touch.up(1, { x: 4, y: 0 }, 500);
  touch.down(1, { x: 0, y: 0 }, true);
  t.mock.timers.tick(LONG_PRESS_MS);
  touch.up(1, { x: 0, y: 0 }, 1500);
  assert.deepEqual(log, ['press', 'longPress', 'dragStart 0>4', 'dragEnd', 'press', 'longPress']);
});

test('where nothing answers a long press, a slow tap still counts', (t) => {
  const { log, touch } = record(t, { hasLongPress: false });
  touch.down(1, { x: 5, y: 5 }, true);
  t.mock.timers.tick(LONG_PRESS_MS * 2);
  touch.up(1, { x: 5, y: 5 }, 700);
  assert.deepEqual(log, ['press', 'longPress', 'tap 5,5']);
});

test('a pinch measures the fingers in a straight line, also one above the other', (t) => {
  const { touch, pinches } = record(t);
  touch.down(1, { x: 100, y: 100 }, true);
  touch.down(2, { x: 101, y: 200 }, false);
  touch.move(2, { x: 110, y: 250 }, 10);
  assert.equal(pinches.length, 1);
  assert.ok(Math.abs(pinches[0].scale - 1.5) < 0.01, `scale ${pinches[0].scale}`);
  assert.equal(pinches[0].dy, 25);
});

test('the finger left from a pinch drags on without a tap or a long press', (t) => {
  const { log, touch } = record(t);
  touch.down(1, { x: 0, y: 0 }, true);
  touch.down(2, { x: 100, y: 0 }, false);
  touch.up(1, { x: 0, y: 0 }, 10);
  t.mock.timers.tick(LONG_PRESS_MS * 2);
  touch.move(2, { x: 120, y: 0 }, 20);
  touch.up(2, { x: 120, y: 0 }, 30);
  assert.deepEqual(log, ['press', 'pinchStart', 'dragStart 100>120 after pinch', 'dragEnd']);
  log.length = 0;
  touch.down(1, { x: 0, y: 0 }, true);
  touch.down(2, { x: 100, y: 0 }, false);
  touch.up(1, { x: 0, y: 0 }, 40);
  touch.up(2, { x: 100, y: 0 }, 50);
  assert.deepEqual(log, ['press', 'pinchStart']);
});

test('a second finger is ignored while a drawing is held', (t) => {
  const { log, touch } = record(t, { canPinch: false });
  touch.down(1, { x: 0, y: 0 }, true);
  touch.move(1, { x: 20, y: 0 }, 1);
  touch.down(2, { x: 200, y: 0 }, false);
  touch.move(2, { x: 260, y: 0 }, 2);
  touch.move(1, { x: 30, y: 0 }, 3);
  touch.up(1, { x: 30, y: 0 }, 4);
  touch.up(2, { x: 260, y: 0 }, 5);
  assert.deepEqual(log, ['press', 'dragStart 0>20', 'drag 30', 'dragEnd']);
});

test('a touch the system takes, or whose lift never came, is cancelled', (t) => {
  const { log, touch } = record(t);
  touch.down(1, { x: 0, y: 0 }, true);
  touch.move(1, { x: 20, y: 0 }, 1);
  touch.cancel();
  touch.move(1, { x: 40, y: 0 }, 2);
  touch.up(1, { x: 40, y: 0 }, 3);
  assert.deepEqual(log, ['press', 'dragStart 0>20', 'cancel']);
  log.length = 0;
  touch.down(2, { x: 0, y: 0 }, true);
  touch.down(3, { x: 50, y: 0 }, true);
  touch.up(3, { x: 50, y: 0 }, 10);
  assert.deepEqual(log, ['press', 'cancel', 'press', 'tap 50,0']);
});

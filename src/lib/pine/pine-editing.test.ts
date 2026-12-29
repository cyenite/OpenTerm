import assert from 'node:assert/strict';
import test from 'node:test';
import { Indicator } from 'pinets';
import { pineCompatSource } from './pine-compat';
import { indentAfter, newPineSource, offsetOf } from './pine-editing';
import { pineSourceProblem } from './pine-script';

test('the script a new one starts from compiles', async () => {
  assert.equal(pineSourceProblem(newPineSource), null);
  const indicator = new Indicator(pineCompatSource(newPineSource));
  await indicator.resolveImports(null);
  assert.doesNotThrow(() => indicator.prepare());
});

test('a new line keeps the indentation and goes one deeper after a line that opens a block', () => {
  assert.equal(indentAfter('plot(close)'), '');
  assert.equal(indentAfter('    x := 1'), '    ');
  assert.equal(indentAfter('if close > open'), '    ');
  assert.equal(indentAfter('    else'), '        ');
  assert.equal(indentAfter('side = switch'), '    ');
  assert.equal(indentAfter('average(x) =>  // mean'), '    ');
  assert.equal(indentAfter('iffy = 1'), '');
});

test('a line and column become a place inside the text', () => {
  assert.equal(offsetOf('ab\ncd\n', 2, 2), 4);
  assert.equal(offsetOf('ab\ncd', 2, 99), 5);
  assert.equal(offsetOf('ab\ncd', 9, 1), 3);
});

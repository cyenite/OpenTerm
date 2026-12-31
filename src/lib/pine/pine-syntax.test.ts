import assert from 'node:assert/strict';
import test from 'node:test';
import { markedLength, pineSpans } from './pine-syntax';

const kinds = (line: string) => pineSpans(line).filter((span) => span.kind !== 'text').map((span) => [span.text, span.kind]);

test('each piece of a line gets its kind', () => {
  assert.deepEqual(kinds('//@version=6'), [['//@version=6', 'annotation']]);
  assert.deepEqual(kinds('var float x = ta.sma(close, 1.5e3) // the mean'), [['var', 'keyword'], ['float', 'type'], ['ta.sma', 'function'], ['close', 'builtin'], ['1.5e3', 'number'], ['// the mean', 'comment']]);
  assert.deepEqual(kinds("c = close > open ? #2962FF80 : color.new(color.red, 50)"), [['close', 'builtin'], ['open', 'builtin'], ['#2962FF80', 'color'], ['color.new', 'function'], ['color.red', 'builtin'], ['50', 'number']]);
  assert.deepEqual(kinds('plot(na, "if close", color = my.shade)'), [['plot', 'function'], ['na', 'constant'], ['"if close"', 'string'], ['my.shade', 'builtin']]);
});

test('the pieces of a line join up to the line', () => {
  for (const line of ['', '    if x == 1 and not y', 'a = array.new<float>(5, 0.0)', 's = "it\\"s" + \'b', 'x2 = 1.0.5 #ff ~ \u00e9 //']) assert.equal(pineSpans(line).map((span) => span.text).join(''), line);
});

test('a problem marks the whole name it is on', () => {
  assert.equal(markedLength('plot(ta.smma(close))', 6), 7);
  assert.equal(markedLength('plot(close))', 12), 1);
  assert.equal(markedLength('x', 9), 1);
});

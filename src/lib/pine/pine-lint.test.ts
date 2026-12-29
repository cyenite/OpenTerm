import assert from 'node:assert/strict';
import test from 'node:test';
import { Indicator, PineTS } from 'pinets';
import { pineCompatSource } from './pine-compat';
import { codeOf, compileFinding, inOrder, readPineNames, unknownNames, withRunFailure } from './pine-lint';

const HEAD = '//@version=6\nindicator("A", overlay=true)\n';

const bars = Array.from({ length: 3 }, (_, index) => ({
  openTime: index * 3_600_000, open: 1, high: 1, low: 1, close: 1, volume: 1, closeTime: (index + 1) * 3_600_000 - 1,
  quoteAssetVolume: 0, numberOfTrades: 0, takerBuyBaseAssetVolume: 0, takerBuyQuoteAssetVolume: 0, ignore: 0,
}));

const compiled = async (source: string) => {
  const indicator = new Indicator(pineCompatSource(source));
  await indicator.resolveImports(null);
  indicator.prepare();
  return indicator;
};

// The names PineTS really has, so an engine update that moves them fails here.
const names = compiled(`${HEAD}plot(close)\n`).then((indicator) => new PineTS(bars, 'SAMPLE', '60', bars.length).run(indicator)).then((context) => readPineNames(context.pine));

async function errorOf(body: string) {
  const source = `${HEAD}${body}`;
  const message = await compiled(source).then(() => null, (error: Error) => error.message);
  assert.notEqual(message, null, `${body} should not compile`);
  const { text, line, column } = compileFinding(source, message!, await names);
  return [text, line, column];
}

const unknown = async (body: string) => unknownNames(`${HEAD}${body}`, await names).map(({ text, line, column }) => [text, line, column]);

test('compile errors are placed in the script', async () => {
  assert.deepEqual(await errorOf('plot(close, "abc)\n'), ['Unterminated string.', 3, 13]);
  assert.deepEqual(await errorOf('plot(ta.ema(close, 20)\n'), ['The script ends too early. A bracket or a quote may be missing.', 4, 1]);
  assert.deepEqual(await errorOf('length = 5\n// lenght\nplot(ta.sma(close, lenght))\n'), ['"lenght" is not declared. Did you mean length?', 5, 20]);
  assert.deepEqual(await errorOf('plot(close, qqq = 1, title = str.tostring(qqq))\n'), ['"qqq" is not declared.', 3, 43]);
  assert.deepEqual(await errorOf('x = 1\nx = 2\nplot(x)\n'), ['"x" is already declared. Use := to change its value.', 4, 1]);
});

test('built-ins PineTS does not have are all found at once', async () => {
  assert.deepEqual(await unknown('plot(ta.smma(close, 5), color = color.organge)\nplot(ta.zzzzzzz(close))\nplot(ta.smma(close, 9))\n'), [
    ['OpenTerm does not know ta.smma. Did you mean ta.sma?', 3, 6],
    ['OpenTerm does not know color.organge. Did you mean color.orange?', 3, 33],
    ['OpenTerm does not know ta.zzzzzzz.', 4, 6],
  ]);
});

test('known built-ins, text and names of the script\'s own are left alone', async () => {
  assert.deepEqual(await unknown('plot(ta.sma(close, 5), color = color.new(color.red, 50)) // ta.nope\nx = "color.nope"\np = chart.point.now(close)\nd = dayofweek.tuesday\n'), []);
  for (const own of ['line = thing.new()\nplot(line.nope)', 'thing line = na\nplot(line.nope)', 'var box = thing.new()\nplot(box.nope)', 'f(thing color) => color.nope', 'f(a, size) =>\n    size.nope', '[label, b] = f()\nplot(label.nope)', 'for line in lines\n    line.nope()']) {
    assert.deepEqual(await unknown(own), [], own);
  }
});

test('blanked code keeps every character in its place', () => {
  const source = 'a = "x // y" // z\nb = \'it\\\'s\'';
  assert.equal(codeOf(source).length, source.length);
  assert.equal(codeOf(source).trimEnd(), `a =${' '.repeat(14)}\nb =`);
});

test('a stopped trial run is told once', () => {
  const finding = { severity: 'warning' as const, text: 'OpenTerm does not know ta.nope.', line: 3, column: 6 };
  assert.deepEqual(withRunFailure([finding], 'ta.nope is not a function', 'error'), [{ ...finding, severity: 'error' }]);
  const stopped = withRunFailure([finding], 'Index 5 is out of bounds', 'warning');
  assert.deepEqual(stopped[1], { severity: 'warning', text: 'The script stopped on sample prices: Index 5 is out of bounds.', line: null, column: null });
  assert.deepEqual(inOrder([stopped[1], stopped[0]]), stopped);
});

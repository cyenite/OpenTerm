import assert from 'node:assert/strict';
import test from 'node:test';
import { Indicator, PineTS } from 'pinets';
import { pineCompatSource } from './pine-compat';
import { applyEdits } from './pine-edits';
import { codeOf, compileFinding, finding, inOrder, likelySlips, readPineNames, sourceFinding, unknownNames, withRunFailure } from './pine-lint';
import { pineSourceProblem, pineVersion } from './pine-script';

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

async function findingOf(body: string) {
  const source = `${HEAD}${body}`;
  const message = await compiled(source).then(() => null, (error: Error) => error.message);
  assert.notEqual(message, null, `${body} should not compile`);
  return { source, found: compileFinding(source, message!, await names) };
}

async function errorOf(body: string) {
  const { found: { text, line, column } } = await findingOf(body);
  return [text, line, column];
}

// The script's body after the offered fix, which has to compile.
async function fixed(body: string) {
  const { source, found } = await findingOf(body);
  assert.ok(found.fix, `${body} should offer a fix`);
  const result = applyEdits(source, found.fix.edits);
  await compiled(result);
  return result.slice(HEAD.length);
}

const unknown = async (body: string) => unknownNames(`${HEAD}${body}`, await names).map(({ text, line, column }) => [text, line, column]);

test('compile errors are placed in the script', async () => {
  assert.deepEqual(await errorOf('plot(close, "abc)\n'), ['This text has no closing quote.', 3, 13]);
  assert.deepEqual(await errorOf('plot(ta.ema(close, 20)\n'), ['This ( is never closed.', 3, 5]);
  assert.deepEqual(await errorOf('length = 5\n// lenght\nplot(ta.sma(close, lenght))\n'), ['"lenght" is not declared.', 5, 20]);
  assert.deepEqual(await errorOf('plot(close, qqq = 1, title = str.tostring(qqq))\n'), ['"qqq" is not declared.', 3, 43]);
  assert.deepEqual(await errorOf('x = 1\nx = 2\nplot(x)\n'), ['"x" is already declared.', 4, 1]);
  assert.deepEqual(await errorOf('if close > open {\n    x = 1\n}\n'), ['Pine has no { } blocks.', 3, 17]);
  assert.deepEqual(await errorOf('if close > open then\n    x = 1\n'), ['This line is indented, but nothing above it opens a block.', 4, 5]);
  assert.deepEqual(await errorOf('x = 5\n  y = 6\nplot(x)\n'), ['This indent is not a multiple of four spaces.', 4, 3]);
  assert.deepEqual(await errorOf('plot(close, color = #ff00)\n'), ['This is not a colour.', 3, 21]);
  assert.deepEqual(await errorOf('plot(close,,1)\n'), ['"," does not fit here.', 3, 12]);
});

test('every offered fix gives a script that compiles', async () => {
  assert.equal(await fixed('plot(close, "abc)\n'), 'plot(close, "abc")\n');
  assert.equal(await fixed('plot(ta.ema(close, 20) // the average\nplot(open)\n'), 'plot(ta.ema(close, 20)) // the average\nplot(open)\n');
  assert.equal(await fixed('x = str.length("a"\nplot(x)\n'), 'x = str.length("a")\nplot(x)\n');
  assert.equal(await fixed('plot(close))\n'), 'plot(close)\n');
  assert.equal(await fixed('length = 5\nplot(ta.sma(close, lenght) + lenght)\n'), 'length = 5\nplot(ta.sma(close, length) + length)\n');
  assert.equal(await fixed('plot(sma(close, 5) - sma(open, 5))\n'), 'plot(ta.sma(close, 5) - ta.sma(open, 5))\n');
  assert.equal(await fixed('x = security(syminfo.tickerid, "D", close)\nplot(x)\n'), 'x = request.security(syminfo.tickerid, "D", close)\nplot(x)\n');
  assert.equal(await fixed('x = 1\nint x = 2\nplot(x)\n'), 'x = 1\nx := 2\nplot(x)\n');
  assert.equal(await fixed('x := 5\nplot(x)\n'), 'x = 5\nplot(x)\n');
  assert.equal(await fixed('plot(close > open && high > low && true ? 1 : 0)\n'), 'plot(close > open and high > low and true ? 1 : 0)\n');
  assert.equal(await fixed('x = 5\nif x = 5\n    x := 6\n'), 'x = 5\nif x == 5\n    x := 6\n');
});

test('a call carried on over more lines gets no guess at where it ends', async () => {
  const { found } = await findingOf('plot(close,\n     color = color.red\n');
  assert.deepEqual([found.text, found.line, found.fix], ['This ( is never closed.', 3, null]);
});

test('lines put in front of the script do not move its problems', async () => {
  assert.equal(compileFinding(`${HEAD}plot(close;1)`, 'Failed to transpile Pine Script version 6: Unexpected token SEMICOLON \';\' at 5:12', await names, 2).line, 3);
});

test('built-ins PineTS does not have are all found at once', async () => {
  const source = `${HEAD}plot(ta.smma(close, 5), color = color.organge)\nplot(ta.zzzzzzz(close))\nplot(ta.smma(close, 9))\n`;
  const found = unknownNames(source, await names);
  assert.deepEqual(found.map(({ text, help, line, column }) => [text, help?.slice(0, 27), line, column]), [
    ['OpenTerm does not know ta.smma.', 'Pine calls it ta.rma.', 3, 6],
    ['OpenTerm does not know color.organge.', 'Did you mean color.orange?', 3, 33],
    ['OpenTerm does not know ta.zzzzzzz.', 'The Pine engine here has no', 4, 6],
  ]);
  assert.equal(applyEdits(source, found.flatMap(({ fix }) => fix?.edits ?? [])), `${HEAD}plot(ta.rma(close, 5), color = color.orange)\nplot(ta.zzzzzzz(close))\nplot(ta.rma(close, 9))\n`);
});

test('slips PineTS lets through are pointed out, and sound code is not', () => {
  const slips = (body: string) => likelySlips(`${HEAD}${body}`).map(({ text, line, column }) => [text, line, column]);
  assert.deepEqual(slips('if close > open\nx = 1\n'), [['This if has nothing inside it.', 3, 1]]);
  assert.deepEqual(slips('plot(ta.sma(close 20))\n'), [['A comma seems to be missing here.', 3, 19]]);
  assert.deepEqual(slips('x = 1\nx++\n'), [['Pine has no ++.', 4, 1]]);
  assert.deepEqual(slips('plot(close, transp = 50)\n'), [['transp no longer does anything.', 3, 13]]);
  for (const sound of ['if close > open and\n     high > low\n    x = 1\nelse if low > 1\n    x = 2\nelse\n    x = 3', 'x = switch\n    close > open => 1\n    => 2', 'for i = 0 to 5\n    y = i', 'plot(close > 1 and 2 > 1 ? 1 : 2)', 'x = if close > 1\n    2\nelse\n    3', 'plot(close, "if 5", color = color.new(#2962ff, 5))', 'x = 3 - -1', '\tif true\n\t\ty = 1']) assert.deepEqual(slips(sound), [], sound);
});

test('a script refused before it runs says what to do', () => {
  const refused = (source: string) => sourceFinding(source, pineSourceProblem(source)!);
  const unversioned = refused('indicator("A")\nplot(close)\n');
  assert.equal(pineSourceProblem(applyEdits('indicator("A")\nplot(close)\n', unversioned.fix!.edits)), null);
  assert.deepEqual([refused('//@version=6\nstrategy("A")\n').line, refused('//@version=6\nindicator("A")\nimport a/b/1\n').line], [2, 3]);
  assert.ok(refused('//@version=6\nplot(close)\n').help?.includes('indicator('));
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
  const nope = finding('warning', 'OpenTerm does not know ta.nope.', { line: 3, column: 6 });
  assert.deepEqual(withRunFailure([nope], 'ta.nope is not a function', 'error'), [{ ...nope, severity: 'error' }]);
  const stopped = withRunFailure([nope], 'Index 5 is out of bounds', 'warning');
  assert.equal(stopped[1].text, 'The script stopped on sample prices: Index 5 is out of bounds.');
  assert.match(stopped[1].help!, /array\.size/);
  assert.deepEqual(inOrder([stopped[1], stopped[0]]), stopped);
});

test('an average known by another name is not swapped for a different one', () => {
  const names = new Map([['ta', new Set(['sma', 'ema', 'rma', 'wma'])]]);
  const [smma, tema] = unknownNames('a = ta.smma(close, 9)\nb = ta.tema(close, 9)', names);
  assert.deepEqual([smma.fix?.label, smma.help], ['Use ta.rma', 'Pine calls it ta.rma.']);
  assert.equal(tema.fix, null);
});

// PineTS runs text without a version line of its own as plain JavaScript, outside Pine's sandbox.
test('nothing PineTS would run as JavaScript passes for Pine', async () => {
  const { Indicator } = await import('pinets');
  const body = '\nindicator("A")\nconst f = () => 1\nplot(close)\n';
  const isPine = (source: string) => {
    try {
      new Indicator(source).prepare();
      return false;
    } catch (error) {
      return /Pine Script version/.test(String(error));
    }
  };
  for (const head of ['//@version=6', '// @version = 5  ', '//@VERSION=6', '//@version=6 x', '//@version=6.5', '//@version=6 // note', '//@version=6;', '//@version=6\u2028', 'x //@version=6', '']) {
    assert.equal(pineVersion(head + body) !== null, isPine(head + body), JSON.stringify(head));
    if (!isPine(head + body)) assert.ok(pineSourceProblem(head + body), JSON.stringify(head));
  }
  const crowded = `//@version=6 // mine${body}`;
  const { fix, text } = sourceFinding(crowded, pineSourceProblem(crowded)!);
  assert.match(text, /more than the version/);
  assert.equal(applyEdits(crowded, fix!.edits), `//@version=6${body}`);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateFormula, FormulaError, formulaRange, formulaSymbols, MAX_FORMULA_LENGTH, parseFormula } from './formula';

const prices: Record<string, number> = { A: 2, B: 3, C: 5, ZERO: 0 };
const valueOf = (formula: string) => evaluateFormula(parseFormula(formula), (name) => prices[name]);

function failure(formula: string): FormulaError {
  try {
    parseFormula(formula);
  } catch (error) {
    assert.ok(error instanceof FormulaError);
    return error;
  }
  return assert.fail(`${formula} should not parse`);
}

test('operators keep their usual order', () => {
  assert.equal(valueOf('A + B * C'), 17);
  assert.equal(valueOf('(A + B) * C'), 25);
  assert.equal(valueOf('C - B - A'), 0);
  assert.equal(valueOf('C / B / A'), 5 / 3 / 2);
  assert.equal(valueOf('A ^ B ^ A'), 2 ** 9);
  assert.equal(valueOf('-A ^ 2'), -4);
  assert.equal(valueOf('(-A) ^ 2'), 4);
  assert.equal(valueOf('A ^ -1'), 0.5);
  assert.equal(valueOf('A * -B'), -6);
});

test('functions and number formats read', () => {
  assert.equal(valueOf('max(A, B, C) - min(A, B)'), 3);
  assert.equal(valueOf('SQRT(A * 8)'), 4);
  assert.equal(valueOf('abs(A - C)'), 3);
  assert.equal(valueOf('ln(exp(1))'), 1);
  assert.equal(valueOf('1e2 + .5 + 1.'), 101.5);
});

test('broker symbol names read, quoted where they hold operators', () => {
  const names = (formula: string) => formulaSymbols(parseFormula(formula));
  assert.deepEqual(names('EURUSD.m / #AAPL'), ['EURUSD.m', '#AAPL']);
  assert.deepEqual(names('HYPERLIQUID:BTC * 1000PEPEUSDT'), ['HYPERLIQUID:BTC', '1000PEPEUSDT']);
  assert.deepEqual(names('"BTC-PERP" + \'S&P 500\''), ['BTC-PERP', 'S&P 500']);
  assert.deepEqual(names('A * B / A'), ['A', 'B']);
});

test('bad syntax says what is wrong and where', () => {
  const cases: [formula: string, message: RegExp, at: number][] = [
    ['', /Enter a formula/, 0],
    ['A *', /ends too early/, 3],
    ['A * / B', /missing before "\/"/, 4],
    ['(A + B', /"\(" is not closed/, 0],
    ['A + B)', /no "\(" before it/, 5],
    ['A B', /operator .* missing before "B"/, 2],
    ['foo(A)', /"foo" is not a function/, 0],
    ['max(A)', /max takes 2 or more/, 0],
    ['ln(A, B)', /ln takes one value/, 0],
    ['A % B', /"%" is not allowed/, 2],
    ['"A', /quote is not closed/, 0],
    ['A / 0', /divides by zero/, 2],
    ['A / (2 - 2)', /divides by zero/, 2],
  ];
  for (const [formula, message, at] of cases) {
    const error = failure(formula);
    assert.match(error.message, message);
    assert.equal(error.at, at, formula);
  }
  assert.match(failure('A'.repeat(MAX_FORMULA_LENGTH + 1)).message, /at most/);
});

test('code is never run', () => {
  for (const formula of ['constructor(A)', 'process.exit()', 'A; B', 'A => B', '`A`', '__proto__(A)']) failure(formula);
});

test('a value the formula cannot have is not finite', () => {
  assert.ok(!Number.isFinite(valueOf('A / ZERO')));
  assert.ok(!Number.isFinite(valueOf('sqrt(A - C)')));
});

test('ranges bound every value inside them', () => {
  const ranges: Record<string, readonly [number, number]> = { A: [1, 2], B: [3, 5], S: [-1, 1] };
  const rangeOf = (formula: string) => formulaRange(parseFormula(formula), (name) => ranges[name]);
  assert.deepEqual(rangeOf('A + B'), [4, 7]);
  assert.deepEqual(rangeOf('B - A'), [1, 4]);
  assert.deepEqual(rangeOf('B / A'), [1.5, 5]);
  assert.deepEqual(rangeOf('A ^ -1'), [0.5, 1]);
  assert.deepEqual(rangeOf('S * B'), [-5, 5]);
  assert.deepEqual(rangeOf('-A'), [-2, -1]);
  assert.deepEqual(rangeOf('abs(S)'), [0, 1]);
  assert.ok(rangeOf('A / S').every(Number.isNaN));
  assert.ok(rangeOf('S ^ 2').every(Number.isNaN));
});

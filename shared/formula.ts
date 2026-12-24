// The formula language of synthetic symbols: numbers, symbols, + - * / ^, parentheses and a few
// functions. It is parsed into a tree and the tree is walked; nothing is ever run as code.

export type FormulaRange = readonly [low: number, high: number];

export type FormulaNode =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'symbol'; readonly at: number; readonly name: string }
  | { readonly kind: 'negate'; readonly operand: FormulaNode }
  | { readonly kind: 'binary'; readonly operator: Operator; readonly left: FormulaNode; readonly right: FormulaNode }
  | { readonly kind: 'call'; readonly name: string; readonly args: readonly FormulaNode[] };

type Operator = '+' | '-' | '*' | '/' | '^';

interface Token {
  readonly at: number;
  readonly text: string;
  readonly kind: 'number' | 'symbol' | 'quoted' | 'mark' | 'end';
}

interface FormulaFunction {
  readonly name: string;
  readonly minArgs: number;
  readonly maxArgs: number;
  readonly of: (values: readonly number[]) => number;
  readonly rangeOf: (ranges: readonly FormulaRange[]) => FormulaRange;
}

export const MAX_FORMULA_LENGTH = 500;

// `at` is where in the text the problem starts, for the editor to point at.
export class FormulaError extends Error {
  constructor(message: string, readonly at = 0) {
    super(message);
  }
}

const rising = (name: string, of: (value: number) => number): FormulaFunction => ({
  name, minArgs: 1, maxArgs: 1, of: ([value]) => of(value), rangeOf: ([[low, high]]) => [of(low), of(high)],
});

export const formulaFunctions: readonly FormulaFunction[] = [
  {
    name: 'abs', minArgs: 1, maxArgs: 1, of: ([value]) => Math.abs(value),
    rangeOf: ([[low, high]]) => low <= 0 && high >= 0 ? [0, Math.max(-low, high)] : [Math.min(Math.abs(low), Math.abs(high)), Math.max(Math.abs(low), Math.abs(high))],
  },
  rising('sqrt', Math.sqrt),
  rising('ln', Math.log),
  rising('log10', Math.log10),
  rising('exp', Math.exp),
  { name: 'min', minArgs: 2, maxArgs: 20, of: (values) => Math.min(...values), rangeOf: (ranges) => [Math.min(...ranges.map(([low]) => low)), Math.min(...ranges.map(([, high]) => high))] },
  { name: 'max', minArgs: 2, maxArgs: 20, of: (values) => Math.max(...values), rangeOf: (ranges) => [Math.max(...ranges.map(([low]) => low)), Math.max(...ranges.map(([, high]) => high))] },
];

const functionOf = (name: string) => formulaFunctions.find((item) => item.name === name.toLowerCase());

const symbolStart = /[A-Za-z_#@$]/;
const symbolPart = /[A-Za-z0-9_#@$.:&!]/;

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while (at < text.length) {
    const char = text[at];
    if (/\s/.test(char)) { at++; continue; }
    if (char === '"' || char === "'") {
      const end = text.indexOf(char, at + 1);
      if (end < 0) throw new FormulaError('This quote is not closed.', at);
      const name = text.slice(at + 1, end).trim();
      if (!name) throw new FormulaError('There is no symbol between these quotes.', at);
      tokens.push({ at, text: name, kind: 'quoted' });
      at = end + 1;
      continue;
    }
    const number = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(text.slice(at))?.[0];
    // Some symbols start with digits (1000PEPEUSDT), so a number that runs into letters is a name.
    if (number && !symbolPart.test(text[at + number.length] ?? '')) {
      tokens.push({ at, text: number, kind: 'number' });
      at += number.length;
      continue;
    }
    if (number || symbolStart.test(char)) {
      let end = at + 1;
      while (end < text.length && symbolPart.test(text[end])) end++;
      tokens.push({ at, text: text.slice(at, end), kind: 'symbol' });
      at = end;
      continue;
    }
    if (!'+-*/^(),'.includes(char)) throw new FormulaError(`"${char}" is not allowed in a formula. Put a symbol with unusual characters in quotes.`, at);
    tokens.push({ at, text: char, kind: 'mark' });
    at++;
  }
  return [...tokens, { at: text.length, text: '', kind: 'end' }];
}

// The value of a part with no symbols in it, else null.
function constantOf(node: FormulaNode): number | null {
  return formulaSymbols(node).length ? null : evaluateFormula(node, () => NaN);
}

class Parser {
  private index = 0;

  constructor(private readonly tokens: readonly Token[]) {}

  parse(): FormulaNode {
    if (this.next.kind === 'end') throw new FormulaError('Enter a formula, for example XAUUSD / XAGUSD.');
    const node = this.sum();
    const rest = this.take();
    if (rest.kind === 'mark' && rest.text === ')') throw new FormulaError('This ")" has no "(" before it.', rest.at);
    if (rest.kind !== 'end') throw new FormulaError(`An operator such as * or / is missing before "${rest.text}".`, rest.at);
    return node;
  }

  private get next(): Token {
    return this.tokens[this.index];
  }

  private isMark(...marks: readonly string[]): boolean {
    return this.next.kind === 'mark' && marks.includes(this.next.text);
  }

  private take(): Token {
    return this.tokens[this.index++];
  }

  private sum(): FormulaNode {
    let left = this.product();
    while (this.isMark('+', '-')) left = { kind: 'binary', operator: this.take().text as Operator, left, right: this.product() };
    return left;
  }

  private product(): FormulaNode {
    let left = this.signed();
    while (this.isMark('*', '/')) {
      const operator = this.take();
      const right = this.signed();
      if (operator.text === '/' && constantOf(right) === 0) throw new FormulaError('This divides by zero.', operator.at);
      left = { kind: 'binary', operator: operator.text as Operator, left, right };
    }
    return left;
  }

  // A sign binds looser than a power, as in written mathematics: -2^2 is -4.
  private signed(): FormulaNode {
    if (this.isMark('+')) { this.take(); return this.signed(); }
    if (!this.isMark('-')) return this.power();
    this.take();
    return { kind: 'negate', operand: this.signed() };
  }

  private power(): FormulaNode {
    const base = this.value();
    if (!this.isMark('^')) return base;
    this.take();
    return { kind: 'binary', operator: '^', left: base, right: this.signed() };
  }

  private value(): FormulaNode {
    const token = this.take();
    if (token.kind === 'number') return { kind: 'number', value: Number(token.text) };
    if (token.kind === 'quoted') return { kind: 'symbol', at: token.at, name: token.text };
    if (token.kind === 'symbol') return this.isMark('(') ? this.call(token) : { kind: 'symbol', at: token.at, name: token.text };
    if (token.kind === 'mark' && token.text === '(') {
      const node = this.sum();
      this.close(token);
      return node;
    }
    if (token.kind === 'end') throw new FormulaError('The formula ends too early: a symbol or a number is missing.', token.at);
    throw new FormulaError(`A symbol or a number is missing before "${token.text}".`, token.at);
  }

  private call(token: Token): FormulaNode {
    const found = functionOf(token.text);
    if (!found) throw new FormulaError(`"${token.text}" is not a function. Use ${formulaFunctions.map((item) => item.name).join(', ')}.`, token.at);
    const open = this.take();
    const args = [this.sum()];
    while (this.isMark(',')) { this.take(); args.push(this.sum()); }
    this.close(open);
    if (args.length < found.minArgs || args.length > found.maxArgs) {
      throw new FormulaError(`${found.name} takes ${found.minArgs === found.maxArgs ? 'one value' : `${found.minArgs} or more values`}.`, token.at);
    }
    return { kind: 'call', name: found.name, args };
  }

  private close(open: Token): void {
    if (!this.isMark(')')) throw new FormulaError(this.next.kind === 'end' ? 'This "(" is not closed.' : `An operator or ")" is missing before "${this.next.text}".`, this.next.kind === 'end' ? open.at : this.next.at);
    this.take();
  }
}

export function parseFormula(text: string): FormulaNode {
  if (text.length > MAX_FORMULA_LENGTH) throw new FormulaError(`A formula can be at most ${MAX_FORMULA_LENGTH} characters long.`, MAX_FORMULA_LENGTH);
  return new Parser(tokenize(text)).parse();
}

const childrenOf = (node: FormulaNode): readonly FormulaNode[] =>
  node.kind === 'binary' ? [node.left, node.right] : node.kind === 'negate' ? [node.operand] : node.kind === 'call' ? node.args : [];

export const formulaSize = (node: FormulaNode): number => childrenOf(node).reduce((total, child) => total + formulaSize(child), 1);

// Each symbol once, in the order the formula names them.
export function formulaSymbols(node: FormulaNode): string[] {
  return node.kind === 'symbol' ? [node.name] : [...new Set(childrenOf(node).flatMap(formulaSymbols))];
}

export function mapFormulaSymbols(node: FormulaNode, change: (symbol: Extract<FormulaNode, { kind: 'symbol' }>) => FormulaNode): FormulaNode {
  switch (node.kind) {
    case 'number': return node;
    case 'symbol': return change(node);
    case 'negate': return { ...node, operand: mapFormulaSymbols(node.operand, change) };
    case 'binary': return { ...node, left: mapFormulaSymbols(node.left, change), right: mapFormulaSymbols(node.right, change) };
    case 'call': return { ...node, args: node.args.map((arg) => mapFormulaSymbols(arg, change)) };
  }
}

function apply(operator: Operator, left: number, right: number): number {
  switch (operator) {
    case '+': return left + right;
    case '-': return left - right;
    case '*': return left * right;
    case '/': return left / right;
    case '^': return left ** right;
  }
}

// Not finite when the formula has no value there: a division by zero, or a root of a negative number.
export function evaluateFormula(node: FormulaNode, valueOf: (symbol: string) => number): number {
  switch (node.kind) {
    case 'number': return node.value;
    case 'symbol': return valueOf(node.name);
    case 'negate': return -evaluateFormula(node.operand, valueOf);
    case 'binary': return apply(node.operator, evaluateFormula(node.left, valueOf), evaluateFormula(node.right, valueOf));
    case 'call': return functionOf(node.name)!.of(node.args.map((arg) => evaluateFormula(arg, valueOf)));
  }
}

const unknownRange: FormulaRange = [NaN, NaN];

function rangeOfBinary(operator: Operator, left: FormulaRange, right: FormulaRange): FormulaRange {
  if (operator === '+') return [left[0] + right[0], left[1] + right[1]];
  if (operator === '-') return [left[0] - right[1], left[1] - right[0]];
  if (operator === '/' && right[0] <= 0 && right[1] >= 0) return unknownRange;
  // A power is only monotonic, and so bounded by its corners, over a positive base.
  if (operator === '^' && !(left[0] > 0)) return unknownRange;
  const corners = left.flatMap((base) => right.map((other) => apply(operator, base, other)));
  return [Math.min(...corners), Math.max(...corners)];
}

// The lowest and highest value the formula can take while each symbol stays inside its own range.
// Not a number where that has no bound.
export function formulaRange(node: FormulaNode, rangeOf: (symbol: string) => FormulaRange): FormulaRange {
  switch (node.kind) {
    case 'number': return [node.value, node.value];
    case 'symbol': return rangeOf(node.name);
    case 'negate': {
      const [low, high] = formulaRange(node.operand, rangeOf);
      return [-high, -low];
    }
    case 'binary': return rangeOfBinary(node.operator, formulaRange(node.left, rangeOf), formulaRange(node.right, rangeOf));
    case 'call': return functionOf(node.name)!.rangeOf(node.args.map((arg) => formulaRange(arg, rangeOf)));
  }
}

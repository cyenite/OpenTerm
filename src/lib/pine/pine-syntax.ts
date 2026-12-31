import { pineTokens } from './pine-compat';

// Pine's text for the script editor: what each piece is, by its shape alone, so colours never wait
// for the engine. No Pine token spans lines, so a line is read without its neighbours.

export type PineSyntax = 'text' | 'type' | 'color' | 'number' | 'string' | 'comment' | 'keyword' | 'builtin' | 'constant' | 'function' | 'annotation';

export interface PineSpan {
  readonly text: string;
  readonly kind: PineSyntax;
}

const keywords = new Set(['if', 'else', 'for', 'to', 'by', 'in', 'while', 'switch', 'break', 'continue', 'and', 'or', 'not', 'import', 'export', 'as', 'method', 'type', 'enum', 'var', 'varip']);

const types = new Set(['int', 'float', 'bool', 'color', 'string', 'line', 'linefill', 'label', 'box', 'table', 'polyline', 'array', 'matrix', 'map', 'const', 'simple', 'series']);

const constants = new Set(['true', 'false', 'na']);

const builtins = new Set(['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'time', 'time_close', 'timenow', 'bar_index', 'last_bar_index', 'last_bar_time', 'year', 'month', 'weekofyear', 'dayofmonth', 'dayofweek', 'hour', 'minute', 'second']);

const pieces = /(?<color>#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b)|(?<number>(?<![\w.])(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?\b)|(?<name>[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)/g;

function kindOfName(name: string, after: string): PineSyntax {
  if (keywords.has(name)) return 'keyword';
  if (constants.has(name)) return 'constant';
  const isCall = /^\s*(?:<[\w.<>, ]*>\s*)?\(/.test(after);
  if (isCall) return 'function';
  // A named argument (`color = red`) is the script's text, not the built-in.
  if (/^\s*=(?!=)/.test(after)) return 'text';
  if (types.has(name)) return 'type';
  if (builtins.has(name)) return 'builtin';
  return name.includes('.') ? 'builtin' : 'text';
}

export function pineSpans(line: string): PineSpan[] {
  const spans: PineSpan[] = [];
  const add = (text: string, kind: PineSyntax) => {
    const last = spans[spans.length - 1];
    if (last?.kind === kind) spans[spans.length - 1] = { kind, text: last.text + text };
    else if (text) spans.push({ kind, text });
  };
  for (const token of pineTokens(line)) {
    if (token.kind !== 'code') {
      add(token.text, token.kind === 'comment' && /^\/\/\s*@\w+/.test(token.text) ? 'annotation' : token.kind);
      continue;
    }
    let end = 0;
    for (const match of token.text.matchAll(pieces)) {
      const text = match[0];
      const next = match.index + text.length;
      add(token.text.slice(end, match.index), 'text');
      add(text, match.groups!.color ? 'color' : match.groups!.number ? 'number' : kindOfName(text, token.text.slice(next)));
      end = next;
    }
    add(token.text.slice(end), 'text');
  }
  return spans;
}

// How much of a line a problem at `column` (from 1) is about: the name or number there, else one character.
export function markedLength(line: string, column: number): number {
  return /^(?:[A-Za-z_][\w.]*|[\d.]+|#\w+)/.exec(line.slice(column - 1))?.[0].length ?? 1;
}

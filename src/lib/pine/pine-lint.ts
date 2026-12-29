import { pineTokens } from './pine-compat';

// What PineTS says about a script, put in terms of the script's own text. PineTS stops at its
// first compile error, gives a place for some errors only, and notices a misspelt built-in no
// sooner than the line runs; the built-ins it knows are checked here instead, all at once.

export interface PineProblem {
  readonly text: string;
  // Counted from 1; null when nothing says where.
  readonly line: number | null;
  readonly column: number | null;
}

// An error keeps the script from being saved; a warning does not.
export type PineSeverity = 'error' | 'warning';

export interface PineFinding extends PineProblem {
  readonly severity: PineSeverity;
}

// Pine's namespaces (ta, color) and the names PineTS has in each.
export type PineNames = ReadonlyMap<string, ReadonlySet<string>>;

const NOWHERE = { line: null, column: null };

const engineNames = new Set(['any', 'param', 'context', 'constructor']);

export function readPineNames(pine: object): PineNames {
  const names = new Map<string, ReadonlySet<string>>();
  for (const [name, value] of Object.entries(pine)) {
    const members = new Set<string>();
    if ((typeof value === 'object' && value) || typeof value === 'function') {
      for (let owner = value; owner && owner !== Object.prototype && owner !== Function.prototype; owner = Object.getPrototypeOf(owner)) {
        for (const member of Object.getOwnPropertyNames(owner)) if (!engineNames.has(member) && !member.startsWith('_')) members.add(member);
      }
    }
    names.set(name, members);
  }
  return names;
}

// The script with comments and strings blanked out, every other character where it was.
export function codeOf(source: string): string {
  return pineTokens(source).map((token) => (token.kind === 'code' ? token.text : token.text.replace(/[^\n]/g, ' '))).join('');
}

export function placeOf(source: string, offset: number): { line: number; column: number } {
  const before = source.slice(0, offset);
  return { line: before.split('\n').length, column: offset - before.lastIndexOf('\n') };
}

function editDistance(left: string, right: string): number {
  let row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    const next = [i];
    for (let j = 1; j <= right.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
    row = next;
  }
  return row[right.length];
}

// The nearest name when it is near enough to be a slip of the keys.
function closest(name: string, candidates: Iterable<string>): string | null {
  let best: string | null = null;
  let least = Math.min(2, Math.floor(name.length / 3)) + 1;
  for (const candidate of candidates) {
    if (candidate === name || Math.abs(candidate.length - name.length) >= least) continue;
    const distance = editDistance(name.toLowerCase(), candidate.toLowerCase());
    if (distance < least) [best, least] = [candidate, distance];
  }
  return best;
}

const suggestion = (name: string | null) => (name ? ` Did you mean ${name}?` : '');

// Whether the script has a variable, parameter or loop counter of its own under this name, which
// then hides the namespace.
function isRedeclared(code: string, name: string): boolean {
  return [
    `^[ \\t]*(?:(?:var|varip|const|series|simple|input)[ \\t]+)*(?:[\\w.<>,\\[\\]]+[ \\t]+)?${name}[ \\t]*=(?![=>])`,
    `^[ \\t]*\\[[^\\]\\n]*\\b${name}\\b[^\\]\\n]*\\][ \\t]*=`,
    `\\bfor[ \\t]+(?:\\[[^\\]\\n]*)?\\b${name}\\b`,
    `^[ \\t]*(?:export[ \\t]+)?(?:method[ \\t]+)?\\w+[ \\t]*\\((?:[^()]*[ \\t,(])?${name}[ \\t]*(?:[,=][^()]*)?\\)[ \\t]*=>`,
  ].some((pattern) => new RegExp(pattern, 'm').test(code));
}

// Built-ins the script names that PineTS does not have: each one once, where it is first used.
export function unknownNames(source: string, names: PineNames): PineFinding[] {
  const code = codeOf(source);
  const found = new Map<string, PineFinding>();
  const redeclared = new Map<string, boolean>();
  for (const match of code.matchAll(/(?<![\w.])([A-Za-z_]\w*)\.([A-Za-z_]\w*)/g)) {
    const [name, owner, member] = match;
    const members = names.get(owner);
    if (!members?.size || members.has(member) || found.has(name)) continue;
    if (!redeclared.has(owner)) redeclared.set(owner, isRedeclared(code, owner));
    if (redeclared.get(owner)) continue;
    const near = closest(member, members);
    found.set(name, { severity: 'warning', text: `OpenTerm does not know ${name}.${suggestion(near && `${owner}.${near}`)}`, ...placeOf(code, match.index) });
  }
  return [...found.values()];
}

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

// PineTS writes "Failed to transpile Pine Script version 6: Unterminated string at 3:13".
export function compileFinding(source: string, message: string, names: PineNames): PineFinding {
  const code = codeOf(source);
  const undeclared = /^Undeclared identifier "(\w+)"/.exec(message)?.[1];
  if (undeclared) {
    // Not a field (`a.name`) and not a named argument (`f(name = 1)`).
    const index = [...code.matchAll(new RegExp(`(?<![\\w.])${undeclared}\\b(?![ \\t]*=(?!=))`, 'g'))][0]?.index;
    const near = closest(undeclared, new Set([...names.keys(), ...(code.match(/(?<![\w.])[A-Za-z_]\w*/g) ?? [])]));
    return { severity: 'error', text: `"${undeclared}" is not declared.${suggestion(near)}`, ...(index === undefined ? NOWHERE : placeOf(code, index)) };
  }
  // The place in this one, "(4:4)", is in PineTS's JavaScript and not in the script.
  const repeated = /^Identifier '(\w+)' has already been declared/.exec(message)?.[1];
  if (repeated) {
    const again = [...code.matchAll(new RegExp(`^[ \\t]*(?:[\\w.<>\\[\\]]+[ \\t]+)*(${repeated})[ \\t]*=(?!=)`, 'gm'))][1];
    return { severity: 'error', text: `"${repeated}" is already declared. Use := to change its value.`, ...(again ? placeOf(code, again.index + again[0].lastIndexOf(repeated)) : NOWHERE) };
  }
  const text = message.replace(/^Failed to transpile Pine Script version \d+:\s*/, '');
  const place = /\s+at (\d+):(\d+)$/.exec(text);
  const cause = (place ? text.slice(0, place.index) : text.replace(/\s+\(\d+:\d+\)$/, '')).replace(/^Unexpected token EOF ''$/, 'The script ends too early. A bracket or a quote may be missing');
  return { severity: 'error', text: sentence(cause), ...(place ? { line: Number(place[1]), column: Number(place[2]) } : NOWHERE) };
}

// A trial run that stopped. Where it stopped at an unknown built-in, that finding says it better.
export function withRunFailure(findings: readonly PineFinding[], message: string, severity: PineSeverity): PineFinding[] {
  const name = /^(\w+\.\w+) is not a function/.exec(message)?.[1];
  const known = name ? findings.find((finding) => finding.text.startsWith(`OpenTerm does not know ${name}.`)) : undefined;
  if (known) return findings.map((finding) => (finding === known ? { ...finding, severity } : finding));
  return [...findings, { severity, text: `The script stopped on sample prices: ${sentence(message.replace(/\s*\(__\w+\)/, ''))}`, ...NOWHERE }];
}

// In the order of the text, those without a place last.
export const inOrder = (findings: readonly PineFinding[]): PineFinding[] => [...findings].sort((left, right) => (left.line ?? Infinity) - (right.line ?? Infinity) || (left.column ?? 0) - (right.column ?? 0) || 0);

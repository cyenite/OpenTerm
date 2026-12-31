import { pineTokens } from './pine-compat';
import { offsetOf } from './pine-editing';
import type { PineEdit } from './pine-edits';
import { hasTextAfterVersion, readPineHeader } from './pine-script';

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

// A change that settles a finding, measured in the text that was checked.
export interface PineFix {
  readonly label: string;
  readonly edits: readonly PineEdit[];
}

export interface PineFinding extends PineProblem {
  readonly fix: PineFix | null;
  // What to do about it; null when the text already says so.
  readonly help: string | null;
  readonly severity: PineSeverity;
}

// Pine's namespaces (ta, color) and the names PineTS has in each.
export type PineNames = ReadonlyMap<string, ReadonlySet<string>>;

const NOWHERE = { line: null, column: null };

export const finding = (severity: PineSeverity, text: string, more: Partial<PineFinding> = {}): PineFinding => ({ severity, text, fix: null, help: null, ...NOWHERE, ...more });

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

// Averages other platforms and libraries know by another name; the nearest spelling is a different one.
const otherNames: Record<string, string> = { smma: 'rma', wilder: 'rma', wilders: 'rma', lwma: 'wma', tema: '', dema: '' };

const replaceAll = (label: string, starts: readonly number[], length: number, text: string): PineFix => ({ label, edits: starts.map((start) => ({ start, end: start + length, text })) });

// Built-ins the script names that PineTS does not have: each one once, where it is first used.
export function unknownNames(source: string, names: PineNames): PineFinding[] {
  const code = codeOf(source);
  const uses = new Map<string, number[]>();
  const redeclared = new Map<string, boolean>();
  for (const match of code.matchAll(/(?<![\w.])([A-Za-z_]\w*)\.([A-Za-z_]\w*)/g)) {
    const [name, owner, member] = match;
    const members = names.get(owner);
    if (!members?.size || members.has(member)) continue;
    if (!redeclared.has(owner)) redeclared.set(owner, isRedeclared(code, owner));
    if (redeclared.get(owner)) continue;
    uses.set(name, [...(uses.get(name) ?? []), match.index]);
  }
  return [...uses].map(([name, starts]) => {
    const [owner, member] = name.split('.');
    const members = names.get(owner)!;
    const meant = otherNames[member.toLowerCase()];
    const near = meant === undefined ? closest(member, members) : members.has(meant) ? meant : null;
    return finding('warning', `OpenTerm does not know ${name}.`, {
      ...placeOf(code, starts[0]),
      ...(near
        ? { help: meant ? `Pine calls it ${owner}.${near}.` : `Did you mean ${owner}.${near}?`, fix: replaceAll(`Use ${owner}.${near}`, starts, name.length, `${owner}.${near}`) }
        : { help: `The Pine engine here has no ${name}. If TradingView has it, work it out from other built-ins.` }),
    });
  });
}

const closers: Record<string, string> = { '(': ')', '[': ']' };

interface Brackets {
  // Opening brackets nothing closes, and closing ones nothing opened, by offset.
  readonly open: readonly number[];
  readonly stray: readonly number[];
}

function bracketsOf(code: string): Brackets {
  const open: number[] = [];
  const stray: number[] = [];
  for (const match of code.matchAll(/[()[\]]/g)) {
    if (closers[match[0]]) open.push(match.index);
    else if (open.length && closers[code[open[open.length - 1]]] === match[0]) open.pop();
    else stray.push(match.index);
  }
  return { open, stray };
}

const lineEnd = (text: string, offset: number) => {
  const end = text.indexOf('\n', offset);
  return end < 0 ? text.length : end;
};

// The end of the code on a line, before its spaces and comment. Strings are blank in `code`, so
// their last character is looked up in the source.
function codeEnd(source: string, start: number): number {
  let end = start;
  let offset = start;
  for (const token of pineTokens(source.slice(start, lineEnd(source, start)))) {
    offset += token.text.length;
    if (token.kind !== 'comment') end = offset - (/\s*$/.exec(token.text)?.[0].length ?? 0) || end;
  }
  return end;
}

function unclosed(source: string, code: string): PineFinding {
  const { open } = bracketsOf(code);
  if (!open.length) return finding('error', 'The script ends too early.', { ...placeOf(code, code.length), help: 'The last line is not finished. Complete it, or remove it.' });
  const start = open[open.length - 1];
  const closer = closers[code[start]];
  const end = lineEnd(code, start);
  // An indented line after it may carry the call on, and then this line is not where it ends.
  const isCarriedOn = /^\n[ \t]+\S/.test(code.slice(end));
  return finding('error', `This ${code[start]} is never closed.`, {
    ...placeOf(code, start),
    help: `Add ${closer} where the expression ends.`,
    fix: isCarriedOn ? null : { label: `Add ${closer}`, edits: [{ start: codeEnd(source, start), end: codeEnd(source, start), text: closer }] },
  });
}

function unterminated(source: string, line: number, column: number): PineFinding {
  const start = offsetOf(source, line, column);
  const quote = source[start];
  const end = lineEnd(source, start);
  const rest = source.slice(start, end);
  const at = start + rest.length - (/[)\]\s]*$/.exec(rest)?.[0].length ?? 0);
  return finding('error', 'This text has no closing quote.', { line, column, help: `Text starts and ends with the same quote on one line. Add ${quote} at its end.`, fix: { label: `Add ${quote}`, edits: [{ start: at, end: at, text: quote }] } });
}

const wordOperators: Record<string, string> = { '&': 'and', '|': 'or' };

// Names from Pine v4 and earlier that moved or went away.
const movedNames: Record<string, string> = { study: 'indicator', tickerid: 'syminfo.tickerid' };

const namespaceOrder = ['ta', 'math', 'str', 'request'];

// Where a name used on its own now lives: `sma` is ta.sma since Pine v5.
function movedTo(name: string, names: PineNames): string | null {
  if (movedNames[name]) return movedNames[name];
  const owner = namespaceOrder.find((candidate) => names.get(candidate)?.has(name));
  return owner ? `${owner}.${name}` : null;
}

export const undeclaredName = (message: string): string | null => /^Undeclared identifier "(\w+)"/.exec(message)?.[1] ?? null;

function undeclared(code: string, name: string, names: PineNames): PineFinding {
  // Not a field (`a.name`) and not a named argument (`f(name = 1)`).
  const starts = [...code.matchAll(new RegExp(`(?<![\\w.])${name}\\b(?![ \\t]*=(?!=))`, 'g'))].map((match) => match.index);
  const place = starts.length ? placeOf(code, starts[0]) : NOWHERE;
  const text = `"${name}" is not declared.`;
  const moved = movedTo(name, names);
  if (moved) return finding('error', text, { ...place, help: `Since Pine v5 it is written ${moved}.`, fix: replaceAll(`Use ${moved}`, starts, name.length, moved) });
  if (name === 'iff') return finding('error', text, { ...place, help: 'Pine v5 has no iff(). Write iff(test, a, b) as test ? a : b.' });
  const assigned = new RegExp(`^${name}[ \\t]*(:=)`, 'm').exec(code);
  if (assigned && assigned.index === starts[0]) {
    const start = assigned.index + assigned[0].length - 2;
    return finding('error', text, { ...place, help: 'A variable is made with = and changed with :=. Use = the first time.', fix: { label: 'Use =', edits: [{ start, end: start + 2, text: '=' }] } });
  }
  const near = closest(name, new Set([...names.keys(), ...(code.match(/(?<![\w.])[A-Za-z_]\w*/g) ?? [])]));
  if (near) return finding('error', text, { ...place, help: `Did you mean ${near}?`, fix: replaceAll(`Use ${near}`, starts, name.length, near) });
  return finding('error', text, { ...place, help: `Give it a value above this line, such as ${name} = 0, or correct its name.` });
}

function repeated(code: string, name: string): PineFinding {
  const again = [...code.matchAll(new RegExp(`^([ \\t]*)((?:[\\w.<>\\[\\]]+[ \\t]+)*)(${name})[ \\t]*=(?!=)`, 'gm'))][1];
  const text = `"${name}" is already declared.`;
  const help = 'Use := to change the value of a variable, or give this one another name.';
  if (!again) return finding('error', text, { help });
  const start = again.index + again[1].length;
  return finding('error', text, { ...placeOf(code, start + again[2].length), help, fix: { label: 'Use :=', edits: [{ start, end: again.index + again[0].length, text: `${name} :=` }] } });
}

function unexpected(source: string, code: string, cause: string, line: number, reported: number): PineFinding | null {
  const what = /^Unexpected (?:token \w+|character) '(.+?)'/.exec(cause)?.[1];
  const there = offsetOf(source, line, reported);
  // PineTS places most tokens one column too far.
  const start = what && !source.startsWith(what, there) && source.startsWith(what, there - 1) ? there - 1 : there;
  const column = reported + start - there;
  if (/^Unexpected indentation/.test(cause)) {
    return finding('error', 'This line is indented, but nothing above it opens a block.', { line, column, help: 'Only if, for, while, switch and => open a block, and Pine has no then or function word. Remove the indent, or fix the line above.' });
  }
  if (/is indented by \d+ columns/.test(cause)) {
    return finding('error', 'This indent is not a multiple of four spaces.', { line, column, help: 'Pine reads such a line as the end of the one above. Use 4 spaces for each level of a block, and none outside one.' });
  }
  if (!what) return null;
  const word = wordOperators[what];
  if (word && source[start + 1] === what) {
    const starts = [...code.matchAll(new RegExp(`\\${what}{2}`, 'g'))].map((match) => match.index);
    return finding('error', `Pine has no ${what}${what}.`, { line, column, help: `Write ${word}.`, fix: replaceAll(`Use ${word}`, starts, 2, word) });
  }
  if (what === '{' || what === '}') return finding('error', 'Pine has no { } blocks.', { line, column, help: 'Remove the braces, and indent the lines inside the block by 4 spaces.' });
  if (what === ';') return finding('error', 'Pine has no semicolons.', { line, column, help: 'Put each statement on a line of its own, and a comma between arguments.' });
  if ((what === ')' || what === ']') && bracketsOf(code).stray.includes(start)) {
    return finding('error', `This ${what} closes nothing.`, { line, column, help: 'Remove it, or add the bracket that opens it.', fix: { label: `Remove ${what}`, edits: [{ start, end: start + 1, text: '' }] } });
  }
  if (what === '=' && /^[ \t]*(?:else[ \t]+)?(?:if|while)\b/.test(code.split('\n')[line - 1] ?? '')) {
    return finding('error', 'A single = cannot compare.', { line, column, help: 'Compare with ==.', fix: { label: 'Use ==', edits: [{ start, end: start + 1, text: '==' }] } });
  }
  return finding('error', `"${what}" does not fit here.`, { line, column, help: 'Look just before it for a missing operator, comma, bracket or name.' });
}

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

// PineTS writes "Failed to transpile Pine Script version 6: Unterminated string at 3:13". `shift`
// is how many lines were put in front of the script before it was compiled.
export function compileFinding(source: string, message: string, names: PineNames, shift = 0): PineFinding {
  const code = codeOf(source);
  const name = undeclaredName(message);
  if (name) return undeclared(code, name, names);
  // The place in this one, "(4:4)", is in PineTS's JavaScript and not in the script.
  const twice = /^Identifier '(\w+)' has already been declared/.exec(message)?.[1];
  if (twice) return repeated(code, twice);
  const text = message.replace(/^Failed to transpile Pine Script version \d+:\s*/, '');
  if (/^Unexpected token EOF/.test(text)) return unclosed(source, code);
  const place = /\s+at (\d+):(\d+)(?= - |$)/.exec(text);
  if (!place) return finding('error', sentence(text.replace(/\s+\(\d+:\d+\)$/, '')));
  const line = Number(place[1]) - shift;
  const column = Number(place[2]);
  const cause = text.slice(0, place.index) + text.slice(place.index + place[0].length);
  if (/^Unterminated string/.test(cause)) return unterminated(source, line, column);
  if (/^Invalid color literal/.test(cause)) return finding('error', 'This is not a colour.', { line, column, help: 'Write # and six hex digits, such as #2962FF, or eight with opacity.' });
  return unexpected(source, code, cause, line, column) ?? finding('error', sentence(cause), { line, column });
}

const opensBlock = /^([ \t]*)(?:.*[ \t]=[ \t]*|else[ \t]+)?(if|else|for|while|switch)\b/;

// Mistakes PineTS lets through and TradingView does not, or that change what the script does.
export function likelySlips(source: string): PineFinding[] {
  const code = codeOf(source);
  const lines = code.split('\n');
  const found: PineFinding[] = [];
  let depth = 0;
  let offset = 0;
  lines.forEach((line, index) => {
    const block = depth === 0 ? opensBlock.exec(line) : null;
    if (block) {
      const opened = bracketsOf(line).open.length > 0;
      const next = lines.slice(index + 1).find((text) => text.trim());
      const indent = (text: string) => /^[ \t]*/.exec(text)![0].replace(/\t/g, '    ').length;
      if (!opened && (next === undefined || indent(next) <= indent(line))) {
        found.push(finding('warning', `This ${block[2]} has nothing inside it.`, { line: index + 1, column: line.indexOf(block[2]) + 1, help: 'Indent the lines that belong to it by 4 spaces.' }));
      }
    }
    for (const match of line.matchAll(/[()[\]]|(?<![\w.])([A-Za-z_][\w.]*|\d[\d.]*)([ \t]+)(?=[\d.]*\d(?![\w.]))/g)) {
      if (closers[match[0]]) depth++;
      else if (match[0] === ')' || match[0] === ']') depth = Math.max(0, depth - 1);
      else if (depth && !/^(?:and|or|not|to|by|in|if|else|while|switch)$/.test(match[1])) {
        const start = offset + match.index + match[1].length;
        found.push(finding('warning', 'A comma seems to be missing here.', { line: index + 1, column: match.index + match[1].length + match[2].length + 1, help: 'Arguments are separated by commas.', fix: { label: 'Add a comma', edits: [{ start, end: start + match[2].length, text: ', ' }] } }));
      }
    }
    offset += line.length + 1;
  });
  for (const match of code.matchAll(/(?<![\w.])([A-Za-z_]\w*)[ \t]*(\+\+|--)(?=[ \t]*(?:[\n,)]|$))/g)) {
    const [text, name, operator] = match;
    const step = `${name} ${operator[0]}= 1`;
    found.push(finding('error', `Pine has no ${operator}.`, { ...placeOf(code, match.index), help: `Write ${step}.`, fix: { label: `Use ${operator[0]}= 1`, edits: [{ start: match.index, end: match.index + text.length, text: step }] } }));
  }
  const transp = /(?<![\w.])transp[ \t]*=(?!=)/.exec(code);
  if (transp) found.push(finding('warning', 'transp no longer does anything.', { ...placeOf(code, transp.index), help: 'Pine v5 removed it. Put the transparency in the colour: color.new(color.red, 70).' }));
  return found;
}

// Why a script is refused before it is compiled (`pineSourceProblem`), with what to do about it.
export function sourceFinding(source: string, problem: string): PineFinding {
  const { version } = readPineHeader(source);
  if (!source.trim()) return finding('error', problem, { help: 'Paste a script, or start from New script.' });
  const crowded = hasTextAfterVersion(source) ? /^([^\S\n]*\/\/\s*@version\s*=\s*\d+)(.*)$/im.exec(source) : null;
  if (crowded) {
    const start = crowded.index + crowded[1].length;
    return finding('error', problem, { ...placeOf(source, start), help: 'Keep only the version there, such as //@version=6.', fix: { label: 'Remove the rest', edits: [{ start, end: start + crowded[2].length, text: '' }] } });
  }
  if (version === null) return finding('error', problem, { line: 1, column: 1, help: 'Say which version it is written for on the first line. If it uses names such as sma() without ta., it is older than v5.', fix: { label: 'Add //@version=6', edits: [{ start: 0, end: 0, text: '//@version=6\n' }] } });
  const place = (pattern: RegExp) => {
    const match = pattern.exec(codeOf(source));
    return match ? placeOf(source, match.index) : NOWHERE;
  };
  if (/strategy/.test(problem)) return finding('error', problem, { ...place(/\bstrategy\s*\(/), help: 'Declare it with indicator(), and plot the entries and exits instead of placing orders with strategy.entry().' });
  if (/imports/.test(problem)) return finding('error', problem, { ...place(/^[ \t]*import\b/m), help: 'Copy the functions you use from the library into this script, and remove the import.' });
  if (/does not declare/.test(problem)) return finding('error', problem, { help: 'Add a line such as indicator("My script", overlay=true) under the version.' });
  return finding('error', problem);
}

const runHelp: readonly [RegExp, string][] = [
  [/out of bounds/i, 'The script reads a place its array does not have. Check array.size() first; on the first bars an array is often still empty.'],
  [/Cannot read propert/, 'The script uses a field of something that is still na. Give it a value first, or test it with na().'],
  [/is not a function/, 'The value before the dot has no such function. Check the name, and what kind of value it is.'],
  [/too long|maximum call stack|timed? ?out/i, 'A loop may never end. Check the condition that stops it.'],
];

// A trial run that stopped. Where it stopped at an unknown built-in, that finding says it better.
export function withRunFailure(findings: readonly PineFinding[], message: string, severity: PineSeverity): PineFinding[] {
  const name = /^(\w+\.\w+) is not a function/.exec(message)?.[1];
  const known = name ? findings.find((candidate) => candidate.text === `OpenTerm does not know ${name}.`) : undefined;
  if (known) return findings.map((candidate) => (candidate === known ? { ...candidate, severity } : candidate));
  const help = runHelp.find(([pattern]) => pattern.test(message))?.[1] ?? null;
  return [...findings, finding(severity, `The script stopped on sample prices: ${sentence(message.replace(/\s*\(__\w+\)/, ''))}`, { help })];
}

// In the order of the text, those without a place last.
export const inOrder = (findings: readonly PineFinding[]): PineFinding[] => [...findings].sort((left, right) => (left.line ?? Infinity) - (right.line ?? Infinity) || (left.column ?? 0) - (right.column ?? 0) || 0);

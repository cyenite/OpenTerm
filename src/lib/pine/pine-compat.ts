// Works around PineTS 0.13 bugs that made scripts TradingView runs fail to import. Each one keeps
// the script's meaning; none changes what a script may reach.

// PineTS reserves `context` (its runtime object) and refuses a Pine name that matches it. Pine has
// no built-in `context`, so renaming the script's own variable, field or parameter is invisible.
const reservedNames = ['context'];

// PineTS's parser refuses a comment straight after a `switch` that has no subject.
const bareSwitch = /(?:^|[^\w.])switch\s*$/;

export interface PineToken {
  kind: 'code' | 'string' | 'comment';
  text: string;
}

export function pineTokens(source: string): PineToken[] {
  const found: PineToken[] = [];
  let code = '';
  let index = 0;
  const flush = () => {
    if (code) found.push({ kind: 'code', text: code });
    code = '';
  };
  while (index < source.length) {
    const char = source[index];
    if (char === '/' && source[index + 1] === '/') {
      flush();
      const end = source.indexOf('\n', index);
      const stop = end < 0 ? source.length : end;
      found.push({ kind: 'comment', text: source.slice(index, stop) });
      index = stop;
    } else if (char === '"' || char === "'") {
      flush();
      let end = index + 1;
      while (end < source.length && source[end] !== char && source[end] !== '\n') end += source[end] === '\\' ? 2 : 1;
      found.push({ kind: 'string', text: source.slice(index, Math.min(end + 1, source.length)) });
      index = end + 1;
    } else {
      code += char;
      index++;
    }
  }
  flush();
  return found;
}

const freeName = (name: string, source: string) => {
  let candidate = `${name}_`;
  while (new RegExp(`\\b${candidate}\\b`).test(source)) candidate += '_';
  return candidate;
};

export function pineCompatSource(source: string): string {
  const renames = new Map(reservedNames.filter((name) => new RegExp(`\\b${name}\\b`).test(source)).map((name) => [name, freeName(name, source)]));
  const pattern = renames.size ? new RegExp(`\\b(${[...renames.keys()].join('|')})\\b`, 'g') : null;
  // The current line up to the token being read.
  let line = '';
  return pineTokens(source).map((token) => {
    if (token.kind === 'comment') return bareSwitch.test(line) ? '' : token.text;
    const text = token.kind === 'code' && pattern ? token.text.replace(pattern, (name) => renames.get(name) ?? name) : token.text;
    const lineStart = text.lastIndexOf('\n');
    line = lineStart < 0 ? line + text : text.slice(lineStart + 1);
    return text;
  }).join('');
}

// The part of PineTS's prepared script this file reads: the transpiled function and, per
// `request.security` call, a cut-down copy of the script that only runs up to that call.
export interface PreparedPine {
  fn: { toString(): string };
  // Keyed by call id, though PineTS's types call it an array.
  ltfSlices?: object;
}

// A cut-down copy is cut after the first top-level statement that reaches the call. For a call
// inside a function that misses every later caller and every call through another function, and
// the request then fails reading a value that was never recorded. Without a copy PineTS runs the
// whole script, which records every call. Top-level calls keep their copies.
export function dropNestedRequestSlices(prepared: PreparedPine): void {
  const slices = prepared.ltfSlices;
  if (!slices) return;
  const code = prepared.fn.toString();
  for (const key of Object.keys(slices)) if (code.includes(`$$.id + '${key}'`)) Reflect.deleteProperty(slices, key);
}

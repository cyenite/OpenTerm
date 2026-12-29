// What the script editor needs to know about Pine's text: a script to start from, how a line
// indents the next one, and where a line and column are.

export const PINE_INDENT = '    ';

export const newPineSource = `//@version=6
indicator("My script", overlay=true)

length = input.int(20, "Length", minval=1)

plot(ta.ema(close, length), "EMA", color.orange)
`;

const opensBlock = /=>\s*$|(?:^|=)\s*(?:if|else|for|while|switch)\b/;

// The indentation a new line starts with after `line`: Pine reads blocks by their indentation.
export function indentAfter(line: string): string {
  const indent = /^[ \t]*/.exec(line)![0];
  const code = line.replace(/\/\/.*$/, '');
  return opensBlock.test(code) ? indent + PINE_INDENT : indent;
}

// The place in the text of a line and column counted from 1, kept inside the text.
export function offsetOf(source: string, line: number, column: number): number {
  const lines = source.split('\n');
  const row = Math.min(Math.max(line, 1), lines.length) - 1;
  const start = lines.slice(0, row).reduce((total, text) => total + text.length + 1, 0);
  return start + Math.min(Math.max(column, 1) - 1, lines[row].length);
}

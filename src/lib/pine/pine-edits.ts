// Changes to a script's text, and what differs between two versions of it.

export interface PineEdit {
  readonly end: number;
  readonly start: number;
  readonly text: string;
}

// Edits all measured in the same text. One that overlaps an earlier one is left out.
export function applyEdits(source: string, edits: readonly PineEdit[]): string {
  let end = 0;
  let result = '';
  for (const edit of [...edits].sort((left, right) => left.start - right.start || left.end - right.end)) {
    if (edit.start < end) continue;
    result += source.slice(end, edit.start) + edit.text;
    end = edit.end;
  }
  return result + source.slice(end);
}

// The one stretch that has to be typed over to turn `from` into `to`.
export function changedStretch(from: string, to: string): PineEdit {
  const shorter = Math.min(from.length, to.length);
  let start = 0;
  let tail = 0;
  while (start < shorter && from[start] === to[start]) start++;
  while (tail < shorter - start && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail++;
  return { start, end: from.length - tail, text: to.slice(start, to.length - tail) };
}

export interface DiffLine {
  readonly kind: 'same' | 'added' | 'removed';
  readonly text: string;
  // Its number in the version it is in; the new one for a line in both.
  readonly line: number;
}

// Past this many pairs of lines the changed part is shown as replaced whole.
const MAX_PAIRS = 4_000_000;

export function diffLines(from: string, to: string): DiffLine[] {
  const older = from.split('\n');
  const newer = to.split('\n');
  let head = 0;
  let oldEnd = older.length;
  let newEnd = newer.length;
  while (head < oldEnd && head < newEnd && older[head] === newer[head]) head++;
  while (oldEnd > head && newEnd > head && older[oldEnd - 1] === newer[newEnd - 1]) { oldEnd--; newEnd--; }
  const rows = oldEnd - head;
  const columns = newEnd - head;
  const width = columns + 1;
  const isMeasured = rows * columns <= MAX_PAIRS;
  // The longest run of shared lines from each pair on.
  const shared = new Uint32Array(isMeasured ? (rows + 1) * width : 0);
  if (isMeasured) {
    for (let i = rows - 1; i >= 0; i--) {
      for (let j = columns - 1; j >= 0; j--) shared[i * width + j] = older[head + i] === newer[head + j] ? shared[(i + 1) * width + j + 1] + 1 : Math.max(shared[(i + 1) * width + j], shared[i * width + j + 1]);
    }
  }
  const same = (text: string, index: number): DiffLine => ({ kind: 'same', text, line: index + 1 });
  const lines = newer.slice(0, head).map(same);
  let i = 0;
  let j = 0;
  while (i < rows || j < columns) {
    if (isMeasured && i < rows && j < columns && older[head + i] === newer[head + j]) {
      lines.push(same(newer[head + j], head + j));
      i++;
      j++;
    } else if (i < rows && (j >= columns || !isMeasured || shared[(i + 1) * width + j] >= shared[i * width + j + 1])) {
      lines.push({ kind: 'removed', text: older[head + i], line: head + ++i });
    } else {
      lines.push({ kind: 'added', text: newer[head + j], line: head + ++j });
    }
  }
  return [...lines, ...newer.slice(newEnd).map((text, index) => same(text, newEnd + index))];
}

export interface DiffHunk {
  readonly lines: readonly DiffLine[];
  // Unchanged lines left out before this one.
  readonly skipped: number;
}

// The changes with a few lines around each, as a reviewer reads them.
export function diffHunks(lines: readonly DiffLine[], around = 2): DiffHunk[] {
  const isKept = lines.map(() => false);
  lines.forEach((line, index) => {
    if (line.kind === 'same') return;
    for (let near = Math.max(0, index - around); near <= Math.min(lines.length - 1, index + around); near++) isKept[near] = true;
  });
  const hunks: { lines: DiffLine[]; skipped: number }[] = [];
  let skipped = 0;
  lines.forEach((line, index) => {
    if (!isKept[index]) { skipped++; return; }
    if (!isKept[index - 1]) hunks.push({ lines: [], skipped });
    skipped = 0;
    hunks[hunks.length - 1].lines.push(line);
  });
  return hunks;
}

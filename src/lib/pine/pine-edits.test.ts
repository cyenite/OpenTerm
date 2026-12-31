import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdits, changedStretch, diffHunks, diffLines } from './pine-edits';

test('edits apply together, and one over another is left out', () => {
  assert.equal(applyEdits('a b c', [{ start: 4, end: 5, text: 'C' }, { start: 0, end: 1, text: 'AA' }, { start: 0, end: 3, text: 'x' }]), 'AA b C');
  assert.equal(applyEdits('ab', [{ start: 1, end: 1, text: '-' }]), 'a-b');
});

test('only the stretch that differs is typed over', () => {
  for (const [from, to] of [['abcd', 'abXcd'], ['aaa', 'aa'], ['', 'x'], ['same', 'same'], ['one two', 'one 2 two']]) assert.equal(applyEdits(from, [changedStretch(from, to)]), to);
  assert.deepEqual(changedStretch('plot(clse)', 'plot(close)'), { start: 7, end: 7, text: 'o' });
});

test('a diff holds both versions, numbered as in their own text', () => {
  const [from, to] = ['a\nb\nc\nd\ne\nf\ng', 'a\nB\nc\nd\ne\nf\nnew\ng'];
  const lines = diffLines(from, to);
  assert.equal(lines.filter((line) => line.kind !== 'added').map((line) => line.text).join('\n'), from);
  assert.equal(lines.filter((line) => line.kind !== 'removed').map((line) => line.text).join('\n'), to);
  assert.deepEqual(lines.filter((line) => line.kind !== 'same'), [{ kind: 'removed', text: 'b', line: 2 }, { kind: 'added', text: 'B', line: 2 }, { kind: 'added', text: 'new', line: 7 }]);
});

test('unchanged stretches fold away', () => {
  const from = Array.from({ length: 30 }, (_, index) => `line ${index}`).join('\n');
  const hunks = diffHunks(diffLines(from, from.replace('line 10\n', 'ten\n').replace('line 25\n', '')));
  assert.deepEqual(hunks.map((hunk) => [hunk.skipped, hunk.lines.length]), [[8, 6], [10, 5]]);
  assert.deepEqual(diffHunks(diffLines(from, from)), []);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { PineAsk } from '../../../shared/agent';
import { finding, type PineFinding } from './pine-lint';
import { namesFor, draftPine, type PineDraftDeps } from './pine-draft';

const names = new Map([['ta', new Set(['sma', 'ema', 'rsi'])], ['math', new Set(['abs', 'max', 'min'])]]);

const broken = finding('error', 'This ( is never closed.', { line: 3, column: 5, help: 'Add ).' });

// An agent that answers with each version in turn, and a checker that knows what is wrong with each.
function deps(problems: Record<string, PineFinding[]>, isStopped = () => false) {
  const asked: PineAsk[] = [];
  const versions = Object.keys(problems);
  const value: PineDraftDeps = {
    isStopped, onStep: () => undefined, names: async () => names, lint: async (source) => problems[source],
    ask: async (request) => {
      asked.push(request);
      const source = versions[asked.length - 1];
      if (!source) throw new Error('offline');
      return { source, agent: 'Test', changes: [`made ${source}`] };
    },
  };
  return { asked, value };
}

test('a version that still has errors goes back with them', async () => {
  const { asked, value } = deps({ v1: [finding('error', 'OpenTerm does not know ta.smma.')], v2: [] });
  const result = await draftPine({ task: 'repair', source: 'v0', findings: [broken], note: 'no lines' }, value);
  assert.deepEqual([result.source, result.findings, result.changes], ['v2', [], ['made v1', 'made v2']]);
  assert.deepEqual(asked.map(({ source, problems, note }) => [source, problems, note]), [['v0', ['Line 3: This ( is never closed. Add ).'], 'no lines'], ['v1', ['OpenTerm does not know ta.smma.'], 'no lines']]);
  assert.deepEqual([asked[0].names, asked[1].names], [{}, { ta: ['sma', 'ema', 'rsi'] }]);
});

test('warnings alone are not asked about again', async () => {
  const { asked, value } = deps({ v1: [finding('warning', 'Drew nothing.')], v2: [] });
  assert.equal((await draftPine({ task: 'repair', source: 'v0', findings: [broken], note: '' }, value)).source, 'v1');
  assert.equal(asked.length, 1);
});

test('the best version is kept when no try gets there or the agent drops out', async () => {
  const [one, two] = [[broken], [broken, broken]];
  assert.equal((await draftPine({ task: 'repair', source: 'v0', findings: two, note: '' }, deps({ v1: one, v2: two, v3: two }).value)).source, 'v1');
  assert.equal((await draftPine({ task: 'repair', source: 'v0', findings: two, note: '' }, deps({ v1: one }).value)).source, 'v1');
  await assert.rejects(draftPine({ task: 'repair', source: 'v0', findings: two, note: '' }, deps({}).value), /offline/);
});

test('a stopped repair proposes nothing', async () => {
  await assert.rejects(draftPine({ task: 'repair', source: 'v0', findings: [broken], note: '' }, deps({ v1: [] }, () => true).value), /Stopped/);
});

test('only the namespaces a problem names are sent', () => {
  assert.deepEqual(Object.keys(namesFor([finding('error', 'Did you mean math.max?')], names)), ['math']);
  assert.deepEqual(namesFor([finding('error', 'my.ta.x')], names), {});
});

test('a new script is asked for with every name, and its draft goes back with its errors', async () => {
  const { asked, value } = deps({ v1: [broken], v2: [] });
  const result = await draftPine({ task: 'write', note: 'an RSI', source: '', findings: [] }, value);
  assert.deepEqual([result.task, result.source, result.changes], ['write', 'v2', ['made v2']]);
  assert.deepEqual(asked.map(({ task, note, source, names: known, problems }) => [task, note, source, Object.keys(known), problems.length]), [['write', 'an RSI', '', ['ta', 'math'], 0], ['write', 'an RSI', 'v1', ['ta', 'math'], 1]]);
});

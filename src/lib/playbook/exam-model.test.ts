import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStrategy } from '../agent/strategy-model';
import { EXAM_MARKER, examLines, examMessage, examTokens, MIN_ENTRIES, planExam, readingDigest, scoreExam, type ExamPlan } from './exam-model';
import { addCase, newPlaybook, PlaybookError, type CaseDraft, type ReadingFeatures, type TradingPlaybook } from './model';

const MINUTE = 60_000;
const DAY = 1_440 * MINUTE;
const card = parseStrategy({ name: 'CRT', parts: [{ part: 'trigger', rule: '4h CRT high or low swept, then a 15m CISD.' }] }, 1);
const format = { digits: 2, time: (time: number) => new Date(time).toISOString().slice(0, 16).replace('T', ' ') };
const features: ReadingFeatures = { minor: 'up', major: 'down', position: 0.2, volatility: 'normal' };
const reading = { lastBar: '15:15 @ 3301.5', atr: 4.1, structure: { minor: { trend: 'up', momentum: 'm', legs: ['l1'], events: ['e1', 'e2', 'e3'] } }, range: 'r', candles: ['c1', 'c2', 'c3', 'c4'], volatility: 'normal', consolidation: null, levels: ['x'], liquidity: ['y'] };

const draft = (time: number, change: Partial<CaseDraft> = {}): CaseDraft => ({
  symbol: 'XAUUSD', side: 'long', source: 'taught', decision: 'take', time, ticket: 1, levels: { entry: 3301.5, stop: 3284, target: 3342 }, pairedWith: null, marks: [],
  readings: [{ timeframe: 'M15', reading, features }],
  ...change,
});

// Each day: a bar 30 minutes before, the entry, and a bar 30 minutes after.
function taught(days: number): TradingPlaybook {
  let playbook = newPlaybook('p1', card, 'conversation', 1);
  for (let day = 1; day <= days; day += 1) {
    const time = day * DAY + 15 * 60 * MINUTE;
    playbook = addCase(playbook, draft(time), day);
    const takeId = playbook.cases[playbook.cases.length - 1].id;
    const beside = { source: 'beside', decision: 'skip', ticket: null, levels: null, pairedWith: takeId } as const;
    playbook = addCase(playbook, draft(time - 30 * MINUTE, beside), day);
    playbook = addCase(playbook, draft(time + 30 * MINUTE, beside), day);
  }
  return playbook;
}

const answersFor = (plan: ExamPlan, decide: (kind: string, group: string) => 'take' | 'skip' | null) => new Map(plan.batches.flat().flatMap((moment) => {
  const decision = decide(moment.kind, moment.group);
  return decision ? [[moment.id, decision] as const] : [];
}));

test('an exam needs enough taught entries', () => {
  assert.throws(() => planExam(taught(MIN_ENTRIES - 1).cases), PlaybookError);
});

test('the later half is examined from the earlier half, and a day\'s bars never share a message', () => {
  const playbook = taught(8);
  const plan = planExam(playbook.cases);
  const moments = plan.batches.flat();
  assert.equal(plan.library.length, 12);
  assert.equal(moments.length, 12);
  assert.ok(plan.library.every((item) => item.time < 5 * DAY));
  assert.ok(moments.every((moment) => moment.item.time > 5 * DAY));
  for (const batch of plan.batches) assert.equal(new Set(batch.map((moment) => moment.group)).size, batch.length);
  assert.deepEqual(moments.map((moment) => moment.id).sort(), Array.from({ length: 12 }, (_, index) => `E${index + 1}`).sort());
  assert.deepEqual(moments.filter((moment) => moment.kind === 'entry').length, 4);
});

test('the ids do not give the entry away by their order', () => {
  const plan = planExam(taught(12).cases);
  const entries = plan.batches.flat().filter((moment) => moment.kind === 'entry').map((moment) => Number(moment.id.slice(1)) % 3);
  assert.ok(new Set(entries).size > 1);
});

test('a message carries the rules, each moment\'s reading cut down, and only library cases', () => {
  const playbook = taught(8);
  const plan = planExam(playbook.cases);
  const recalled = examMessage(playbook, plan, 0, 'recalled', format);
  assert.ok(recalled.startsWith(`${EXAM_MARKER} 1 of ${plan.batches.length}]`));
  assert.match(recalled, /The rules:\nCRT/);
  assert.match(recalled, /Their nearest cases:\n- C\d+ take/);
  assert.match(recalled, /a bar 30 minutes before their entry C\d+, which they did not enter on/);
  assert.ok(!recalled.includes('"levels"') && !recalled.includes('"l1"') && !recalled.includes('"e1"') && !recalled.includes('"c1"'));
  const examined = new Set(plan.batches.flat().map((moment) => moment.item.id));
  const cited = [...recalled.matchAll(/- (C\d+) /g)].map((match) => match[1]);
  assert.ok(cited.length > 0 && cited.every((id) => !examined.has(id)));
  const whole = examMessage(playbook, plan, 0, 'library', format);
  assert.match(whole, /Their past decisions:\n- C1 take/);
  assert.ok(!whole.includes('Their nearest cases:'));
  assert.ok(examTokens(playbook, plan, 'recalled', format) > 500);
});

test('the digest keeps what a decision turns on and drops the long lists', () => {
  assert.deepEqual(readingDigest(reading), { lastBar: '15:15 @ 3301.5', atr: 4.1, structure: { minor: { trend: 'up', momentum: 'm', lastEvents: ['e2', 'e3'] } }, range: 'r', candles: ['c2', 'c3', 'c4'], volatility: 'normal', consolidation: null });
  assert.deepEqual(readingDigest({}).structure, {});
});

test('the score counts entries found, wrong bars by side of the entry, and days', () => {
  const plan = planExam(taught(8).cases);
  const days = [...new Set(plan.batches.flat().map((moment) => moment.group))];
  const answers = answersFor(plan, (kind, group) => {
    if (group === days[0]) return kind === 'entry' ? 'take' : 'skip';
    if (group === days[1]) return kind === 'after' ? 'take' : 'skip';
    if (group === days[2]) return kind === 'before' ? null : 'take';
    return 'skip';
  });
  const result = scoreExam(plan, answers, 'recalled', 'Opus', 99);
  assert.deepEqual(result, { at: 99, mode: 'recalled', model: 'Opus', days: 4, found: 2, others: 8, entries: 4, library: 12, daysOnBar: 2, wrongAfter: 2, unanswered: 1, wrongBefore: 0, daysWrongOnly: 1 });
  assert.deepEqual(examLines(result), [
    'Entries found: 2 of 4.',
    'Other bars wrongly taken: 2 of 8 (0 early, 2 late).',
    'Of 4 trade days: your bar on 2, only a wrong bar on 1, nothing on 1.',
    '1 moments were left unanswered and count as skips.',
  ]);
});

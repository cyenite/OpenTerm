import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStrategy } from '../agent/strategy-model';
import { examMessage, planExam } from './exam-model';
import { addJudgment, approvedJudgment, decideJudgment, distilMessage, DISTIL_MARKER, editJudgment, judgmentLines, MIN_DISTIL_ENTRIES, proposedJudgment, removeJudgment } from './judgment';
import { addCase, newPlaybook, PlaybookError, sayCase, type CaseDraft, type TradingPlaybook } from './model';
import { playbookSection, type Moment } from './recall';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const card = parseStrategy({ name: 'CRT', parts: [{ part: 'trigger', rule: '4h CRT high or low swept, then a 15m CISD.' }] }, 1);
const format = { digits: 2, time: (time: number) => new Date(time).toISOString().slice(0, 16).replace('T', ' ') };
const features = { minor: 'up', major: 'down', position: 0.2, volatility: 'normal' } as const;
const moment: Moment = { time: 20 * DAY + 15 * HOUR, readings: [{ timeframe: 'M15', features }] };

const draft = (time: number, change: Partial<CaseDraft> = {}): CaseDraft => ({
  symbol: 'XAUUSD', side: 'long', source: 'taught', decision: 'take', time, ticket: 1, levels: { entry: 3301.5, stop: 3284, target: 3342 }, pairedWith: null, marks: [],
  readings: [{ timeframe: 'M15', reading: {}, features }],
  ...change,
});

function taught(entries: number): TradingPlaybook {
  let playbook = newPlaybook('p1', card, 'conversation', 1);
  for (let day = 1; day <= entries; day += 1) {
    playbook = addCase(playbook, draft(day * DAY + 15 * HOUR), day);
    const takeId = playbook.cases[playbook.cases.length - 1].id;
    playbook = addCase(playbook, draft(day * DAY + 14.5 * HOUR, { source: 'beside', decision: 'skip', ticket: null, levels: null, pairedWith: takeId }), day);
  }
  return playbook;
}

const own = (text: string) => ({ text, author: 'trader', caseIds: [] }) as const;
const proposal = (text: string, caseIds: string[] = []) => ({ text, author: 'agent', caseIds }) as const;

test('the trader\'s own item stands at once; the agent\'s waits, and only approved items reach the agent', () => {
  let playbook = addJudgment(taught(3), own('  I wait for a 15m close back inside the range.  '), 10);
  playbook = addJudgment(playbook, proposal('You seem to pass when the sweep is shallow.', ['C1', 'C3', 'C1']), 11);
  assert.deepEqual(playbook.judgment.map((item) => [item.id, item.state, item.author]), [['J1', 'approved', 'trader'], ['J2', 'proposed', 'agent']]);
  assert.equal(playbook.judgment[0].text, 'I wait for a 15m close back inside the range.');
  assert.deepEqual(playbook.judgment[1].caseIds, ['C1', 'C3']);
  assert.deepEqual(judgmentLines(playbook), ['The trader\'s judgment, in their words or approved by them:', '- J1: I wait for a 15m close back inside the range.']);
  playbook = decideJudgment(playbook, 'J2', 'approved', 12);
  assert.equal(judgmentLines(playbook)[2], '- J2: You seem to pass when the sweep is shallow. (cases C1, C3)');
  assert.deepEqual(judgmentLines(taught(3)), []);
});

test('what the trader holds or rejected is not taken again, in any wording of case and punctuation', () => {
  let playbook = addJudgment(taught(3), proposal('You pass when the sweep is shallow.'), 10);
  playbook = decideJudgment(playbook, 'J1', 'rejected', 11);
  assert.throws(() => addJudgment(playbook, proposal('you pass, when the sweep is shallow'), 12), /rejected this before/);
  playbook = addJudgment(playbook, own('Only in my window.'), 13);
  assert.throws(() => addJudgment(playbook, proposal('Only in my window'), 14), /already item J2/);
  assert.throws(() => addJudgment(playbook, own('   '), 15), PlaybookError);
  assert.throws(() => addJudgment(playbook, proposal('Rests on nothing here.', ['C99']), 16), /no case C99/);
});

test('the agent may leave five proposals waiting, and no more', () => {
  let playbook = taught(3);
  for (let index = 1; index <= 5; index += 1) playbook = addJudgment(playbook, proposal(`Reading number ${index}.`), index);
  assert.equal(proposedJudgment(playbook).length, 5);
  assert.throws(() => addJudgment(playbook, proposal('One too many.'), 9), /waiting for the trader/);
  assert.equal(addJudgment(playbook, own('Mine is not held back.'), 9).judgment.length, 6);
});

test('rewording approves the item as the trader wrote it; removing forgets it', () => {
  let playbook = addJudgment(taught(3), proposal('You seem to wait.'), 10);
  playbook = editJudgment(playbook, 'J1', ' I wait for the close. ', 11);
  assert.deepEqual(approvedJudgment(playbook).map((item) => [item.text, item.isEdited, item.author]), [['I wait for the close.', true, 'agent']]);
  assert.throws(() => editJudgment(playbook, 'J1', '  ', 12), PlaybookError);
  assert.throws(() => decideJudgment(playbook, 'J7', 'approved', 12), /no judgment item J7/);
  assert.deepEqual(removeJudgment(playbook, 'J1', 13).judgment, []);
});

test('distilling needs entries, and sends the cases, what is held, and how to propose', () => {
  assert.throws(() => distilMessage(taught(MIN_DISTIL_ENTRIES - 1), format), /at least 3 taught entries/);
  let playbook = sayCase(taught(3), 'C1', 'Closed back inside the range.', 9);
  playbook = decideJudgment(addJudgment(playbook, proposal('You pass when the sweep is shallow.'), 10), 'J1', 'rejected', 11);
  const message = distilMessage(playbook, format);
  assert.ok(message.startsWith(`${DISTIL_MARKER} "CRT"]`));
  assert.match(message, /playbook_note/);
  assert.match(message, /Held already:\n- J1 \(rejected\): You pass when the sweep is shallow\./);
  assert.match(message, /Their cases:\n- C1 take, long XAUUSD.*they said: "Closed back inside the range\."/);
  assert.match(message, /- C2 skip \(a bar 30 minutes before their entry C1, which they did not enter on\)/);
  assert.match(message, /what separates it from the entry is their timing/);
});

test('a wake carries the judgment before the cases, and the judgment alone when no case is taught', () => {
  const playbook = addJudgment(taught(3), own('I wait for the close.'), 10);
  const section = playbookSection(playbook, judgmentLines(playbook), moment, format)!.split('\n');
  assert.deepEqual(section.slice(0, 2), ['The trader\'s judgment, in their words or approved by them:', '- J1: I wait for the close.']);
  assert.match(section[2], /^The trader's playbook "CRT" holds 6 of their own decisions/);
  const bare = addJudgment(newPlaybook('p2', card, null, 1), own('I wait for the close.'), 2);
  assert.equal(playbookSection(bare, judgmentLines(bare), moment, format), 'The trader\'s judgment, in their words or approved by them:\n- J1: I wait for the close.');
  assert.equal(playbookSection(newPlaybook('p3', card, null, 1), [], moment, format), null);
});

test('an exam message carries the approved judgment after the rules', () => {
  const playbook = addJudgment(taught(8), own('I wait for the close.'), 10);
  assert.match(examMessage(playbook, planExam(playbook.cases), 0, 'recalled', format), /- Trigger: [^\n]+\n\nThe trader's judgment, in their words or approved by them:\n- J1: I wait for the close\.\n\nMoment E/);
});

test('a rules-only exam message carries no judgment and no case', () => {
  const playbook = addJudgment(taught(8), own('I wait for the close.'), 10);
  const message = examMessage(playbook, planExam(playbook.cases), 0, 'rules', format);
  assert.match(message, /The rules:\nCRT/);
  assert.ok(!message.includes('I wait for the close.') && !message.includes('Their nearest cases') && !message.includes('Their past decisions') && !/- C\d+ /.test(message));
  assert.match(message, /Moment E\d+: long XAUUSD/);
});


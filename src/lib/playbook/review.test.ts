import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStrategy } from '../agent/strategy-model';
import { newPlaybook, PlaybookError, type CaseDraft } from './model';
import { addMissed, addReview, agreeReview, dropReview, rejectReview, reviewTally } from './review';

const card = parseStrategy({ name: 'CRT', parts: [{ part: 'trigger', rule: '4h CRT high or low swept, then a 15m CISD.' }] }, 1);
const reading = { timeframe: 'M15', reading: {}, features: null } as const;

const entry = (ticket: number): CaseDraft => ({
  symbol: 'XAUUSD', side: 'long', source: 'taught', decision: 'take', time: 1_000 * ticket, ticket, levels: { entry: 3301.5, stop: 3284, target: 3342 }, pairedWith: null, marks: [], readings: [reading],
});

function waiting(count: number) {
  let playbook = newPlaybook('p1', card, 'conversation', 1);
  for (let ticket = 1; ticket <= count; ticket += 1) playbook = addReview(playbook, entry(ticket), ticket + 1);
  return playbook;
}

test('the agent\'s entries wait once each, and the oldest fall off past forty', () => {
  const playbook = waiting(3);
  assert.deepEqual(playbook.review.map((item) => item.id), ['R1', 'R2', 'R3']);
  assert.equal(addReview(playbook, entry(2), 9), playbook);
  const many = waiting(45);
  assert.equal(many.review.length, 40);
  assert.equal(many.review[0].id, 'R6');
});

test('agreeing makes a take with the agent\'s levels; refusing makes a skip at that bar; both carry the reason', () => {
  let playbook = agreeReview(waiting(3), 'R1', ' Clean sweep and close back inside. ', 10);
  playbook = rejectReview(playbook, 'R2', 'Asia had run too far.', 11);
  assert.deepEqual(playbook.review.map((item) => item.id), ['R3']);
  assert.deepEqual(playbook.cases.map((item) => [item.id, item.decision, item.source, item.ticket, item.levels?.entry ?? null, item.said]), [
    ['C1', 'take', 'corrected', 1, 3301.5, 'Clean sweep and close back inside.'],
    ['C2', 'skip', 'corrected', null, null, 'Asia had run too far.'],
  ]);
  assert.equal(agreeReview(waiting(1), 'R1', '', 12).cases[0].said, null);
  assert.throws(() => agreeReview(playbook, 'R9', '', 13), PlaybookError);
});

test('an entry with no opinion is dropped and leaves no case', () => {
  const playbook = dropReview(waiting(2), 'R1', 10);
  assert.deepEqual([playbook.review.map((item) => item.id), playbook.cases.length], [['R2'], 0]);
});

test('an entry the agent missed is a take with no levels, and needs the charts read at its time', () => {
  const playbook = addMissed(waiting(0), { symbol: 'XAUUSD', side: 'short', time: 5_000, readings: [reading] }, 'It never saw the second sweep.', 10);
  assert.deepEqual(playbook.cases.map((item) => [item.decision, item.source, item.side, item.levels, item.said]), [['take', 'corrected', 'short', null, 'It never saw the second sweep.']]);
  assert.throws(() => addMissed(playbook, { symbol: 'XAUUSD', side: 'short', time: 5_000, readings: [] }, '', 11), /could not be read/);
});

test('the tally counts what the trader agreed with, refused, and the agent missed', () => {
  let playbook = agreeReview(waiting(3), 'R1', '', 10);
  playbook = rejectReview(playbook, 'R2', '', 11);
  playbook = rejectReview(playbook, 'R3', '', 12);
  playbook = addMissed(playbook, { symbol: 'XAUUSD', side: 'long', time: 9_000, readings: [reading] }, '', 13);
  assert.deepEqual(reviewTally(playbook.cases), { agreed: 1, missed: 1, rejected: 2 });
});

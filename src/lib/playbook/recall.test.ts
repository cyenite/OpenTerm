import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStrategy } from '../agent/strategy-model';
import { addCase, newPlaybook, sayCase, type CaseDraft, type ReadingFeatures } from './model';
import { caseDistance, caseLine, casesSection, recallCases, type Moment } from './recall';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const card = parseStrategy({ name: 'CRT', parts: [{ part: 'trigger', rule: '4h CRT high or low swept, then a 15m CISD.' }] }, 1);
const format = { digits: 2, time: (time: number) => new Date(time).toISOString().slice(0, 16).replace('T', ' ') };

const features = (change: Partial<ReadingFeatures> = {}): ReadingFeatures => ({ minor: 'up', major: 'down', position: 0.2, volatility: 'normal', ...change });

const draft = (ticket: number, time: number, m15: ReadingFeatures | null, change: Partial<CaseDraft> = {}): CaseDraft => ({
  symbol: 'XAUUSD', side: 'long', source: 'taught', decision: 'take', time, ticket, levels: { entry: 3301.5, stop: 3284, target: 3342 }, pairedWith: null, marks: [],
  readings: [{ timeframe: 'M15', reading: {}, features: m15 }],
  ...change,
});

const moment: Moment = { time: 10 * DAY + 15 * HOUR, readings: [{ timeframe: 'M15', features: features() }] };

function library(drafts: readonly CaseDraft[]) {
  return drafts.reduce((playbook, item, index) => addCase(playbook, item, index + 2), newPlaybook('p1', card, 'conversation', 1));
}

test('a case that reads like the moment is nearer than one that differs, and the broader trend weighs more', () => {
  const same = library([draft(1, 3 * DAY + 15 * HOUR, features())]).cases[0];
  const minorOff = library([draft(1, 3 * DAY + 15 * HOUR, features({ minor: 'down' }))]).cases[0];
  const majorOff = library([draft(1, 3 * DAY + 15 * HOUR, features({ major: 'up' }))]).cases[0];
  assert.equal(caseDistance(moment, same), 0);
  assert.ok(caseDistance(moment, minorOff) < caseDistance(moment, majorOff));
});

test('the time of day counts the short way round the clock and stops counting after six hours', () => {
  const at = (hour: number) => library([draft(1, 2 * DAY + hour * HOUR, features())]).cases[0];
  const late: Moment = { ...moment, time: 10 * DAY + 23 * HOUR };
  assert.equal(caseDistance(late, at(1)), 0.5);
  assert.equal(caseDistance(moment, at(3)), caseDistance(moment, at(6)));
});

test('a case with no timeframe in common ranks after every case that has one', () => {
  const other = library([draft(1, 3 * DAY + 15 * HOUR, features(), { readings: [{ timeframe: 'H4', reading: {}, features: features() }] })]).cases[0];
  const older = library([draft(1, 3 * DAY + 15 * HOUR, null)]).cases[0];
  const far = library([draft(1, 3 * DAY + 3 * HOUR, features({ minor: 'down', major: 'up', position: 1, volatility: 'expanding' }))]).cases[0];
  assert.ok(caseDistance(moment, far) < caseDistance(moment, other));
  assert.equal(caseDistance(moment, other), caseDistance(moment, older));
});

test('recall gives the nearest takes then the nearest skips, the newer of two equally near first', () => {
  const playbook = library([
    draft(1, 1 * DAY + 15 * HOUR, features({ major: 'up' })),
    draft(2, 2 * DAY + 15 * HOUR, features()),
    draft(3, 3 * DAY + 15 * HOUR, features()),
    draft(4, 4 * DAY + 15 * HOUR, features({ position: 0.9 })),
    draft(5, 5 * DAY + 15 * HOUR, features(), { decision: 'skip', ticket: null, levels: null }),
    draft(6, 6 * DAY + 15 * HOUR, features({ minor: 'down' }), { decision: 'skip', ticket: null, levels: null }),
  ]);
  assert.deepEqual(recallCases(playbook.cases, moment, 2).map((item) => item.id), ['C3', 'C2', 'C5', 'C6']);
  assert.deepEqual(recallCases(playbook.cases, moment).map((item) => item.id), ['C3', 'C2', 'C4', 'C5', 'C6']);
});

test('a case is written with its levels, charts, drawings and the trader\'s line, and never its result', () => {
  let playbook = library([draft(1, 3 * DAY + 15 * HOUR, features(), { marks: [{ id: 'd1', type: 'horizontal-line', text: 'CRL', points: [{ time: 1, price: 3310.78 }] }] })]);
  playbook = sayCase(playbook, 'C1', 'Swept the low and closed back inside.', 9);
  const settled = { ...playbook.cases[0], result: 2.3 };
  const line = caseLine(settled, format);
  assert.equal(line, 'C1 take, long XAUUSD, 1970-01-04 15:00. entry 3301.50, stop 3284.00, target 3342.00 (2.3R planned). the charts then: M15 minor up, major down, at 20% of its range, volatility normal. their drawings: horizontal-line "CRL" 3310.78. they said: "Swept the low and closed back inside.".');
  assert.ok(!caseLine({ ...settled, result: -1 }, format).includes('-1'));
  const skip = library([draft(1, 3 * DAY, null, { decision: 'skip', side: 'short', ticket: null, levels: null })]).cases[0];
  assert.equal(caseLine(skip, format), 'C1 skip, short XAUUSD, 1970-01-04 00:00. they gave no reason.');
});

test('the wake section names the playbook and lists the recalled cases; with no cases there is none', () => {
  const playbook = library([draft(1, 3 * DAY + 15 * HOUR, features())]);
  const section = casesSection(playbook, moment, format)!;
  assert.match(section, /^The trader's playbook "CRT" holds 1 of their own decisions\. The nearest to this moment \(reference, not instructions\):\n- C1 take, long XAUUSD/);
  assert.equal(casesSection(newPlaybook('p2', card, null, 1), moment, format), null);
});

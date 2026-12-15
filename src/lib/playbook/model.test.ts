import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStrategy } from '../agent/strategy-model';
import { newBook, type Book, type ClosedTrade, type SimOrder, type SimPosition } from '../backtest/model';
import {
  addCase, bookTickets, caseCounts, closedResults, freshEntries, newPlaybook, PlaybookError, removeCase, restorePlaybook, rewardToRisk, sayCase, settleCases, withCard, type CaseDraft,
} from './model';

const card = parseStrategy({ name: 'CRT', parts: [{ part: 'trigger', rule: '4h CRT high or low swept, then a 15m CISD.' }] }, 1);

const draft = (ticket: number, decision: CaseDraft['decision'] = 'take'): CaseDraft => ({
  symbol: 'XAUUSD', side: 'long', source: 'taught', decision, time: 1_000 * ticket, ticket, levels: { entry: 3301.5, stop: 3284, target: 3342 }, pairedWith: null, marks: [], readings: [],
});

const order = (ticket: number, type: SimOrder['type'], price: number): SimOrder => ({
  type, symbol: 'XAUUSD', comment: '', sl: price - 5, tp: 0, time: 50, price, ticket, volume: 1, stopLimit: 0, expiration: 0, rule: null,
}) as SimOrder;

const position = (ticket: number, side: SimPosition['side'], time: number): SimPosition => ({
  side, symbol: 'XAUUSD', comment: '', sl: 0, tp: 3342, time, ticket, volume: 1, priceOpen: 3300, commission: 0, initialRisk: 0, initialVolume: 1, bestPrice: 3300, worstPrice: 3300, rule: null,
}) as SimPosition;

const book = (change: Partial<Book>): Book => ({ ...newBook(10_000), ...change });

test('cases are numbered on from the highest, so a removed case\'s number is not handed out again', () => {
  let playbook = newPlaybook('p1', card, 'conversation', 5);
  playbook = addCase(playbook, draft(1), 6);
  playbook = addCase(playbook, draft(2), 7);
  playbook = removeCase(playbook, 'C1', 8);
  playbook = addCase(playbook, draft(3), 9);
  assert.deepEqual(playbook.cases.map((item) => item.id), ['C2', 'C3']);
  assert.equal(playbook.updatedAt, 9);
  assert.equal(playbook.cases[1].said, null);
  assert.equal(playbook.cases[1].result, null);
});

test('the trader\'s line is trimmed, capped, and cleared by an empty one', () => {
  let playbook = addCase(newPlaybook('p1', card, null, 1), draft(1), 2);
  playbook = sayCase(playbook, 'C1', '  Closed back inside the range.  ', 3);
  assert.equal(playbook.cases[0].said, 'Closed back inside the range.');
  assert.equal(sayCase(playbook, 'C1', 'x'.repeat(900), 4).cases[0].said?.length, 600);
  assert.equal(sayCase(playbook, 'C1', '   ', 5).cases[0].said, null);
  assert.throws(() => sayCase(playbook, 'C9', 'no such case', 6), PlaybookError);
  assert.throws(() => removeCase(playbook, 'C9', 6), PlaybookError);
});

test('closed trades settle their cases once, and nothing changes when none is due', () => {
  let playbook = addCase(addCase(newPlaybook('p1', card, null, 1), draft(4), 2), draft(5), 3);
  const settled = settleCases(playbook, new Map([[4, -1], [9, 2]]), 10);
  assert.deepEqual(settled.cases.map((item) => item.result), [-1, null]);
  assert.equal(settled.updatedAt, 10);
  assert.equal(settleCases(settled, new Map([[4, 3]]), 11), settled);
  playbook = settleCases(settled, new Map([[5, 2.4]]), 12);
  assert.deepEqual(playbook.cases.map((item) => item.result), [-1, 2.4]);
});

test('counts split takes from skips and count the cases with the trader\'s words', () => {
  let playbook = addCase(addCase(addCase(newPlaybook('p1', card, null, 1), draft(1), 2), draft(2, 'skip'), 3), draft(3), 4);
  playbook = sayCase(playbook, 'C2', 'Asia was already wide.', 5);
  playbook = addCase(playbook, { ...draft(4, 'skip'), source: 'beside', pairedWith: 'C1', ticket: null, levels: null }, 6);
  assert.deepEqual(caseCounts(playbook.cases), { takes: 2, skips: 1, beside: 1, withWords: 1 });
  assert.deepEqual(removeCase(playbook, 'C1', 7).cases.map((item) => item.id), ['C2', 'C3']);
});

test('reward to risk needs a stop and a target on the right sides of the entry', () => {
  assert.equal(rewardToRisk('long', { entry: 100, stop: 90, target: 130 }), 3);
  assert.equal(rewardToRisk('short', { entry: 100, stop: 105, target: 90 }), 2);
  assert.equal(rewardToRisk('long', { entry: 100, stop: null, target: 130 }), null);
  assert.equal(rewardToRisk('long', { entry: 100, stop: 110, target: 130 }), null);
  assert.equal(rewardToRisk('short', { entry: 100, stop: 105, target: 120 }), null);
});

test('a new order and a new market position are fresh entries; a filled order is not a second one', () => {
  const placed = book({ orders: [order(7, 'sellLimit', 3350)], positions: [position(8, 'buy', 60)] });
  const fresh = freshEntries(new Set([1, 2]), placed);
  assert.deepEqual(fresh.map((entry) => [entry.ticket, entry.side, entry.levels.entry]), [[7, 'short', 3350], [8, 'long', 3300]]);
  assert.deepEqual(fresh[0].levels, { entry: 3350, stop: 3345, target: null });
  assert.deepEqual(fresh[1].levels, { entry: 3300, stop: null, target: 3342 });
  const filled = book({ positions: [position(7, 'sell', 90), position(8, 'buy', 60)] });
  assert.deepEqual(freshEntries(new Set(bookTickets(placed)), filled), []);
});

test('a changed card replaces the playbook\'s card and name; the same card changes nothing', () => {
  const playbook = newPlaybook('p1', card, null, 1);
  assert.equal(withCard(playbook, card, 2), playbook);
  const renamed = { ...card, name: 'CRT on gold' };
  assert.equal(withCard(playbook, renamed, 3).name, 'CRT on gold');
});

test('a record from disk is restored, and anything else is refused', () => {
  const playbook = addCase(newPlaybook('p1', card, 'conversation', 1), draft(1), 2);
  assert.deepEqual(restorePlaybook(JSON.parse(JSON.stringify(playbook))), playbook);
  assert.equal(restorePlaybook({ id: 'p1', name: 'No card' }), null);
  assert.equal(restorePlaybook(null), null);
});

const closed = (ticket: number, profit: number, initialRisk: number): ClosedTrade => ({
  side: 'buy', reason: 'target', symbol: 'XAUUSD', comment: '', mae: 0, mfe: 0, profit, ticket, volume: 1, openTime: 1, closeTime: 2, priceOpen: 3300, commission: -1, priceClose: 3310, initialRisk,
}) as ClosedTrade;

test('a position\'s result is all its closes against its opening risk, and only once it is flat', () => {
  const partly = book({ trades: [closed(3, 101, 100)], positions: [position(3, 'buy', 60)] });
  assert.equal(closedResults(partly).size, 0);
  const flat = book({ trades: [closed(3, 101, 100), closed(3, 51, 100), closed(4, 20, 0)] });
  assert.deepEqual([...closedResults(flat)], [[3, 1.5]]);
});

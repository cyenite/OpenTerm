import type { VolatilityRead } from '../agent/chart-read';
import type { StrategyCard } from '../agent/strategy-model';
import type { Direction } from '../agent/structure';
import type { Book, PendingType, Side } from '../backtest/model';
import { netOf } from '../backtest/stats';
import type { ChartTimeframe } from '../mt5-timeframes';

// A trading playbook: a strategy card and the trader's own decisions on it, each saved as a case at
// the bar it was made on. Named apart from the journal's Playbook, which is Tradescribe's id and name.

// Declaration order is the order the cards list them in.
export const caseSides = [
  { key: 'long', label: 'Long' },
  { key: 'short', label: 'Short' },
] as const;

export const caseDecisions = [
  { key: 'take', label: 'Take' },
  { key: 'skip', label: 'Skip' },
] as const;

export const caseSources = [
  { key: 'taught', label: 'Taught on replay' },
  { key: 'corrected', label: 'Corrected in an exam' },
  { key: 'journal', label: 'From the journal' },
  { key: 'beside', label: 'A bar beside an entry' },
] as const;

// Declaration order is the order the card lists them in: what waits on the trader comes first.
export const judgmentStates = [
  { key: 'proposed', label: 'Proposed' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
] as const;

export const judgmentAuthors = [
  { key: 'trader', label: 'Yours' },
  { key: 'agent', label: 'Proposed by the agent' },
] as const;

// Declaration order is the order the exam card lists them in.
export const examModes = [
  { key: 'recalled', label: 'Nearest cases' },
  { key: 'library', label: 'Whole library' },
  // The baseline: the card's rules with no case and no judgment, to see what the playbook adds.
  { key: 'rules', label: 'Rules only' },
] as const;

export type CaseSide = (typeof caseSides)[number]['key'];
export type CaseSource = (typeof caseSources)[number]['key'];
export type CaseDecision = (typeof caseDecisions)[number]['key'];
export type ExamMode = (typeof examModes)[number]['key'];
export type JudgmentState = (typeof judgmentStates)[number]['key'];
export type JudgmentAuthor = (typeof judgmentAuthors)[number]['key'];

export class PlaybookError extends Error {}

export interface CaseLevels {
  readonly entry: number;
  readonly stop: number | null;
  readonly target: number | null;
}

export interface MarkPoint {
  readonly time: number;
  readonly price: number;
}

// A drawing of the trader's own that was on the chart when they decided.
export interface CaseMark {
  readonly id: string;
  readonly type: string;
  readonly text: string | null;
  readonly points: readonly MarkPoint[];
}

// The measures of a reading that cases are compared by.
export interface ReadingFeatures {
  readonly minor: Direction | null;
  readonly major: Direction | null;
  // Where price sits in the dealing range, 0 its low and 1 its high.
  readonly position: number | null;
  readonly volatility: VolatilityRead['state'];
}

// What read_chart gave for one timeframe at the case's bar, kept so the case can be read anywhere.
export interface CaseReading {
  readonly timeframe: ChartTimeframe;
  readonly reading: Readonly<Record<string, unknown>>;
  // Null on a case saved before features were kept.
  readonly features: ReadingFeatures | null;
}

export interface PlaybookCase {
  readonly id: string;
  readonly symbol: string;
  readonly side: CaseSide;
  readonly source: CaseSource;
  readonly decision: CaseDecision;
  // The chart's clock when the decision was made.
  readonly time: number;
  // The backtest ticket of a taught take, which its result is found by.
  readonly ticket: number | null;
  // In R once the trade has closed. Never part of what the agent decides from.
  readonly result: number | null;
  readonly said: string | null;
  // The take this bar sits beside: a bar of the same setup the trader did not enter on.
  readonly pairedWith: string | null;
  readonly levels: CaseLevels | null;
  readonly marks: readonly CaseMark[];
  readonly readings: readonly CaseReading[];
}

export type CaseDraft = Omit<PlaybookCase, 'id' | 'result' | 'said'>;

// A rule of thumb the rules do not state: the trader's own, or the agent's reading of their cases
// that the trader has approved. Only approved items reach the agent.
export interface JudgmentItem {
  readonly id: string;
  readonly text: string;
  readonly state: JudgmentState;
  readonly author: JudgmentAuthor;
  readonly isEdited: boolean;
  readonly caseIds: readonly string[];
}

// An entry the agent took in a run from this playbook, waiting for the trader to say whether they
// would have taken it.
export interface ReviewItem {
  readonly id: string;
  readonly draft: CaseDraft;
}

// One exam of the playbook: the agent deciding held-out moments from the cases before them.
export interface ExamResult {
  readonly at: number;
  readonly mode: ExamMode;
  readonly model: string;
  readonly days: number;
  readonly found: number;
  readonly others: number;
  readonly entries: number;
  readonly library: number;
  readonly daysOnBar: number;
  readonly wrongAfter: number;
  readonly unanswered: number;
  readonly wrongBefore: number;
  readonly daysWrongOnly: number;
}

export interface TradingPlaybook {
  readonly id: string;
  readonly name: string;
  // The conversation whose card it was taught from, so that card finds it again.
  readonly conversationId: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly card: StrategyCard;
  readonly cases: readonly PlaybookCase[];
  readonly exams: readonly ExamResult[];
  readonly review: readonly ReviewItem[];
  readonly judgment: readonly JudgmentItem[];
}

export interface CaseCounts {
  readonly takes: number;
  readonly skips: number;
  // Bars beside entries: saved by the app, never asked about.
  readonly beside: number;
  readonly withWords: number;
}

// An order or position the trader has just placed on the replay.
export interface FreshEntry {
  readonly time: number;
  readonly ticket: number;
  readonly symbol: string;
  readonly side: CaseSide;
  readonly levels: CaseLevels;
}

// How many bars of the focus timeframe lie between an entry and the bars kept beside it.
export const BESIDE_BARS = 2;

const CASE_PREFIX = 'C';
const MAX_SAID = 600;
const KEPT_EXAMS = 10;

const sideOf = (side: Side): CaseSide => (side === 'buy' ? 'long' : 'short');
const pendingSide = (type: PendingType): CaseSide => (type.startsWith('buy') ? 'long' : 'short');
const levelOrNull = (value: number) => (value > 0 ? value : null);
const numberOf = (id: string) => Number(id.slice(CASE_PREFIX.length)) || 0;

export const sideLabel = (side: CaseSide) => caseSides.find((candidate) => candidate.key === side)!.label;
export const sourceLabel = (source: CaseSource) => caseSources.find((candidate) => candidate.key === source)!.label;
export const decisionLabel = (decision: CaseDecision) => caseDecisions.find((candidate) => candidate.key === decision)!.label;

export function newPlaybook(id: string, card: StrategyCard, conversationId: string | null, now: number): TradingPlaybook {
  return { id, name: card.name, conversationId, createdAt: now, updatedAt: now, card, cases: [], exams: [], review: [], judgment: [] };
}

export function addCase(playbook: TradingPlaybook, draft: CaseDraft, now: number): TradingPlaybook {
  const next = Math.max(0, ...playbook.cases.map((item) => numberOf(item.id))) + 1;
  return { ...playbook, updatedAt: now, cases: [...playbook.cases, { ...draft, id: `${CASE_PREFIX}${next}`, result: null, said: null }] };
}

function changeCase(playbook: TradingPlaybook, id: string, change: (item: PlaybookCase) => PlaybookCase, now: number): TradingPlaybook {
  if (!playbook.cases.some((item) => item.id === id)) throw new PlaybookError(`There is no case ${id} in "${playbook.name}".`);
  return { ...playbook, updatedAt: now, cases: playbook.cases.map((item) => (item.id === id ? change(item) : item)) };
}

// The trader's line on a case; an empty one clears it.
export function sayCase(playbook: TradingPlaybook, id: string, said: string, now: number): TradingPlaybook {
  const line = said.trim().slice(0, MAX_SAID);
  return changeCase(playbook, id, (item) => ({ ...item, said: line || null }), now);
}

export function removeCase(playbook: TradingPlaybook, id: string, now: number): TradingPlaybook {
  if (!playbook.cases.some((item) => item.id === id)) throw new PlaybookError(`There is no case ${id} in "${playbook.name}".`);
  return { ...playbook, updatedAt: now, cases: playbook.cases.filter((item) => item.id !== id && item.pairedWith !== id) };
}

// The results of taught takes whose trades have closed since. The same playbook when nothing changed.
export function settleCases(playbook: TradingPlaybook, results: ReadonlyMap<number, number>, now: number): TradingPlaybook {
  const isDue = (item: PlaybookCase) => item.ticket !== null && item.result === null && results.has(item.ticket);
  if (!playbook.cases.some(isDue)) return playbook;
  return { ...playbook, updatedAt: now, cases: playbook.cases.map((item) => (isDue(item) ? { ...item, result: results.get(item.ticket!)! } : item)) };
}

// The card as it is now, when the trader has changed a rule since teaching began.
export function withCard(playbook: TradingPlaybook, card: StrategyCard, now: number): TradingPlaybook {
  return playbook.card === card ? playbook : { ...playbook, name: card.name, card, updatedAt: now };
}

export const isBeside = (item: PlaybookCase) => item.source === 'beside';

export function caseCounts(cases: readonly PlaybookCase[]): CaseCounts {
  return {
    takes: cases.filter((item) => item.decision === 'take').length,
    skips: cases.filter((item) => item.decision === 'skip' && !isBeside(item)).length,
    beside: cases.filter(isBeside).length,
    withWords: cases.filter((item) => item.said !== null).length,
  };
}

export function addExam(playbook: TradingPlaybook, result: ExamResult): TradingPlaybook {
  return { ...playbook, updatedAt: result.at, exams: [...playbook.exams, result].slice(-KEPT_EXAMS) };
}

// Reward against risk as the levels stand; null without both a stop and a target, or with a stop
// on the wrong side of the entry.
export function rewardToRisk(side: CaseSide, levels: CaseLevels): number | null {
  if (levels.stop === null || levels.target === null) return null;
  const direction = side === 'long' ? 1 : -1;
  const risk = (levels.entry - levels.stop) * direction;
  const reward = (levels.target - levels.entry) * direction;
  return risk > 0 && reward > 0 ? reward / risk : null;
}

// Orders and positions the book holds that were not seen before. A position filled from a pending
// order keeps the order's ticket, so a limit entry is one decision: the one made when it was placed.
export function freshEntries(seen: ReadonlySet<number>, book: Book): FreshEntry[] {
  const orders = book.orders.filter((order) => !seen.has(order.ticket)).map((order): FreshEntry => ({
    time: order.time,
    ticket: order.ticket,
    symbol: order.symbol,
    side: pendingSide(order.type),
    levels: { entry: order.price, stop: levelOrNull(order.sl), target: levelOrNull(order.tp) },
  }));
  const positions = book.positions.filter((position) => !seen.has(position.ticket)).map((position): FreshEntry => ({
    time: position.time,
    ticket: position.ticket,
    symbol: position.symbol,
    side: sideOf(position.side),
    levels: { entry: position.priceOpen, stop: levelOrNull(position.sl), target: levelOrNull(position.tp) },
  }));
  return [...orders, ...positions].sort((first, second) => first.time - second.time || first.ticket - second.ticket);
}

// The result in R of each position that has fully closed: its closing trades together against the
// risk it opened with. A position still open, or opened without a stop, has none yet.
export function closedResults(book: Book): Map<number, number> {
  const open = new Set(book.positions.map((position) => position.ticket));
  const results = new Map<number, number>();
  for (const trade of book.trades) {
    if (open.has(trade.ticket) || results.has(trade.ticket)) continue;
    const parts = book.trades.filter((candidate) => candidate.ticket === trade.ticket);
    const risk = parts[0].initialRisk;
    if (risk > 0) results.set(trade.ticket, parts.reduce((sum, part) => sum + netOf(part), 0) / risk);
  }
  return results;
}

export const bookTickets = (book: Book): number[] => [...book.orders, ...book.positions, ...book.trades].map((item) => item.ticket);

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

// A record read back from disk; null when it is not a playbook this version wrote.
export function restorePlaybook(value: unknown): TradingPlaybook | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string' || !isRecord(value.card) || !Array.isArray(value.cases)) return null;
  return {
    id: value.id,
    name: value.name,
    conversationId: typeof value.conversationId === 'string' ? value.conversationId : null,
    createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0,
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : 0,
    card: value.card as unknown as StrategyCard,
    cases: value.cases.filter((item): item is PlaybookCase => isRecord(item) && typeof item.id === 'string' && typeof item.time === 'number').map((item) => ({ ...item, pairedWith: item.pairedWith ?? null })),
    exams: Array.isArray(value.exams) ? value.exams.filter((item): item is ExamResult => isRecord(item) && typeof item.at === 'number') : [],
    review: Array.isArray(value.review) ? value.review.filter((item): item is ReviewItem => isRecord(item) && typeof item.id === 'string' && isRecord(item.draft)) : [],
    judgment: Array.isArray(value.judgment) ? value.judgment.filter((item): item is JudgmentItem => isRecord(item) && typeof item.id === 'string' && typeof item.text === 'string') : [],
  };
}

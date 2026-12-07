import { addCase, PlaybookError, sayCase, type CaseDraft, type CaseReading, type CaseSide, type PlaybookCase, type TradingPlaybook } from './model';

// Shadow and correct: the entries the agent took in a run from this playbook wait for the trader's
// verdict, and each verdict becomes a case. Pure.

export interface MissedEntry {
  readonly symbol: string;
  readonly time: number;
  readonly side: CaseSide;
  readonly readings: readonly CaseReading[];
}

export interface ReviewTally {
  readonly agreed: number;
  readonly missed: number;
  readonly rejected: number;
}

const KEPT_REVIEW = 40;
const ITEM_PREFIX = 'R';

const numberOf = (id: string) => Number(id.slice(ITEM_PREFIX.length)) || 0;

// An entry of the agent's joins those waiting; the oldest fall off once too many wait.
export function addReview(playbook: TradingPlaybook, draft: CaseDraft, now: number): TradingPlaybook {
  if (playbook.review.some((item) => item.draft.ticket !== null && item.draft.ticket === draft.ticket && item.draft.time === draft.time)) return playbook;
  const id = `${ITEM_PREFIX}${Math.max(0, ...playbook.review.map((item) => numberOf(item.id))) + 1}`;
  return { ...playbook, updatedAt: now, review: [...playbook.review, { id, draft }].slice(-KEPT_REVIEW) };
}

function take(playbook: TradingPlaybook, id: string): { readonly rest: TradingPlaybook; readonly draft: CaseDraft } {
  const item = playbook.review.find((candidate) => candidate.id === id) ?? (() => { throw new PlaybookError(`There is no entry ${id} waiting for review in "${playbook.name}".`); })();
  return { rest: { ...playbook, review: playbook.review.filter((candidate) => candidate.id !== id) }, draft: item.draft };
}

function saved(playbook: TradingPlaybook, draft: CaseDraft, said: string, now: number): TradingPlaybook {
  const next = addCase(playbook, draft, now);
  return said.trim() ? sayCase(next, next.cases[next.cases.length - 1].id, said, now) : next;
}

// The trader would have taken it too: a take of theirs, with the agent's levels.
export function agreeReview(playbook: TradingPlaybook, id: string, said: string, now: number): TradingPlaybook {
  const { rest, draft } = take(playbook, id);
  return saved(rest, { ...draft, source: 'corrected', decision: 'take' }, said, now);
}

// The trader would not have: a skip of theirs at that bar.
export function rejectReview(playbook: TradingPlaybook, id: string, said: string, now: number): TradingPlaybook {
  const { rest, draft } = take(playbook, id);
  return saved(rest, { ...draft, source: 'corrected', decision: 'skip', ticket: null, levels: null }, said, now);
}

export function dropReview(playbook: TradingPlaybook, id: string, now: number): TradingPlaybook {
  return { ...take(playbook, id).rest, updatedAt: now };
}

// An entry the trader would have taken and the agent did not: a take with no levels of its own.
export function addMissed(playbook: TradingPlaybook, entry: MissedEntry, said: string, now: number): TradingPlaybook {
  if (!entry.readings.length) throw new PlaybookError('The charts could not be read at that time: it is before the bars this replay has loaded, or after its clock.');
  return saved(playbook, { symbol: entry.symbol, side: entry.side, source: 'corrected', decision: 'take', time: entry.time, ticket: null, levels: null, pairedWith: null, marks: [], readings: entry.readings }, said, now);
}

const isCorrected = (item: PlaybookCase) => item.source === 'corrected';

// What the reviews so far say of the agent: entries agreed with, entries refused, entries it missed.
export function reviewTally(cases: readonly PlaybookCase[]): ReviewTally {
  const corrected = cases.filter(isCorrected);
  return {
    agreed: corrected.filter((item) => item.decision === 'take' && item.levels !== null).length,
    missed: corrected.filter((item) => item.decision === 'take' && item.levels === null).length,
    rejected: corrected.filter((item) => item.decision === 'skip').length,
  };
}

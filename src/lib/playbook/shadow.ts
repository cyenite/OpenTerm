import { parseChartTime } from '../agent/chart-tools-model';
import { strategyStore } from '../agent/strategy';
import type { Book } from '../backtest/model';
import { activeBacktest, backtest } from '../backtest/runtime';
import type { ChartTimeframe } from '../mt5-timeframes';
import { Store } from '../store';
import { bookTickets, closedResults, freshEntries, settleCases, type CaseSide, type FreshEntry, type TradingPlaybook } from './model';
import { readTimeframes, sessionChart } from './reading';
import { addMissed, addReview, agreeReview, dropReview, rejectReview } from './review';
import { playbookById, playbookOf, playbooksReady, playbookStore, putPlaybook } from './store';

// Shadow and correct: in a run started from a taught card, each entry the agent places is kept with
// the charts as they read at that bar, for the trader to say whether they would have taken it.

export interface ReviewState {
  readonly playbookId: string | null;
  readonly error: string | null;
}

export const reviewStore = new Store<ReviewState>({ playbookId: null, error: null });

let seenFor: string | null = null;
let seen = new Set<number>();
let lastBook: Book | null = null;
let lastTrades: Book['trades'] | null = null;
let queue: Promise<void> = Promise.resolve();

// The timeframes the playbook's cases were read on, so a reviewed entry compares with them.
function timeframesOf(playbook: TradingPlaybook, fallback: ChartTimeframe): ChartTimeframe[] {
  const taught = [...new Set(playbook.cases.flatMap((item) => item.readings.map((reading) => reading.timeframe)))];
  return taught.length ? taught : [fallback];
}

async function record(playbookId: string, timeframes: readonly ChartTimeframe[], entries: readonly FreshEntry[]): Promise<void> {
  for (const entry of entries) {
    const chart = sessionChart(entry.symbol);
    const readings = chart ? await readTimeframes(chart, timeframes) : [];
    const playbook = playbookById(playbookStore.get(), playbookId);
    if (!playbook) return;
    putPlaybook(addReview(playbook, {
      symbol: entry.symbol, side: entry.side, source: 'corrected', decision: 'take', time: entry.time, ticket: entry.ticket, levels: entry.levels, pairedWith: null, marks: [], readings,
    }, Date.now()));
  }
}

// The run's backtest is the one Start run made for this conversation's card. The store changes on
// every replay step, so nothing runs unless the book itself did.
function follow(): void {
  const { startedSessionId, conversationId } = strategyStore.get();
  if (!startedSessionId) return;
  const state = backtest.get();
  const session = state.activeId === startedSessionId ? activeBacktest(state) : undefined;
  if (!session || session.book === lastBook) return;
  lastBook = session.book;
  const playbook = playbookOf(playbookStore.get(), conversationId);
  if (!playbook) return;
  if (seenFor !== session.id) {
    seenFor = session.id;
    seen = new Set(bookTickets(session.book));
    return;
  }
  const fresh = freshEntries(seen, session.book);
  fresh.forEach((entry) => seen.add(entry.ticket));
  const report = (error: Error) => reviewStore.set({ playbookId: playbook.id, error: `An entry could not be kept for review: ${error.message}` });
  if (fresh.length) queue = queue.then(() => record(playbook.id, timeframesOf(playbook, session.timeframe), fresh)).catch(report);
  if (session.book.trades === lastTrades) return;
  lastTrades = session.book.trades;
  queue = queue.then(() => {
    const current = playbookById(playbookStore.get(), playbook.id);
    const settled = current && settleCases(current, closedResults(session.book), Date.now());
    if (settled && settled !== current) putPlaybook(settled);
  });
}

if (typeof localStorage !== 'undefined') {
  backtest.subscribe(follow);
  void playbooksReady.then(follow);
}

// Whether a run from this conversation's card is under way, its entries being kept for review.
export const isShadowing = (conversationId: string | null) => {
  const strategy = strategyStore.get();
  return !!conversationId && strategy.conversationId === conversationId && strategy.startedSessionId !== null && backtest.get().activeId === strategy.startedSessionId;
};

function change(playbookId: string, apply: (playbook: TradingPlaybook) => TradingPlaybook): void {
  const playbook = playbookById(playbookStore.get(), playbookId);
  if (!playbook) return;
  try {
    putPlaybook(apply(playbook));
    reviewStore.set({ playbookId, error: null });
  } catch (error) {
    reviewStore.set({ playbookId, error: (error as Error).message });
  }
}

export const agreeWithEntry = (playbookId: string, id: string, said: string) => change(playbookId, (playbook) => agreeReview(playbook, id, said, Date.now()));
export const refuseEntry = (playbookId: string, id: string, said: string) => change(playbookId, (playbook) => rejectReview(playbook, id, said, Date.now()));
export const passOverEntry = (playbookId: string, id: string) => change(playbookId, (playbook) => dropReview(playbook, id, Date.now()));

// An entry the trader would have taken and the agent did not, at a time on the chart's clock. The
// charts are read as they stood then, from the bars the replay has loaded.
export async function addMissedEntry(playbookId: string, side: CaseSide, when: string, said: string): Promise<boolean> {
  const playbook = playbookById(playbookStore.get(), playbookId);
  const session = activeBacktest(backtest.get());
  const refuse = (error: string) => { reviewStore.set({ playbookId, error }); return false; };
  if (!playbook) return false;
  const time = parseChartTime(when) ?? null;
  if (time === null) return refuse('Give the time as on the chart, such as "2025-04-17 18:15".');
  if (!session || session.book.time === null) return refuse('Open the run\'s replay first: the charts are read from it.');
  if (time > session.book.time) return refuse('That time is after the replay\'s clock.');
  const chart = sessionChart(session.symbol);
  try {
    const readings = chart ? await readTimeframes(chart, timeframesOf(playbook, session.timeframe), time) : [];
    const current = playbookById(playbookStore.get(), playbookId);
    if (!current) return false;
    putPlaybook(addMissed(current, { symbol: session.symbol, side, time, readings }, said, Date.now()));
    reviewStore.set({ playbookId, error: null });
    return true;
  } catch (error) {
    return refuse((error as Error).message);
  }
}

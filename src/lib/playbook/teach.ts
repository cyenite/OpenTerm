import { formatChartTime, isAgentDrawing } from '../agent/chart-tools-model';
import { runAgentTool } from '../agent/chart-tools';
import { runStore, runTargetId } from '../agent/run';
import { setStrategyProgress, strategyStore } from '../agent/strategy';
import { ensureHistory } from '../agent/strategy-start';
import type { Book } from '../backtest/model';
import { activeBacktest, backtest } from '../backtest/runtime';
import { chartInstance } from '../chart-instances';
import type { ChartTimeframe } from '../mt5-timeframes';
import { Store } from '../store';
import { activeChart, openChart, workspace, type ChartConfig } from '../workspace';
import {
  addCase, bookTickets, closedResults, freshEntries, newPlaybook, removeCase, sayCase, settleCases, withCard, type CaseMark, type FreshEntry, type TradingPlaybook,
} from './model';
import { readTimeframes, sessionChart, timeframeInterval } from './reading';
import { playbookById, playbookOf, playbooksReady, playbookStore, putPlaybook } from './store';

// Teaching on replay: the trader trades a backtest by hand, and each order they place is saved as a
// case of the playbook, with the chart as it read at that bar and the drawings they had on it.

export interface TeachState {
  readonly sessionId: string | null;
  readonly playbookId: string | null;
  readonly error: string | null;
  readonly timeframes: readonly ChartTimeframe[];
}

type Saved = Pick<TeachState, 'sessionId' | 'playbookId' | 'timeframes'>;

const STORAGE_KEY = 'openterm.playbookTeach.v1';
const MAX_MARKS = 40;
// How many bars of the focus timeframe lie between an entry and the bars saved beside it.
const BESIDE_BARS = 2;

const idle: Saved = { sessionId: null, playbookId: null, timeframes: [] };

function saved(): Saved {
  try {
    return { ...idle, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Saved>) };
  } catch {
    return idle;
  }
}

export const teachStore = new Store<TeachState>({ ...(typeof localStorage === 'undefined' ? idle : saved()), error: null });

function keep(next: Saved): void {
  teachStore.set({ ...next, error: null });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The session still teaches; only resuming it after a reload is lost.
  }
}

export const isTeaching = (state: TeachState, playbookId: string | undefined) => !!playbookId && state.playbookId === playbookId && state.sessionId !== null;

let seenFor: string | null = null;
let seen = new Set<number>();
let lastBook: Book | null = null;
let lastTrades: Book['trades'] | null = null;
let queue: Promise<void> = Promise.resolve();

// A bar after an entry, waiting for the replay to reach it.
interface AfterBar {
  readonly time: number;
  readonly takeId: string;
  readonly entry: FreshEntry;
}

let afters: AfterBar[] = [];

function marksOn(chart: ChartConfig): CaseMark[] {
  const drawings = chartInstance(chart.id)?.drawings() ?? chart.drawings;
  return drawings.filter((drawing) => !isAgentDrawing(drawing)).slice(-MAX_MARKS).map((drawing) => ({
    id: drawing.id,
    type: drawing.type,
    text: drawing.text ?? null,
    points: drawing.anchors.map((anchor) => ({ time: anchor.time, price: anchor.price })),
  }));
}

// A bar of the same setup the trader did not enter on, read as the charts stood when it closed.
// The exam needs these: with entries alone, always answering "take" would pass.
async function saveBeside(playbookId: string, timeframes: readonly ChartTimeframe[], entry: FreshEntry, takeId: string, time: number): Promise<void> {
  const chart = sessionChart(entry.symbol);
  const readings = chart ? await readTimeframes(chart, timeframes, time) : [];
  const playbook = playbookById(playbookStore.get(), playbookId);
  if (!readings.length || !playbook?.cases.some((item) => item.id === takeId)) return;
  putPlaybook(addCase(playbook, {
    symbol: entry.symbol, side: entry.side, source: 'beside', decision: 'skip', time, ticket: null, levels: null, pairedWith: takeId, marks: [], readings,
  }, Date.now()));
}

async function capture(playbookId: string, timeframes: readonly ChartTimeframe[], entries: readonly FreshEntry[]): Promise<void> {
  for (const entry of entries) {
    const chart = sessionChart(entry.symbol);
    const readings = chart ? await readTimeframes(chart, timeframes) : [];
    const playbook = playbookById(playbookStore.get(), playbookId);
    if (!playbook) return;
    const taught = addCase(playbook, {
      symbol: entry.symbol, side: entry.side, source: 'taught', decision: 'take', time: entry.time, ticket: entry.ticket, levels: entry.levels, pairedWith: null, marks: chart ? marksOn(chart) : [], readings,
    }, Date.now());
    putPlaybook(taught);
    if (!timeframes.length) continue;
    const takeId = taught.cases[taught.cases.length - 1].id;
    const gap = BESIDE_BARS * timeframeInterval(timeframes[0]);
    await saveBeside(playbookId, timeframes, entry, takeId, entry.time - gap);
    afters.push({ time: entry.time + gap, takeId, entry });
  }
}

// The backtest store changes on every replay step, so nothing here runs unless the book itself did.
function follow(): void {
  const { sessionId, playbookId, timeframes } = teachStore.get();
  if (!sessionId || !playbookId) return;
  const state = backtest.get();
  const session = state.activeId === sessionId ? activeBacktest(state) : undefined;
  if (!session || session.book === lastBook) return;
  lastBook = session.book;
  const playbook = playbookById(playbookStore.get(), playbookId);
  if (!playbook) return;
  if (seenFor !== sessionId) {
    // First sight of the session, as after a reload: what it already holds was decided before.
    seenFor = sessionId;
    seen = new Set(bookTickets(session.book));
    return;
  }
  const fresh = freshEntries(seen, session.book);
  fresh.forEach((entry) => seen.add(entry.ticket));
  const report = (error: Error) => teachStore.set({ error: `A case could not be saved: ${error.message}` });
  if (fresh.length) queue = queue.then(() => capture(playbookId, timeframes, fresh)).catch(report);
  const clock = session.book.time ?? 0;
  const due = afters.filter((item) => item.time <= clock);
  if (due.length) {
    afters = afters.filter((item) => item.time > clock);
    // A trade already stopped or at its target by then left no bar to enter on.
    const open = new Set([...session.book.orders, ...session.book.positions].map((item) => item.ticket));
    for (const item of due.filter((candidate) => open.has(candidate.entry.ticket))) queue = queue.then(() => saveBeside(playbookId, timeframes, item.entry, item.takeId, item.time)).catch(report);
  }
  if (session.book.trades === lastTrades) return;
  lastTrades = session.book.trades;
  queue = queue.then(() => {
    const current = playbookById(playbookStore.get(), playbookId);
    const settled = current && settleCases(current, closedResults(session.book), Date.now());
    if (settled && settled !== current) putPlaybook(settled);
  });
}

if (typeof localStorage !== 'undefined') {
  backtest.subscribe(follow);
  void playbooksReady.then(follow);
}

// Teach on the setup card: the same tab, history and backtest as a run, traded by the user.
export async function startTeaching(): Promise<void> {
  const { card, setup, conversationId } = strategyStore.get();
  if (!card?.isApproved || !setup) return;
  const run = runStore.get().state;
  if ((run !== 'off' && run !== 'finished') || runTargetId()?.startsWith('demo:')) {
    setStrategyProgress(null, 'A run is still going. End it from the run bar first.');
    return;
  }
  try {
    setStrategyProgress('Opening a tab to teach in');
    openChart(setup.symbol, setup.focus);
    const chart = activeChart(workspace.get());
    if (!chart) throw new Error('The teaching tab could not be opened.');
    await ensureHistory(setup);
    setStrategyProgress('Starting the replay');
    await runAgentTool({ name: 'backtest_start', args: { chartId: chart.id, from: formatChartTime(setup.from), to: formatChartTime(setup.to), symbol: setup.symbol, timeframe: setup.focus, name: `${card.name} (teaching)` } });
    if (setup.context.length) await runAgentTool({ name: 'layout_set', args: { chartId: chart.id, focus: setup.focus, context: [...setup.context] } });
    const session = activeBacktest(backtest.get());
    if (!session) throw new Error('The replay did not start.');
    await playbooksReady;
    const now = Date.now();
    const playbook = withCard(playbookOf(playbookStore.get(), conversationId) ?? newPlaybook(crypto.randomUUID(), card, conversationId, now), card, now);
    putPlaybook(playbook);
    seenFor = session.id;
    seen = new Set(bookTickets(session.book));
    lastBook = session.book;
    afters = [];
    keep({ sessionId: session.id, playbookId: playbook.id, timeframes: [setup.focus, ...setup.context] });
    setStrategyProgress(null);
  } catch (error) {
    setStrategyProgress(null, (error as Error).message);
  }
}

// The replay stays as it is; only the saving of cases ends.
export function stopTeaching(): void {
  afters = [];
  keep(idle);
}

function change(playbookId: string, apply: (playbook: TradingPlaybook) => TradingPlaybook): void {
  const playbook = playbookById(playbookStore.get(), playbookId);
  if (playbook) putPlaybook(apply(playbook));
}

export function sayTaughtCase(playbookId: string, caseId: string, said: string): void {
  change(playbookId, (playbook) => sayCase(playbook, caseId, said, Date.now()));
}

export function forgetTaughtCase(playbookId: string, caseId: string): void {
  change(playbookId, (playbook) => removeCase(playbook, caseId, Date.now()));
}

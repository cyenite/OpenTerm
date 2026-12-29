import { isBrokerSymbol, isSyntheticSymbol } from '../../shared/feeds';
import type { Bar } from '../../shared/protocol';
import { chartProvider } from './feed-provider';
import { session, terminal } from './session';
import { Store } from './store';
import { planOf, syntheticSources } from './synthetics/plans';
import { syntheticCharts } from './synthetics/provider';

// What a watchlist row shows beyond the live quote, all of it from hourly bars: where today opened,
// today's range, and the last day of closes for the sparkline. Broker symbols use the broker's bars;
// a data feed's markets use the feed's, which need no account.
export interface WatchStat {
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly closes: readonly number[];
}

export const watchStats = new Store<{ bySymbol: Readonly<Record<string, WatchStat>> }>({ bySymbol: {} });

const refreshMs = 5 * 60_000;
const retryMs = 30_000;
const hours = 48;
const sparkBars = 24;
const daySeconds = 86_400;

function statOf(bars: readonly { time: number; open: number; high: number; low: number; close: number }[]): WatchStat | null {
  const last = bars[bars.length - 1];
  if (!last) return null;
  // Bar times are the broker's clock, so its own day decides what "today" is. Feed bars are UTC.
  const day = Math.floor(last.time / daySeconds);
  const today = bars.filter((bar) => Math.floor(bar.time / daySeconds) === day);
  return {
    open: today[0].open,
    high: Math.max(...today.map((bar) => bar.high)),
    low: Math.min(...today.map((bar) => bar.low)),
    closes: bars.slice(-sparkBars).map((bar) => bar.close),
  };
}

// The plan each synthetic's figures were worked out with; another one makes them out of date.
const planKeys = new Map<string, string>();

const planKey = (symbol: string) => {
  const plan = planOf(symbol);
  return plan?.state === 'ready' ? plan.key : null;
};

function hoursOf(symbol: string): Promise<Bar[]> {
  if (isSyntheticSymbol(symbol)) return syntheticCharts.rowBars(symbol, 'H1', hours);
  return terminal.request(isBrokerSymbol(symbol) ? 'rates.get' : 'feeds.bars', { symbol, timeframe: 'H1', count: hours });
}

let isRunning = false;
let isAgainWanted = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

async function refresh(isOnlyMissing = false): Promise<void> {
  const state = session.get();
  // A symbol added during a round would otherwise wait for the next five-minute round.
  if (isRunning) isAgainWanted = true;
  if (isRunning || document.hidden) return;
  isRunning = true;
  isAgainWanted = false;
  clearTimeout(retryTimer);
  let canRetry = false;
  try {
    for (const symbol of state.watchedSymbols) {
      const key = isSyntheticSymbol(symbol) ? planKey(symbol) : '';
      if (key === null || (isBrokerSymbol(symbol) && !session.get().account)) continue;
      if (isOnlyMissing && watchStats.get().bySymbol[symbol] && (planKeys.get(symbol) ?? '') === key) continue;
      try {
        const stat = statOf(await hoursOf(symbol));
        planKeys.set(symbol, key);
        if (stat) watchStats.set((current) => ({ bySymbol: { ...current.bySymbol, [symbol]: stat } }));
      } catch {
        // A symbol the broker has no hourly bars for keeps its row without the extras.
        canRetry ||= chartProvider.canRetry!(symbol, '60');
      }
    }
  } finally {
    isRunning = false;
    if (isAgainWanted) void refresh(true);
    else if (canRetry) retryTimer = setTimeout(() => void refresh(true), retryMs);
  }
}

// One round of small requests when the watched symbols or the account change, then every five
// minutes while the window is visible: slow enough to stay out of the way of charts and orders.
export function startWatchStats(): void {
  let watched = session.get().watchedSymbols;
  let login = session.get().account?.login;
  session.subscribe(() => {
    const state = session.get();
    if (state.watchedSymbols === watched && state.account?.login === login) return;
    if (state.account?.login !== login) watchStats.set((current) => ({ bySymbol: Object.fromEntries(Object.entries(current.bySymbol).filter(([symbol]) => !isBrokerSymbol(symbol))) }));
    watched = state.watchedSymbols;
    login = state.account?.login;
    void refresh();
  });
  syntheticSources.subscribe(() => { if (session.get().watchedSymbols.some(isSyntheticSymbol)) void refresh(true); });
  setInterval(() => void refresh(), refreshMs);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  void refresh();
}

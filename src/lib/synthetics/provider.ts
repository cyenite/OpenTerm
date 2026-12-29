import type { Bar as ChartBar, DataProvider } from '@meridian/charts';
import { feedSymbol, isBrokerSymbol } from '../../../shared/feeds';
import type { Bar, Timeframe } from '../../../shared/protocol';
import { dataFeedProvider } from '../feed-provider';
import { mt5Provider, toChartBar, whenLinked } from '../mt5-provider';
import { fromChartTimeframe, isSecondsTimeframe, toChartTimeframe } from '../mt5-timeframes';
import { log, terminal } from '../session';
import { Store } from '../store';
import { SyntheticCharts, whileBusy } from './charts';
import { definitionOf } from './definitions';
import type { BarRequest } from './history';
import { planOf, whenPlanned } from './plans';
import { onSyntheticQuote } from './quotes';

const SOURCE = 'Synthetic';

const fromChartBar = (bar: ChartBar): Bar => ({ ...bar, time: bar.time / 1000, volume: bar.volume ?? 0 });

const problemKey = (symbol: string, timeframe: string) => `${symbol}|${timeframe}`;

// Why a chart has no bars, by symbol and timeframe: the chart itself only stays empty.
export const syntheticProblems = new Store<{ byChart: Readonly<Record<string, string>> }>({ byChart: {} });

export const syntheticProblem = (state: { byChart: Readonly<Record<string, string>> }, symbol: string, timeframe: string): string | undefined => state.byChart[problemKey(symbol, timeframe)];

function setProblem(symbol: string, timeframe: string, message: string | null): void {
  const key = problemKey(symbol, timeframe);
  const { [key]: known, ...others } = syntheticProblems.get().byChart;
  if ((known ?? null) !== message) syntheticProblems.set({ byChart: message === null ? others : { ...others, [key]: message } });
}

function timeframeOf(ticker: string, value: string): Timeframe {
  const timeframe = fromChartTimeframe(value);
  if (!timeframe || isSecondsTimeframe(timeframe)) throw new Error(`${feedSymbol(ticker)} has no ${value} timeframe.`);
  return timeframe;
}

async function readSource(symbol: string, timeframe: Timeframe, { to, count }: BarRequest): Promise<readonly Bar[]> {
  if (!isBrokerSymbol(symbol)) return whileBusy(() => terminal.request('feeds.bars', { symbol, timeframe, count, ...(to === undefined ? {} : { to }) }));
  if (to === undefined) {
    await whenLinked();
    return terminal.request('rates.get', { symbol, timeframe, count });
  }
  const bars = await mt5Provider.getBars(symbol, toChartTimeframe(timeframe), { limit: count, to: to * 1000 });
  return bars.map(fromChartBar);
}

export const syntheticCharts = new SyntheticCharts({
  whenPlanned,
  read: readSource,
  follow: (symbol, timeframe, onBar) => (isBrokerSymbol(symbol) ? mt5Provider : dataFeedProvider)
    .subscribe!(symbol, toChartTimeframe(timeframe), (bar) => onBar({ ...bar, time: bar.time / 1000, volume: 0 })),
});

export const syntheticProvider: DataProvider = {
  async getBars(ticker, chartTimeframe, range) {
    const timeframe = timeframeOf(ticker, chartTimeframe);
    const isFirst = range.to === undefined;
    try {
      const bars = await syntheticCharts[range.isDraft ? 'draft' : 'bars'](ticker, timeframe, range.limit, isFirst ? undefined : Math.ceil(range.to! / 1000));
      if (isFirst) setProblem(ticker, timeframe, bars.length ? null : `The symbols in ${feedSymbol(ticker)} have no ${timeframe} bars at the same times, so there is nothing to work out.`);
      return bars.map(toChartBar);
    } catch (error) {
      const { message } = error as Error;
      if (isFirst) setProblem(ticker, timeframe, message);
      log(`${feedSymbol(ticker)},${timeframe}: history could not be worked out: ${message}`, SOURCE);
      throw error;
    }
  },

  // One that has no plan yet is loaded again when it gets one.
  canRetry(ticker, chartTimeframe) {
    const plan = planOf(ticker);
    return plan?.state === 'ready' && plan.symbols.every((symbol) => dataFeedProvider.canRetry!(symbol, chartTimeframe));
  },

  async refineBars(ticker, chartTimeframe, bars, { to }) {
    const exact = await syntheticCharts.refine(ticker, timeframeOf(ticker, chartTimeframe), bars.map(fromChartBar), to === undefined ? undefined : Math.ceil(to / 1000));
    return exact.map(toChartBar);
  },

  subscribe(ticker, chartTimeframe, onBar) {
    const timeframe = timeframeOf(ticker, chartTimeframe);
    return syntheticCharts.follow(ticker, timeframe, (bar) => onBar(toChartBar(bar)), (error) => log(`${feedSymbol(ticker)},${timeframe}: live bars unavailable: ${error.message}`, SOURCE));
  },

  subscribeQuotes: onSyntheticQuote,

  async getSymbolInfo(ticker) {
    const definition = definitionOf(ticker);
    return definition ? { description: definition.description, tickSize: 10 ** -definition.digits } : undefined;
  },
};

import type { DataProvider } from '@meridian/charts';
import { feedSymbol, isBrokerSymbol } from '../../../shared/feeds';
import type { Bar, Timeframe } from '../../../shared/protocol';
import { combineBars, holdBars } from '../../../shared/synthetic-bars';
import { dataFeedProvider } from '../feed-provider';
import { mt5Provider, toChartBar, whenLinked } from '../mt5-provider';
import { fromChartTimeframe, isSecondsTimeframe, toChartTimeframe } from '../mt5-timeframes';
import { log, terminal } from '../session';
import { Store } from '../store';
import { definitionOf } from './definitions';
import { PAGE_BARS, syntheticHistory, type BarRequest } from './history';
import { LiveSynthetic } from './live';
import type { ReadyPlan } from './plan';
import { whenPlanned } from './plans';
import { onSyntheticQuote } from './quotes';

const SOURCE = 'Synthetic';
const MAX_READS = 3;
const BUSY_WAITS_MS = [2_000, 4_000];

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

let activeReads = 0;
const queue: (() => void)[] = [];

// One synthetic asks for many histories at once, and a watchlist holds many synthetics; the feed
// turns away a client that asks for all of them together.
async function inTurn<T>(run: () => Promise<T>): Promise<T> {
  if (activeReads >= MAX_READS) await new Promise<void>((resolve) => queue.push(resolve));
  else activeReads++;
  try {
    return await run();
  } finally {
    const next = queue.shift();
    if (next) next();
    else activeReads--;
  }
}

async function whileBusy<T>(run: () => Promise<T>): Promise<T> {
  for (const wait of BUSY_WAITS_MS) {
    try {
      return await run();
    } catch (error) {
      if (!/busy/i.test((error as Error).message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return run();
}

async function readSource(symbol: string, timeframe: Timeframe, { to, count }: BarRequest): Promise<readonly Bar[]> {
  if (!isBrokerSymbol(symbol)) return whileBusy(() => terminal.request('feeds.bars', { symbol, timeframe, count, ...(to === undefined ? {} : { to }) }));
  if (to === undefined) {
    await whenLinked();
    return terminal.request('rates.get', { symbol, timeframe, count });
  }
  const bars = await mt5Provider.getBars(symbol, toChartTimeframe(timeframe), { limit: count, to: to * 1000 });
  return bars.map((bar) => ({ ...bar, time: bar.time / 1000, volume: bar.volume ?? 0 }));
}

const reading = new Map<string, Promise<readonly Bar[]>>();

// Charts and watchlist rows often need the same symbol at the same moment; they share the request.
function readBars(symbol: string, timeframe: Timeframe, request: BarRequest): Promise<readonly Bar[]> {
  const key = JSON.stringify([symbol, timeframe, request.count, request.to]);
  const found = reading.get(key);
  if (found) return found;
  const read = inTurn(() => readSource(symbol, timeframe, request)).finally(() => reading.delete(key));
  reading.set(key, read);
  return read;
}

const lastBars = new Map<string, Bar>();

async function history(ticker: string, timeframe: Timeframe, limit: number, to: number | undefined): Promise<Bar[]> {
  const { key, node, symbols } = await whenPlanned(ticker);
  const bars = await syntheticHistory(node, symbols, timeframe, limit, to, readBars);
  const last = bars.at(-1);
  if (to === undefined && last) lastBars.set(`${key}|${timeframe}`, last);
  return bars;
}

// Closed hourly bars for a watchlist row: no finer bars, so that a long list stays cheap.
export async function syntheticHours(ticker: string, count: number): Promise<Bar[]> {
  const { node, symbols } = await whenPlanned(ticker);
  const bars = await Promise.all(symbols.map(async (symbol) => [symbol, await readBars(symbol, 'H1', { count })] as const));
  return combineBars(node, Object.fromEntries(bars));
}

// A plan's newest value, for the formula editor; null when the symbols share no recent hour.
export async function latestValue({ node, symbols }: ReadyPlan): Promise<number | null> {
  const bars = await Promise.all(symbols.map(async (symbol) => [symbol, await readBars(symbol, 'H1', { count: holdBars('H1') })] as const));
  return combineBars(node, Object.fromEntries(bars)).at(-1)?.close ?? null;
}

export const syntheticProvider: DataProvider = {
  async getBars(ticker, chartTimeframe, range) {
    const timeframe = timeframeOf(ticker, chartTimeframe);
    const isFirst = range.to === undefined;
    try {
      const bars = await history(ticker, timeframe, range.limit, isFirst ? undefined : Math.ceil(range.to! / 1000));
      if (isFirst) setProblem(ticker, timeframe, bars.length ? null : `The symbols in ${feedSymbol(ticker)} have no ${timeframe} bars at the same times, so there is nothing to work out.`);
      return bars.map(toChartBar);
    } catch (error) {
      const { message } = error as Error;
      if (isFirst) setProblem(ticker, timeframe, message);
      log(`${feedSymbol(ticker)},${timeframe}: history could not be worked out: ${message}`, SOURCE);
      throw error;
    }
  },

  subscribe(ticker, chartTimeframe, onBar) {
    const timeframe = timeframeOf(ticker, chartTimeframe);
    const stops: (() => void)[] = [];
    let isActive = true;
    void whenPlanned(ticker).then(async ({ key, node, symbols }) => {
      if (!isActive) return;
      const live = new LiveSynthetic(node, timeframe, lastBars.get(`${key}|${timeframe}`) ?? null);
      const show = (bar: Bar | null) => { if (bar && isActive) onBar(toChartBar(bar)); };
      for (const symbol of symbols) {
        const source = isBrokerSymbol(symbol) ? mt5Provider : dataFeedProvider;
        stops.push(source.subscribe!(symbol, chartTimeframe, (bar) => show(live.add(symbol, { ...bar, time: bar.time / 1000, volume: 0 }))));
      }
      const count = Math.min(PAGE_BARS, holdBars(timeframe));
      show(live.seed(Object.fromEntries(await Promise.all(symbols.map(async (symbol) => [symbol, await readBars(symbol, timeframe, { count })] as const)))));
    }).catch((error: Error) => { if (isActive) log(`${feedSymbol(ticker)},${timeframe}: live bars unavailable: ${error.message}`, SOURCE); });
    return () => {
      isActive = false;
      stops.forEach((stop) => stop());
    };
  },

  subscribeQuotes: onSyntheticQuote,

  async getSymbolInfo(ticker) {
    const definition = definitionOf(ticker);
    return definition ? { description: definition.description, tickSize: 10 ** -definition.digits } : undefined;
  },
};

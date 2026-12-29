import type { DataProvider } from '@meridian/charts';
import { feedOf, feedSymbol, feeds, isBrokerSymbol, isSyntheticSymbol } from '../../shared/feeds';
import { openTermPlan } from '../../shared/openterm-bars';
import type { Timeframe } from '../../shared/protocol';
import { feedSymbols, loadFeedSymbols } from './feed-symbols';
import { isWeb } from './platform';
import { mt5Provider, toChartBar } from './mt5-provider';
import { fromChartTimeframe, isSecondsTimeframe } from './mt5-timeframes';
import { log, terminal } from './session';
import { syntheticProvider } from './synthetics/provider';
import { feedMarketFor, hasOpenTermMarkets } from './web-markets';

const labelOf = (ticker: string) => feeds.find((feed) => feed.key === feedOf(ticker))!.label;

// Seconds charts are built from the broker's quotes, which a data feed does not supply.
function timeframeOf(ticker: string, value: string): Timeframe {
  const timeframe = fromChartTimeframe(value);
  if (!timeframe || isSecondsTimeframe(timeframe)) throw new Error(`${labelOf(ticker)} has no ${value} timeframe.`);
  return timeframe;
}

// The last problem logged for each request: a chart that keeps trying says it once.
const reported = new Map<string, string>();

function report(ticker: string, timeframe: Timeframe, what: string, problem: string | null): void {
  const key = `${ticker},${timeframe}: ${what}`;
  if (problem === null) reported.delete(key);
  else if (reported.get(key) !== problem) {
    reported.set(key, problem);
    log(`${feedSymbol(ticker)},${timeframe}: ${what}: ${problem}`, labelOf(ticker));
  }
}

// The OpenTerm Feed publishes no weeks or months, and asking again will not change that.
function isPublished(ticker: string, value: string): boolean {
  try {
    const timeframe = timeframeOf(ticker, value);
    if (feedOf(ticker) === 'openterm') openTermPlan(timeframe);
    return true;
  } catch {
    return false;
  }
}

// Every data feed (Hyperliquid, the OpenTerm Feed) answers the same feeds.* requests in main.
export const dataFeedProvider: DataProvider = {
  async getBars(ticker, chartTimeframe, range) {
    const timeframe = timeframeOf(ticker, chartTimeframe);
    try {
      const to = range.to === undefined ? {} : { to: Math.ceil(range.to / 1000) };
      const bars = await terminal.request('feeds.bars', { symbol: ticker, timeframe, count: range.limit, ...to });
      report(ticker, timeframe, 'history request failed', null);
      return bars.map(toChartBar);
    } catch (error) {
      report(ticker, timeframe, 'history request failed', (error as Error).message);
      throw error;
    }
  },

  canRetry(ticker, chartTimeframe) {
    const { isLoaded, symbols } = feedSymbols.get();
    return (!isLoaded || !!symbols[ticker]) && isPublished(ticker, chartTimeframe);
  },

  subscribe(ticker, chartTimeframe, onBar) {
    const timeframe = timeframeOf(ticker, chartTimeframe);
    const params = { symbol: ticker, timeframe };
    const subscribed = terminal.request('feeds.subscribe', params).then(() => {
      report(ticker, timeframe, 'live bars unavailable', null);
      return true;
    }, (error: Error) => {
      report(ticker, timeframe, 'live bars unavailable', error.message);
      return false;
    });
    const off = terminal.on('feedBar', (event) => {
      if (event.symbol === ticker && event.timeframe === timeframe) onBar(toChartBar(event.bar));
    });
    return () => {
      off();
      // On a slow line the chart can leave before its subscription is in place. One that failed has
      // nothing to end, and would end another chart's.
      void subscribed.then((isSubscribed) => isSubscribed && terminal.request('feeds.unsubscribe', params)).catch(() => undefined);
    };
  },

  async getSymbolInfo(ticker) {
    await loadFeedSymbols();
    const symbol = feedSymbols.get().symbols[ticker];
    return symbol && { description: symbol.description, tickSize: 10 ** -symbol.digits };
  },
};

const providerOf = (ticker: string) => isBrokerSymbol(ticker) ? mt5Provider : isSyntheticSymbol(ticker) ? syntheticProvider : dataFeedProvider;

const sourceOf = (ticker: string) => feedMarketFor(ticker, feedSymbols.get().symbols);

// On the web a broker's symbol is priced by the data feeds (see `pricedSymbol`).
const webProvider: DataProvider = {
  async getBars(ticker, timeframe, range) {
    await loadFeedSymbols();
    const source = sourceOf(ticker);
    if (!source) throw new Error(feedSymbols.get().loadError ?? `The OpenTerm Feed has no ${ticker} market.`);
    return providerOf(source).getBars(source, timeframe, range);
  },

  canRetry(ticker, timeframe) {
    const source = sourceOf(ticker);
    return source ? providerOf(source).canRetry?.(source, timeframe) ?? false : !hasOpenTermMarkets(feedSymbols.get().symbols);
  },

  refineBars(ticker, timeframe, bars, range) {
    const source = sourceOf(ticker);
    return source ? providerOf(source).refineBars?.(source, timeframe, bars, range) ?? null : null;
  },

  subscribe(ticker, timeframe, onBar) {
    const source = sourceOf(ticker);
    return source ? providerOf(source).subscribe!(source, timeframe, onBar) : () => {};
  },

  subscribeQuotes(ticker, onPrice) {
    const source = sourceOf(ticker);
    return source ? providerOf(source).subscribeQuotes?.(source, onPrice) ?? (() => {}) : () => {};
  },

  async getSymbolInfo(ticker) {
    await loadFeedSymbols();
    const source = sourceOf(ticker);
    return source ? providerOf(source).getSymbolInfo!(source) : undefined;
  },
};

// Meridian keeps one provider for a chart's life, so the symbol picks the feed: a chart switches
// between the broker and a data feed like any other symbol change.
export const chartProvider: DataProvider = isWeb ? webProvider : {
  getBars: (ticker, timeframe, range) => providerOf(ticker).getBars(ticker, timeframe, range),
  canRetry: (ticker, timeframe) => providerOf(ticker).canRetry?.(ticker, timeframe) ?? false,
  refineBars: (ticker, timeframe, bars, range) => providerOf(ticker).refineBars?.(ticker, timeframe, bars, range) ?? null,
  subscribe: (ticker, timeframe, onBar) => providerOf(ticker).subscribe!(ticker, timeframe, onBar),
  subscribeQuotes: (ticker, onPrice) => providerOf(ticker).subscribeQuotes?.(ticker, onPrice) ?? (() => {}),
  getSymbolInfo: (ticker) => providerOf(ticker).getSymbolInfo!(ticker),
};

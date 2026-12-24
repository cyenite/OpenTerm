import type { DataProvider } from '@meridian/charts';
import { feedOf, feedSymbol, feeds, isBrokerSymbol, isSyntheticSymbol } from '../../shared/feeds';
import type { Timeframe } from '../../shared/protocol';
import { feedSymbols, loadFeedSymbols } from './feed-symbols';
import { mt5Provider, toChartBar } from './mt5-provider';
import { fromChartTimeframe, isSecondsTimeframe } from './mt5-timeframes';
import { log, terminal } from './session';
import { syntheticProvider } from './synthetics/provider';

const labelOf = (ticker: string) => feeds.find((feed) => feed.key === feedOf(ticker))!.label;

// Seconds charts are built from the broker's quotes, which a data feed does not supply.
function timeframeOf(ticker: string, value: string): Timeframe {
  const timeframe = fromChartTimeframe(value);
  if (!timeframe || isSecondsTimeframe(timeframe)) throw new Error(`${labelOf(ticker)} has no ${value} timeframe.`);
  return timeframe;
}

// Every data feed (Hyperliquid, the OpenTerm Feed) answers the same feeds.* requests in main.
export const dataFeedProvider: DataProvider = {
  async getBars(ticker, chartTimeframe, range) {
    const timeframe = timeframeOf(ticker, chartTimeframe);
    try {
      const to = range.to === undefined ? {} : { to: Math.ceil(range.to / 1000) };
      const bars = await terminal.request('feeds.bars', { symbol: ticker, timeframe, count: range.limit, ...to });
      return bars.map(toChartBar);
    } catch (error) {
      log(`${feedSymbol(ticker)},${timeframe}: history request failed: ${(error as Error).message}`, labelOf(ticker));
      throw error;
    }
  },

  subscribe(ticker, chartTimeframe, onBar) {
    const timeframe = timeframeOf(ticker, chartTimeframe);
    const params = { symbol: ticker, timeframe };
    void terminal.request('feeds.subscribe', params).catch((error: Error) => log(`${feedSymbol(ticker)},${timeframe}: live bars unavailable: ${error.message}`, labelOf(ticker)));
    const off = terminal.on('feedBar', (event) => {
      if (event.symbol === ticker && event.timeframe === timeframe) onBar(toChartBar(event.bar));
    });
    return () => {
      off();
      void terminal.request('feeds.unsubscribe', params).catch(() => undefined);
    };
  },

  async getSymbolInfo(ticker) {
    await loadFeedSymbols();
    const symbol = feedSymbols.get().symbols[ticker];
    return symbol && { description: symbol.description, tickSize: 10 ** -symbol.digits };
  },
};

const providerOf = (ticker: string) => isBrokerSymbol(ticker) ? mt5Provider : isSyntheticSymbol(ticker) ? syntheticProvider : dataFeedProvider;

// Meridian keeps one provider for a chart's life, so the symbol picks the feed: a chart switches
// between the broker and a data feed like any other symbol change.
export const chartProvider: DataProvider = {
  getBars: (ticker, timeframe, range) => providerOf(ticker).getBars(ticker, timeframe, range),
  subscribe: (ticker, timeframe, onBar) => providerOf(ticker).subscribe!(ticker, timeframe, onBar),
  subscribeQuotes: (ticker, onPrice) => providerOf(ticker).subscribeQuotes?.(ticker, onPrice) ?? (() => {}),
  getSymbolInfo: (ticker) => providerOf(ticker).getSymbolInfo!(ticker),
};

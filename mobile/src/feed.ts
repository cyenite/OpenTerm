import type { Bar as ChartBar, DataProvider } from '@meridian/charts';
import { FeedClient } from '../../shared/feed-client';
import type { FeedTick } from '../../shared/feed-chunks';
import { FormingBar, feedBars } from '../../shared/openterm-bars';
import type { Bar, Timeframe } from '../../shared/protocol';
import { fromChartTimeframe, isSecondsTimeframe } from '../../src/lib/mt5-timeframes';
import { Store } from '../../src/lib/store';
import { feedFilesUrl, feedUrl } from './config';
import { marketOf, type Market } from './markets';

export interface Quote {
  readonly bid: number;
  readonly ask: number;
  readonly time: number;
}

// A market's last 30 closed days, for its change on the day and its sparkline.
export interface DayHistory {
  readonly closes: readonly number[];
  readonly previousClose: number;
}

export type FeedStatus = 'unset' | 'loading' | 'ready' | 'failed';

interface MarketState {
  readonly error: string;
  readonly status: FeedStatus;
  readonly markets: readonly Market[];
}

const MAX_BARS = 5_000;
const DAYS = 30;

const toChartBar = (bar: Bar): ChartBar => ({ time: bar.time * 1000, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume });

function timeframeOf(value: string): Timeframe {
  const timeframe = fromChartTimeframe(value);
  if (!timeframe || isSecondsTimeframe(timeframe)) throw new Error(`The OpenTerm Feed has no ${value} timeframe`);
  return timeframe;
}

// The OpenTerm Feed as the phone reads it: published chunk files for history, one tick socket for
// live prices, and every timeframe's bar in progress built here from the live M1 bar.
export class MobileFeed {
  readonly quotes = new Store<{ quotes: Readonly<Record<string, Quote>> }>({ quotes: {} });
  readonly state = new Store<MarketState>({ error: '', status: feedUrl ? 'loading' : 'unset', markets: [] });
  private frame = 0;
  private pending: Record<string, Quote> = {};
  private readonly client?: FeedClient;
  private readonly days = new Map<string, Promise<DayHistory>>();

  constructor() {
    if (feedUrl) this.client = new FeedClient({ serverUrl: feedUrl, filesUrl: feedFilesUrl });
  }

  async load(): Promise<void> {
    if (!this.client) return;
    this.state.set({ status: 'loading', error: '' });
    try {
      const markets = (await this.client.symbols()).map(marketOf).sort((left, right) => left.name.localeCompare(right.name));
      this.state.set({ status: 'ready', markets });
    } catch (error) {
      this.state.set({ status: 'failed', error: (error as Error).message });
    }
  }

  market(name: string): Market | undefined {
    return this.state.get().markets.find((market) => market.name === name);
  }

  // Live prices for `names` until the returned function is called. Quotes land once a frame.
  watch(names: readonly string[]): () => void {
    if (!this.client || !names.length) return () => {};
    return this.client.subscribe(names, (tick) => this.onQuote(tick));
  }

  dayHistory(name: string): Promise<DayHistory> {
    let history = this.days.get(name);
    if (!history) {
      history = feedBars(this.requireClient(), name, 'D1', DAYS).then((bars) => ({ closes: bars.map((bar) => bar.close), previousClose: bars.at(-1)?.close ?? Number.NaN }));
      history.catch(() => this.days.delete(name));
      this.days.set(name, history);
    }
    return history;
  }

  readonly provider: DataProvider = {
    getBars: async (symbol, chartTimeframe, range) => {
      const to = range.to === undefined ? undefined : Math.ceil(range.to / 1000);
      const bars = await feedBars(this.requireClient(), symbol, timeframeOf(chartTimeframe), Math.min(MAX_BARS, range.limit), to);
      return bars.map(toChartBar);
    },
    subscribe: (symbol, chartTimeframe, onBar) => {
      const client = this.requireClient();
      const forming = new FormingBar(timeframeOf(chartTimeframe));
      const send = (bar: Bar | undefined) => bar && onBar(toChartBar(bar));
      const leave = client.subscribe([symbol], (tick) => tick.bar && send(forming.add(tick.bar)));
      void forming.seed(client, symbol, Math.floor(Date.now() / 1000)).then(send).catch(() => undefined);
      return leave;
    },
    getSymbolInfo: async (symbol) => {
      const market = this.market(symbol);
      return market && { description: market.description, tickSize: 10 ** -market.digits };
    },
  };

  private onQuote(tick: FeedTick): void {
    this.pending[tick.symbol] = { bid: tick.bid, ask: tick.ask, time: tick.time };
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      const pending = this.pending;
      this.pending = {};
      this.quotes.set((state) => ({ quotes: { ...state.quotes, ...pending } }));
    });
  }

  private requireClient(): FeedClient {
    if (!this.client) throw new Error('This build has no OpenTerm Feed address');
    return this.client;
  }
}

export const feed = new MobileFeed();

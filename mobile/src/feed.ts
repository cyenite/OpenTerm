import type { Bar as ChartBar, DataProvider } from '@meridian/charts';
import { FeedClient } from '../../shared/feed-client';
import type { FeedTick } from '../../shared/feed-chunks';
import { feedSymbol, isSyntheticSymbol } from '../../shared/feeds';
import { FormingBar, feedBars, type BarSource } from '../../shared/openterm-bars';
import type { Bar, Timeframe } from '../../shared/protocol';
import { fromChartTimeframe, isSecondsTimeframe } from '../../src/lib/mt5-timeframes';
import { Store } from '../../src/lib/store';
import { SyntheticCharts, whileBusy } from '../../src/lib/synthetics/charts';
import { removedMessage } from '../../src/lib/synthetics/markets';
import type { ReadyPlan } from '../../src/lib/synthetics/plan';
import { syntheticQuote } from '../../src/lib/synthetics/quote';
import { feedFilesUrl, feedUrl } from './config';
import { marketOf, planKeyOf, problemOf, syntheticMarketsOf, type Market } from './markets';
import { synthetics } from './synthetics';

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

export interface MarketState {
  readonly error: string;
  readonly status: FeedStatus;
  readonly markets: readonly Market[];
}

const MAX_BARS = 5_000;
const DAYS = 30;

const toChartBar = (bar: Bar): ChartBar => ({ time: bar.time * 1000, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume });

const fromChartBar = (bar: ChartBar): Bar => ({ ...bar, time: bar.time / 1000, volume: bar.volume ?? 0 });

function timeframeOf(value: string): Timeframe {
  const timeframe = fromChartTimeframe(value);
  if (!timeframe || isSecondsTimeframe(timeframe)) throw new Error(`The OpenTerm Feed has no ${value} timeframe`);
  return timeframe;
}

// What a synthetic's chart was made with, to tell when it must be made again; null while that is
// not known yet, and for every other market.
export function syntheticStamp(symbol: string, { status, markets }: MarketState): string | null {
  if (!isSyntheticSymbol(symbol) || status === 'loading') return null;
  return planKeyOf(markets.find((market) => market.name === symbol)) ?? 'none';
}

// Why a synthetic has no chart: a symbol the feed does not have, or one deleted on the desktop.
export function syntheticProblemOf(symbol: string, { status, markets }: MarketState): string | null {
  if (!isSyntheticSymbol(symbol) || status !== 'ready') return null;
  const market = markets.find((candidate) => candidate.name === symbol);
  return market ? problemOf(market) : removedMessage(symbol);
}

type FeedSource = BarSource & Pick<FeedClient, 'symbols' | 'subscribe'>;

// The OpenTerm Feed as the phone reads it: published chunk files for history, one tick socket for
// live prices, and every timeframe's bar in progress built here from the live M1 bar. Synthetic
// symbols are listed among its markets and worked out here from the feed's own.
export class MobileFeed {
  readonly quotes = new Store<{ quotes: Readonly<Record<string, Quote>> }>({ quotes: {} });
  readonly state: Store<MarketState>;
  private frame = 0;
  private listed: readonly Market[] = [];
  private pending: Record<string, Quote> = {};
  private readonly days = new Map<string, Promise<DayHistory>>();
  private readonly plans = new Set<ReadonlyMap<string, ReadyPlan>>();
  private readonly charts = new SyntheticCharts({
    read: (symbol, timeframe, { to, count }) => whileBusy(() => feedBars(this.requireClient(), feedSymbol(symbol), timeframe, count, to)),
    follow: (symbol, timeframe, onBar) => this.follow(feedSymbol(symbol), timeframe, onBar),
    whenPlanned: (ticker) => this.whenPlanned(ticker),
  });

  constructor(private readonly client: FeedSource | undefined) {
    this.state = new Store<MarketState>({ error: '', status: client ? 'loading' : 'unset', markets: [] });
    synthetics.subscribe(() => { if (this.state.get().status === 'ready') this.listMarkets(); });
  }

  async load(): Promise<void> {
    if (!this.client) return;
    this.state.set({ status: 'loading', error: '' });
    try {
      this.listed = (await this.client.symbols()).map(marketOf).sort((left, right) => left.name.localeCompare(right.name));
      this.listMarkets();
    } catch (error) {
      this.state.set({ status: 'failed', error: (error as Error).message });
    }
  }

  market(name: string): Market | undefined {
    return this.state.get().markets.find((market) => market.name === name);
  }

  // Live prices for `names` until the returned function is called. Quotes land once a frame. A
  // synthetic is priced from its symbols as the market list has it now, so watch again when that changes.
  watch(names: readonly string[]): () => void {
    if (!this.client || !names.length) return () => {};
    const plans = new Map(names.flatMap((name) => {
      const plan = this.market(name)?.synthetic?.plan;
      return plan?.state === 'ready' ? [[name, plan] as const] : [];
    }));
    const wanted = new Set([...names.filter((name) => !isSyntheticSymbol(name)), ...[...plans.values()].flatMap((plan) => plan.symbols.map(feedSymbol))]);
    this.plans.add(plans);
    const leave = this.client.subscribe([...wanted], (tick) => this.onQuote(tick));
    this.showQuotes({});
    return () => {
      leave();
      this.plans.delete(plans);
    };
  }

  dayHistory(name: string): Promise<DayHistory> {
    let history = this.days.get(name);
    if (!history) {
      history = (isSyntheticSymbol(name) ? this.charts.rowBars(name, 'D1', DAYS) : feedBars(this.requireClient(), name, 'D1', DAYS)).then((bars) => ({ closes: bars.map((bar) => bar.close), previousClose: bars.at(-1)?.close ?? Number.NaN }));
      history.catch(() => this.days.delete(name));
      this.days.set(name, history);
    }
    return history;
  }

  readonly provider: DataProvider = {
    getBars: async (symbol, chartTimeframe, range) => {
      const to = range.to === undefined ? undefined : Math.ceil(range.to / 1000);
      const timeframe = timeframeOf(chartTimeframe);
      const count = Math.min(MAX_BARS, range.limit);
      const bars = isSyntheticSymbol(symbol) ? await this.charts[range.isDraft ? 'draft' : 'bars'](symbol, timeframe, count, to) : await feedBars(this.requireClient(), symbol, timeframe, count, to);
      return bars.map(toChartBar);
    },
    refineBars: (symbol, chartTimeframe, bars, { to }) => isSyntheticSymbol(symbol)
      ? this.charts.refine(symbol, timeframeOf(chartTimeframe), bars.map(fromChartBar), to === undefined ? undefined : Math.ceil(to / 1000)).then((exact) => exact.map(toChartBar))
      : null,
    subscribe: (symbol, chartTimeframe, onBar) => {
      const timeframe = timeframeOf(chartTimeframe);
      const send = (bar: Bar) => onBar(toChartBar(bar));
      if (!isSyntheticSymbol(symbol)) return this.follow(symbol, timeframe, send);
      return this.charts.follow(symbol, timeframe, send, (error) => console.warn(`${feedSymbol(symbol)}: live bars unavailable: ${error.message}`));
    },
    getSymbolInfo: async (symbol) => {
      // A formula's prices have no decimals of their own to read the tick size from.
      if (isSyntheticSymbol(symbol)) await this.whenPlanned(symbol).catch(() => undefined);
      // The chart can open before the markets are listed, and asks for its decimals only once.
      else await this.whenListed();
      const market = this.market(symbol);
      return market && { description: market.description, tickSize: 10 ** -market.digits };
    },
  };

  private listMarkets(): void {
    const { markets: before } = this.state.get();
    const worked = syntheticMarketsOf(this.listed, synthetics.get().definitions);
    const keys = new Map(worked.map((market) => [market.name, planKeyOf(market)]));
    const changed = new Set(before.filter((market) => market.synthetic && keys.get(market.name) !== planKeyOf(market)).map((market) => market.name));
    for (const name of changed) this.days.delete(name);
    if (changed.size) this.quotes.set(({ quotes }) => ({ quotes: Object.fromEntries(Object.entries(quotes).filter(([name]) => !changed.has(name))) }));
    this.state.set({ status: 'ready', markets: [...this.listed, ...worked] });
  }

  private whenListed(): Promise<void> {
    return new Promise((resolve) => {
      const isListed = () => this.state.get().status !== 'loading';
      if (isListed()) return resolve();
      const off = this.state.subscribe(() => {
        if (!isListed()) return;
        off();
        resolve();
      });
    });
  }

  private whenPlanned(ticker: string): Promise<ReadyPlan> {
    return new Promise((resolve, reject) => {
      const settle = () => {
        const { error, status } = this.state.get();
        if (status === 'loading') return false;
        const plan = this.market(ticker)?.synthetic?.plan;
        if (plan?.state === 'ready') resolve(plan);
        else reject(new Error(syntheticProblemOf(ticker, this.state.get()) ?? (error || 'This build has no OpenTerm Feed address')));
        return true;
      };
      if (settle()) return;
      const off = this.state.subscribe(() => { if (settle()) off(); });
    });
  }

  private follow(symbol: string, timeframe: Timeframe, onBar: (bar: Bar) => void): () => void {
    const client = this.requireClient();
    const forming = new FormingBar(timeframe);
    const send = (bar: Bar | undefined) => bar && onBar(bar);
    const leave = client.subscribe([symbol], (tick) => tick.bar && send(forming.add(tick.bar)));
    void forming.seed(client, symbol, Math.floor(Date.now() / 1000)).then(send).catch(() => undefined);
    return leave;
  }

  private onQuote(tick: FeedTick): void {
    this.pending[tick.symbol] = { bid: tick.bid, ask: tick.ask, time: tick.time };
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      const pending = this.pending;
      this.pending = {};
      this.showQuotes(pending);
    });
  }

  // The quotes that came in, and each watched synthetic that uses one of them.
  private showQuotes(pending: Readonly<Record<string, Quote>>): void {
    const quotes = { ...this.quotes.get().quotes, ...pending };
    const worked = [...this.plans].flatMap((plans) => [...plans]).flatMap(([name, plan]) => {
      if (quotes[name] && !plan.symbols.some((symbol) => feedSymbol(symbol) in pending)) return [];
      const quote = syntheticQuote(name, plan, (symbol) => {
        const known = quotes[feedSymbol(symbol)];
        return known ? { time: known.time, price: known.bid } : null;
      });
      return quote ? [[name, { bid: quote.bid, ask: quote.ask, time: quote.time }] as const] : [];
    });
    if (worked.length || Object.keys(pending).length) this.quotes.set({ quotes: { ...quotes, ...Object.fromEntries(worked) } });
  }

  private requireClient(): FeedSource {
    if (!this.client) throw new Error('This build has no OpenTerm Feed address');
    return this.client;
  }
}

export const feed = new MobileFeed(feedUrl ? new FeedClient({ serverUrl: feedUrl, filesUrl: feedFilesUrl }) : undefined);

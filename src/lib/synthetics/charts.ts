import type { Bar, Timeframe } from '../../../shared/protocol';
import { combineBars, holdBars } from '../../../shared/synthetic-bars';
import { PAGE_BARS, syntheticHistory, withDetail, type BarRequest, type ReadBars } from './history';
import { LiveSynthetic } from './live';
import type { ReadyPlan } from './plan';

// Where an app's synthetics get their symbols' bars. The desktop, the web build and the phone
// layout each reach their feeds their own way.
export interface SyntheticSource {
  readonly read: ReadBars;
  // The symbol's bar in progress, until the returned function is called.
  readonly follow: (symbol: string, timeframe: Timeframe, onBar: (bar: Bar) => void) => () => void;
  // Settles once the sources are known; throws the plan's own message when it cannot be worked out.
  readonly whenPlanned: (ticker: string) => Promise<ReadyPlan>;
}

const MAX_READS = 3;
const BUSY_WAITS_MS = [2_000, 4_000];

export async function whileBusy<T>(run: () => Promise<T>): Promise<T> {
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

// A synthetic's history and live bars over whichever source the app has.
export class SyntheticCharts {
  private activeReads = 0;
  private readonly queue: (() => void)[] = [];
  private readonly reading = new Map<string, Promise<readonly Bar[]>>();
  private readonly lastBars = new Map<string, Bar>();
  private readonly followed = new Map<string, Set<LiveSynthetic>>();

  constructor(private readonly source: SyntheticSource) {}

  // Bars to show at once, with estimated wicks until `refine`.
  async draft(ticker: string, timeframe: Timeframe, limit: number, to?: number): Promise<Bar[]> {
    const { key, node, symbols } = await this.source.whenPlanned(ticker);
    const bars = await syntheticHistory(node, symbols, timeframe, limit, to, this.read);
    const last = bars.at(-1);
    if (to === undefined && last) this.lastBars.set(`${key}|${timeframe}`, last);
    return bars;
  }

  // The bars `draft` gave for the same `to`, with their wicks measured on finer bars.
  async refine(ticker: string, timeframe: Timeframe, bars: readonly Bar[], to?: number): Promise<Bar[]> {
    const { key, node, symbols } = await this.source.whenPlanned(ticker);
    const exact = await withDetail(node, symbols, timeframe, bars, to, this.read);
    const last = exact.at(-1);
    if (to !== undefined || !last) return exact;
    const chartKey = `${key}|${timeframe}`;
    if (this.lastBars.get(chartKey)?.time === last.time) this.lastBars.set(chartKey, last);
    // Live bars since the draft were worked out from its estimated wicks.
    const newest = [...this.followed.get(chartKey) ?? []].reduce((bar, live) => live.refine(bar) ?? bar, last);
    return [...exact.slice(0, -1), newest];
  }

  async bars(ticker: string, timeframe: Timeframe, limit: number, to?: number): Promise<Bar[]> {
    return this.refine(ticker, timeframe, await this.draft(ticker, timeframe, limit, to), to);
  }

  // The newest bars for a watchlist row: no finer bars, so that a long list stays cheap.
  async rowBars(ticker: string, timeframe: Timeframe, count: number): Promise<Bar[]> {
    return this.combined(await this.source.whenPlanned(ticker), timeframe, count);
  }

  // A plan's newest value, for the formula editor; null when the symbols share no recent hour.
  async latestValue(plan: ReadyPlan): Promise<number | null> {
    return (await this.combined(plan, 'H1', holdBars('H1'))).at(-1)?.close ?? null;
  }

  follow(ticker: string, timeframe: Timeframe, onBar: (bar: Bar) => void, onError: (error: Error) => void): () => void {
    const stops: (() => void)[] = [];
    let isActive = true;
    void this.source.whenPlanned(ticker).then(async ({ key, node, symbols }) => {
      if (!isActive) return;
      const chartKey = `${key}|${timeframe}`;
      const live = new LiveSynthetic(node, timeframe, this.lastBars.get(chartKey) ?? null);
      const followers = this.followed.get(chartKey) ?? new Set();
      this.followed.set(chartKey, followers.add(live));
      stops.push(() => {
        followers.delete(live);
        if (!followers.size && this.followed.get(chartKey) === followers) this.followed.delete(chartKey);
      });
      const show = (bar: Bar | null) => { if (bar && isActive) onBar(bar); };
      for (const symbol of symbols) stops.push(this.source.follow(symbol, timeframe, (bar) => show(live.add(symbol, bar))));
      show(live.seed(await this.components(symbols, timeframe, Math.min(PAGE_BARS, holdBars(timeframe)))));
    }).catch((error: Error) => { if (isActive) onError(error); });
    return () => {
      isActive = false;
      stops.forEach((stop) => stop());
    };
  }

  private async combined({ node, symbols }: ReadyPlan, timeframe: Timeframe, count: number): Promise<Bar[]> {
    return combineBars(node, await this.components(symbols, timeframe, count));
  }

  private async components(symbols: readonly string[], timeframe: Timeframe, count: number): Promise<Record<string, readonly Bar[]>> {
    return Object.fromEntries(await Promise.all(symbols.map(async (symbol) => [symbol, await this.read(symbol, timeframe, { count })] as const)));
  }

  // Charts and watchlist rows often need the same symbol at the same moment; they share the request.
  private readonly read: ReadBars = (symbol, timeframe, request: BarRequest) => {
    const key = JSON.stringify([symbol, timeframe, request.count, request.to]);
    const found = this.reading.get(key);
    if (found) return found;
    const read = this.inTurn(() => this.source.read(symbol, timeframe, request)).finally(() => this.reading.delete(key));
    this.reading.set(key, read);
    return read;
  };

  // One synthetic asks for many histories at once, and a watchlist holds many synthetics; the feed
  // turns away a client that asks for all of them together.
  private async inTurn<T>(run: () => Promise<T>): Promise<T> {
    if (this.activeReads >= MAX_READS) await new Promise<void>((resolve) => this.queue.push(resolve));
    else this.activeReads++;
    try {
      return await run();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.activeReads--;
    }
  }
}

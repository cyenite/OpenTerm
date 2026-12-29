import { FeedClient } from './feed-client';
import type { FeedTick } from './feed-chunks';
import { feedOf, feedSymbol, qualifiedSymbol, type FeedSymbol } from './feeds';
import { FormingBar, feedBars } from './openterm-bars';
import type { Bar, TerminalEvents, TerminalMethods, Timeframe } from './protocol';

export { openTermPlan } from './openterm-bars';

export interface OpenTermFeedOptions {
  // The feed server; `filesUrl` is the CDN in front of its store, the server itself when absent.
  readonly url?: string;
  readonly filesUrl?: string;
  readonly now?: () => number;
}

interface ChartFeed {
  viewers: number;
  seedTimer?: ReturnType<typeof setTimeout>;
  readonly name: string;
  readonly symbol: string;
  readonly forming: FormingBar;
  readonly timeframe: Timeframe;
}

type FeedEvent = 'feedBar' | 'feedQuote';

// Runs in Electron's main process and in the browser build, so it carries its own two events
// rather than Node's EventEmitter.
interface FeedListeners {
  readonly event: (event: FeedEvent, data: TerminalEvents[FeedEvent]) => void;
  readonly journal: (message: string) => void;
}

const MAX_BARS = 5_000;
const MAX_WATCHED = 200;
const SEED_RETRY_MS = 10_000;
const LISTING_LIFETIME = 5 * 60_000;

// Charts on the data-only OpenTerm Feed: closed bars from its published files, and every
// timeframe's forming bar built here from the live M1 bar each tick carries. The feed holds the
// broker credentials; this side never sees them and has nothing to trade with.
export class OpenTermFeed {
  private loadedAt = 0;
  private watched = new Set<string>();
  private markets?: Map<string, FeedSymbol>;
  private loading?: Promise<Map<string, FeedSymbol>>;
  private readonly client?: FeedClient;
  private readonly charts = new Map<string, ChartFeed>();
  private readonly ticks = new Map<string, () => void>();
  private readonly listeners: { [K in keyof FeedListeners]: Set<FeedListeners[K]> } = { event: new Set(), journal: new Set() };

  constructor(private readonly options: OpenTermFeedOptions = {}) {
    if (options.url) this.client = new FeedClient({ serverUrl: options.url, filesUrl: options.filesUrl ?? options.url, now: options.now });
  }

  on<K extends keyof FeedListeners>(name: K, listener: FeedListeners[K]): () => void {
    const set = this.listeners[name] as Set<FeedListeners[K]>;
    set.add(listener);
    return () => { set.delete(listener); };
  }

  get isConfigured(): boolean {
    return !!this.client;
  }

  async symbols(): Promise<FeedSymbol[]> {
    return this.client ? [...(await this.listing()).values()] : [];
  }

  async bars({ symbol, timeframe, count, to }: TerminalMethods['feeds.bars'][0]): Promise<Bar[]> {
    if (!Number.isSafeInteger(count) || count < 1 || count > MAX_BARS) throw new Error(`Chart bar count must be between 1 and ${MAX_BARS}`);
    return await feedBars(this.client!, await this.market(symbol), timeframe, count, to);
  }

  async subscribe({ symbol, timeframe }: TerminalMethods['feeds.subscribe'][0]): Promise<boolean> {
    const name = await this.market(symbol);
    const forming = new FormingBar(timeframe);
    const key = `${symbol}:${timeframe}`;
    const existing = this.charts.get(key);
    if (existing) {
      existing.viewers++;
      return true;
    }
    const feed: ChartFeed = { viewers: 1, name, symbol, forming, timeframe };
    this.charts.set(key, feed);
    this.retick();
    void this.seed(feed);
    return true;
  }

  unsubscribe({ symbol, timeframe }: TerminalMethods['feeds.unsubscribe'][0]): boolean {
    const key = `${symbol}:${timeframe}`;
    const feed = this.charts.get(key);
    if (feed && feed.viewers > 1) feed.viewers--;
    else if (feed) {
      clearTimeout(feed.seedTimer);
      this.charts.delete(key);
      this.retick();
    }
    return true;
  }

  // Market Watch quotes markets no chart shows. The set replaces the last one.
  async watchQuotes({ symbols }: TerminalMethods['feeds.watchQuotes'][0]): Promise<boolean> {
    this.watched = new Set(symbols.filter((symbol) => feedOf(symbol) === 'openterm').slice(0, MAX_WATCHED));
    if (this.watched.size && this.client) {
      const listing = await this.listing();
      const unknown = [...this.watched].filter((symbol) => !listing.has(symbol));
      if (unknown.length) this.journal(`Market Watch: the OpenTerm Feed has no ${unknown.map(feedSymbol).join(', ')} market`);
    }
    this.retick();
    return true;
  }

  stop(): void {
    for (const leave of this.ticks.values()) leave();
    this.ticks.clear();
    for (const feed of this.charts.values()) clearTimeout(feed.seedTimer);
    this.charts.clear();
    this.watched.clear();
    this.client?.close();
  }

  private publish<E extends FeedEvent>(event: E, data: TerminalEvents[E]): void {
    for (const listener of this.listeners.event) listener(event, data);
  }

  private journal(message: string): void {
    for (const listener of this.listeners.journal) listener(message);
  }

  // The market list changes rarely; a failed refresh keeps the last one.
  private listing(): Promise<Map<string, FeedSymbol>> {
    if (this.markets && Date.now() - this.loadedAt < LISTING_LIFETIME) return Promise.resolve(this.markets);
    this.loading ??= this.client!.symbols()
      .then((published) => {
        const markets = new Map<string, FeedSymbol>();
        for (const market of published) {
          const name = qualifiedSymbol('openterm', market.name);
          markets.set(name, { name, digits: market.digits, description: market.description, path: `OpenTerm Feed\\${market.category || 'Other'}\\${market.name}` });
        }
        this.markets = markets;
        this.loadedAt = Date.now();
        return markets;
      })
      .catch((error: Error) => {
        if (this.markets) return this.markets;
        throw new Error(`OpenTerm Feed markets could not be loaded: ${error.message}`);
      })
      .finally(() => { this.loading = undefined; });
    return this.loading;
  }

  private async market(symbol: string): Promise<string> {
    if (feedOf(symbol) !== 'openterm') throw new Error(`${symbol} is not an OpenTerm Feed symbol`);
    if (!this.client) throw new Error('The OpenTerm Feed is not set up on this computer');
    if (!(await this.listing()).has(symbol)) throw new Error(`The OpenTerm Feed has no ${feedSymbol(symbol)} market`);
    return feedSymbol(symbol);
  }

  // One tick subscription per market, shared by its charts and Market Watch.
  private retick(): void {
    if (!this.client) return;
    const wanted = new Set([...this.charts.values()].map((feed) => feed.name).concat([...this.watched].map(feedSymbol)));
    for (const [name, leave] of this.ticks) {
      if (wanted.has(name)) continue;
      leave();
      this.ticks.delete(name);
    }
    for (const name of wanted) if (!this.ticks.has(name)) this.ticks.set(name, this.client.subscribe([name], (tick) => this.onTick(tick)));
  }

  // The bar in progress stays off the chart until its earlier minutes are in, so this keeps trying.
  private async seed(feed: ChartFeed, isRetry = false): Promise<void> {
    const now = Math.floor((this.options.now?.() ?? Date.now()) / 1000);
    try {
      this.publishBar(feed, await feed.forming.seed(this.client!, feed.name, now));
    } catch (error) {
      if (!isRetry) this.journal(`Chart ${feed.name},${feed.timeframe} could not load its current bar: ${(error as Error).message}`);
      if (this.charts.get(`${feed.symbol}:${feed.timeframe}`) === feed) feed.seedTimer = setTimeout(() => void this.seed(feed, true), SEED_RETRY_MS);
    }
  }

  private onTick(tick: FeedTick): void {
    const symbol = qualifiedSymbol('openterm', tick.symbol);
    this.publish('feedQuote', { symbol, bid: tick.bid, ask: tick.ask, time: tick.time });
    if (!tick.bar) return;
    for (const feed of this.charts.values()) {
      if (feed.name !== tick.symbol) continue;
      this.publishBar(feed, feed.forming.add(tick.bar));
    }
  }

  private publishBar(feed: ChartFeed, bar: Bar | undefined): void {
    if (bar) this.publish('feedBar', { symbol: feed.symbol, timeframe: feed.timeframe, bar });
  }
}

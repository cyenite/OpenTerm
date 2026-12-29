import { isBrokerSymbol, isSyntheticSymbol, type FeedListing, type FeedQuote, type FeedSymbol } from '../../shared/feeds';
import type { SymbolSpec } from '../../shared/protocol';
import { log, session, terminal, type Direction } from './session';
import { Store } from './store';
import { customSynthetics } from './synthetics/definitions';
import { syntheticMarkets } from './synthetics/markets';
import { pricedSymbol } from './web-markets';

// Markets and quotes of the data feeds other than the broker. Kept apart from the session's
// symbols and ticks, which the trading panels read: a feed's quote must never make one tradable.
export interface FeedState {
  // Every feed has answered with its markets; the synthetic symbols are here without them.
  isLoaded: boolean;
  loadError: string | null;
  symbols: Readonly<Record<string, FeedSymbol>>;
  quotes: Readonly<Record<string, FeedQuote>>;
  directions: Readonly<Record<string, Direction>>;
}

export const feedSymbols = new Store<FeedState>({ isLoaded: false, loadError: null, symbols: syntheticMarkets(customSynthetics.get().definitions), quotes: {}, directions: {} });

const QUOTE_BATCH_MS = 16;
const WATCH_RETRY_MS = 30_000;
const FIRST_LISTING_RETRY_MS = 2_000;
const LONGEST_LISTING_RETRY_MS = 60_000;

let loading: Promise<void> | null = null;
let listingTimer: ReturnType<typeof setTimeout> | undefined;
let listingRetryMs = FIRST_LISTING_RETRY_MS;

// A feed that could not be reached keeps the markets it listed before, and is asked again until it
// answers. A chart or search that needs the list meanwhile asks at once.
export function loadFeedSymbols(): Promise<void> {
  clearTimeout(listingTimer);
  loading ??= terminal.request('feeds.symbols', {})
    .catch((error: Error): FeedListing => ({ symbols: [], problems: [error.message] }))
    .then(({ symbols, problems }) => {
      const { loadError, symbols: known } = feedSymbols.get();
      const problem = problems.join('; ') || null;
      // The same record while nothing new is listed: charts and synthetics follow every new one.
      const isUnchanged = !!problem && symbols.every((symbol) => known[symbol.name]);
      const listed = { ...(problem ? known : {}), ...Object.fromEntries(symbols.map((symbol) => [symbol.name, symbol])), ...syntheticMarkets(customSynthetics.get().definitions) };
      feedSymbols.set({ isLoaded: !problem, loadError: problem, symbols: isUnchanged ? known : listed });
      if (!problem) {
        if (isWatchFailing) watchFeedQuotes();
        return;
      }
      if (problem !== loadError) log(problem, 'Data feeds');
      loading = null;
      clearTimeout(listingTimer);
      listingTimer = setTimeout(() => void loadFeedSymbols(), listingRetryMs);
      listingRetryMs = Math.min(LONGEST_LISTING_RETRY_MS, listingRetryMs * 2);
    });
  return loading;
}

const merged = new WeakMap<object, WeakMap<object, Record<string, SymbolSpec | FeedSymbol>>>();

// The broker's symbols and the data feeds' markets, for a chart's symbol search. The same pair of
// lists gives the same record, which keeps the search index (cached per record) across renders.
export function chartSymbols(broker: Readonly<Record<string, SymbolSpec>>, feeds: Readonly<Record<string, FeedSymbol>>): Readonly<Record<string, SymbolSpec | FeedSymbol>> {
  const byFeeds = merged.get(broker) ?? new WeakMap<object, Record<string, SymbolSpec | FeedSymbol>>();
  merged.set(broker, byFeeds);
  let found = byFeeds.get(feeds);
  if (!found) {
    found = { ...feeds, ...broker };
    byFeeds.set(feeds, found);
  }
  return found;
}

// The main process sends a watchlist's quotes in a burst every 250 ms; one store update per burst
// keeps a long list from copying the quote record once per market.
export function applyQuotes(batch: ReadonlyMap<string, FeedQuote>): void {
  feedSymbols.set((state) => {
    const quotes = { ...state.quotes };
    const directions = { ...state.directions };
    for (const quote of batch.values()) {
      const previous = quotes[quote.symbol];
      if (previous && previous.bid !== quote.bid) directions[quote.symbol] = quote.bid > previous.bid ? 'up' : 'down';
      quotes[quote.symbol] = quote;
    }
    return { quotes, directions };
  });
}

// A symbol whose price now comes from somewhere else starts again without the old one.
export function dropQuote(symbol: string): void {
  const { quotes, directions } = feedSymbols.get();
  if (!quotes[symbol]) return;
  const without = <T>(items: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(items).filter(([name]) => name !== symbol));
  feedSymbols.set({ quotes: without(quotes), directions: without(directions) });
}

let componentSymbols: readonly string[] = [];

// The data feed markets that synthetic symbols are worked out from, quoted beside Market Watch's own.
export function quoteComponents(symbols: readonly string[]): void {
  componentSymbols = symbols;
  watchFeedQuotes();
}

let sentWatch: string | null = null;
let isWatchFailing = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

// Market Watch's data feed markets are quoted without a chart. Only a changed set is sent; a
// failed send (the market list did not load) is tried again later.
function watchFeedQuotes(): void {
  const symbols = [...new Set([...session.get().watchedSymbols, ...componentSymbols])].filter((name) => !isBrokerSymbol(name) && !isSyntheticSymbol(name));
  const key = symbols.join('\n');
  if (key === sentWatch) return;
  sentWatch = key;
  clearTimeout(retryTimer);
  if (symbols.length) void loadFeedSymbols();
  terminal.request('feeds.watchQuotes', { symbols }).then(() => { isWatchFailing = false; }, (error: Error) => {
    if (!isWatchFailing) log(`Market Watch quotes could not start: ${error.message}`, 'Data feeds');
    isWatchFailing = true;
    if (sentWatch !== key) return;
    sentWatch = null;
    retryTimer = setTimeout(watchFeedQuotes, WATCH_RETRY_MS);
  });
}

export function startFeedQuotes(): void {
  let pending = new Map<string, FeedQuote>();
  let batchTimer: ReturnType<typeof setTimeout> | undefined;
  terminal.on('feedQuote', (quote) => {
    pending.set(quote.symbol, quote);
    batchTimer ??= setTimeout(() => {
      const batch = pending;
      pending = new Map();
      batchTimer = undefined;
      applyQuotes(batch);
    }, QUOTE_BATCH_MS);
  });
  session.subscribe(watchFeedQuotes);
  customSynthetics.subscribe(() => feedSymbols.set((state) => ({
    symbols: { ...Object.fromEntries(Object.entries(state.symbols).filter(([name]) => !isSyntheticSymbol(name))), ...syntheticMarkets(customSynthetics.get().definitions) },
  })));
  watchFeedQuotes();
}

// Price decimals for a symbol: the broker's, else a data feed's, else five.
export function symbolDigits(symbol: string): number {
  const { symbols } = feedSymbols.get();
  return session.get().symbols[symbol]?.digits ?? symbols[pricedSymbol(symbol, symbols)]?.digits ?? 5;
}

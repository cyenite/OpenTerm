// Where a chart's prices come from. Broker symbols are bare names; every other feed's symbols carry
// its prefix (HYPERLIQUID:BTC), so the symbol alone routes a chart and never matches a broker name.
export const feeds = [
  { key: 'broker', label: 'Broker', prefix: '' },
  { key: 'hyperliquid', label: 'Hyperliquid', prefix: 'HYPERLIQUID:' },
  { key: 'openterm', label: 'OpenTerm Feed', prefix: 'OPENTERM:' },
  { key: 'synthetic', label: 'Synthetic', prefix: 'SYNTHETIC:' },
] as const;

export type DataFeed = (typeof feeds)[number]['key'];

// A market a data feed lists. `name` is the prefixed symbol charts use.
export interface FeedSymbol {
  readonly digits: number;
  readonly name: string;
  readonly path: string;
  readonly description: string;
}

// What the data feeds list between them. A feed that could not be reached leaves its problem here and
// its markets out, so the list is only complete without one.
export interface FeedListing {
  readonly symbols: readonly FeedSymbol[];
  readonly problems: readonly string[];
}

export interface FeedQuote {
  readonly bid: number;
  readonly ask: number;
  readonly time: number;
  readonly symbol: string;
}

const prefixOf = (feed: DataFeed) => feeds.find((candidate) => candidate.key === feed)!.prefix;

export function feedOf(symbol: string): DataFeed {
  return feeds.find((feed) => feed.prefix && symbol.startsWith(feed.prefix))?.key ?? 'broker';
}

export const isBrokerSymbol = (symbol: string) => feedOf(symbol) === 'broker';

// Worked out in the window from other symbols' prices. No server knows these names, so they are
// never sent to one.
export const isSyntheticSymbol = (symbol: string) => feedOf(symbol) === 'synthetic';

// The feed's own name for the market: BTC for HYPERLIQUID:BTC.
export const feedSymbol = (symbol: string) => symbol.slice(prefixOf(feedOf(symbol)).length);

export const qualifiedSymbol = (feed: DataFeed, name: string) => `${prefixOf(feed)}${name}`;

// Only the broker trades. A data feed's market may not be listed by the broker, and no feed has an
// account here to trade it with.
export const canTradeSymbol = (symbol: string) => isBrokerSymbol(symbol);

export function dataOnlyHint(symbol: string): string {
  return `${feeds.find((feed) => feed.key === feedOf(symbol))!.label} charts are data only, so trading is off`;
}

// One feed failing leaves the other's markets listed.
export async function listFeedMarkets(sources: readonly { symbols(): Promise<FeedSymbol[]> }[]): Promise<FeedListing> {
  const results = await Promise.allSettled(sources.map((source) => source.symbols()));
  return {
    symbols: results.flatMap((result) => result.status === 'fulfilled' ? result.value : []),
    problems: results.flatMap((result) => result.status === 'rejected' ? [(result.reason as Error).message] : []),
  };
}

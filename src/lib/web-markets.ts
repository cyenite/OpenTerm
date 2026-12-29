import { feedOf, feedSymbol, isBrokerSymbol, qualifiedSymbol, type FeedSymbol } from '../../shared/feeds';
import { matchSymbol, syntheticFor } from '../../shared/symbol-match';
import { isWeb } from './platform';

type Markets = Readonly<Record<string, FeedSymbol>>;

const feedNames = new WeakMap<Markets, readonly string[]>();

function openTermNames(markets: Markets): readonly string[] {
  let names = feedNames.get(markets);
  if (!names) feedNames.set(markets, names = Object.keys(markets).filter((name) => feedOf(name) === 'openterm').map(feedSymbol));
  return names;
}

// The data feed's market for the instrument a broker's symbol names; null until the markets have
// loaded, or when the feed has none.
export function feedMarketFor(symbol: string, markets: Markets): string | null {
  if (!isBrokerSymbol(symbol)) return symbol;
  const names = openTermNames(markets);
  if (!names.length) return null;
  const match = matchSymbol(symbol, names);
  return match ? qualifiedSymbol('openterm', match) : syntheticFor(symbol);
}

export const hasOpenTermMarkets = (markets: Markets): boolean => openTermNames(markets).length > 0;

// Where a symbol's prices come from. The web has no broker, so a chart or watchlist row synced from
// a computer shows the feed's prices. Its own name stays: a changed one would sync back.
export const pricedSymbol = (symbol: string, markets: Markets): string => isWeb ? feedMarketFor(symbol, markets) ?? symbol : symbol;

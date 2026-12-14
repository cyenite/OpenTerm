import type { FeedSymbol } from '../../shared/feed-chunks';

// Watchlist sections, in the order the watchlist shows them. The feed's own categories are the
// broker's, which may put every market under one name, so the section is read from the symbol.
export const marketGroups = [
  { key: 'forex', label: 'Forex' },
  { key: 'metals', label: 'Metals' },
  { key: 'indices', label: 'Indices' },
  { key: 'energy', label: 'Energy' },
  { key: 'crypto', label: 'Crypto' },
] as const;

export type MarketGroup = (typeof marketGroups)[number]['key'];

const currencies = new Set('USD EUR GBP JPY CHF CAD AUD NZD SGD HKD NOK SEK DKK PLN CZK HUF TRY ZAR MXN CNH THB'.split(' '));
const metals = ['XAU', 'XAG', 'XPT', 'XPD'];
const energy = ['XTI', 'XBR', 'XNG', 'WTI', 'BRENT', 'NGAS'];
const coins = ['BTC', 'ETH', 'LTC', 'BCH', 'DSH', 'XRP', 'SOL', 'ADA', 'DOGE', 'DOT'];

export function groupOf(name: string): MarketGroup {
  const upper = name.toUpperCase();
  if (metals.some((code) => upper.startsWith(code))) return 'metals';
  if (energy.some((code) => upper.startsWith(code))) return 'energy';
  if (coins.some((code) => upper.startsWith(code))) return 'crypto';
  if (/^[A-Z]{6}$/.test(upper) && currencies.has(upper.slice(0, 3)) && currencies.has(upper.slice(3))) return 'forex';
  return 'indices';
}

export interface Market {
  readonly name: string;
  readonly digits: number;
  readonly group: MarketGroup;
  readonly description: string;
}

export const marketOf = (symbol: FeedSymbol): Market => ({ name: symbol.name, digits: symbol.digits, group: groupOf(symbol.name), description: symbol.description });

// The first watchlist. A name the feed does not list is not shown.
export const starterNames = ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'XAUUSD', 'XAGUSD', 'US500', 'USTEC', 'DE40', 'XTIUSD', 'BTCUSD', 'ETHUSD'];

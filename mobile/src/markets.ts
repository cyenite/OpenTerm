import type { FeedSymbol } from '../../shared/feed-chunks';
import { qualifiedSymbol } from '../../shared/feeds';
import type { SyntheticDefinition } from '../../shared/synthetics';
import { findSynthetic, syntheticMarkets } from '../../src/lib/synthetics/markets';
import { planSynthetic, type SyntheticPlan, type SyntheticSources } from '../../src/lib/synthetics/plan';

// Watchlist sections, in the order the watchlist shows them. The feed's own categories are the
// broker's, which may put every market under one name, so the section is read from the symbol.
export const marketGroups = [
  { key: 'forex', label: 'Forex' },
  { key: 'metals', label: 'Metals' },
  { key: 'indices', label: 'Indices' },
  { key: 'energy', label: 'Energy' },
  { key: 'crypto', label: 'Crypto' },
  { key: 'synthetics', label: 'Synthetics' },
] as const;

export type MarketGroup = (typeof marketGroups)[number]['key'];

const currencies = new Set('USD EUR GBP JPY CHF CAD AUD NZD SGD HKD NOK SEK DKK PLN CZK HUF TRY ZAR MXN CNH THB'.split(' '));
const metals = ['XAU', 'XAG', 'XPT', 'XPD'];
const energy = ['XTI', 'XBR', 'XNG', 'WTI', 'BRENT', 'NGAS'];
const coins = ['BTC', 'ETH', 'LTC', 'BCH', 'DSH', 'XRP', 'SOL', 'ADA', 'DOGE', 'DOT'];

export function groupOf(name: string): Exclude<MarketGroup, 'synthetics'> {
  const upper = name.toUpperCase();
  if (metals.some((code) => upper.startsWith(code))) return 'metals';
  if (energy.some((code) => upper.startsWith(code))) return 'energy';
  if (coins.some((code) => upper.startsWith(code))) return 'crypto';
  if (/^[A-Z]{6}$/.test(upper) && currencies.has(upper.slice(0, 3)) && currencies.has(upper.slice(3))) return 'forex';
  return 'indices';
}

export interface MarketSynthetic {
  readonly plan: SyntheticPlan;
  readonly formula: string;
}

export interface Market {
  readonly name: string;
  readonly digits: number;
  readonly group: MarketGroup;
  readonly description: string;
  // Set when the market is worked out from others by a formula.
  readonly synthetic?: MarketSynthetic;
}

export const marketOf = (symbol: FeedSymbol): Market => ({ name: symbol.name, digits: symbol.digits, group: groupOf(symbol.name), description: symbol.description });

// Why a synthetic has no price; null for every market that has one.
export const problemOf = (market: Market | undefined): string | null => market?.synthetic?.plan.state === 'failed' ? market.synthetic.plan.message : null;

// Which formula and prices a synthetic is worked out from; it changes when either does.
export const planKeyOf = (market: Market | undefined): string | null => market?.synthetic?.plan.state === 'ready' ? market.synthetic.plan.key : null;

// The built-in synthetics and the user's own, over what the feed lists. The phone has no broker
// and no other feed.
export function syntheticMarketsOf(listed: readonly Market[], definitions: readonly SyntheticDefinition[]): Market[] {
  const openTermNames = listed.map((market) => market.name);
  const sources: SyntheticSources = {
    definitions, openTermNames,
    profileId: null,
    feedError: null,
    brokerNames: [],
    isFeedLoaded: true,
    isBrokerPending: false,
    brokerOffsetSeconds: null,
    feedNames: new Set(openTermNames.map((name) => qualifiedSymbol('openterm', name))),
  };
  return Object.values(syntheticMarkets(definitions)).map(({ name, digits, description }) => {
    const definition = findSynthetic(name, definitions)!;
    return { name, digits, description, group: 'synthetics', synthetic: { formula: definition.formula, plan: planSynthetic(definition, sources) } };
  });
}

// The first watchlist. A name the feed does not list is not shown.
export const starterNames = ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'XAUUSD', 'XAGUSD', 'US500', 'USTEC', 'DE40', 'XTIUSD', 'BTCUSD', 'ETHUSD'];

export interface MarketMove {
  readonly name: string;
  readonly percent: number;
}

export function topMoves(names: readonly string[], quotes: Readonly<Record<string, { bid: number }>>, previous: Readonly<Record<string, number>>, count: number): MarketMove[] {
  return names
    .map((name) => ({ name, percent: (quotes[name]?.bid - previous[name]) / previous[name] * 100 }))
    .filter((move) => Number.isFinite(move.percent))
    .sort((left, right) => Math.abs(right.percent) - Math.abs(left.percent))
    .slice(0, count);
}

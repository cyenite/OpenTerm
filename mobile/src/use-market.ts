import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../../src/lib/store';
import { feed, type DayHistory } from './feed';
import { planKeyOf, type Market } from './markets';

export interface MarketPrice {
  readonly price: number;
  readonly change: number;
  readonly digits: number;
  readonly closes: readonly number[];
  readonly percent: number;
  readonly isLive: boolean;
}

// A quote older than this reads as a closed market.
const STALE_MS = 15 * 60_000;
const formats = new Map<number, Intl.NumberFormat>();

export function formatPrice(value: number, digits: number): string {
  if (!Number.isFinite(value)) return '-';
  let format = formats.get(digits);
  if (!format) formats.set(digits, format = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  return format.format(value);
}

// U+2212, not a hyphen: with tabular figures Inter sets a hyphen as wide as a digit, which leaves
// a gap after it, while the minus sign is drawn to fill that width like the plus.
const MINUS = '\u2212';
const signOf = (value: number) => value >= 0 ? '+' : MINUS;

export const formatSigned = (value: number, digits: number) => Number.isFinite(value) ? `${signOf(value)}${formatPrice(Math.abs(value), digits)}` : '';

export const formatPercent = (value: number) => Number.isFinite(value) ? `${signOf(value)}${Math.abs(value).toFixed(2)}%` : '';

// A market's price now and its change since the last daily close. The quote comes from whoever
// watches the market (the watchlist or the chart); the closes are read once per session.
export function useMarketPrice(name: string): MarketPrice {
  const [history, setHistory] = useState<DayHistory | null>(null);
  const quote = useStore(feed.quotes, useCallback((state: { quotes: Readonly<Record<string, { bid: number; time: number }>> }) => state.quotes[name], [name]));
  const market = useStore(feed.state, useCallback((state: { markets: readonly Market[] }) => state.markets.find((candidate) => candidate.name === name), [name]));

  const planKey = planKeyOf(market);

  useEffect(() => {
    let isCurrent = true;
    setHistory(null);
    feed.dayHistory(name).then((loaded) => isCurrent && setHistory(loaded)).catch(() => undefined);
    return () => { isCurrent = false; };
  }, [name, planKey]);

  const previous = history?.previousClose ?? Number.NaN;
  const price = quote?.bid ?? previous;
  const change = quote ? price - previous : Number.NaN;
  return {
    price,
    change,
    digits: market?.digits ?? 2,
    closes: history ? [...history.closes, ...(quote ? [quote.bid] : [])] : [],
    percent: change / previous * 100,
    isLive: !!quote && Date.now() - quote.time < STALE_MS,
  };
}

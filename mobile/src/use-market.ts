import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '../../src/lib/store';
import { feed, type DayHistory } from './feed';
import { useNow } from './use-now';
import { topMoves, type MarketMove, planKeyOf, type Market } from './markets';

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

// Keeps live prices coming for markets a screen lists that the app does not already watch.
export function useWatchedPrices(names: readonly string[]): void {
  const markets = useStore(feed.state, useCallback((state: { markets: readonly Market[] }) => state.markets, []));
  const key = names.join(' ');
  useEffect(() => feed.watch(key.split(' ').filter(Boolean)), [key, markets]);
}

// The markets that moved most since their last daily close, either way. It waits for the prices
// and daily bars it has, so the list fills in as they arrive.
export function useTopMoves(names: readonly string[], count: number): MarketMove[] {
  const [previous, setPrevious] = useState<Readonly<Record<string, number>>>({});
  const quotes = useStore(feed.quotes, useCallback((state: { quotes: Readonly<Record<string, { bid: number }>> }) => state.quotes, []));
  const key = names.join(' ');

  useWatchedPrices(names);

  useEffect(() => {
    let isCurrent = true;
    for (const name of key.split(' ').filter(Boolean)) {
      feed.dayHistory(name).then(({ previousClose }) => isCurrent && setPrevious((held) => ({ ...held, [name]: previousClose }))).catch(() => undefined);
    }
    return () => { isCurrent = false; };
  }, [key]);

  return topMoves(names, quotes, previous, count);
}

const STEADY_MS = 15_000;

// Each market's move today for ordering a list by, taken again as markets come in and then every so
// often: ordered on every price, rows would change places under the finger.
export function useSteadyMoves(names: readonly string[]): ReadonlyMap<string, number> {
  const moves = useTopMoves(names, names.length);
  const turn = Math.floor(useNow(STEADY_MS) / STEADY_MS);
  return useMemo(() => new Map(moves.map((move) => [move.name, move.percent])), [names, moves.length, turn]);
}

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

import type { FeedQuote } from '../../../shared/feeds';
import { evaluateFormula } from '../../../shared/formula';
import { HOLD_SECONDS } from '../../../shared/synthetic-bars';
import type { ReadyPlan } from './plan';

// `time` is in milliseconds, on the clock of the plan's source.
export interface PricePoint {
  readonly time: number;
  readonly price: number;
}

// Prices more than the hold apart are not one moment: a market that closed on Friday must not make
// a new price with one that is still trading.
export function syntheticQuote(symbol: string, plan: ReadyPlan, priceOf: (name: string) => PricePoint | null): FeedQuote | null {
  const prices = new Map<string, number>();
  const times: number[] = [];
  for (const name of plan.symbols) {
    const point = priceOf(name);
    if (!point || !(point.price > 0)) return null;
    prices.set(name, point.price);
    times.push(point.time);
  }
  const time = Math.max(...times);
  if (time - Math.min(...times) > HOLD_SECONDS * 1000) return null;
  const value = evaluateFormula(plan.node, (name) => prices.get(name)!);
  return Number.isFinite(value) ? { symbol, bid: value, ask: value, time } : null;
}

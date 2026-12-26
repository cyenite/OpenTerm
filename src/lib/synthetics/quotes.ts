import { isBrokerSymbol, isSyntheticSymbol, type FeedQuote } from '../../../shared/feeds';
import { evaluateFormula } from '../../../shared/formula';
import { HOLD_SECONDS } from '../../../shared/synthetic-bars';
import { applyQuotes, dropQuote, feedSymbols, loadFeedSymbols, quoteComponents } from '../feed-symbols';
import { quotePrice } from '../mt5-provider';
import { checkPriceAlerts, priceAlerts } from '../price-alerts';
import { isArmed, isWatchedOn, needsAccount } from '../price-alerts-model';
import { flushTicks, log, requireSymbols, session, terminal } from '../session';
import type { ReadyPlan } from './plan';
import { planOf, syntheticSources } from './plans';

type QuoteListener = (price: number, time: number) => void;

const FLUSH_MS = 100;
const RETRY_MS = 30_000;

const plans = new Map<string, ReadyPlan>();
const listeners = new Map<string, Set<QuoteListener>>();
const usedBy = new Map<string, Set<string>>();
const stale = new Set<string>();

let flushTimer: ReturnType<typeof setTimeout> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

function alertedSymbols(): string[] {
  const { profileId } = session.get();
  return priceAlerts.get().alerts.filter((alert) => isArmed(alert) && isWatchedOn(alert, profileId)).map((alert) => alert.symbol);
}

function wantedSymbols(): string[] {
  return [...new Set([...session.get().watchedSymbols, ...listeners.keys(), ...alertedSymbols()])].filter(isSyntheticSymbol);
}

function priceOf(symbol: string): { price: number; time: number } | null {
  if (!isBrokerSymbol(symbol)) {
    const quote = feedSymbols.get().quotes[symbol];
    return quote ? { price: quote.bid, time: quote.time } : null;
  }
  const tick = session.get().ticks[symbol];
  return tick ? { price: quotePrice(tick), time: tick.time } : null;
}

// Prices more than the hold apart are not one moment: a market that closed on Friday must not make
// a new price with one that is still trading.
function quoteOf(symbol: string, plan: ReadyPlan): FeedQuote | null {
  const prices = new Map<string, number>();
  const times: number[] = [];
  for (const name of plan.symbols) {
    const quote = priceOf(name);
    if (!quote || !(quote.price > 0)) return null;
    prices.set(name, quote.price);
    times.push(quote.time);
  }
  const time = Math.max(...times);
  if (time - Math.min(...times) > HOLD_SECONDS * 1000) return null;
  const value = evaluateFormula(plan.node, (name) => prices.get(name)!);
  return Number.isFinite(value) ? { symbol, bid: value, ask: value, time } : null;
}

function flush(): void {
  flushTimer = undefined;
  flushTicks();
  const batch = new Map<string, FeedQuote>();
  for (const symbol of stale) {
    const plan = plans.get(symbol);
    const quote = plan && quoteOf(symbol, plan);
    const previous = feedSymbols.get().quotes[symbol];
    if (quote && (previous?.bid !== quote.bid || previous.time !== quote.time)) batch.set(symbol, quote);
  }
  stale.clear();
  if (!batch.size) return;
  applyQuotes(batch);
  for (const quote of batch.values()) {
    checkPriceAlerts({ ...quote, last: 0, volume: 0 }, session.get().profileId);
    listeners.get(quote.symbol)?.forEach((listener) => listener(quote.bid, quote.time));
  }
}

function markStale(symbols: Iterable<string>): void {
  for (const symbol of symbols) stale.add(symbol);
  if (stale.size) flushTimer ??= setTimeout(flush, FLUSH_MS);
}

let evaluated: { sources: unknown; watched: unknown; alerts: unknown; extra: unknown; symbols: unknown } | null = null;

// Follows what is shown and what the sources offer: which synthetics need a price, and which
// symbols that takes. Called on every session change, so it returns early when nothing moved.
function evaluate(isForced = false): void {
  const { watchedSymbols: watched, extraSymbols: extra, symbols } = session.get();
  const { sources } = syntheticSources.get();
  const { alerts } = priceAlerts.get();
  if (!isForced && evaluated && evaluated.sources === sources && evaluated.watched === watched && evaluated.alerts === alerts && evaluated.extra === extra && evaluated.symbols === symbols) return;
  evaluated = { extra, alerts, symbols, sources, watched };
  const wanted = wantedSymbols();
  let isFeedMissing = false;
  usedBy.clear();
  for (const symbol of plans.keys()) if (!wanted.includes(symbol)) plans.delete(symbol);
  for (const symbol of wanted) {
    const plan = planOf(symbol);
    if (plan?.state !== 'ready') {
      isFeedMissing ||= !sources.isFeedLoaded;
      if (plans.delete(symbol) || plan?.state === 'failed') dropQuote(symbol);
      continue;
    }
    if (plans.get(symbol)?.key !== plan.key) {
      dropQuote(symbol);
      stale.add(symbol);
    }
    plans.set(symbol, plan);
    for (const name of plan.symbols) usedBy.set(name, (usedBy.get(name) ?? new Set()).add(symbol));
  }
  const used = [...usedBy.keys()];
  // An alert on a data feed's market needs its quotes too, on screen or not.
  quoteComponents([...used.filter((name) => !isBrokerSymbol(name)), ...alertedSymbols().filter((name) => !needsAccount(name))]);
  // An account change clears what charts asked for, so the symbols are asked for again then.
  void requireSymbols(used.filter(isBrokerSymbol)).then(() => markStale(plans.keys())).catch((error: Error) => log(`quotes for synthetic symbols could not start: ${error.message}`, 'Synthetic'));
  markStale([]);
  clearTimeout(retryTimer);
  if (isFeedMissing) {
    void loadFeedSymbols();
    retryTimer = setTimeout(() => evaluate(true), RETRY_MS);
  }
}

export function onSyntheticQuote(symbol: string, listener: QuoteListener): () => void {
  const own = listeners.get(symbol) ?? new Set();
  listeners.set(symbol, own.add(listener));
  evaluate(true);
  return () => {
    own.delete(listener);
    if (!own.size && listeners.get(symbol) === own) listeners.delete(symbol);
    evaluate(true);
  };
}

export function startSyntheticQuotes(): void {
  terminal.on('tick', (tick) => markStale(usedBy.get(tick.symbol) ?? []));
  terminal.on('feedQuote', (quote) => {
    checkPriceAlerts({ ...quote, last: 0, volume: 0 }, session.get().profileId);
    markStale(usedBy.get(quote.symbol) ?? []);
  });
  session.subscribe(() => evaluate());
  priceAlerts.subscribe(() => evaluate());
  syntheticSources.subscribe(() => evaluate());
  evaluate();
}

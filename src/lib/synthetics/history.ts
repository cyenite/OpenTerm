import type { FormulaNode } from '../../../shared/formula';
import { timeframes, type Bar, type Timeframe } from '../../../shared/protocol';
import { combineBars, detailTimeframe, refineWicks, type ComponentBars } from '../../../shared/synthetic-bars';

export interface BarRequest {
  readonly count: number;
  // Only bars opening before this time (epoch seconds).
  readonly to?: number;
}

export type ReadBars = (symbol: string, timeframe: Timeframe, request: BarRequest) => Promise<readonly Bar[]>;

// The most bars a source answers in one request.
export const PAGE_BARS = 5_000;

// Pages read beyond the ones a full answer needs, for symbols whose sessions seldom overlap. A
// chart takes a short answer to mean the history ends there.
const EXTRA_PAGES = 6;

const secondsOf = (timeframe: Timeframe) => timeframes.find((item) => item.label === timeframe)!.seconds;

async function readAll(symbols: readonly string[], timeframe: Timeframe, request: BarRequest, read: ReadBars): Promise<ComponentBars> {
  return Object.fromEntries(await Promise.all(symbols.map(async (symbol) => [symbol, await read(symbol, timeframe, request)] as const)));
}

// The bars with their wicks measured on finer ones, `to` being what the bars were asked with. Finer
// bars only sharpen the wicks, so a source without them leaves the bars as they are.
export async function withDetail(node: FormulaNode, symbols: readonly string[], timeframe: Timeframe, bars: readonly Bar[], to: number | undefined, read: ReadBars): Promise<Bar[]> {
  const detail = detailTimeframe(timeframe);
  if (!detail || symbols.length < 2 || !bars.length) return [...bars];
  // A broker's clock can run hours ahead of UTC; the source stops at its newest bar anyway.
  const end = to ?? Date.now() / 1000 + 86_400;
  const count = Math.min(PAGE_BARS, Math.ceil((end - bars[0].time) / secondsOf(detail)) + 1);
  try {
    return refineWicks(bars, combineBars(node, await readAll(symbols, detail, { count, ...(to === undefined ? {} : { to }) }, read)), timeframe);
  } catch {
    return [...bars];
  }
}

// The newest `limit` bars of a formula, or those before `to`, read back page by page until there
// are enough or a symbol's history ends. Their wicks are estimates until `withDetail`.
export async function syntheticHistory(node: FormulaNode, symbols: readonly string[], timeframe: Timeframe, limit: number, to: number | undefined, read: ReadBars): Promise<Bar[]> {
  const count = Math.min(limit, PAGE_BARS);
  let bars: Bar[] = [];
  let before = to;
  for (let left = Math.ceil(limit / count) + EXTRA_PAGES; left > 0 && bars.length < limit; left--) {
    const components = await readAll(symbols, timeframe, { count, ...(before === undefined ? {} : { to: before }) }, read);
    const pages = Object.values(components);
    if (pages.some((page) => !page.length)) break;
    const page = combineBars(node, components);
    bars = [...page, ...bars];
    // Before the latest first bar a symbol's price is not known yet, so the next page ends there.
    before = page[0]?.time ?? Math.max(...pages.map(([first]) => first.time));
  }
  return bars.slice(-limit);
}

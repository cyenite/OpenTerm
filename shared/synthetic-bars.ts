import { evaluateFormula, formulaRange, formulaSymbols, type FormulaNode, type FormulaRange } from './formula';
import { timeframes, type Bar, type Timeframe } from './protocol';

// How long a symbol without a bar of its own is held at its last close. Quiet minutes have no bar
// (about one minute in thirty has a dollar index pair missing); past an hour the market counts as
// closed, and a price made with it would be stale.
export const HOLD_SECONDS = 3_600;

export type ComponentBars = Readonly<Record<string, readonly Bar[]>>;

// Which finer bars a timeframe's wicks are measured on: at most a third of its length, and long
// enough that one request usually covers the page.
const detailTimeframes: readonly Timeframe[] = ['M1', 'M5', 'M15', 'H1', 'H4', 'D1'];

const secondsOf = (timeframe: Timeframe) => timeframes.find((item) => item.label === timeframe)!.seconds;

// How many bars back a held price can come from.
export const holdBars = (timeframe: Timeframe) => Math.ceil(HOLD_SECONDS / secondsOf(timeframe)) + 1;

export function detailTimeframe(timeframe: Timeframe): Timeframe | null {
  return detailTimeframes.filter((item) => secondsOf(item) * 3 <= secondsOf(timeframe)).at(-1) ?? null;
}

// Months outlast their nominal thirty days.
function periodEnd(time: number, seconds: number): number {
  if (seconds < 28 * 86_400) return time + seconds;
  const start = new Date(time * 1000);
  return Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, start.getUTCDate()) / 1000;
}

const rangeOfBar = (bar: Bar): FormulaRange => [bar.low, bar.high];

const flatBar = (time: number, price: number): Bar => ({ time, open: price, high: price, low: price, close: price, volume: 0 });

// The components' highs and lows seldom fall together, so the extreme they allow is wider than the
// price ever went, and the body alone is narrower. Halfway came closest to real crosses. A formula
// over one symbol has no such doubt: its extremes are exact.
function wickOf(edge: number, extreme: number, isExact: boolean): number {
  if (!Number.isFinite(extreme)) return edge;
  return isExact ? extreme : (edge + extreme) / 2;
}

function combineBar(node: FormulaNode, bars: Readonly<Record<string, Bar>>, time: number, isExact: boolean): Bar | null {
  const open = evaluateFormula(node, (name) => bars[name].open);
  const close = evaluateFormula(node, (name) => bars[name].close);
  if (!Number.isFinite(open) || !Number.isFinite(close)) return null;
  const [low, high] = formulaRange(node, (name) => rangeOfBar(bars[name]));
  const [bottom, top] = [Math.min(open, close), Math.max(open, close)];
  return { time, open, close, volume: 0, low: Math.min(bottom, wickOf(bottom, low, isExact)), high: Math.max(top, wickOf(top, high, isExact)) };
}

// The bars the formula is worked out from at `time`, given each symbol's newest bar opened by then.
// A symbol with no bar at that time is held at its last close for up to HOLD_SECONDS; without one
// that recent there is no bar.
function barsAt(names: readonly string[], lastOf: (name: string) => Bar | undefined, time: number): Record<string, Bar> | null {
  const current: Record<string, Bar> = {};
  for (const name of names) {
    const last = lastOf(name);
    if (!last || time - last.time > HOLD_SECONDS) return null;
    current[name] = last.time === time ? last : flatBar(time, last.close);
  }
  return current;
}

// The formula's bars from its symbols' bars, matched by open time.
export function combineBars(node: FormulaNode, components: ComponentBars): Bar[] {
  const names = formulaSymbols(node);
  const times = [...new Set(names.flatMap((name) => components[name].map((bar) => bar.time)))].sort((left, right) => left - right);
  const next = Object.fromEntries(names.map((name) => [name, 0]));
  const bars: Bar[] = [];
  for (const time of times) {
    for (const name of names) while (next[name] < components[name].length && components[name][next[name]].time <= time) next[name]++;
    const current = barsAt(names, (name) => components[name][next[name] - 1], time);
    const bar = current && combineBar(node, current, time, names.length === 1);
    if (bar) bars.push(bar);
  }
  return bars;
}

// The last bar `combineBars` would give, without working out the ones before it; null when that bar
// opens before `since`.
export function newestBar(node: FormulaNode, components: ComponentBars, since = -Infinity): Bar | null {
  const names = formulaSymbols(node);
  const last = Object.fromEntries(names.map((name) => [name, components[name].length - 1]));
  for (;;) {
    const time = Math.max(...names.map((name) => components[name][last[name]]?.time ?? -Infinity));
    if (time === -Infinity || time < since) return null;
    const current = barsAt(names, (name) => components[name][last[name]], time);
    const bar = current && combineBar(node, current, time, names.length === 1);
    if (bar) return bar;
    for (const name of names) if (components[name][last[name]]?.time === time) last[name]--;
  }
}

// Replaces the wicks of bars whose whole period the finer bars reach. Bars before that keep theirs.
export function refineWicks(bars: readonly Bar[], fine: readonly Bar[], timeframe: Timeframe): Bar[] {
  const seconds = secondsOf(timeframe);
  let at = 0;
  return bars.map((bar) => {
    if (!fine.length || fine[0].time > bar.time) return bar;
    const end = periodEnd(bar.time, seconds);
    let [low, high] = [Math.min(bar.open, bar.close), Math.max(bar.open, bar.close)];
    let count = 0;
    while (at < fine.length && fine[at].time < bar.time) at++;
    for (; at < fine.length && fine[at].time < end; at++, count++) {
      low = Math.min(low, fine[at].low);
      high = Math.max(high, fine[at].high);
    }
    return count ? { ...bar, low, high } : bar;
  });
}

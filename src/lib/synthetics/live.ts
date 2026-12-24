import { formulaSymbols, type FormulaNode } from '../../../shared/formula';
import type { Bar, Timeframe } from '../../../shared/protocol';
import { combineBars, holdBars, type ComponentBars } from '../../../shared/synthetic-bars';

// A synthetic's bar in progress, from its symbols' own live bars. Its high and low are the values
// it really reached while watched, which the symbols' separate highs and lows cannot tell.
export class LiveSynthetic {
  private bar: Bar | null;
  private readonly keep: number;
  private readonly isExact: boolean;
  private readonly bars = new Map<string, readonly Bar[]>();

  // `last` is the newest bar of the history already shown.
  constructor(private readonly node: FormulaNode, timeframe: Timeframe, last: Bar | null) {
    this.bar = last;
    this.keep = holdBars(timeframe);
    this.isExact = formulaSymbols(node).length === 1;
  }

  // Bars that streamed in while the history was being read are newer, so they stay.
  seed(components: ComponentBars): Bar | null {
    for (const [symbol, history] of Object.entries(components)) {
      const streamed = this.bars.get(symbol) ?? [];
      this.bars.set(symbol, [...history.filter((bar) => !streamed.length || bar.time < streamed[0].time), ...streamed].slice(-this.keep));
    }
    return this.update();
  }

  add(symbol: string, bar: Bar): Bar | null {
    const known = this.bars.get(symbol) ?? [];
    const last = known.at(-1);
    if (last && bar.time < last.time) return null;
    this.bars.set(symbol, [...(last?.time === bar.time ? known.slice(0, -1) : known), bar].slice(-this.keep));
    return this.update();
  }

  private update(): Bar | null {
    const symbols = formulaSymbols(this.node);
    if (symbols.some((symbol) => !this.bars.get(symbol)?.length)) return null;
    const next = combineBars(this.node, Object.fromEntries(this.bars)).at(-1);
    if (!next || (this.bar && next.time < this.bar.time)) return null;
    this.bar = this.bar?.time === next.time && !this.isExact
      ? { ...next, high: Math.max(this.bar.high, next.open, next.close), low: Math.min(this.bar.low, next.open, next.close) }
      : next;
    return this.bar;
  }
}

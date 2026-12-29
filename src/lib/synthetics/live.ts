import { formulaSymbols, type FormulaNode } from '../../../shared/formula';
import type { Bar, Timeframe } from '../../../shared/protocol';
import { holdBars, newestBar, type ComponentBars } from '../../../shared/synthetic-bars';

// A synthetic's bar in progress, from its symbols' own live bars. Its high and low are the values
// it really reached while watched, which the symbols' separate highs and lows cannot tell.
export class LiveSynthetic {
  private bar: Bar | null;
  // The highest and lowest price watched while the bar the history ended with was in progress.
  private top = -Infinity;
  private bottom = Infinity;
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

  // Takes the exact wicks of the bar the history ended with, and gives it with what was watched since;
  // null when a newer bar has opened.
  refine(exact: Bar): Bar | null {
    if (this.bar?.time !== exact.time) return null;
    this.bar = { ...this.bar, high: Math.max(exact.high, this.top), low: Math.min(exact.low, this.bottom) };
    return this.bar;
  }

  private update(): Bar | null {
    const symbols = formulaSymbols(this.node);
    if (symbols.some((symbol) => !this.bars.get(symbol)?.length)) return null;
    const next = newestBar(this.node, Object.fromEntries(this.bars), this.bar?.time);
    if (!next) return null;
    const isSame = this.bar?.time === next.time;
    this.top = Math.max(isSame ? this.top : -Infinity, next.open, next.close);
    this.bottom = Math.min(isSame ? this.bottom : Infinity, next.open, next.close);
    this.bar = this.bar && isSame && !this.isExact
      ? { ...next, high: Math.max(this.bar.high, next.open, next.close), low: Math.min(this.bar.low, next.open, next.close) }
      : next;
    return this.bar;
  }
}

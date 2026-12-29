import type { Timeframe } from '../../shared/protocol';

// What a chart beside the main one shows: the next market of the open list, the main chart's market
// (to read it on another timeframe), or one picked by hand.
export const splitSources = [
  { key: 'list', label: 'Next in list' },
  { key: 'main', label: 'Same market' },
  { key: 'picked', label: 'Own market' },
] as const;

export type SplitSource = (typeof splitSources)[number]['key'];

export interface SplitChart {
  readonly source: SplitSource;
  // Kept while another source is chosen, so going back finds it.
  readonly symbol: string | null;
  // Null follows the main chart's.
  readonly timeframe: Timeframe | null;
}

export interface MainChart {
  readonly symbol: string;
  readonly timeframe: Timeframe;
}

export const defaultSplitChart: SplitChart = { source: 'list', symbol: null, timeframe: null };

export const splitChartAt = (charts: readonly SplitChart[], index: number): SplitChart => charts[index] ?? defaultSplitChart;

// Null where the list has no market left to show.
export function shownSplitCharts(charts: readonly SplitChart[], count: number, listed: readonly string[], main: MainChart): (MainChart | null)[] {
  const slots = Array.from({ length: count }, (_, index) => splitChartAt(charts, index));
  const picked = slots.flatMap((slot) => slot.source === 'picked' && slot.symbol !== null ? [slot.symbol] : []);
  const free = listed.filter((name) => name !== main.symbol && !picked.includes(name));
  return slots.map(({ source, symbol, timeframe }) => {
    const shown = source === 'main' ? main.symbol : (source === 'picked' ? symbol : null) ?? free.shift();
    return shown === undefined ? null : { symbol: shown, timeframe: timeframe ?? main.timeframe };
  });
}

export const withSplitChart = (charts: readonly SplitChart[], index: number, patch: Partial<SplitChart>): SplitChart[] =>
  Array.from({ length: Math.max(charts.length, index + 1) }, (_, at) => at === index ? { ...splitChartAt(charts, at), ...patch } : splitChartAt(charts, at));

// Makes a split chart the main one. What was chosen for it by hand changes places with the main
// chart's; what follows the main chart goes on following.
export function swappedWithMain(charts: readonly SplitChart[], index: number, shown: MainChart, main: MainChart): { readonly main: MainChart; readonly splitCharts: readonly SplitChart[] } {
  const slot = splitChartAt(charts, index);
  const splitCharts = withSplitChart(charts, index, {
    ...(slot.source === 'picked' ? { symbol: main.symbol } : {}),
    ...(slot.timeframe !== null ? { timeframe: main.timeframe } : {}),
  });
  return { main: shown, splitCharts };
}

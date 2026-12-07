import { timeframeMs } from '@meridian/charts';
import { readChart } from '../agent/chart-read';
import { formatChartTime } from '../agent/chart-tools-model';
import { readingText } from '../agent/reading-text';
import { barsOn } from '../agent/study-chart';
import { isBacktestingChart } from '../backtest/runtime';
import { symbolDigits } from '../feed-symbols';
import { toChartTimeframe, type ChartTimeframe } from '../mt5-timeframes';
import { activeChart, workspace, type ChartConfig } from '../workspace';
import type { CaseReading } from './model';
import { readingFeatures } from './recall';

// Reading the charts for a case or a wake: only bars the replay has revealed, through barsOn.

const READ_BARS = 500;

// The chart a teach session or a run is on: the replaying one for the symbol, else any chart of the
// symbol (a demo run's), else the one in front.
export function sessionChart(symbol: string): ChartConfig | undefined {
  const state = workspace.get();
  const charts = state.charts.filter((chart) => chart.symbol === symbol);
  return charts.find((chart) => isBacktestingChart(chart.id)) ?? charts[0] ?? activeChart(state);
}

// With until, only bars that had closed by then are read: the chart as it stood at an earlier bar.
export const timeframeInterval = (timeframe: ChartTimeframe) => timeframeMs(toChartTimeframe(timeframe));

export async function readTimeframes(chart: ChartConfig, timeframes: readonly ChartTimeframe[], until: number | null = null): Promise<CaseReading[]> {
  const digits = symbolDigits(chart.symbol);
  const price = (value: number) => Number(value.toFixed(digits));
  const readings: CaseReading[] = [];
  for (const timeframe of timeframes) {
    const interval = timeframeMs(toChartTimeframe(timeframe));
    const loaded = await barsOn(chart, timeframe, { count: READ_BARS });
    const bars = until === null ? loaded : loaded.filter((bar) => bar.time + interval <= until);
    const reading = readChart(bars, interval);
    if (reading) readings.push({ timeframe, reading: readingText(reading, { price, time: formatChartTime }), features: readingFeatures(reading) });
  }
  return readings;
}

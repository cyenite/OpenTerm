import type { Bar } from '@meridian/charts';
import { readChart } from '../agent/chart-read';
import { formatChartTime } from '../agent/chart-tools-model';
import { readingText } from '../agent/reading-text';
import { archiveRows } from '../archive-history';
import { symbolDigits } from '../feed-symbols';
import { timeframeSeconds, type ChartTimeframe } from '../mt5-timeframes';
import type { CaseReading } from './model';
import { readingFeatures } from './recall';

// Reading the charts as they stood at a time long past, from the bar archive: what an imported
// journal entry needs, where no replay is open on that day. The archive's clock is the chart's.

const ROW = 6;
const READ_BARS = 500;

// A market's kept bars on a timeframe, oldest first; null when the archive does not hold them.
export async function archiveBars(symbol: string, timeframe: ChartTimeframe): Promise<Bar[] | null> {
  const rows = await archiveRows(symbol, timeframeSeconds(timeframe));
  if (!rows?.length) return null;
  return Array.from({ length: rows.length / ROW }, (_, index): Bar => ({
    time: rows[index * ROW] * 1000, open: rows[index * ROW + 1], high: rows[index * ROW + 2], low: rows[index * ROW + 3], close: rows[index * ROW + 4], volume: rows[index * ROW + 5],
  }));
}

// How many of the bars had closed by `until`.
function closedBy(bars: readonly Bar[], interval: number, until: number): number {
  let low = 0;
  let high = bars.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (bars[middle].time + interval <= until) low = middle + 1;
    else high = middle;
  }
  return low;
}

// One reading per timeframe the archive holds bars for at that time; none where it holds too few.
export function readBarsAt(symbol: string, series: ReadonlyMap<ChartTimeframe, readonly Bar[]>, until: number): CaseReading[] {
  const digits = symbolDigits(symbol);
  const price = (value: number) => Number(value.toFixed(digits));
  const readings: CaseReading[] = [];
  for (const [timeframe, bars] of series) {
    const interval = timeframeSeconds(timeframe) * 1000;
    const end = closedBy(bars, interval, until);
    const reading = readChart(bars.slice(Math.max(0, end - READ_BARS), end), interval);
    if (reading) readings.push({ timeframe, reading: readingText(reading, { price, time: formatChartTime }), features: readingFeatures(reading) });
  }
  return readings;
}

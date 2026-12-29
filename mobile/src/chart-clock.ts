import type { MeridianChart } from '@meridian/charts';
import { shiftTime, unshiftTime } from '@meridian/charts/core/time-offset';
import type { Timeframe } from '../../shared/protocol';
import { chartTimeOffset, cityOf, localZone, systemZone, type ChartTimeZone } from '../../src/lib/chart-time-zone';
import { feedTimeframes } from './chart-options';

const DAY_SECONDS = 86_400;

// The most bars the chart keeps, less a margin for its own paging.
const MAX_BARS = 19_000;

export const zoneLabel = (zone: ChartTimeZone): string => zone === localZone ? `This phone (${cityOf(systemZone())})` : cityOf(zone);

const isDaily = (timeframe: Timeframe): boolean => (feedTimeframes.find((period) => period.key === timeframe)?.seconds ?? 0) >= DAY_SECONDS;

const formats = new Map<string, Intl.DateTimeFormat>();

// A bar's time as the chart's axis prints it. Bars of a day or longer are trading days, so they are
// a date in no zone.
export function barTimeLabel(time: number, zone: ChartTimeZone, timeframe: Timeframe): string {
  const key = isDaily(timeframe) ? 'day' : zone;
  let format = formats.get(key);
  if (!format) {
    format = key === 'day'
      ? new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      : new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone === localZone ? undefined : zone });
    formats.set(key, format);
  }
  return format.format(time);
}

export const dayLabel = (time: number): string => barTimeLabel(time, localZone, 'D1');

// What a date field holds for `time`, and back. The field knows no zones, so its text is read as UTC
// and moved by the chart's.
export function fieldOf(time: number, zone: ChartTimeZone, timeframe: Timeframe): string {
  const offset = isDaily(timeframe) ? null : chartTimeOffset(zone, null);
  return new Date(offset ? shiftTime(time, offset) : time).toISOString().slice(0, isDaily(timeframe) ? 10 : 16);
}

export function timeOfField(value: string, zone: ChartTimeZone, timeframe: Timeframe): number | null {
  const shown = Date.parse(value.length === 10 ? `${value}T00:00Z` : `${value}Z`);
  const offset = isDaily(timeframe) ? null : chartTimeOffset(zone, null);
  return Number.isNaN(shown) ? null : offset ? unshiftTime(shown, offset) : shown;
}

// The shortest timeframe, from the one on the chart up, whose bars reach back to `time`.
export function timeframeReaching(time: number, now: number, from: Timeframe): Timeframe {
  const start = feedTimeframes.findIndex((period) => period.key === from);
  const candidates = feedTimeframes.slice(Math.max(0, start));
  return candidates.find((period) => (now - time) / 1000 / period.seconds <= MAX_BARS)?.key ?? candidates.at(-1)!.key;
}

// Loads history back to `time` and shows it. Resolves with the first bar there is when the market's
// history starts later than that, and null when it reached.
export async function showTime(chart: MeridianChart, time: number): Promise<number | null> {
  await chart.ready();
  const earliest = await chart.loadHistoryTo(time, 60);
  if (earliest === null) throw new Error('no prices could be loaded');
  chart.scrollToTime(Math.max(time, earliest));
  return earliest > time ? earliest : null;
}

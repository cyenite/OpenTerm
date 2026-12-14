import { timeframes, type Bar, type Timeframe } from './protocol';

export interface KlinePlan {
  interval: string;
  seconds: number;
  sourceSeconds: number;
  isAggregated: boolean;
}

// Every non-native period divides a day, so epoch-aligned buckets match the exchange's UTC sessions.
export function planKlines(timeframe: Timeframe, intervals: Partial<Record<Timeframe, string>>, venue: string): KlinePlan {
  const target = timeframes.find((period) => period.label === timeframe);
  if (!target) throw new RangeError('Unknown chart timeframe');
  const native = intervals[timeframe];
  if (native) return { interval: native, seconds: target.seconds, sourceSeconds: target.seconds, isAggregated: false };
  const source = timeframes.filter((period) => intervals[period.label] && period.seconds < target.seconds && target.seconds % period.seconds === 0 && period.seconds < 86400).at(-1);
  if (!source) throw new RangeError(`${venue} has no data for ${timeframe}`);
  return { interval: intervals[source.label]!, seconds: target.seconds, sourceSeconds: source.seconds, isAggregated: true };
}

export function aggregateBars(bars: readonly Bar[], seconds: number): Bar[] {
  const ordered = [...new Map(bars.map((bar) => [bar.time, bar])).values()].sort((left, right) => left.time - right.time);
  const result: Bar[] = [];
  for (const bar of ordered) {
    const time = Math.floor(bar.time / seconds) * seconds;
    const previous = result.at(-1);
    if (!previous || previous.time !== time) result.push({ ...bar, time });
    else result[result.length - 1] = { time, open: previous.open, high: Math.max(previous.high, bar.high), low: Math.min(previous.low, bar.low), close: bar.close, volume: previous.volume + bar.volume };
  }
  return result;
}

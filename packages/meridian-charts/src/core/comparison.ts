import type { Bar } from '../types';

// Another market's closes on this chart's bars: for each bar, its last close before that bar ended.
// Markets keep different hours, so one that is closed holds its price, and one that trades while this
// chart's is shut joins at the next bar. Nothing that ended after `until` is used, as in a replay.
export function alignCloses(bars: readonly Bar[], times: readonly number[], interval: number, until = Infinity): (number | null)[] {
  let at = -1;
  return times.map((time, index) => {
    // A month is shorter than its nominal interval in February, so the next bar's start ends it.
    const end = Math.min(time + interval, times[index + 1] ?? Infinity);
    while (at + 1 < bars.length && bars[at + 1].time < end && bars[at + 1].time + interval <= until) at++;
    return at < 0 ? null : bars[at].close;
  });
}

// The first value on screen, which both lines are counted from.
export function firstValue(values: readonly (number | null)[], from: number): number | null {
  for (let index = Math.max(0, from); index < values.length; index++) if (values[index]) return values[index];
  return null;
}

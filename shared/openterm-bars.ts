import type { FeedClient } from './feed-client';
import { feedPeriods } from './feed-chunks';
import { aggregateBars, planKlines, type KlinePlan } from './klines';
import type { Bar, Timeframe } from './protocol';

export type BarSource = Pick<FeedClient, 'bars' | 'latest'>;

const MAX_SOURCES = 20_000;
const intervals: Partial<Record<Timeframe, string>> = Object.fromEntries(feedPeriods.map((period) => [period.key, period.key]));

// Weeks and months are calendar periods; built from fixed-length buckets counted from 1970 they
// would start on Thursdays and last 30 days, so they wait until the feed publishes them.
export function openTermPlan(timeframe: Timeframe): KlinePlan {
  const plan = planKlines(timeframe, intervals, 'The OpenTerm Feed');
  if (plan.isAggregated && plan.seconds > 86_400) throw new RangeError(`The OpenTerm Feed has no data for ${timeframe}`);
  return plan;
}

// The `count` newest closed bars of a timeframe opening before `to` (epoch seconds), read from
// the feed and aggregated where it publishes no such period. An aggregated bucket that straddles
// `to` would be partial, so it is left out.
export async function feedBars(client: BarSource, name: string, timeframe: Timeframe, count: number, to?: number): Promise<Bar[]> {
  const plan = openTermPlan(timeframe);
  const ratio = Math.round(plan.seconds / plan.sourceSeconds);
  const before = to === undefined ? undefined : plan.isAggregated ? Math.floor(to / plan.seconds) * plan.seconds : to;
  const wanted = plan.isAggregated ? Math.min(MAX_SOURCES, (count + 1) * ratio) : count;
  const sources = await client.latest(name, plan.interval, wanted, before);
  return (plan.isAggregated ? aggregateBars(sources, plan.seconds) : sources).slice(-count);
}

// One bar from the minutes of a bucket, oldest first.
function combineMinutes(minutes: readonly Bar[], time: number): Bar {
  return {
    time,
    open: minutes[0].open,
    high: Math.max(...minutes.map((bar) => bar.high)),
    low: Math.min(...minutes.map((bar) => bar.low)),
    close: minutes.at(-1)!.close,
    volume: minutes.reduce((sum, bar) => sum + bar.volume, 0),
  };
}

// A timeframe's bar in progress, built from the closed minutes of its bucket and the live M1 bar
// each tick carries. Minutes added while it is being seeded are kept.
export class FormingBar {
  private offset = 0;
  private isSeeded = false;
  private readonly seconds: number;
  private readonly minutes = new Map<number, Bar>();

  constructor(private readonly timeframe: Timeframe) {
    this.seconds = openTermPlan(timeframe).seconds;
  }

  // Day bars open at the broker's own hour, which the latest closed bar shows.
  async seed(client: BarSource, name: string, now: number): Promise<Bar | undefined> {
    const [last] = await feedBars(client, name, this.timeframe, 1);
    if (last) this.offset = last.time % this.seconds;
    for (const minute of await client.bars(name, 'M1', this.bucketOf(now), now)) if (!this.minutes.has(minute.time)) this.minutes.set(minute.time, minute);
    this.isSeeded = true;
    return this.current();
  }

  add(minute: Bar): Bar | undefined {
    this.minutes.set(minute.time, minute);
    return this.current();
  }

  private bucketOf(time: number): number {
    return Math.floor((time - this.offset) / this.seconds) * this.seconds + this.offset;
  }

  private current(): Bar | undefined {
    if (!this.isSeeded || !this.minutes.size) return undefined;
    const bucket = this.bucketOf(Math.max(...this.minutes.keys()));
    for (const time of this.minutes.keys()) if (time < bucket) this.minutes.delete(time);
    return combineMinutes([...this.minutes.values()].sort((left, right) => left.time - right.time), bucket);
  }
}

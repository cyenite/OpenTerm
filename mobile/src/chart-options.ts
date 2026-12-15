import type { PriceStyle } from '@meridian/charts';
import { openTermPlan } from '../../shared/openterm-bars';
import { timeframes, type Timeframe } from '../../shared/protocol';
import type { IconName } from './components/Icon';

// The chart types the style sheet offers, in its order.
export const priceStyles: readonly { key: PriceStyle; label: string; icon: IconName }[] = [
  { key: 'candles', label: 'Candles', icon: 'candles' },
  { key: 'hollow', label: 'Hollow candles', icon: 'hollow' },
  { key: 'heikinashi', label: 'Heikin Ashi', icon: 'candles' },
  { key: 'bars', label: 'Bars', icon: 'bars' },
  { key: 'line', label: 'Line', icon: 'line' },
  { key: 'area', label: 'Area', icon: 'area' },
  { key: 'baseline', label: 'Baseline', icon: 'baseline' },
];

function isOnFeed(timeframe: Timeframe): boolean {
  try {
    openTermPlan(timeframe);
    return true;
  } catch {
    return false;
  }
}

function shortLabel(seconds: number): string {
  if (seconds < 3600) return `${seconds / 60}m`;
  if (seconds < 86_400) return `${seconds / 3600}H`;
  if (seconds === 86_400) return 'D';
  return seconds === 604_800 ? 'W' : 'M';
}

function unitOf(seconds: number): TimeframeUnit {
  if (seconds < 3600) return 'minutes';
  return seconds < 86_400 ? 'hours' : 'days';
}

export const timeframeUnits = [
  { key: 'minutes', label: 'Minutes' },
  { key: 'hours', label: 'Hours' },
  { key: 'days', label: 'Days and weeks' },
] as const;

export type TimeframeUnit = (typeof timeframeUnits)[number]['key'];

export interface FeedTimeframe {
  readonly key: Timeframe;
  readonly unit: TimeframeUnit;
  readonly label: string;
  readonly seconds: number;
}

// Every timeframe the feed can serve, shortest first, as the timeframe picker lists them.
export const feedTimeframes: readonly FeedTimeframe[] = timeframes.filter((period) => isOnFeed(period.label)).map((period) => ({ key: period.label, unit: unitOf(period.seconds), label: shortLabel(period.seconds), seconds: period.seconds }));

// The timeframes the strip under the chart starts with, before any are pinned or unpinned.
export const stripTimeframes = timeframes.filter((period) => period.isOnToolbar && isOnFeed(period.label)).map((period) => period.label);

export const timeframeLabel = (timeframe: Timeframe): string => feedTimeframes.find((period) => period.key === timeframe)?.label ?? timeframe;

export const chartLayouts = [
  { key: 'single', label: 'One', count: 1 },
  { key: 'split', label: 'Two', count: 2 },
  { key: 'quad', label: 'Four', count: 4 },
] as const;

export type ChartLayout = (typeof chartLayouts)[number]['key'];

export const scaleModes = [
  { key: 'normal', label: 'Regular' },
  { key: 'log', label: 'Log' },
  { key: 'percent', label: 'Percent' },
] as const;

export type PhoneScaleMode = (typeof scaleModes)[number]['key'];

// The chart settings the phone offers, in the order the settings list shows them.
export const chartToggles = [
  { key: 'isGridShown', label: 'Grid lines' },
  { key: 'isCountdownShown', label: 'Countdown to bar close' },
  { key: 'isLastPriceLineShown', label: 'Last price line' },
  { key: 'isStudyValuesShown', label: 'Indicator values' },
  { key: 'isScaleInverted', label: 'Invert price scale' },
] as const;

export type ChartToggle = (typeof chartToggles)[number]['key'];

export interface ChartLook extends Readonly<Record<ChartToggle, boolean>> {
  readonly scaleMode: PhoneScaleMode;
}

export const defaultChartLook: ChartLook = { isGridShown: true, isCountdownShown: true, isLastPriceLineShown: true, isStudyValuesShown: true, isScaleInverted: false, scaleMode: 'normal' };

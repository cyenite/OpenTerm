import type { PriceStyle } from '@meridian/charts';
import { openTermPlan } from '../../shared/openterm-bars';
import { timeframes, type Timeframe } from '../../shared/protocol';
import type { IconName } from './components/Icon';

// The chart types the style sheet offers, in its order.
export const priceStyles: readonly { key: PriceStyle; label: string; icon: IconName; family: StyleFamily }[] = [
  { key: 'candles', label: 'Candles', icon: 'candles', family: 'candles' },
  { key: 'hollow', label: 'Hollow candles', icon: 'hollow', family: 'candles' },
  { key: 'heikinashi', label: 'Heikin Ashi', icon: 'heikin', family: 'candles' },
  { key: 'bars', label: 'Bars', icon: 'bars', family: 'lines' },
  { key: 'line', label: 'Line', icon: 'line', family: 'lines' },
  { key: 'baseline', label: 'Baseline', icon: 'baseline', family: 'lines' },
  { key: 'area', label: 'Area', icon: 'area', family: 'lines' },
];

export const styleFamilies = [
  { key: 'candles', label: 'Candles' },
  { key: 'lines', label: 'Bars and lines' },
] as const;

export type StyleFamily = (typeof styleFamilies)[number]['key'];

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

function longLabel(seconds: number): string {
  const [count, unit] = seconds < 3600 ? [seconds / 60, 'minute'] : seconds < 86_400 ? [seconds / 3600, 'hour'] : seconds === 86_400 ? [1, 'day'] : seconds === 604_800 ? [1, 'week'] : [1, 'month'];
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

function unitOf(seconds: number): TimeframeUnit {
  if (seconds < 3600) return 'minutes';
  return seconds < 86_400 ? 'hours' : 'days';
}

export const timeframeUnits = [
  { key: 'minutes', label: 'Minutes' },
  { key: 'hours', label: 'Hours' },
  { key: 'days', label: 'Days' },
] as const;

export type TimeframeUnit = (typeof timeframeUnits)[number]['key'];

export interface FeedTimeframe {
  readonly key: Timeframe;
  readonly unit: TimeframeUnit;
  readonly label: string;
  readonly title: string;
  readonly seconds: number;
}

// Every timeframe the feed can serve, shortest first, as the timeframe picker lists them.
export const feedTimeframes: readonly FeedTimeframe[] = timeframes.filter((period) => isOnFeed(period.label)).map((period) => ({ key: period.label, unit: unitOf(period.seconds), label: shortLabel(period.seconds), title: longLabel(period.seconds), seconds: period.seconds }));

// The timeframes the strip under the chart starts with, before any are pinned or unpinned.
export const stripTimeframes = timeframes.filter((period) => period.isOnToolbar && isOnFeed(period.label)).map((period) => period.label);

export const timeframeLabel = (timeframe: Timeframe): string => feedTimeframes.find((period) => period.key === timeframe)?.label ?? timeframe;

export const chartLayouts = [
  { key: 'single', label: 'Single', rows: 1, columns: 1 },
  { key: 'across', label: '2 across', rows: 1, columns: 2 },
  { key: 'split', label: '2 stacked', rows: 2, columns: 1 },
  { key: 'quad', label: 'Grid 2×2', rows: 2, columns: 2 },
  { key: 'stack', label: '3 stacked', rows: 3, columns: 1 },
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
  { key: 'isVolumeShown', label: 'Volume' },
  { key: 'isGridShown', label: 'Grid lines' },
  { key: 'isCountdownShown', label: 'Countdown to bar close' },
  { key: 'isLastPriceLineShown', label: 'Last price line' },
  { key: 'isStudyTitleShown', label: 'Indicator names' },
  { key: 'isStudyValuesShown', label: 'Indicator values' },
  { key: 'isScaleInverted', label: 'Invert price scale' },
] as const;

export type ChartToggle = (typeof chartToggles)[number]['key'];

export interface ChartLook extends Readonly<Record<ChartToggle, boolean>> {
  readonly scaleMode: PhoneScaleMode;
}

export const defaultChartLook: ChartLook = { isGridShown: true, isVolumeShown: false, isCountdownShown: true, isLastPriceLineShown: true, isStudyTitleShown: true, isStudyValuesShown: true, isScaleInverted: false, scaleMode: 'normal' };

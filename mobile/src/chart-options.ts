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
  return 'D';
}

// The toolbar timeframes the feed can serve, as the strip under the chart header shows them.
export const stripTimeframes = timeframes.filter((period) => period.isOnToolbar && isOnFeed(period.label)).map((period) => ({ key: period.label, label: shortLabel(period.seconds) }));

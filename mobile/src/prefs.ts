import type { HoldAction, InputValue, PriceStyle } from '@meridian/charts';
import { candlePalettes, skins, type CandlePalette, type SkinKey } from '../../src/lib/look';
import { Store } from '../../src/lib/store';
import type { Timeframe } from '../../shared/protocol';
import { chartLayouts, chartToggles, defaultChartLook, feedTimeframes, priceStyles, scaleModes, stripTimeframes, type ChartLayout, type ChartLook } from './chart-options';

export interface SavedIndicator {
  readonly type: string;
  readonly inputs: Record<string, InputValue>;
}

export type ThemeChoice = SkinKey | 'system';

export interface Prefs {
  readonly up: CandlePalette;
  readonly skin: ThemeChoice;
  readonly symbol: string;
  readonly layout: ChartLayout;
  readonly chartLook: ChartLook;
  readonly timeframe: Timeframe;
  readonly holdAction: HoldAction;
  readonly priceStyle: PriceStyle;
  readonly pinnedFrames: readonly Timeframe[];
  readonly indicators: readonly SavedIndicator[];
  readonly hasSeenWelcome: boolean;
  // The desktop workspace whose drawings the chart shows.
  readonly workspaceId: string | null;
}

const KEY = 'openterm-charts.prefs';

export const defaultPrefs: Prefs = {
  up: 'green',
  skin: 'dark',
  symbol: 'XAUUSD',
  layout: 'single',
  chartLook: defaultChartLook,
  timeframe: 'M15',
  holdAction: 'crosshair',
  priceStyle: 'candles',
  pinnedFrames: stripTimeframes,
  indicators: [{ type: 'ema', inputs: { length: 21 } }, { type: 'ema', inputs: { length: 50 } }],
  hasSeenWelcome: false,
  workspaceId: null,
};

// Anything missing or of the wrong kind in what was saved takes its default.
function restore(value: unknown): Prefs {
  if (!value || typeof value !== 'object') return defaultPrefs;
  const raw = value as Partial<Record<keyof Prefs, unknown>>;
  const isStrings = (list: unknown): list is string[] => Array.isArray(list) && list.every((item) => typeof item === 'string');
  const isIndicators = (list: unknown): list is SavedIndicator[] => Array.isArray(list) && list.every((item) => item && typeof item === 'object' && typeof (item as SavedIndicator).type === 'string' && typeof (item as SavedIndicator).inputs === 'object');
  const pinned = isStrings(raw.pinnedFrames) && raw.pinnedFrames.length ? raw.pinnedFrames : null;
  const look = raw.chartLook && typeof raw.chartLook === 'object' ? raw.chartLook as Partial<Record<keyof ChartLook, unknown>> : {};
  return {
    up: candlePalettes.some((palette) => palette.key === raw.up) ? raw.up as CandlePalette : defaultPrefs.up,
    skin: raw.skin === 'system' || skins.some((skin) => skin.key === raw.skin) ? raw.skin as ThemeChoice : defaultPrefs.skin,
    symbol: typeof raw.symbol === 'string' && raw.symbol ? raw.symbol : defaultPrefs.symbol,
    layout: chartLayouts.some((layout) => layout.key === raw.layout) ? raw.layout as ChartLayout : defaultPrefs.layout,
    chartLook: {
      ...Object.fromEntries(chartToggles.map(({ key }) => [key, typeof look[key] === 'boolean' ? look[key] : defaultChartLook[key]])) as Omit<ChartLook, 'scaleMode'>,
      scaleMode: scaleModes.some((mode) => mode.key === look.scaleMode) ? look.scaleMode as ChartLook['scaleMode'] : defaultChartLook.scaleMode,
    },
    timeframe: feedTimeframes.some((period) => period.key === raw.timeframe) ? raw.timeframe as Timeframe : defaultPrefs.timeframe,
    holdAction: raw.holdAction === 'line' ? 'line' : defaultPrefs.holdAction,
    priceStyle: priceStyles.some((style) => style.key === raw.priceStyle) ? raw.priceStyle as PriceStyle : defaultPrefs.priceStyle,
    pinnedFrames: pinned ? feedTimeframes.filter((period) => pinned.includes(period.key)).map((period) => period.key) : defaultPrefs.pinnedFrames,
    indicators: isIndicators(raw.indicators) ? raw.indicators : defaultPrefs.indicators,
    hasSeenWelcome: raw.hasSeenWelcome === true,
    workspaceId: typeof raw.workspaceId === 'string' ? raw.workspaceId : null,
  };
}

function load(): Prefs {
  try {
    return restore(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return defaultPrefs;
  }
}

export const prefs = new Store<Prefs>(load());

prefs.subscribe(() => localStorage.setItem(KEY, JSON.stringify(prefs.get())));

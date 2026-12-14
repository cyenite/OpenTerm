import type { InputValue, PriceStyle } from '@meridian/charts';
import { candlePalettes, skins, type CandlePalette, type SkinKey } from '../../src/lib/look';
import { Store } from '../../src/lib/store';
import type { Timeframe } from '../../shared/protocol';
import { priceStyles, stripTimeframes } from './chart-options';
import { starterNames } from './markets';

export interface SavedIndicator {
  readonly type: string;
  readonly inputs: Record<string, InputValue>;
}

export type ThemeChoice = SkinKey | 'system';

export interface Prefs {
  readonly up: CandlePalette;
  readonly skin: ThemeChoice;
  readonly symbol: string;
  readonly timeframe: Timeframe;
  readonly priceStyle: PriceStyle;
  readonly watchlist: readonly string[];
  readonly indicators: readonly SavedIndicator[];
  readonly hasSeenWelcome: boolean;
}

const KEY = 'openterm-charts.prefs';

export const defaultPrefs: Prefs = {
  up: 'green',
  skin: 'dark',
  symbol: 'XAUUSD',
  timeframe: 'M15',
  priceStyle: 'candles',
  watchlist: starterNames,
  indicators: [{ type: 'ema', inputs: { length: 21 } }, { type: 'ema', inputs: { length: 50 } }],
  hasSeenWelcome: false,
};

// Anything missing or of the wrong kind in what was saved takes its default.
function restore(value: unknown): Prefs {
  if (!value || typeof value !== 'object') return defaultPrefs;
  const raw = value as Partial<Record<keyof Prefs, unknown>>;
  const isStrings = (list: unknown): list is string[] => Array.isArray(list) && list.every((item) => typeof item === 'string');
  const isIndicators = (list: unknown): list is SavedIndicator[] => Array.isArray(list) && list.every((item) => item && typeof item === 'object' && typeof (item as SavedIndicator).type === 'string' && typeof (item as SavedIndicator).inputs === 'object');
  return {
    up: candlePalettes.some((palette) => palette.key === raw.up) ? raw.up as CandlePalette : defaultPrefs.up,
    skin: raw.skin === 'system' || skins.some((skin) => skin.key === raw.skin) ? raw.skin as ThemeChoice : defaultPrefs.skin,
    symbol: typeof raw.symbol === 'string' && raw.symbol ? raw.symbol : defaultPrefs.symbol,
    timeframe: stripTimeframes.some((period) => period.key === raw.timeframe) ? raw.timeframe as Timeframe : defaultPrefs.timeframe,
    priceStyle: priceStyles.some((style) => style.key === raw.priceStyle) ? raw.priceStyle as PriceStyle : defaultPrefs.priceStyle,
    watchlist: isStrings(raw.watchlist) ? raw.watchlist : defaultPrefs.watchlist,
    indicators: isIndicators(raw.indicators) ? raw.indicators : defaultPrefs.indicators,
    hasSeenWelcome: raw.hasSeenWelcome === true,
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

import type { MeridianChart } from '@meridian/charts';
import { presetName } from '../../src/lib/presets';
import { prefs, type IndicatorSet, type SavedIndicator } from './prefs';

type IndicatorChart = Pick<MeridianChart, 'indicators' | 'addIndicator' | 'toggleIndicator' | 'removeAllStudies'>;

export const indicatorsOn = (chart: Pick<IndicatorChart, 'indicators'>): SavedIndicator[] =>
  chart.indicators().map(({ type, inputs, isVisible }) => ({ type, inputs, ...(isVisible ? {} : { isHidden: true }) }));

// Returns how many could not be added: a community script removed from this phone since.
export function showIndicators(chart: IndicatorChart, indicators: readonly SavedIndicator[]): number {
  return indicators.filter(({ type, inputs, isHidden }) => {
    const added = chart.addIndicator(type, inputs);
    if (added && isHidden) chart.toggleIndicator(added.id);
    return !added;
  }).length;
}

export function applyIndicatorSet(chart: IndicatorChart, set: IndicatorSet): number {
  chart.removeAllStudies();
  return showIndicators(chart, set.indicators);
}

// Saving under a name already used replaces that set.
export function withIndicatorSet(sets: readonly IndicatorSet[], id: string, rawName: string, indicators: readonly SavedIndicator[]): readonly IndicatorSet[] {
  const name = presetName(rawName);
  const known = sets.find((set) => set.name.toLowerCase() === name.toLowerCase());
  if (known) return sets.map((set) => set === known ? { ...known, name, indicators } : set);
  return [...sets, { id, name, indicators }];
}

export const saveIndicatorSet = (name: string, indicators: readonly SavedIndicator[]): void =>
  prefs.set(({ indicatorSets }) => ({ indicatorSets: withIndicatorSet(indicatorSets, crypto.randomUUID(), name, indicators) }));

export const removeIndicatorSet = (id: string): void => prefs.set(({ indicatorSets }) => ({ indicatorSets: indicatorSets.filter((set) => set.id !== id) }));

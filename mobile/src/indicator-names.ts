import { indicatorCatalogue, type MeridianIndicator } from '@meridian/charts';
import type { PineScript } from '../../src/lib/pine/pine-record';
import { pineStudyType } from '../../src/lib/pine/pine-script';
import { isCommunityType } from './community';

// Community scripts register as studies too; they are listed apart, from the phone's own store.
export const catalogue = indicatorCatalogue().filter((study) => !isCommunityType(study.type)).sort((left, right) => left.title.localeCompare(right.title));

// "EMA 21": the short name and the numbers it was set up with, so two of a kind can be told apart.
// A community script's inputs run long, so it shows its name only.
export function labelOf(indicator: MeridianIndicator, scripts: readonly PineScript[]): string {
  if (isCommunityType(indicator.type)) return scriptOf(indicator, scripts)?.shortName || indicator.title;
  const name = catalogue.find((study) => study.type === indicator.type)?.shortTitle ?? indicator.title;
  return [name, ...Object.values(indicator.inputs).filter((value) => typeof value === 'number')].join(' ');
}

// A community script says who published it, or what of it the chart cannot draw yet.
export function captionOf(indicator: MeridianIndicator, scripts: readonly PineScript[], notes: Readonly<Record<string, string>>): string {
  const origin = scriptOf(indicator, scripts)?.origin;
  if (!origin) return indicator.title;
  return notes[indicator.type] ?? (origin.kind === 'tradingview' && origin.author ? `Community, by ${origin.author}` : 'Community');
}

function scriptOf(indicator: MeridianIndicator, scripts: readonly PineScript[]): PineScript | undefined {
  return scripts.find((script) => pineStudyType(script.id) === indicator.type);
}

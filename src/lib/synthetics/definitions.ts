import { feedSymbol, isSyntheticSymbol, qualifiedSymbol, type FeedSymbol } from '../../../shared/feeds';
import { formulaSymbols, parseFormula } from '../../../shared/formula';
import { builtInSynthetics, restoreSynthetics, type SyntheticDefinition } from '../../../shared/synthetics';
import { log } from '../session';
import { Store } from '../store';

const STORAGE_KEY = 'openterm.synthetics.v1';

function load(): SyntheticDefinition[] {
  try {
    return restoreSynthetics(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

// The user's own synthetic symbols. The built-in ones are in shared/synthetic-catalogue.ts.
export const customSynthetics = new Store<{ definitions: readonly SyntheticDefinition[] }>({ definitions: load() });

export const syntheticSymbol = (name: string) => qualifiedSymbol('synthetic', name);

export function definitionOf(symbol: string): SyntheticDefinition | null {
  if (!isSyntheticSymbol(symbol)) return null;
  const name = feedSymbol(symbol);
  return builtInSynthetics.find((item) => item.name === name) ?? customSynthetics.get().definitions.find((item) => item.name === name) ?? null;
}

export function saveSynthetic(definition: SyntheticDefinition): void {
  customSynthetics.set(({ definitions }) => ({
    definitions: definitions.some((item) => item.name === definition.name) ? definitions.map((item) => item.name === definition.name ? definition : item) : [...definitions, definition],
  }));
}

export function removeSynthetics(names: readonly string[]): void {
  customSynthetics.set(({ definitions }) => ({ definitions: definitions.filter((item) => !names.includes(item.name)) }));
}

// The user's synthetics whose formula names this one.
export function dependentsOf(name: string): string[] {
  return customSynthetics.get().definitions.filter((item) => item.name !== name && formulaSymbols(parseFormula(item.formula)).some((symbol) => symbol === name || symbol === syntheticSymbol(name))).map((item) => item.name);
}

// Both kinds as data feed markets, which is how search, watchlists and charts list them.
export function syntheticMarkets(definitions: readonly SyntheticDefinition[]): Record<string, FeedSymbol> {
  const market = ({ name, digits, description, formula }: SyntheticDefinition, group: string): [string, FeedSymbol] => [syntheticSymbol(name), { digits, name: syntheticSymbol(name), path: `Synthetics\\${group}\\${name}`, description: description || formula }];
  return Object.fromEntries([...builtInSynthetics.map((item) => market(item, item.group)), ...definitions.map((item) => market(item, 'Custom'))]);
}

export function startSyntheticDefinitions(): void {
  customSynthetics.subscribe(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customSynthetics.get().definitions));
    } catch (error) {
      log(`Synthetic symbols could not be saved: ${(error as Error).message}`, 'Synthetic');
    }
  });
}

import { formulaSymbols, parseFormula } from '../../../shared/formula';
import { restoreSynthetics, type SyntheticDefinition } from '../../../shared/synthetics';
import { log } from '../session';
import { Store } from '../store';
import { findSynthetic, syntheticSymbol } from './markets';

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

export const definitionOf = (symbol: string): SyntheticDefinition | null => findSynthetic(symbol, customSynthetics.get().definitions);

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

export function startSyntheticDefinitions(): void {
  customSynthetics.subscribe(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customSynthetics.get().definitions));
    } catch (error) {
      log(`Synthetic symbols could not be saved: ${(error as Error).message}`, 'Synthetic');
    }
  });
}

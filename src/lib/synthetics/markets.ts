import { feedSymbol, isSyntheticSymbol, qualifiedSymbol, type FeedSymbol } from '../../../shared/feeds';
import { builtInSynthetics, type SyntheticDefinition } from '../../../shared/synthetics';

export const syntheticSymbol = (name: string) => qualifiedSymbol('synthetic', name);

export function findSynthetic(symbol: string, definitions: readonly SyntheticDefinition[]): SyntheticDefinition | null {
  if (!isSyntheticSymbol(symbol)) return null;
  const name = feedSymbol(symbol);
  return builtInSynthetics.find((item) => item.name === name) ?? definitions.find((item) => item.name === name) ?? null;
}

export const removedMessage = (symbol: string) => `${feedSymbol(symbol)} is no longer one of your synthetic symbols.`;

// Both kinds as data feed markets, which is how search, watchlists and charts list them.
export function syntheticMarkets(definitions: readonly SyntheticDefinition[]): Record<string, FeedSymbol> {
  const market = ({ name, digits, description, formula }: SyntheticDefinition, group: string): [string, FeedSymbol] => [syntheticSymbol(name), { digits, name: syntheticSymbol(name), path: `Synthetics\\${group}\\${name}`, description: description || formula }];
  return Object.fromEntries([...builtInSynthetics.map((item) => market(item, item.group)), ...definitions.map((item) => market(item, 'Custom'))]);
}

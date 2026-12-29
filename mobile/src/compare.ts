import { prefs } from './prefs';

export interface ComparedMarket {
  readonly color: string;
  readonly symbol: string;
}

// Told apart from each other, from the candles and from the orange of the starting averages.
export const compareColors = ['#22B8CF', '#E64980', '#845EF7', '#94C11F'] as const;

export function withCompared(compared: readonly ComparedMarket[], symbol: string): readonly ComparedMarket[] {
  if (compared.some((market) => market.symbol === symbol)) return compared.filter((market) => market.symbol !== symbol);
  const color = compareColors.find((candidate) => compared.every((market) => market.color !== candidate));
  return color ? [...compared, { color, symbol }] : compared;
}

export const toggleCompared = (symbol: string): void => prefs.set(({ compared }) => ({ compared: withCompared(compared, symbol) }));

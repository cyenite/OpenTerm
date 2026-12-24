// The synthetic symbols OpenTerm ships. Kept free of imports: symbol matching reads the names.

export interface SyntheticDefinition {
  readonly name: string;
  readonly digits: number;
  readonly formula: string;
  readonly description: string;
}

export interface BuiltInSynthetic extends SyntheticDefinition {
  readonly group: string;
}

// Closes of 2 January 2025, the day the equal-weight indexes stand at 100. `isQuotedInUsd` tells
// EURUSD (dollars per euro) from USDJPY (yen per dollar).
const majors = [
  { currency: 'EUR', pair: 'EURUSD', base: 1.02584, isQuotedInUsd: true, title: 'Euro' },
  { currency: 'GBP', pair: 'GBPUSD', base: 1.23722, isQuotedInUsd: true, title: 'British Pound' },
  { currency: 'JPY', pair: 'USDJPY', base: 157.479, isQuotedInUsd: false, title: 'Japanese Yen' },
  { currency: 'CHF', pair: 'USDCHF', base: 0.91223, isQuotedInUsd: false, title: 'Swiss Franc' },
  { currency: 'CAD', pair: 'USDCAD', base: 1.4392, isQuotedInUsd: false, title: 'Canadian Dollar' },
  { currency: 'AUD', pair: 'AUDUSD', base: 0.62033, isQuotedInUsd: true, title: 'Australian Dollar' },
  { currency: 'NZD', pair: 'NZDUSD', base: 0.55943, isQuotedInUsd: true, title: 'New Zealand Dollar' },
] as const;

type MajorCurrency = (typeof majors)[number]['currency'];

const OTHERS = 7;

// A currency's geometric mean against the seven other majors. Written over the dollar pairs, its own
// pair counts once in full and each other pair by a seventh.
function equalWeightIndex(currency: MajorCurrency): BuiltInSynthetic {
  const terms = majors.map((major) => {
    const isOwn = major.currency === currency;
    const isPositive = major.isQuotedInUsd === isOwn;
    return { ...major, exponent: (isPositive ? 1 : -1) / (isOwn ? 1 : OTHERS), text: isOwn ? isPositive ? major.pair : `${major.pair}^-1` : `${major.pair}^(${isPositive ? '' : '-'}1/${OTHERS})` };
  });
  const scale = 100 / terms.reduce((product, term) => product * term.base ** term.exponent, 1);
  return {
    name: `${currency}X`,
    digits: 3,
    group: 'Currency indexes',
    formula: [scale.toPrecision(10), ...terms.map((term) => term.text)].join(' * '),
    description: `${majors.find((major) => major.currency === currency)!.title} Index, equal weight`,
  };
}

const index = (name: string, description: string, formula: string): BuiltInSynthetic => ({ name, digits: 3, formula, description, group: 'Currency indexes' });

const ratio = (name: string, digits: number, description: string, formula: string): BuiltInSynthetic => ({ name, digits, formula, description, group: 'Ratios and spreads' });

// Order here is the order they are listed in. The euro index is the published one (EURUSD, EURGBP,
// EURJPY, EURCHF, EURSEK) written over dollar pairs, which more brokers offer: EURGBP is EURUSD / GBPUSD,
// and the five euro weights add up to 1.
export const builtInSynthetics: readonly BuiltInSynthetic[] = [
  index('DXY', 'US Dollar Index', '50.14348112 * EURUSD^-0.576 * USDJPY^0.136 * GBPUSD^-0.119 * USDCAD^0.091 * USDSEK^0.042 * USDCHF^0.036'),
  index('EURX', 'Euro Index', '34.38805726 * EURUSD * GBPUSD^-0.3056 * USDJPY^0.1891 * USDCHF^0.1113 * USDSEK^0.0785'),
  ...majors.filter((major) => major.currency !== 'EUR').map((major) => equalWeightIndex(major.currency)),
  ratio('XAUXAG', 3, 'Gold / Silver ratio', 'XAUUSD / XAGUSD'),
  ratio('XAUOIL', 3, 'Gold / WTI Oil ratio', 'XAUUSD / USOIL'),
  ratio('BRENTWTI', 3, 'Brent minus WTI spread', 'UKOIL - USOIL'),
  ratio('NQES', 4, 'Nasdaq 100 / S&P 500 ratio', 'NAS100 / US500'),
  ratio('SPXXAU', 4, 'S&P 500 priced in gold', 'US500 / XAUUSD'),
  ratio('ETHBTC', 5, 'Ethereum / Bitcoin ratio', 'ETHUSD / BTCUSD'),
  ratio('BTCXAU', 3, 'Bitcoin priced in gold', 'BTCUSD / XAUUSD'),
];

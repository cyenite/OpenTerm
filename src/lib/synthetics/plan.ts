import { feedOf, feedSymbol, isBrokerSymbol, isSyntheticSymbol, qualifiedSymbol } from '../../../shared/feeds';
import { FormulaError, formulaSymbols, type FormulaNode } from '../../../shared/formula';
import { matchSymbol } from '../../../shared/symbol-match';
import { builtInSynthetics, expandSynthetic, MAX_COMPONENTS, type ExpandedFormula, type FormulaReference, type SyntheticDefinition } from '../../../shared/synthetics';

// What the connected sources offer right now. `brokerNames` and `openTermNames` are matched against
// repeatedly, so a new array means a new list.
export interface SyntheticSources {
  readonly profileId: string | null;
  // An account is signing in, so its symbols are not known yet.
  readonly isBrokerPending: boolean;
  readonly isFeedLoaded: boolean;
  readonly feedError: string | null;
  readonly brokerOffsetSeconds: number | null;
  readonly brokerNames: readonly string[];
  readonly openTermNames: readonly string[];
  readonly feedNames: ReadonlySet<string>;
  readonly definitions: readonly SyntheticDefinition[];
}

export interface ReadyPlan {
  readonly state: 'ready';
  // Changes when the same symbol would now be worked out from other prices.
  readonly key: string;
  readonly node: FormulaNode;
  readonly symbols: readonly string[];
  // Bars carry the broker's own clock.
  readonly isBrokerClock: boolean;
}

export interface FailedPlan {
  readonly state: 'failed';
  // Where in the formula the mistake is; null when the formula is sound and only its prices are missing.
  readonly at: number | null;
  readonly message: string;
}

export type SyntheticPlan = ReadyPlan | FailedPlan | { readonly state: 'pending' };

// The places a plain name such as EURUSD is looked for, in order. One synthetic uses one of them for
// all its plain names: two sources' bars can keep different clocks and sessions.
const plainSources = [
  { label: 'your broker', namesOf: (sources: SyntheticSources) => sources.brokerNames, symbolOf: (name: string) => name },
  { label: 'the OpenTerm Feed', namesOf: (sources: SyntheticSources) => sources.openTermNames, symbolOf: (name: string) => qualifiedSymbol('openterm', name) },
] as const;

type PlainSource = (typeof plainSources)[number];

const failed = (message: string, at: number | null = null): FailedPlan => ({ state: 'failed', at, message });

function referenceOf(name: string, isBuiltIn: boolean, source: PlainSource, sources: SyntheticSources): FormulaReference {
  const synthetic = (list: readonly SyntheticDefinition[], bare: string): FormulaReference => {
    const found = list.find((item) => item.name === bare.toUpperCase());
    return found ? { synthetic: found } : null;
  };
  if (isSyntheticSymbol(name)) return synthetic(builtInSynthetics, feedSymbol(name)) ?? synthetic(sources.definitions, feedSymbol(name));
  if (feedOf(name) !== 'broker') return sources.feedNames.has(name) ? { market: name } : null;
  // A shipped formula always means the market, whatever the user has called their own symbols.
  const own = isBuiltIn ? null : synthetic(sources.definitions, name);
  if (own) return own;
  const market = matchSymbol(name, source.namesOf(sources));
  return market ? { market: source.symbolOf(market) } : synthetic(builtInSynthetics, name);
}

const listed = (names: readonly string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

function missingMessage(attempts: readonly { readonly source: PlainSource; readonly expanded: ExpandedFormula }[], sources: SyntheticSources): string {
  const everywhere = attempts[0].expanded.missing.filter((name) => attempts.every(({ expanded }) => expanded.missing.includes(name)));
  const unreached = sources.feedError ? ' The data feeds could not be reached.' : '';
  if (everywhere.length) {
    const places = attempts.filter(({ source }) => source.namesOf(sources).length).map(({ source }) => source.label);
    return `${listed(everywhere)} ${everywhere.length > 1 ? 'are' : 'is'} not offered by ${places.length ? places.join(' or ') : 'any connected source'}.${unreached}`;
  }
  return `No single source offers every symbol: ${attempts.map(({ source, expanded }) => `${source.label} has no ${listed(expanded.missing)}`).join(', and ')}.`;
}

// Works out where a synthetic's prices come from: which symbols, on which source.
export function planSynthetic(definition: SyntheticDefinition, sources: SyntheticSources): SyntheticPlan {
  if (sources.isBrokerPending) return { state: 'pending' };
  try {
    const attempts = plainSources.map((source) => ({ source, expanded: expandSynthetic(definition, (name, isBuiltIn) => referenceOf(name, isBuiltIn, source, sources)) }));
    const chosen = attempts.find(({ expanded }) => !expanded.missing.length);
    if (!chosen) return sources.isFeedLoaded || sources.feedError ? failed(missingMessage(attempts, sources)) : { state: 'pending' };
    const { node } = chosen.expanded;
    const symbols = formulaSymbols(node);
    if (!symbols.length) return failed('Use at least one symbol, for example XAUUSD / XAGUSD.', 0);
    if (symbols.length > MAX_COMPONENTS) return failed(`This uses ${symbols.length} symbols. The most one formula can use is ${MAX_COMPONENTS}.`, 0);
    const isBrokerClock = symbols.some(isBrokerSymbol);
    if (isBrokerClock && !symbols.every(isBrokerSymbol) && sources.brokerOffsetSeconds !== 0) {
      return failed('Your broker\'s bars use its own clock, so its symbols cannot be mixed with a data feed\'s. Take every symbol from one source.');
    }
    return { state: 'ready', node, symbols, isBrokerClock, key: JSON.stringify([isBrokerClock ? sources.profileId : null, node]) };
  } catch (error) {
    if (error instanceof FormulaError) return failed(error.message, error.at);
    throw error;
  }
}

// The plan for a definition being written, worked out as if it were saved already: otherwise a new
// symbol that uses its own name would only look like a missing one.
export function planDraft(definition: SyntheticDefinition, sources: SyntheticSources): SyntheticPlan {
  return planSynthetic(definition, { ...sources, definitions: [...sources.definitions.filter((item) => item.name !== definition.name), definition] });
}

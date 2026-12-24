import { feedOf, feedSymbol, isBrokerSymbol, isSyntheticSymbol } from '../../../shared/feeds';
import { feedSymbols, loadFeedSymbols } from '../feed-symbols';
import { session, signingIn } from '../session';
import { Store } from '../store';
import { customSynthetics, definitionOf } from './definitions';
import { planSynthetic, type ReadyPlan, type SyntheticPlan, type SyntheticSources } from './plan';

type SymbolRecord = Readonly<Record<string, unknown>>;

const nameLists = new WeakMap<SymbolRecord, readonly string[]>();
const openTermLists = new WeakMap<SymbolRecord, readonly string[]>();
const feedSets = new WeakMap<SymbolRecord, ReadonlySet<string>>();

function once<T>(cache: WeakMap<SymbolRecord, T>, key: SymbolRecord, build: () => T): T {
  const found = cache.get(key) ?? build();
  cache.set(key, found);
  return found;
}

// The account that is about to list its symbols: saved accounts not read yet, a sign-in under way,
// or a connection that has opened and is still loading.
function isBrokerPending(): boolean {
  const state = session.get();
  if (Object.keys(state.symbols).length) return false;
  return !state.hasListedAccounts || !!signingIn(state) || (state.profileId !== null && (state.link.state === 'connecting' || state.link.state === 'open'));
}

function readSources(): SyntheticSources {
  const { symbols: broker, account, profileId } = session.get();
  const { symbols: feeds, isLoaded, loadError } = feedSymbols.get();
  return {
    profileId,
    isBrokerPending: isBrokerPending(),
    isFeedLoaded: isLoaded,
    feedError: loadError,
    brokerOffsetSeconds: account?.utcOffsetSeconds ?? null,
    brokerNames: once(nameLists, broker, () => Object.keys(broker)),
    openTermNames: once(openTermLists, feeds, () => Object.keys(feeds).filter((name) => feedOf(name) === 'openterm').map(feedSymbol)),
    feedNames: once(feedSets, feeds, () => new Set(Object.keys(feeds).filter((name) => !isSyntheticSymbol(name)))),
    definitions: customSynthetics.get().definitions,
  };
}

export const syntheticSources = new Store<{ sources: SyntheticSources }>({ sources: readSources() });

const isSame = (left: SyntheticSources, right: SyntheticSources) => (Object.keys(left) as (keyof SyntheticSources)[]).every((key) => left[key] === right[key]);

// Runs on every tick, so it only tells its listeners when a source really changed.
function refresh(): void {
  const next = readSources();
  if (!isSame(next, syntheticSources.get().sources)) syntheticSources.set({ sources: next });
}

const plans = new WeakMap<SyntheticSources, Map<string, SyntheticPlan>>();

// The same sources give the same plan object. Null for a symbol that is not a synthetic.
export function planOf(symbol: string, sources = syntheticSources.get().sources): SyntheticPlan | null {
  if (!isSyntheticSymbol(symbol)) return null;
  const known = plans.get(sources) ?? new Map<string, SyntheticPlan>();
  plans.set(sources, known);
  let plan = known.get(symbol);
  if (!plan) {
    const definition = definitionOf(symbol);
    plan = definition ? planSynthetic(definition, sources) : { state: 'failed', at: null, message: `${feedSymbol(symbol)} is no longer one of your synthetic symbols.` };
    known.set(symbol, plan);
  }
  return plan;
}

// Settles once the sources are known; throws the plan's own message when it cannot be worked out.
export function whenPlanned(symbol: string): Promise<ReadyPlan> {
  return new Promise((resolve, reject) => {
    const settle = () => {
      const plan = planOf(symbol);
      if (plan?.state === 'ready') resolve(plan);
      else if (plan?.state !== 'pending') reject(new Error(plan?.message ?? `${symbol} is not a synthetic symbol.`));
      else return false;
      return true;
    };
    if (settle()) return;
    void loadFeedSymbols();
    const off = syntheticSources.subscribe(() => { if (settle()) off(); });
  });
}

// Whether a chart's bars carry the broker's clock rather than UTC.
export function isOnBrokerClock(symbol: string): boolean {
  const plan = planOf(symbol);
  return plan ? plan.state === 'ready' && plan.isBrokerClock : isBrokerSymbol(symbol);
}

export function startSyntheticPlans(): void {
  session.subscribe(refresh);
  feedSymbols.subscribe(refresh);
  customSynthetics.subscribe(refresh);
  refresh();
}

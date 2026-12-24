import { isBrokerSymbol } from '../../shared/feeds';
import { marketOf, type Market, type Platform, type SymbolSpec } from '../../shared/protocol';
import { matchSymbol, syntheticFor } from '../../shared/symbol-match';
import { feedSymbols, loadFeedSymbols } from './feed-symbols';
import { isWeb } from './platform';
import { log, session, setWatchedSymbols } from './session';
import { Store, useStore } from './store';
import { feedMarketFor } from './web-markets';
import { newId } from './workspace';
import {
  activeWatchlist, addSection, addSymbols, createWatchlist, defaultWatchlists, deleteWatchlist, duplicateWatchlist, hasSymbol, importLegacySets, moveEntry,
  removeSection, removeSymbols, renameSection, renameWatchlist, resolvedSymbols, restoreWatchlists, sortSymbols, toggleSection, watchRows,
  type Resolve, type Watchlist, type WatchlistsState, type WatchRow,
} from './watchlist-model';

// Forex and crypto accounts keep separate lists: forex names do not exist on a crypto exchange.
// Exchanges share theirs, which name contracts alike; the crypto key predates Binance.
const storageKeys: Record<Market, string> = { fx: 'openterm.watchlists.v2', crypto: 'openterm.watchlists.bybit.v1' };
const LEGACY_KEY = 'openterm.watchlists.v1';

function load(market: Market): WatchlistsState {
  try {
    const saved = localStorage.getItem(storageKeys[market]);
    const restored = saved ? restoreWatchlists(JSON.parse(saved)) : null;
    if (restored) return restored;
    if (saved) log('Saved watchlists were unreadable; starting from the default list.', 'Market Watch');
    if (market !== 'fx') return defaultWatchlists(newId(), market);
    const legacy = localStorage.getItem(LEGACY_KEY);
    return importLegacySets(defaultWatchlists(newId()), legacy ? JSON.parse(legacy) : null, newId);
  } catch (error) {
    log(`Saved watchlists could not be read: ${(error as Error).message}`, 'Market Watch');
    return defaultWatchlists(newId(), market);
  }
}

let market: Market = 'fx';

export const watchlists = new Store<WatchlistsState>(load(market));

export const watchlistMarket = (): Market => market;

// A market's lists as saved, for sync: the market in use from the store, another from storage, and
// null for a market whose lists were never saved here (its default list has a new id each load).
export function savedWatchlists(of: Market): WatchlistsState | null {
  if (of === market) return watchlists.get();
  try {
    const saved = localStorage.getItem(storageKeys[of]);
    return saved ? restoreWatchlists(JSON.parse(saved)) : null;
  } catch {
    return null;
  }
}

export function setSavedWatchlists(of: Market, state: WatchlistsState): void {
  if (of === market) watchlists.set(state);
  else localStorage.setItem(storageKeys[of], JSON.stringify(state));
}

// The platform of the account in use; null while logged out or while the account changes.
export function activePlatform(): Platform | null {
  const { accounts, profileId } = session.get();
  return accounts.find((profile) => profile.id === profileId)?.platform ?? null;
}

const resolvers = new WeakMap<object, Resolve>();

// Lists name symbols the way the broker they were added on does; each account resolves them to
// its own decoration (EURUSD.m, mEURUSD) or another name for the instrument (GOLD for XAUUSD).
// A data feed's market (HYPERLIQUID:BTC) is the same on every account and never a broker symbol.
// An instrument the account does not list but OpenTerm computes (DXY) becomes the built-in synthetic.
// On the web, where no account lists anything, they resolve to the data feeds' markets.
export function resolverFor(symbols: Record<string, SymbolSpec>): Resolve {
  const markets = isWeb ? feedSymbols.get().symbols : null;
  let found = resolvers.get(markets ?? symbols);
  if (found) return found;
  const names = Object.keys(symbols);
  const cache = new Map<string, string | null>();
  found = markets ? (name) => feedMarketFor(name, markets) : (name) => {
    if (symbols[name] || !isBrokerSymbol(name)) return name;
    if (!cache.has(name)) cache.set(name, (names.length ? matchSymbol(name, names) : null) ?? syntheticFor(name));
    return cache.get(name) ?? null;
  };
  resolvers.set(markets ?? symbols, found);
  return found;
}

const rowCache = new WeakMap<Watchlist, WeakMap<Resolve, WatchRow[]>>();
const specCache = new WeakMap<Watchlist, WeakMap<Resolve, SymbolSpec[]>>();

function cached<T>(cache: WeakMap<Watchlist, WeakMap<Resolve, T>>, list: Watchlist, symbols: Record<string, SymbolSpec>, build: (resolve: Resolve) => T): T {
  const resolve = resolverFor(symbols);
  let byResolver = cache.get(list);
  if (!byResolver) cache.set(list, byResolver = new WeakMap());
  let found = byResolver.get(resolve);
  if (found === undefined) byResolver.set(resolve, found = build(resolve));
  return found;
}

export function rowsOf(list: Watchlist, symbols: Record<string, SymbolSpec>): WatchRow[] {
  return cached(rowCache, list, symbols, (resolve) => watchRows(list, resolve));
}

export function watchedSpecs(list: Watchlist, symbols: Record<string, SymbolSpec>): SymbolSpec[] {
  return cached(specCache, list, symbols, (resolve) => resolvedSymbols(list, resolve).flatMap((name) => symbols[name] ?? []));
}

const feedCache = new WeakMap<Watchlist, WeakMap<Resolve, string[]>>();

// The list's data feed markets and synthetics, in list order; the same list and symbols give the
// same array.
export function watchedFeedSymbols(list: Watchlist, symbols: Record<string, SymbolSpec>): string[] {
  return cached(feedCache, list, symbols, (resolve) => resolvedSymbols(list, resolve).filter((name) => !isBrokerSymbol(name)));
}

export function useActiveWatchlist(): Watchlist {
  return useStore(watchlists, activeWatchlist);
}

export function useWatchedSpecs(): SymbolSpec[] {
  const list = useActiveWatchlist();
  const symbols = useStore(session, (state) => state.symbols);
  return watchedSpecs(list, symbols);
}

export function currentWatchedSpecs(): SymbolSpec[] {
  return watchedSpecs(activeWatchlist(watchlists.get()), session.get().symbols);
}

const resolveNow = () => resolverFor(session.get().symbols);

function changeActive(change: (list: Watchlist) => Watchlist): void {
  const state = watchlists.get();
  const list = activeWatchlist(state);
  const next = change(list);
  if (next !== list) watchlists.set({ lists: state.lists.map((item) => (item.id === list.id ? next : item)) });
}

export function selectWatchlist(id: string): void {
  watchlists.set({ activeId: id });
}

export function newWatchlist(name: string): void {
  watchlists.set((state) => createWatchlist(state, newId(), name));
}

export function renameActiveWatchlist(name: string): void {
  watchlists.set((state) => renameWatchlist(state, state.activeId, name));
}

export function duplicateActiveWatchlist(): void {
  watchlists.set((state) => duplicateWatchlist(state, state.activeId, newId(), newId));
}

export function deleteActiveWatchlist(): void {
  watchlists.set((state) => deleteWatchlist(state, state.activeId));
}

export function addToWatchlist(names: readonly string[], listId?: string, sectionId?: string | null): void {
  const state = watchlists.get();
  const id = listId ?? activeWatchlist(state).id;
  watchlists.set({ lists: state.lists.map((list) => (list.id === id ? addSymbols(list, names, resolveNow(), sectionId) : list)) });
}

export function removeFromWatchlist(names: readonly string[]): void {
  changeActive((list) => removeSymbols(list, names, resolveNow()));
}

export function isWatched(name: string): boolean {
  return hasSymbol(activeWatchlist(watchlists.get()), name, resolveNow());
}

export function toggleWatched(name: string): void {
  if (isWatched(name)) removeFromWatchlist([name]);
  else addToWatchlist([name]);
}

export function addWatchSection(name: string, at?: number): void {
  changeActive((list) => addSection(list, newId(), name, at));
}

export function renameWatchSection(id: string, name: string): void {
  changeActive((list) => renameSection(list, id, name));
}

export function toggleWatchSection(id: string): void {
  changeActive((list) => toggleSection(list, id));
}

export function removeWatchSection(id: string, isWithSymbols: boolean): void {
  changeActive((list) => removeSection(list, id, isWithSymbols));
}

export function moveWatchEntry(from: number, to: number): void {
  changeActive((list) => moveEntry(list, from, to));
}

export function sortActiveWatchlist(): void {
  changeActive(sortSymbols);
}

let seen: { list: Watchlist; resolve: Resolve } | undefined;

function sync(): void {
  const list = activeWatchlist(watchlists.get());
  const { symbols } = session.get();
  const resolve = resolverFor(symbols);
  if (seen?.list === list && seen.resolve === resolve) return;
  seen = { list, resolve };
  setWatchedSymbols([...watchedSpecs(list, symbols).map((spec) => spec.name), ...watchedFeedSymbols(list, symbols)]);
}

export function startWatchlists(): void {
  let isSaveFailing = false;
  const save = () => {
    try {
      localStorage.setItem(storageKeys[market], JSON.stringify(watchlists.get()));
      isSaveFailing = false;
    } catch (error) {
      if (!isSaveFailing) log(`Watchlists could not be saved: ${(error as Error).message}`, 'Market Watch');
      isSaveFailing = true;
    }
  };
  const follow = () => {
    // Logged out, the last market's lists stay on screen.
    const platform = activePlatform();
    const next = platform && marketOf(platform);
    if (!next || next === market) return;
    save();
    market = next;
    watchlists.set(load(next));
  };
  save();
  watchlists.subscribe(save);
  watchlists.subscribe(sync);
  session.subscribe(follow);
  session.subscribe(sync);
  if (isWeb) {
    feedSymbols.subscribe(sync);
    void loadFeedSymbols();
  }
  follow();
  sync();
}

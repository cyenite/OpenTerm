import { useMemo } from 'react';
import type { Json } from '../../shared/sync';
import { Store, useStore } from '../../src/lib/store';
import { activeWatchlist, addSymbols, hasSymbol, removeSymbols, restoreWatchlists, type Watchlist, type WatchlistsState } from '../../src/lib/watchlist-model';
import { feed } from './feed';
import type { Market } from './markets';
import { desktopSymbol, marketFor, shownWatchlist, signedOutWatchlists, starterWatchlists, watchlistsBefore, type ShownWatchlist } from './sync-records';

// The forex market's watchlists as the desktop keeps them, broker symbols and sections included.
// Which list is open stays with the phone.

const KEY = 'openterm-charts.watchlists';
const PREFS_KEY = 'openterm-charts.prefs';
const SYNCED_KEY = 'openterm-charts.synced';

const saved = (key: string): Json => JSON.parse(localStorage.getItem(key) ?? 'null') as Json;

function load(): WatchlistsState {
  try {
    const restored = restoreWatchlists(saved(KEY));
    if (restored) return restored;
    const names = (saved(PREFS_KEY) as { watchlist?: Json } | null)?.watchlist;
    if (!Array.isArray(names)) return starterWatchlists(crypto.randomUUID());
    const state = watchlistsBefore(names.filter((name): name is string => typeof name === 'string'), saved(SYNCED_KEY), crypto.randomUUID());
    localStorage.setItem(KEY, JSON.stringify(state));
    return state;
  } catch {
    return starterWatchlists(crypto.randomUUID());
  }
}

export const watchlists = new Store<WatchlistsState>(load());

watchlists.subscribe(() => localStorage.setItem(KEY, JSON.stringify(watchlists.get())));

// Null until a list was changed or synced here: the starter list alone is nothing to send, and
// would turn up as one more list on every computer.
export const savedWatchlists = (): WatchlistsState | null => localStorage.getItem(KEY) === null ? null : watchlists.get();

const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;

const namesByMarkets = new WeakMap<readonly Market[], readonly string[]>();

export function marketNames(markets: readonly Market[]): readonly string[] {
  let names = namesByMarkets.get(markets);
  if (!names) namesByMarkets.set(markets, names = markets.map((market) => market.name));
  return names;
}

export const useMarketNames = (): readonly string[] => marketNames(useStore(feed.state, selectMarkets));

export interface OpenWatchlist extends ShownWatchlist {
  readonly list: Watchlist;
}

export function useWatchlist(): OpenWatchlist {
  const list = useStore(watchlists, activeWatchlist);
  const available = useMarketNames();
  return useMemo(() => ({ list, ...shownWatchlist(list, available) }), [list, available]);
}

export const forgetSyncedWatchlists = (): void => watchlists.set((state) => signedOutWatchlists(state, marketNames(feed.state.get().markets)));

export function changeOpenWatchlist(change: (list: Watchlist) => Watchlist): void {
  watchlists.set((state) => {
    const open = activeWatchlist(state);
    const next = change(open);
    return next === open ? {} : { lists: state.lists.map((list) => list.id === open.id ? next : list) };
  });
}

export const openWatchlist = (id: string): void => watchlists.set({ activeId: id });

export function toggleWatched(market: string): void {
  const available = marketNames(feed.state.get().markets);
  const resolve = (name: string) => marketFor(name, available);
  const name = desktopSymbol(market);
  changeOpenWatchlist((open) => hasSymbol(open, name, resolve) ? removeSymbols(open, [name], resolve) : addSymbols(open, [name], resolve));
}

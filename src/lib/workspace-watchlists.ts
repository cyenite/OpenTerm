import type { ChartTab } from './chart-tabs';
import type { WatchlistsState } from './watchlist-model';
import { selectWatchlist, watchlistMarket, watchlists } from './watchlists';
import { activeTab, setTabWatchlist, workspace } from './workspace';

// The list a workspace opens with: the one it last showed, else the list that carries its name.
// Undefined when it has neither, and the list on screen stays.
export function watchlistOfTab(tab: ChartTab, { lists }: WatchlistsState): string | undefined {
  const name = tab.name?.trim().toLowerCase();
  const own = lists.find((list) => list.id === tab.watchlistId) ?? lists.find((list) => list.name.trim().toLowerCase() === name);
  return own?.id;
}

let seen: { tabId: string; watchlistId: string } | undefined;

function follow(): void {
  const tab = activeTab(workspace.get());
  // An account change swaps the lists and the tabs one after the other; between the two, a tab
  // would remember a list of the other market.
  if (!tab || tab.market !== watchlistMarket()) return;
  // Loading a profile can bring back the same tab with another list, so the id alone is not enough.
  const isOpened = seen?.tabId !== tab.id || seen.watchlistId !== tab.watchlistId;
  const state = watchlists.get();
  const watchlistId = (isOpened ? watchlistOfTab(tab, state) : undefined) ?? state.activeId;
  seen = { watchlistId, tabId: tab.id };
  // Selected first, so the calls back into this function find both stores already in step.
  if (state.activeId !== watchlistId) selectWatchlist(watchlistId);
  if (tab.watchlistId !== watchlistId) setTabWatchlist(tab.id, watchlistId);
}

export function startWorkspaceWatchlists(): void {
  workspace.subscribe(follow);
  watchlists.subscribe(follow);
  follow();
}

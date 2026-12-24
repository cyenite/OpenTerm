import { useState } from 'react';
import { useStore } from '../../../src/lib/store';
import type { WatchlistsState } from '../../../src/lib/watchlist-model';
import { feed, type FeedStatus } from '../feed';
import { marketGroups, type Market, type MarketGroup } from '../markets';
import { prefs, type Prefs } from '../prefs';
import { openWatchlist, useWatchlist, watchlists } from '../watchlists';
import { FeedNotice } from './FeedNotice';
import { WatchRow } from './WatchRow';

interface WatchlistPanelProps {
  readonly onOpen: (name: string) => void;
  readonly onAdd: () => void;
}

const selectPrefs = (state: Prefs) => state;
const selectLists = (state: WatchlistsState) => state.lists;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;
const selectStatus = (state: { status: FeedStatus }) => state.status;

export function WatchlistPanel({ onOpen, onAdd }: WatchlistPanelProps) {
  const [filter, setFilter] = useState<MarketGroup | 'all'>('all');
  const { symbol } = useStore(prefs, selectPrefs);
  const lists = useStore(watchlists, selectLists);
  const { list, names, missing } = useWatchlist();
  const markets = useStore(feed.state, selectMarkets);
  const status = useStore(feed.state, selectStatus);
  const watched = names.map((name) => markets.find((market) => market.name === name)).filter((market): market is Market => !!market);
  const groups = marketGroups.filter((group) => watched.some((market) => market.group === group.key));
  const hasLists = lists.length > 1;
  // A list without the picked section shows all of itself.
  const picked = groups.some((group) => group.key === filter) ? filter : 'all';
  const shown = groups.filter((group) => picked === 'all' || group.key === picked);

  return (
    <>
      <FeedNotice />
      {(hasLists || groups.length > 1) && (
        <nav className="chips" aria-label={hasLists ? 'Watchlists and sections' : 'Sections'}>
          {hasLists && lists.map((item) => (
            <button key={item.id} className={item.id === list.id ? 'chip is-on' : 'chip'} aria-current={item.id === list.id || undefined} onClick={() => openWatchlist(item.id)}>{item.name}</button>
          ))}
          {hasLists && groups.length > 1 && <span className="chip-rule" aria-hidden="true" />}
          {!hasLists && <button className={picked === 'all' ? 'chip is-on' : 'chip'} onClick={() => setFilter('all')}>All</button>}
          {groups.length > 1 && groups.map((group) => (
            <button key={group.key} className={picked === group.key ? 'chip is-on' : 'chip'} aria-pressed={picked === group.key} onClick={() => setFilter(hasLists && picked === group.key ? 'all' : group.key)}>{group.label}</button>
          ))}
        </nav>
      )}
      {shown.map((group) => {
        const rows = watched.filter((market) => market.group === group.key);
        return (
          <section key={group.key} className="watch-group">
            <h2>{group.label} <span>{rows.length}</span></h2>
            <ul>{rows.map((market) => <WatchRow key={market.name} market={market} isOnChart={market.name === symbol} onOpen={onOpen} />)}</ul>
          </section>
        );
      })}
      {status === 'ready' && missing.length > 0 && <p className="watch-missing">Not on the OpenTerm Feed: {missing.join(', ')}</p>}
      {status === 'ready' && !watched.length && (
        <div className="empty">
          <p>{missing.length ? `${list.name} has no markets the phone can show.` : hasLists ? `${list.name} is empty.` : 'Your watchlist is empty.'}</p>
          <button className="btn is-primary tap" onClick={onAdd}>Add markets</button>
        </div>
      )}
    </>
  );
}

import { useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { feed, type FeedStatus } from '../feed';
import { marketGroups, type Market, type MarketGroup } from '../markets';
import { prefs, type Prefs } from '../prefs';
import { FeedNotice } from './FeedNotice';
import { WatchRow } from './WatchRow';

interface WatchlistPanelProps {
  readonly onOpen: (name: string) => void;
  readonly onAdd: () => void;
}

const selectPrefs = (state: Prefs) => state;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;
const selectStatus = (state: { status: FeedStatus }) => state.status;

export function WatchlistPanel({ onOpen, onAdd }: WatchlistPanelProps) {
  const [filter, setFilter] = useState<MarketGroup | 'all'>('all');
  const { watchlist, symbol } = useStore(prefs, selectPrefs);
  const markets = useStore(feed.state, selectMarkets);
  const status = useStore(feed.state, selectStatus);
  const watched = watchlist.map((name) => markets.find((market) => market.name === name)).filter((market): market is Market => !!market);
  const groups = marketGroups.filter((group) => watched.some((market) => market.group === group.key));
  const shown = groups.filter((group) => filter === 'all' || group.key === filter);

  return (
    <>
      <FeedNotice />
      {groups.length > 1 && (
        <nav className="chips" aria-label="Sections">
          <button className={filter === 'all' ? 'chip is-on' : 'chip'} onClick={() => setFilter('all')}>All</button>
          {groups.map((group) => (
            <button key={group.key} className={filter === group.key ? 'chip is-on' : 'chip'} onClick={() => setFilter(group.key)}>{group.label}</button>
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
      {status === 'ready' && !watched.length && (
        <div className="empty">
          <p>Your watchlist is empty.</p>
          <button className="btn is-primary tap" onClick={onAdd}>Add markets</button>
        </div>
      )}
    </>
  );
}

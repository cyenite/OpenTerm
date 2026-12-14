import { useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { feed, type FeedStatus } from '../feed';
import { marketGroups, type Market, type MarketGroup } from '../markets';
import { prefs } from '../prefs';
import { FeedNotice } from './FeedNotice';
import { Icon } from './Icon';
import { WatchRow } from './WatchRow';

interface WatchlistScreenProps {
  readonly onOpen: (name: string) => void;
  readonly onSearch: () => void;
}

const selectWatchlist = (state: { watchlist: readonly string[] }) => state.watchlist;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;
const selectStatus = (state: { status: FeedStatus }) => state.status;

export function WatchlistScreen({ onOpen, onSearch }: WatchlistScreenProps) {
  const [filter, setFilter] = useState<MarketGroup | 'all'>('all');
  const names = useStore(prefs, selectWatchlist);
  const markets = useStore(feed.state, selectMarkets);
  const status = useStore(feed.state, selectStatus);
  const watched = names.map((name) => markets.find((market) => market.name === name)).filter((market): market is Market => !!market);
  const groups = marketGroups.filter((group) => watched.some((market) => market.group === group.key));
  const shown = groups.filter((group) => filter === 'all' || group.key === filter);

  return (
    <main className="screen scroll">
      <header className="screen-head">
        <h1>Watchlist</h1>
        <button className="icon-button tap" aria-label="Search markets" onClick={onSearch}><Icon name="search" size={20} /></button>
        <button className="icon-button tap" aria-label="Add markets" onClick={onSearch}><Icon name="plus" size={20} /></button>
      </header>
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
            <ul>{rows.map((market) => <WatchRow key={market.name} market={market} onOpen={onOpen} />)}</ul>
          </section>
        );
      })}
      {status === 'ready' && !watched.length && (
        <div className="empty">
          <p>Your watchlist is empty.</p>
          <button className="btn is-primary tap" onClick={onSearch}>Add markets</button>
        </div>
      )}
    </main>
  );
}

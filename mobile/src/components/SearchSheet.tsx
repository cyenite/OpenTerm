import { useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { feed } from '../feed';
import { marketGroups, type Market, type MarketGroup } from '../markets';
import { prefs } from '../prefs';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

interface SearchSheetProps {
  readonly onOpen: (name: string) => void;
  readonly onClose: () => void;
}

const MAX_RESULTS = 80;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;
const selectWatchlist = (state: { watchlist: readonly string[] }) => state.watchlist;

function toggleWatched(name: string): void {
  prefs.set((state) => ({ watchlist: state.watchlist.includes(name) ? state.watchlist.filter((item) => item !== name) : [...state.watchlist, name] }));
}

// Names that start with the query come first, then names and descriptions that contain it.
function rank(market: Market, query: string): number {
  if (!query) return 0;
  if (market.name.toLowerCase().startsWith(query)) return 0;
  if (market.name.toLowerCase().includes(query)) return 1;
  return market.description.toLowerCase().includes(query) ? 2 : -1;
}

export function SearchSheet({ onOpen, onClose }: SearchSheetProps) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MarketGroup | 'all'>('all');
  const markets = useStore(feed.state, selectMarkets);
  const watchlist = useStore(prefs, selectWatchlist);
  const needle = query.trim().toLowerCase();
  const results = markets
    .filter((market) => group === 'all' || market.group === group)
    .map((market) => ({ market, score: rank(market, needle) }))
    .filter((entry) => entry.score >= 0)
    .sort((left, right) => left.score - right.score)
    .slice(0, MAX_RESULTS);

  return (
    <Sheet title="Markets" isTall onClose={onClose}>
      <label className="search-field">
        <Icon name="search" />
        <input autoFocus type="search" inputMode="search" placeholder="Search markets" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <nav className="chips" aria-label="Sections">
        <button className={group === 'all' ? 'chip is-on' : 'chip'} onClick={() => setGroup('all')}>All</button>
        {marketGroups.map((item) => (
          <button key={item.key} className={group === item.key ? 'chip is-on' : 'chip'} onClick={() => setGroup(item.key)}>{item.label}</button>
        ))}
      </nav>
      <ul className="search-results">
        {results.map(({ market }) => {
          const isWatched = watchlist.includes(market.name);
          return (
            <li key={market.name} className="search-row">
              <button className="search-open tap" onClick={() => onOpen(market.name)}>
                <b>{market.name}</b>
                <small>{market.description}</small>
              </button>
              <button className={isWatched ? 'icon-button tap is-on' : 'icon-button tap'} aria-pressed={isWatched} aria-label={isWatched ? `Remove ${market.name} from the watchlist` : `Add ${market.name} to the watchlist`} onClick={() => toggleWatched(market.name)}>
                <Icon name="star" isFilled={isWatched} />
              </button>
            </li>
          );
        })}
        {!results.length && <li className="empty"><p>No market matches "{query}".</p></li>}
      </ul>
    </Sheet>
  );
}

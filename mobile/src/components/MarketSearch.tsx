import { useState } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { useStore } from '../../../src/lib/store';
import { feed } from '../feed';
import { marketGroups, problemOf, type Market, type MarketGroup } from '../markets';
import { toggleWatched, useWatchlist } from '../watchlists';
import { Icon } from './Icon';

interface MarketSearchProps {
  readonly query: string;
  readonly onOpen: (name: string) => void;
}

const MAX_RESULTS = 80;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;

// Names that start with the query come first, then names and descriptions that contain it.
function rank(market: Market, query: string): number {
  if (!query) return 0;
  const name = feedSymbol(market.name).toLowerCase();
  if (name.startsWith(query)) return 0;
  if (name.includes(query)) return 1;
  return market.description.toLowerCase().includes(query) ? 2 : -1;
}

// Every market the feed has and every synthetic, filtered by the search field and a section; the star adds a market
// to the open watchlist or takes it off.
export function MarketSearch({ query, onOpen }: MarketSearchProps) {
  const [group, setGroup] = useState<MarketGroup | 'all'>('all');
  const markets = useStore(feed.state, selectMarkets);
  const { list, names } = useWatchlist();
  const needle = query.trim().toLowerCase();
  const results = markets
    .filter((market) => group === 'all' || market.group === group)
    .map((market) => ({ market, score: rank(market, needle) }))
    .filter((entry) => entry.score >= 0)
    .sort((left, right) => left.score - right.score)
    .slice(0, MAX_RESULTS);

  return (
    <>
      <nav className="chips" aria-label="Sections">
        <button className={group === 'all' ? 'chip is-on' : 'chip'} onClick={() => setGroup('all')}>All</button>
        {marketGroups.map((item) => (
          <button key={item.key} className={group === item.key ? 'chip is-on' : 'chip'} onClick={() => setGroup(item.key)}>{item.label}</button>
        ))}
      </nav>
      <ul className="search-results">
        {results.map(({ market }) => {
          const name = feedSymbol(market.name);
          const isWatched = names.includes(market.name);
          return (
            <li key={market.name} className="search-row">
              <button className="search-open tap" onClick={() => onOpen(market.name)}>
                <b>{name}</b>
                <small>{market.synthetic ? `Synthetic · ${problemOf(market) ?? market.description}` : market.description}</small>
              </button>
              <button className={isWatched ? 'icon-button tap is-on' : 'icon-button tap'} aria-pressed={isWatched} aria-label={isWatched ? `Remove ${name} from ${list.name}` : `Add ${name} to ${list.name}`} onClick={() => toggleWatched(market.name)}>
                <Icon name="star" isFilled={isWatched} />
              </button>
            </li>
          );
        })}
        {!results.length && <li className="empty"><p>No market matches "{query}".</p></li>}
      </ul>
    </>
  );
}

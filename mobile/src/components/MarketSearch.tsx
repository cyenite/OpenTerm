import { useState } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { useStore } from '../../../src/lib/store';
import { feed } from '../feed';
import { marketGroups, type Market, type MarketGroup } from '../markets';
import { prefs, type Prefs } from '../prefs';
import { useWatchedPrices } from '../use-market';
import { toggleWatched, useWatchlist } from '../watchlists';
import { WatchRow } from './WatchRow';

interface MarketSearchProps {
  // Markets marked as chosen in place of the one on the chart.
  readonly picked?: readonly string[];
  readonly query: string;
  readonly onOpen: (name: string) => void;
}

// Each row reads a month of days and its live price, so a list stops where scrolling would not.
const MAX_RESULTS = 40;
const SECTION_ROWS = 4;
const selectSymbol = (state: Prefs) => state.symbol;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;

// Names that start with the query come first, then names and descriptions that contain it.
function rank(market: Market, query: string): number {
  if (!query) return 0;
  const name = feedSymbol(market.name).toLowerCase();
  if (name.startsWith(query)) return 0;
  if (name.includes(query)) return 1;
  return market.description.toLowerCase().includes(query) ? 2 : -1;
}

// Every market the feed has and every synthetic. With nothing typed each section shows its first
// few and opens in full; typing searches them all. The star adds a market to the open watchlist.
export function MarketSearch({ query, picked, onOpen }: MarketSearchProps) {
  const [group, setGroup] = useState<MarketGroup | 'all'>('all');
  const symbol = useStore(prefs, selectSymbol);
  const markets = useStore(feed.state, selectMarkets);
  const { names } = useWatchlist();
  const needle = query.trim().toLowerCase();
  const found = markets
    .filter((market) => group === 'all' || market.group === group)
    .map((market) => ({ market, score: rank(market, needle) }))
    .filter((entry) => entry.score >= 0)
    .sort((left, right) => left.score - right.score)
    .map((entry) => entry.market);
  const isPreview = !needle && group === 'all';
  const sections = isPreview
    ? marketGroups.map((item) => ({ ...item, total: found.filter((market) => market.group === item.key).length, rows: found.filter((market) => market.group === item.key).slice(0, SECTION_ROWS) })).filter((section) => section.total)
    : [{ key: 'found', label: '', total: found.length, rows: found.slice(0, MAX_RESULTS) }];

  useWatchedPrices(sections.flatMap((section) => section.rows.map((market) => market.name)));

  return (
    <>
      <nav className="chips" aria-label="Sections">
        <button className={group === 'all' ? 'chip is-on' : 'chip'} onClick={() => setGroup('all')}>All</button>
        {marketGroups.map((item) => (
          <button key={item.key} className={group === item.key ? 'chip is-on' : 'chip'} onClick={() => setGroup(item.key)}>{item.label}</button>
        ))}
      </nav>
      {sections.map((section) => (
        <section key={section.key} className="watch-group">
          {section.label && <h2>{section.label} <span>{section.total}</span></h2>}
          <ul>{section.rows.map((market) => <WatchRow key={market.name} market={market} isOnChart={picked ? picked.includes(market.name) : market.name === symbol} isWatched={names.includes(market.name)} onOpen={onOpen} onWatch={toggleWatched} />)}</ul>
          {isPreview && section.total > section.rows.length && <button className="text-button tap" onClick={() => setGroup(section.key as MarketGroup)}>All {section.total} in {section.label.toLowerCase()}</button>}
          {!isPreview && section.total > section.rows.length && <p className="watch-missing">The first {section.rows.length} of {section.total}. Type to narrow it down.</p>}
        </section>
      ))}
      {!found.length && <p className="empty">No market matches "{query}".</p>}
    </>
  );
}

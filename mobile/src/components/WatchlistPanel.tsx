import { useMemo, useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { toggleSection, type WatchlistsState } from '../../../src/lib/watchlist-model';
import { feed, type FeedStatus } from '../feed';
import { marketGroups, type Market, type MarketGroup } from '../markets';
import { prefs, watchSorts, type Prefs } from '../prefs';
import { useSteadyMoves } from '../use-market';
import { watchGroups } from '../watchlist-view';
import { changeOpenWatchlist, openWatchlist, useWatchlist, watchlists } from '../watchlists';
import { FeedNotice } from './FeedNotice';
import { Icon } from './Icon';
import { WatchRow } from './WatchRow';

interface WatchlistPanelProps {
  readonly onOpen: (name: string) => void;
  readonly onAdd: () => void;
  readonly onEdit: () => void;
}

const selectPrefs = (state: Prefs) => state;
const selectLists = (state: WatchlistsState) => state.lists;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;
const selectStatus = (state: { status: FeedStatus }) => state.status;
const notRanked: readonly string[] = [];

export function WatchlistPanel({ onOpen, onAdd, onEdit }: WatchlistPanelProps) {
  const [filter, setFilter] = useState<MarketGroup | 'all'>('all');
  const { symbol, watchSort } = useStore(prefs, selectPrefs);
  const lists = useStore(watchlists, selectLists);
  const { list, names, missing } = useWatchlist();
  const markets = useStore(feed.state, selectMarkets);
  const status = useStore(feed.state, selectStatus);
  const percents = useSteadyMoves(watchSort === 'gainers' || watchSort === 'losers' ? names : notRanked);
  const watched = useMemo(() => markets.filter((market) => names.includes(market.name)), [markets, names]);
  const kinds = marketGroups.filter((group) => watched.some((market) => market.group === group.key));
  const hasLists = lists.length > 1;
  // A list without the picked kind of market shows all of itself.
  const picked = kinds.some((group) => group.key === filter) ? filter : 'all';
  const groups = useMemo(() => watchGroups(list, watched.filter((market) => picked === 'all' || market.group === picked), watchSort, percents), [list, watched, picked, watchSort, percents]);

  return (
    <>
      <FeedNotice />
      {(hasLists || kinds.length > 1) && (
        <nav className="chips" aria-label={hasLists ? 'Watchlists and kinds of market' : 'Kinds of market'}>
          {hasLists && lists.map((item) => (
            <button key={item.id} className={item.id === list.id ? 'chip is-on' : 'chip'} aria-current={item.id === list.id || undefined} onClick={() => openWatchlist(item.id)}>{item.name}</button>
          ))}
          {hasLists && kinds.length > 1 && <span className="chip-rule" aria-hidden="true" />}
          {!hasLists && <button className={picked === 'all' ? 'chip is-on' : 'chip'} onClick={() => setFilter('all')}>All</button>}
          {kinds.length > 1 && kinds.map((group) => (
            <button key={group.key} className={picked === group.key ? 'chip is-on' : 'chip'} aria-pressed={picked === group.key} onClick={() => setFilter(hasLists && picked === group.key ? 'all' : group.key)}>{group.label}</button>
          ))}
        </nav>
      )}
      <button className="list-bar tap" onClick={onEdit}>
        <span className="grow"><b>{list.name}</b> {watched.length}</span>
        <span>{watchSorts.find((option) => option.key === watchSort)!.label}</span>
        <Icon name="sliders" size={16} />
        <span className="sr-only">Order and edit the watchlist</span>
      </button>
      {groups.map(({ key, label, sectionId, isCollapsed, markets: rows }) => (
        <section key={key} className="watch-group">
          {sectionId ? (
            <h2><button className="section-fold tap" aria-expanded={!isCollapsed} onClick={() => changeOpenWatchlist((open) => toggleSection(open, sectionId))}>{label} <span>{rows.length}</span><span className={isCollapsed ? 'fold-mark' : 'fold-mark is-open'}><Icon name="chevd" size={13} /></span></button></h2>
          ) : label && <h2>{label} <span>{rows.length}</span></h2>}
          {!isCollapsed && <ul>{rows.map((market) => <WatchRow key={market.name} market={market} isOnChart={market.name === symbol} onOpen={onOpen} />)}</ul>}
        </section>
      ))}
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

import { useRef, useState } from 'react';
import { useWorkspaces } from '../workspaces';
import { Segmented } from './Controls';
import { DragSheet, type Detent } from './DragSheet';
import { Icon } from './Icon';
import { MarketSearch } from './MarketSearch';
import { WatchlistPanel } from './WatchlistPanel';
import { WorkspacesPanel } from './WorkspacesPanel';

interface MarketsSheetProps {
  readonly onOpen: (name: string) => void;
  readonly onSettings: () => void;
  readonly onClose: () => void;
}

const marketViews = [
  { key: 'watchlists', label: 'Watchlists' },
  { key: 'workspaces', label: 'Workspaces' },
] as const;

type MarketView = (typeof marketViews)[number]['key'];

// The watchlists over the chart, opened from the symbol, and beside them the workspaces synced from a computer. Typing in the search field, or tapping
// plus, swaps the watchlist for every market and raises the sheet to full height.
export function MarketsSheet({ onOpen, onSettings, onClose }: MarketsSheetProps) {
  const [detent, setDetent] = useState<Detent>('half');
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [view, setView] = useState<MarketView>('watchlists');
  const hasWorkspaces = useWorkspaces().length > 0;
  const field = useRef<HTMLInputElement>(null);

  const search = () => {
    setIsSearching(true);
    setDetent('full');
    field.current?.focus();
  };

  const stopSearching = () => {
    setQuery('');
    setIsSearching(false);
    field.current?.blur();
  };

  const head = () => (
    <div className="markets-head">
      <label className="search-field">
        <Icon name="search" />
        <input ref={field} type="search" inputMode="search" placeholder="Search markets" value={query} onFocus={search} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {isSearching
        ? <button className="text-button tap" onClick={stopSearching}>Cancel</button>
        : <button className="icon-button tap" aria-label="Settings" onClick={onSettings}><Icon name="sliders" size={20} /></button>}
    </div>
  );

  return (
    <DragSheet label="Markets" head={head} detent={detent} onDetent={setDetent} onClose={onClose}>
      {(close) => {
        const open = (name: string) => {
          onOpen(name);
          close();
        };
        if (isSearching) return <MarketSearch query={query} onOpen={open} />;
        return (
          <>
            {hasWorkspaces && <Segmented label="Show" value={view} options={marketViews} onChange={setView} />}
            {hasWorkspaces && view === 'workspaces' ? <WorkspacesPanel onDone={close} /> : <WatchlistPanel onOpen={open} onAdd={search} />}
          </>
        );
      }}
    </DragSheet>
  );
}

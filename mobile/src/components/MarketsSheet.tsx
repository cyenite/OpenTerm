import { useRef, useState } from 'react';
import { useWorkspaces } from '../workspaces';
import { Segmented } from './Controls';
import { DragSheet, type Detent } from './DragSheet';
import { Icon } from './Icon';
import { MarketSearch } from './MarketSearch';
import { WatchlistPanel } from './WatchlistPanel';
import { WorkspacesPanel } from './WorkspacesPanel';

export const marketViews = [
  { key: 'watchlists', label: 'Watchlists' },
  { key: 'workspaces', label: 'Workspaces' },
] as const;

export type MarketView = (typeof marketViews)[number]['key'];

interface MarketsSheetProps {
  readonly startView?: MarketView;
  readonly isSearch?: boolean;
  readonly onOpen: (name: string) => void;
  readonly onEdit: () => void;
  readonly onClose: () => void;
}

// The watchlists over the chart, opened from the symbol, and beside them the workspaces synced
// from a computer. Typing in the search field, or tapping plus, swaps them for every market and
// raises the sheet to full height.
export function MarketsSheet({ startView = 'watchlists', isSearch = false, onOpen, onEdit, onClose }: MarketsSheetProps) {
  const [detent, setDetent] = useState<Detent>(isSearch ? 'full' : 'half');
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(isSearch);
  const [view, setView] = useState<MarketView>(startView);
  const hasWorkspaces = useWorkspaces().length > 0;
  const field = useRef<HTMLInputElement>(null);

  const search = () => {
    setIsSearching(true);
    setDetent('full');
    field.current?.focus();
  };

  const stopSearching = (close: () => void) => {
    if (isSearch) return close();
    setQuery('');
    setIsSearching(false);
    field.current?.blur();
  };

  const head = (close: () => void) => (
    <div className="markets-head">
      <label className="search-field">
        <Icon name="search" />
        <input ref={field} type="search" inputMode="search" placeholder="Search markets" autoFocus={isSearch} value={query} onFocus={search} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {isSearching && <button className="text-button tap" onClick={() => stopSearching(close)}>Cancel</button>}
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
            {hasWorkspaces && view === 'workspaces' ? <WorkspacesPanel onDone={close} /> : <WatchlistPanel onOpen={open} onAdd={search} onEdit={onEdit} />}
          </>
        );
      }}
    </DragSheet>
  );
}

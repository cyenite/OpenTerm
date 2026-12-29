import { useState } from 'react';
import { useWorkspaces } from '../workspaces';
import { Segmented } from './Controls';
import { Icon } from './Icon';
import { marketViews, type MarketView } from './MarketsSheet';
import { Page } from './Page';
import { WatchlistPanel } from './WatchlistPanel';
import { WorkspacesPanel } from './WorkspacesPanel';

interface WatchlistPageProps {
  readonly view: MarketView;
  readonly onChart: () => void;
  readonly onOpen: (name: string) => void;
  readonly onSearch: () => void;
  readonly onEdit: () => void;
}

export function WatchlistPage({ view: startView, onChart, onOpen, onSearch, onEdit }: WatchlistPageProps) {
  const [view, setView] = useState<MarketView>(startView);
  const hasWorkspaces = useWorkspaces().length > 0;
  return (
    <Page title="Markets" action={<button className="icon-button tap" aria-label="Search markets" onClick={onSearch}><Icon name="search" size={20} /></button>}>
      {hasWorkspaces && <Segmented label="Show" value={view} options={marketViews} onChange={setView} />}
      {hasWorkspaces && view === 'workspaces' ? <WorkspacesPanel onDone={onChart} /> : <WatchlistPanel onOpen={onOpen} onAdd={onSearch} onEdit={onEdit} />}
    </Page>
  );
}

import { useState } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { useStore } from '../../../src/lib/store';
import { feed } from '../feed';
import type { Market } from '../markets';
import { prefs, type Prefs } from '../prefs';
import { useWatchedPrices } from '../use-market';
import { useMarketNames } from '../watchlists';
import { workspaceMarkets, type PhoneWorkspace, type WorkspaceMarket } from '../workspace-view';
import { closeWorkspace, openWorkspace, useOpenWorkspace, useWorkspaces } from '../workspaces';
import { Icon } from './Icon';
import { WatchRow } from './WatchRow';

interface WorkspacesPanelProps {
  readonly onDone: () => void;
}

const selectSymbol = (state: Prefs) => state.symbol;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;

const drawingText = (count: number) => count ? `${count} drawing${count === 1 ? '' : 's'}` : '';

// The desktop's workspaces, each with every symbol it charts, was drawn on or lists. Every market
// shows the drawings of all of them; opening a workspace on one shows that workspace's alone,
// until All workspaces is chosen again.
export function WorkspacesPanel({ onDone }: WorkspacesPanelProps) {
  const open = useOpenWorkspace();
  const workspaces = useWorkspaces();
  const [shownId, setShownId] = useState<string | null>(() => open?.id ?? (workspaces.length === 1 ? workspaces[0].id : null));
  return (
    <>
      <ul className="workspace-list">
        <li>
          <button className="workspace-row tap" aria-current={!open || undefined} onClick={() => { closeWorkspace(); onDone(); }}>
            <i className="workspace-dot is-all" aria-hidden="true" />
            <span className="grow">
              <b>All workspaces</b>
              <small>Every drawing on the market you open</small>
            </span>
            {!open && <Icon name="check" />}
          </button>
        </li>
        {workspaces.map((workspace) => (
          <WorkspaceItem
            key={workspace.id}
            workspace={workspace}
            isOpen={workspace.id === open?.id}
            isShown={workspace.id === shownId}
            onToggle={() => setShownId(workspace.id === shownId ? null : workspace.id)}
            onDone={onDone}
          />
        ))}
      </ul>
      <p className="sheet-hint">Workspaces come from OpenTerm on your computer. Their drawings show here and are changed there.</p>
    </>
  );
}

interface WorkspaceItemProps {
  readonly workspace: PhoneWorkspace;
  readonly isOpen: boolean;
  readonly isShown: boolean;
  readonly onDone: () => void;
  readonly onToggle: () => void;
}

function WorkspaceItem({ workspace, isOpen, isShown, onDone, onToggle }: WorkspaceItemProps) {
  const listed = workspaceMarkets(workspace, useMarketNames());
  const detail = [`${listed.length} symbol${listed.length === 1 ? '' : 's'}`, drawingText(workspace.drawingCount)].filter(Boolean).join(' · ');
  return (
    <li>
      <button className="workspace-row tap" aria-expanded={isShown} aria-current={isOpen || undefined} onClick={onToggle}>
        <i className="workspace-dot" style={{ background: workspace.color }} aria-hidden="true" />
        <span className="grow">
          <b>{workspace.name}</b>
          <small>{detail}</small>
        </span>
        {isOpen && <Icon name="check" />}
        <span className={isShown ? 'fold-mark is-open' : 'fold-mark'}><Icon name="chevd" size={15} /></span>
      </button>
      {isShown && <WorkspaceMarkets workspace={workspace} listed={listed} isOpen={isOpen} onDone={onDone} />}
    </li>
  );
}

interface WorkspaceMarketsProps {
  readonly listed: readonly WorkspaceMarket[];
  readonly workspace: PhoneWorkspace;
  readonly isOpen: boolean;
  readonly onDone: () => void;
}

function WorkspaceMarkets({ listed, workspace, isOpen, onDone }: WorkspaceMarketsProps) {
  const symbol = useStore(prefs, selectSymbol);
  const markets = useStore(feed.state, selectMarkets);
  const missing = listed.filter((item) => !item.market);
  useWatchedPrices(listed.flatMap((item) => item.market ?? []));
  return (
    <div className="workspace-markets" style={{ borderColor: workspace.color }}>
      <ul>
        {listed.map((item) => {
          const market = markets.find((candidate) => candidate.name === item.market);
          if (!market) return null;
          const note = [item.timeframe, drawingText(item.drawingCount)].filter(Boolean).join(' · ') || market.description;
          return <WatchRow key={market.name} market={market} note={note} isOnChart={isOpen && market.name === symbol} onOpen={() => { openWorkspace(workspace, item); onDone(); }} />;
        })}
      </ul>
      {!!missing.length && <p className="watch-missing">Not on the OpenTerm Feed: {missing.map((item) => `${feedSymbol(item.symbol)}${item.drawingCount ? ` (${drawingText(item.drawingCount)})` : ''}`).join(', ')}</p>}
    </div>
  );
}

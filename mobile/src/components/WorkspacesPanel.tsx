import { feedSymbol } from '../../../shared/feeds';
import { marketFor } from '../sync-records';
import { useMarketNames } from '../watchlists';
import type { PhoneWorkspace, WorkspaceChart } from '../workspace-view';
import { closeWorkspace, openWorkspace, useOpenWorkspace, useWorkspaces } from '../workspaces';
import { Icon } from './Icon';

interface WorkspacesPanelProps {
  readonly onDone: () => void;
}

// The desktop's workspaces. Opening one shows its chart with its drawings, and other markets keep
// showing the workspace's drawings for them until it is closed.
export function WorkspacesPanel({ onDone }: WorkspacesPanelProps) {
  const open = useOpenWorkspace();
  const workspaces = useWorkspaces();
  return (
    <>
      <ul className="workspace-list">
        {workspaces.map((workspace) => <WorkspaceRow key={workspace.id} workspace={workspace} isOpen={workspace.id === open?.id} onDone={onDone} />)}
      </ul>
      {open && <button className="btn workspace-close tap" onClick={() => { closeWorkspace(); onDone(); }}>Close {open.name}</button>}
      <p className="watch-missing">Workspaces come from OpenTerm on your computer. Their drawings show here and are changed there.</p>
    </>
  );
}

interface WorkspaceRowProps {
  readonly workspace: PhoneWorkspace;
  readonly isOpen: boolean;
  readonly onDone: () => void;
}

const chartLabel = (chart: WorkspaceChart) => `${feedSymbol(chart.symbol)} ${chart.timeframe}`;

function WorkspaceRow({ workspace, isOpen, onDone }: WorkspaceRowProps) {
  const available = useMarketNames();
  const { charts, color, drawingCount, name } = workspace;
  const isShown = (chart: WorkspaceChart) => marketFor(chart.symbol, available) !== null;
  const first = charts.find(isShown);
  const drawings = drawingCount ? ` · ${drawingCount} drawing${drawingCount === 1 ? '' : 's'}` : '';
  const show = (chart: WorkspaceChart) => {
    openWorkspace(workspace, chart);
    onDone();
  };
  return (
    <li>
      <button className="workspace-row tap" disabled={!first} aria-current={isOpen || undefined} onClick={() => first && show(first)}>
        <i className="workspace-dot" style={{ background: color }} aria-hidden="true" />
        <span className="grow">
          <b>{name}</b>
          <small>{first ? `${charts.length > 1 ? `${charts.length} charts` : chartLabel(charts[0])}${drawings}` : 'Not on the OpenTerm Feed'}</small>
        </span>
        {isOpen && <Icon name="check" />}
      </button>
      {charts.length > 1 && first && (
        <div className="workspace-charts">
          {charts.map((chart) => <button key={chart.id} className="chip" disabled={!isShown(chart)} onClick={() => show(chart)}>{chartLabel(chart)}</button>)}
        </div>
      )}
    </li>
  );
}

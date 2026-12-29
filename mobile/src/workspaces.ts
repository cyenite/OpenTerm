import { useMemo } from 'react';
import type { SyncSourceChange } from '../../shared/sync';
import { JsonStore } from '../../electron/json-store';
import { checkWorkspaceRecord } from '../../src/lib/sync-model';
import type { RendererSource } from '../../src/lib/sync-source-kit';
import { Store, useStore } from '../../src/lib/store';
import { feedTimeframes } from './chart-options';
import { prefs, type Prefs } from './prefs';
import { useMarketNames, watchlists } from './watchlists';
import { changedRecords, noWorkspaces, restoreWorkspaceRecords, shownRow, workspaceRows, workspacesOf, type PhoneWorkspace, type ViewedKind, type WorkspaceRecords, type WorkspaceRow } from './workspace-view';

// A desktop's drawings can outgrow local storage, so these records are kept in IndexedDB.
const file = new JsonStore<WorkspaceRecords>('/openterm-phone/workspaces.json', restoreWorkspaceRecords, () => noWorkspaces);

export const workspaces = new Store<{ readonly records: WorkspaceRecords }>({ records: noWorkspaces });

const ready = file.load().then((records) => workspaces.set({ records }), (error: Error) => console.warn(`Workspaces: ${error.message}`));

// Sync fills in whatever is missing here, so a copy that cannot be saved is only fetched again.
function setRecords(records: WorkspaceRecords): void {
  workspaces.set({ records });
  file.save(records).catch((error: Error) => console.warn(`Workspaces: ${error.message}`));
}

export function forgetWorkspaces(): void {
  closeWorkspace();
  setRecords(noWorkspaces);
}

export const workspaceSource = (kind: ViewedKind): RendererSource => ({
  snapshot: async () => {
    await ready;
    return workspaces.get().records[kind];
  },
  validate: (value, id) => checkWorkspaceRecord(kind, id, value),
  apply: async (change: SyncSourceChange) => {
    await ready;
    setRecords(changedRecords(workspaces.get().records, kind, change));
  },
});

export function useWorkspaces(): readonly PhoneWorkspace[] {
  const records = useStore(workspaces, (state) => state.records);
  const lists = useStore(watchlists, (state) => state.lists);
  return useMemo(() => workspacesOf(records, lists), [records, lists]);
}

const selectOpenId = (state: { workspaceId: string | null }) => state.workspaceId;

export function useOpenWorkspace(): PhoneWorkspace | null {
  const openId = useStore(prefs, selectOpenId);
  return useWorkspaces().find((workspace) => workspace.id === openId) ?? null;
}

const selectShown = ({ symbol, workspaceRowId }: Prefs) => [workspaceRowId, symbol] as const;

export interface OpenRows {
  readonly rows: readonly WorkspaceRow[];
  // Null on a market the workspace does not have.
  readonly shown: WorkspaceRow | null;
}

const noRows: OpenRows = { rows: [], shown: null };

// The open workspace's rows and the one on screen; empty with none open.
export function useOpenRows(): OpenRows {
  const workspace = useOpenWorkspace();
  const available = useMarketNames();
  const [rowId, symbol] = useStore(prefs, selectShown);
  const rows = useMemo(() => workspace ? workspaceRows(workspace, available) : noRows.rows, [workspace, available]);
  return useMemo(() => ({ rows, shown: shownRow(rows, rowId, symbol) }), [rows, rowId, symbol]);
}

// Opens a workspace on one of its rows. A market without a chart of its own keeps the timeframe on
// screen.
export function openWorkspace(workspace: PhoneWorkspace, { id, market, timeframe: shown }: WorkspaceRow): void {
  const timeframe = feedTimeframes.find((period) => period.key === shown)?.key;
  prefs.set({ workspaceId: workspace.id, workspaceRowId: id, ...(market ? { symbol: market } : {}), ...(timeframe ? { timeframe } : {}) });
}

export const closeWorkspace = (): void => prefs.set({ workspaceId: null, workspaceRowId: null });

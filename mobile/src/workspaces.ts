import { useMemo } from 'react';
import type { SyncSourceChange } from '../../shared/sync';
import { JsonStore } from '../../electron/json-store';
import { checkWorkspaceRecord } from '../../src/lib/sync-model';
import type { RendererSource } from '../../src/lib/sync-source-kit';
import { Store, useStore } from '../../src/lib/store';
import { feedTimeframes } from './chart-options';
import { prefs, type Prefs } from './prefs';
import { useMarketNames, watchlists } from './watchlists';
import { changedRecords, noWorkspaces, restoreWorkspaceRecords, shownRow, workspaceRows, workspacesOf, type PhoneWorkspace, type PhoneWorkspaceKind, type RemovedDrawings, type WorkspaceRecords, type WorkspaceRow } from './workspace-view';

// A desktop's drawings can outgrow local storage, so these records are kept in IndexedDB.
const file = new JsonStore<WorkspaceRecords>('/openterm-phone/workspaces.json', restoreWorkspaceRecords, () => noWorkspaces);

interface WorkspacesState {
  readonly records: WorkspaceRecords;
  // Workspace drawings removed since the app started, for undo.
  readonly removed: RemovedDrawings;
}

export const workspaces = new Store<WorkspacesState>({ records: noWorkspaces, removed: new Map() });

const warn = (error: Error) => console.warn(`Workspaces: ${error.message}`);

// Sync fills in whatever is missing here, so a copy that cannot be read is only fetched again.
let isReady = false;
const ready = file.load().then((records) => workspaces.set({ records }), warn).then(() => { isReady = true; });

function setRecords(records: WorkspaceRecords): Promise<void> {
  workspaces.set({ records });
  return file.save(records);
}

export function setEditedRecords(records: WorkspaceRecords, removed: RemovedDrawings): void {
  workspaces.set({ removed });
  setRecords(records).catch(warn);
}

export function forgetWorkspaces(): void {
  closeWorkspace();
  setEditedRecords(noWorkspaces, new Map());
}

export const workspaceSource = (kind: PhoneWorkspaceKind): RendererSource => ({
  // Not a promise once loaded, so sync can look at it and write to it with no wait in between.
  snapshot: () => isReady ? workspaces.get().records[kind] : ready.then(() => workspaces.get().records[kind]),
  validate: (value, id) => checkWorkspaceRecord(kind, id, value),
  apply: async (change: SyncSourceChange) => {
    // Not waited for once loaded: sync looks at what was written right after, to put it back if a save fails.
    if (!isReady) await ready;
    // Saved before sync counts it as applied, or the older copy would read as an edit made here.
    await setRecords(changedRecords(workspaces.get().records, kind, change));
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

import { useMemo } from 'react';
import type { SyncSourceChange } from '../../shared/sync';
import { JsonStore } from '../../electron/json-store';
import { checkWorkspaceRecord } from '../../src/lib/sync-model';
import type { RendererSource } from '../../src/lib/sync-source-kit';
import { Store, useStore } from '../../src/lib/store';
import { feedTimeframes } from './chart-options';
import { prefs } from './prefs';
import { watchlists } from './watchlists';
import { changedRecords, noWorkspaces, restoreWorkspaceRecords, workspacesOf, type PhoneWorkspace, type ViewedKind, type WorkspaceMarket, type WorkspaceRecords } from './workspace-view';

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

// Opens a workspace on one of its markets. A market without a chart of its own keeps the timeframe
// on screen.
export function openWorkspace(workspace: PhoneWorkspace, { market, timeframe: shown }: WorkspaceMarket): void {
  const timeframe = feedTimeframes.find((period) => period.key === shown)?.key;
  prefs.set({ workspaceId: workspace.id, ...(market ? { symbol: market } : {}), ...(timeframe ? { timeframe } : {}) });
}

export const closeWorkspace = (): void => prefs.set({ workspaceId: null });

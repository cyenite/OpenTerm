import { useMemo } from 'react';
import type { SyncSourceChange } from '../../shared/sync';
import { JsonStore } from '../../electron/json-store';
import { checkWorkspaceRecord } from '../../src/lib/sync-model';
import type { RendererSource } from '../../src/lib/sync-source-kit';
import { Store, useStore } from '../../src/lib/store';
import { feedTimeframes } from './chart-options';
import { feed } from './feed';
import { prefs } from './prefs';
import { marketFor } from './sync-records';
import { marketNames } from './watchlists';
import { changedRecords, noWorkspaces, restoreWorkspaceRecords, workspacesOf, type PhoneWorkspace, type ViewedKind, type WorkspaceChart, type WorkspaceRecords } from './workspace-view';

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
  return useMemo(() => workspacesOf(records), [records]);
}

const selectOpenId = (state: { workspaceId: string | null }) => state.workspaceId;

export function useOpenWorkspace(): PhoneWorkspace | null {
  const openId = useStore(prefs, selectOpenId);
  return useWorkspaces().find((workspace) => workspace.id === openId) ?? null;
}

export function openWorkspace(workspace: PhoneWorkspace, chart: WorkspaceChart): void {
  const symbol = marketFor(chart.symbol, marketNames(feed.state.get().markets));
  const timeframe = feedTimeframes.find((period) => period.key === chart.timeframe)?.key;
  prefs.set({ workspaceId: workspace.id, ...(symbol ? { symbol } : {}), ...(timeframe ? { timeframe } : {}) });
}

export const closeWorkspace = (): void => prefs.set({ workspaceId: null });

import { synced } from './sync';
import { editDrawings, type DrawingEdits, type DrawingHome } from './workspace-view';
import { setEditedRecords, workspaces } from './workspaces';

export function saveWorkspaceDrawings(homes: readonly DrawingHome[], edits: DrawingEdits): void {
  const { records, removed } = workspaces.get();
  const next = editDrawings({ records, removed, bySymbol: synced.get().drawings }, homes, edits);
  if (homes.some((home) => home.kind === 'symbolDrawings')) synced.set({ drawings: next.bySymbol });
  setEditedRecords(next.records, next.removed);
}

export const isRemovedHere = (drawingId: string): boolean => workspaces.get().removed.has(drawingId);
